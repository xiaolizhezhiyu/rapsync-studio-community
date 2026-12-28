// Stereo meter for the fixed 48 kHz engine. ITU-R BS.1770-5, Annexes 1 and 2.
// Read-only taps: this module never changes the mix or recorded samples.
const listeningMeter=(()=>{
  const hop=4800,windowFrames=4*hop;
  // Four FIR phases, 12 taps per phase. The other two are the time reversals.
  const p=[14,90,-161,272,-487,1125,7964,-838,390,-218,122,-68];
  const q=[-239,240,-424,730,-1364,3810,6388,-1641,832,-477,271,-155];
  function peak4(samples,from=0,to=samples.length){
    let peak=0;
    // The interior has all twelve taps. Expand the four polyphase dot
    // products in tap order so the JIT can reuse samples and fold coefficients.
    // Use the generic edge loop only where a tap falls outside the buffer.
    const first=Math.max(5,from),stop=Math.min(to,samples.length-6);
    for(let i=first;i<stop;i++){
      const x0=samples[i-5],x1=samples[i-4],x2=samples[i-3],x3=samples[i-2],x4=samples[i-1],x5=samples[i],
            x6=samples[i+1],x7=samples[i+2],x8=samples[i+3],x9=samples[i+4],x10=samples[i+5],x11=samples[i+6];
      const a=x0*14+x1*90-x2*161+x3*272-x4*487+x5*1125+x6*7964-x7*838+x8*390-x9*218+x10*122-x11*68;
      const b=-x0*239+x1*240-x2*424+x3*730-x4*1364+x5*3810+x6*6388-x7*1641+x8*832-x9*477+x10*271-x11*155;
      const c=-x0*155+x1*271-x2*477+x3*832-x4*1641+x5*6388+x6*3810-x7*1364+x8*730-x9*424+x10*240-x11*239;
      const d=-x0*68+x1*122-x2*218+x3*390-x4*838+x5*7964+x6*1125-x7*487+x8*272-x9*161+x10*90+x11*14;
      peak=Math.max(peak,Math.abs(x5),Math.abs(a)/8192,Math.abs(b)/8192,Math.abs(c)/8192,Math.abs(d)/8192);
    }
    for(let i=from;i<to;){
      if(i===first&&stop>first){i=stop;continue}
      let a=0,b=0,c=0,d=0;
      const start=i-5,lo=Math.max(0,-start),hi=Math.min(12,samples.length-start);
      for(let k=lo;k<hi;k++){
        const v=samples[start+k];
        a+=v*p[k];b+=v*q[k];c+=v*q[11-k];d+=v*p[11-k];
      }
      peak=Math.max(peak,Math.abs(samples[i]),Math.abs(a)/8192,Math.abs(b)/8192,Math.abs(c)/8192,Math.abs(d)/8192);
      i++;
    }
    return peak;
  }
  // Transposed direct form II. Carry both filter histories across gating hops.
  function weighted(x,from,to,s){
    let a=s[0],b=s[1],c=s[2],d=s[3],sum=0;
    for(let i=from;i<to;i++){
      const v=x[i],u=1.53512485958697*v+a;
      a=-2.69169618940638*v+1.69065929318241*u+b;
      b=1.19839281085285*v-.73248077421585*u;
      const y=u+c;c=-2*u+1.99004745483398*y+d;d=u-.99007225036621*y;
      sum+=y*y;
    }
    s[0]=a;s[1]=b;s[2]=c;s[3]=d;
    return sum;
  }
  const kLevel=power=>power>0?-.691+10*Math.log10(power):-Infinity;
  const db=peak=>peak>0?20*Math.log10(peak):-Infinity;
  function stereo(left,right,cross,n){
    const silent=Math.max(left,right)<=n*1e-12;
    const side=silent?'':Math.min(left,right)<=Math.max(left,right)*1e-6?(left>right?'左':'右'):'';
    const correlation=silent||side?null:Math.max(-1,Math.min(1,cross/Math.sqrt(left*right)));
    return {silent,side,correlation};
  }
  function momentary(l,r){
    const end=l.length,start=Math.max(0,end-windowFrames),n=end-start;
    let ll=0,rr=0,lr=0;
    for(let i=start;i<end;i++){ll+=l[i]*l[i];rr+=r[i]*r[i];lr+=l[i]*r[i]}
    const power=weighted(l,start,end,[0,0,0,0])+weighted(r,start,end,[0,0,0,0]);
    // An analyser snapshot ends in the middle of the stream. Do not introduce
    // a false edge by extrapolating the last sample to silence every frame.
    const from=Math.max(0,end-hop),to=Math.max(from,end-6);
    let peak=Math.max(peak4(l,from,to),peak4(r,from,to));
    for(let i=to;i<end;i++)peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]));
    return {...stereo(ll,rr,lr,n),peakDb:db(peak),loudness:kLevel(power/n)};
  }
  async function inspect(audio,progress){
    if(audio.sampleRate!==48000)throw Error('请使用 48 kHz 混音进行检查。');
    const l=audio.getChannelData(0),r=audio.numberOfChannels>1?audio.getChannelData(1):null,n=l.length;
    const leftState=[0,0,0,0],rightState=[0,0,0,0],hops=[0,0,0,0],blocks=[];
    let peak=0,ll=0,rr=0,lr=0,shortPower=0,lastYield=performance.now();
    for(let i=0,h=0;i<n;i+=hop,h++){
      const end=Math.min(n,i+hop);
      for(let j=i;j<end;j++){
        const a=l[j],b=r?r[j]:a;
        ll+=a*a;rr+=b*b;lr+=a*b;
      }
      peak=Math.max(peak,peak4(l,i,end),r?peak4(r,i,end):0);
      const power=weighted(l,i,end,leftState)+(r?weighted(r,i,end,rightState):0);
      hops[h%4]=power;
      if(n<windowFrames)shortPower+=power;
      if(h>=3&&end-i===hop){
        const z=(hops[0]+hops[1]+hops[2]+hops[3])/windowFrames;
        if(kLevel(z)>-70)blocks.push(z);
      }
      if(progress&&performance.now()-lastYield>=35){
        await progress(end/n);lastYield=performance.now();
      }
    }
    if(!Number.isFinite(peak+ll+rr))throw Error('混音出现无效采样值，请检查效果链。');
    const relative=blocks.reduce((a,b)=>a+b,0)/Math.max(blocks.length,1)*.1;
    let gated=0,count=0;
    for(const z of blocks)if(z>relative){gated+=z;count++}
    const short=n<windowFrames,power=short?shortPower/Math.max(1,n):gated/Math.max(1,count);
    return {...stereo(ll,rr,lr,n),peakDb:db(peak),loudness:kLevel(power),short};
  }
  return {peak4,momentary,inspect,weighted,kLevel};
})();
