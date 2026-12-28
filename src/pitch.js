// Offline monophonic pitch tracking and pitch-synchronous overlap-add.
// Analysis is shared by every setting for the same, immutable take. Only small
// pitch arrays are cached here. AudioBuffers stay on the audio context's side.
const toneAnalysisCache=new WeakMap();
const toneClock=()=>globalThis.performance?.now()??Date.now();
const toneYield=()=>globalThis.scheduler?.yield?.()||new Promise(resolve=>setTimeout(resolve,0));

function toneDetector(sr){
  const decimate=Math.max(1,Math.round(sr/10000)),rate=sr/decimate;
  const minLag=Math.max(3,Math.floor(rate/980)),maxLag=Math.ceil(rate/60);
  const count=Math.ceil(rate*.043),x=new Float32Array(count),corr=new Float64Array(maxLag+2);
  return (input,center,confidence,index)=>{
    const start=Math.max(0,Math.min(input.length-count*decimate,Math.round(center)-Math.floor(count/2)*decimate));
    const n=Math.min(count,Math.floor((input.length-start)/decimate));
    if(n<minLag*3)return 0;
    let mean=0;
    for(let i=0,k=start;i<n;i++,k+=decimate){
      let sum=0;
      for(let j=0;j<decimate;j++)sum+=input[k+j];
      x[i]=sum/decimate;mean+=x[i];
    }
    mean/=n;
    let energy=0,local=0,points=0;
    for(let i=0;i<n;i++){
      const v=x[i]-mean;x[i]=v;energy+=v*v;
      if(Math.abs(start+i*decimate-center)<sr*.006){local+=v*v;points++}
    }
    // A loud adjacent vowel must not turn silence or a breath into a note.
    if(energy<n*1.0e-6||local<points*1.0e-6||local*n<.025*points*energy)return 0;
    const max=Math.min(maxLag,Math.floor(n*.46));
    let best=0,lag=0,left=energy,right=energy;
    // Normalized square difference (NSDF). The denominator is updated at the
    // two ends instead of summing energy again for each lag.
    for(let d=1;d<=max+1;d++){
      left-=x[n-d]*x[n-d];right-=x[d-1]*x[d-1];
      if(d<minLag-1)continue;
      let dot=0;
      for(let i=0;i<n-d;i++)dot+=x[i]*x[i+d];
      corr[d]=2*dot/(left+right+1e-15);
      const k=d-1;
      if(k>=minLag&&corr[k]>=corr[k-1]&&corr[k]>corr[d]&&corr[k]>best){
        best=corr[k];lag=k;
      }
    }
    if(!lag||best<.65)return 0;
    // Prefer the first convincing peak, not a multiple of the period.
    for(let k=minLag;k<lag;k++){
      if(corr[k]>.91*best&&corr[k]>=corr[k-1]&&corr[k]>corr[k+1]){lag=k;break}
    }
    function refine(k){
      const a=corr[k-1],b=corr[k],c=corr[k+1];
      return k+clamp(.5*(a-c)/(a-2*b+c||1),-.5,.5);
    }
    let period=refine(lag);
    // A second, longer baseline removes most sample-grid error on high notes.
    const multiple=Math.min(4,Math.floor((max-1)/period));
    if(multiple>=2){
      const k=Math.round(multiple*period);
      if(corr[k]>.88*corr[lag]&&corr[k]>=corr[k-1]&&corr[k]>=corr[k+1])period=refine(k)/multiple;
    }
    const hz=rate/period;
    if(confidence)confidence[index]=corr[lag];
    return hz>=60&&hz<=980?hz:0;
  };
}
function autoToneEstimate(input,center,sr){return toneDetector(sr)(input,center)}
async function toneAnalyse(buffer){
  const sr=buffer.sampleRate,hop=Math.max(1,Math.round(sr*.005)),len=buffer.length;
  const frames=Math.ceil(len/hop),pitch=new Float32Array(frames),confidence=new Float32Array(frames);
  const friction=new Float32Array(frames);
  const detect=toneDetector(sr),channels=Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c));
  let deadline=toneClock()+10;
  for(let i=0;i<frames;i++){
    const center=Math.min(len-1,i*hop+(hop>>1));
    // Choose one detector channel per frame. Anti-phase stereo must not cancel
    // in the detector. All output channels use exactly the same time map.
    let best=0,source=channels[0];
    if(channels.length>1)for(const ch of channels){
      let sum=0;
      for(let k=i*hop;k<Math.min(len,(i+1)*hop);k+=7)sum+=ch[k]*ch[k];
      if(sum>best){best=sum;source=ch}
    }
    pitch[i]=detect(source,center,confidence,i);
    if(pitch[i]){
      // A 43 ms period window may extend across a short consonant. Measure
      // high-frequency noise in this 5 ms cell only, independently of level.
      let energy=0,diff=0;
      for(let j=Math.max(1,i*hop);j<Math.min(len,(i+1)*hop);j++){
        const v=source[j];energy+=v*v;diff+=(v-source[j-1])**2;
      }
      const hf=Math.sqrt(diff/(energy+1e-12))*sr/48000;
      friction[i]=Math.max(clamp((hf-.22)/.46,0,1),clamp((.80-confidence[i])/.14,0,1));
    }
    if((i&31)===31&&toneClock()>deadline){await toneYield();deadline=toneClock()+10}
  }
  // Remove single-frame octave errors without flattening deliberate slides.
  const clean=pitch.slice();
  for(let i=1;i<frames-1;i++){
    const a=pitch[i-1],v=pitch[i],b=pitch[i+1];
    if(!v)continue;
    if(!a&&!b)clean[i]=0;
    else if(a&&b&&Math.abs(Math.log2(a/b))<.035&&(v<.85*Math.min(a,b)||v>1.18*Math.max(a,b)))clean[i]=Math.sqrt(a*b);
  }
  // Repair only octave islands bracketed by matching voiced neighbours.
  // Real leaps, rests and glissandi must survive.
  for(let i=1;i<frames-2;i++){
    const before=pitch[i-1];
    if(!before||!pitch[i]||Math.abs(Math.abs(Math.log2(pitch[i]/before))-1)>.065)continue;
    let j=i+1;
    while(j<frames&&j-i<5&&pitch[j]&&Math.abs(Math.log2(pitch[j]/pitch[i]))<.06)j++;
    if(j-i>4||!pitch[j]||Math.abs(Math.log2(pitch[j]/before))>.04)continue;
    for(let k=i;k<j;k++)clean[k]=before*(pitch[j]/before)**((k-i+1)/(j-i+1));
    i=j-1;
  }
  return {pitch:clean,hop,confidence,friction};
}
function toneAnalysis(buffer){
  if(!toneAnalysisCache.has(buffer)){
    toneAnalysisCache.set(buffer,toneAnalyse(buffer).catch(error=>{toneAnalysisCache.delete(buffer);throw error}));
  }
  return toneAnalysisCache.get(buffer);
}

function toneGuard44(target,analysis,cfg,first=0,last=target.length){
  if(!cfg.guard44||!analysis.friction)return target;
  for(let i=first;i<last;i++){
    const raw=analysis.pitch[i],noise=analysis.friction[i];
    if(!raw||!noise||target[i]===raw)continue;
    const dry=clamp(noise*cfg.guard44*.014,0,1);
    target[i]=dry>=1?raw:raw*(target[i]/raw)**(1-dry);
  }
  return target;
}

// Advance source and destination epochs independently. Each synthesis epoch
// uses the nearest source epoch, so timing error stays below a period instead
// of accumulating through a phrase. Consonants and rests keep their samples.
async function toneSynthesize(buffer,analysis,target,cfg={}){
  const protect=Number.isFinite(cfg.formant)?clamp(cfg.formant/100,0,1):1;
  const {hop}=analysis,sr=buffer.sampleRate,len=buffer.length;
  let pitch=analysis.pitch;
  if(cfg.guard44&&analysis.friction){
    pitch=pitch.slice();
    // Identical targets alone don't protect the waveform from an adjacent
    // overlap-add window. Break the run so high-risk samples stay bit exact.
    for(let i=0;i<pitch.length;i++)if(analysis.friction[i]*cfg.guard44*.014>=1)pitch[i]=0;
  }
  const result=ac.createBuffer(buffer.numberOfChannels,len,sr);
  const src=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  const dst=src.map((a,i)=>result.getChannelData(i));
  const weights=new Float32Array(len);
  const fade=Math.max(1,Math.round(sr*.004));
  let deadline=toneClock()+10;
  for(let i=0;i<pitch.length;){
    if(!pitch[i]){i++;continue}
    const first=i;
    while(++i<pitch.length&&pitch[i]&&Math.abs(Math.log2(pitch[i]/pitch[i-1]))<.23){}
    const last=i-1,start=first*hop,end=Math.min(len,i*hop);
    if(end-start<sr*.012)continue;
    let shifted=false;
    for(let k=first;k<=last;k++)if(target[k]!==pitch[k]){shifted=true;break}
    if(!shifted)continue;
    const hzAt=(curve,t)=>{
      const pos=clamp(t/hop-.5,first,last),j=Math.floor(pos);
      return curve[j]+(pos-j)*(curve[Math.min(j+1,last)]-curve[j]);
    };
    const periodAt=(curve,t)=>sr/hzAt(curve,t+.5*sr/hzAt(curve,t));
    let mark=start,next=mark+periodAt(pitch,mark);
    for(let out=start;out<end;){
      while(next<end&&out-mark>next-out){mark=next;next+=periodAt(pitch,mark)}
      const period=periodAt(target,out),ratio=hzAt(target,out)/hzAt(pitch,mark);
      // Keep the glottal waveform at its recorded rate for normal correction.
      // Larger keyboard intervals share the shift with resampling.
      const rate=ratio/(clamp(ratio,.84,1.19)**protect);
      const lo=Math.max(start,Math.ceil(out-period)),hi=Math.min(end,Math.ceil(out+period));
      for(let j=lo;j<hi;j++){
        const d=j-out,x=mark+d*rate;
        if(x<start||x>=end-1)continue;
        const k=Math.floor(x),frac=x-k,w=.5+.5*Math.cos(Math.PI*d/period);
        weights[j]+=w;
        for(let c=0;c<src.length;c++){
          const a=src[c];dst[c][j]+=w*(a[k]+(a[k+1]-a[k])*frac);
        }
      }
      out+=period;
      if(out>0&&toneClock()>deadline){await toneYield();deadline=toneClock()+10}
    }
    for(let k=start;k<end;k++){
      const w=weights[k];
      if(w<.001)continue;
      const mix=Math.min(1,(k-start)/fade,(end-1-k)/fade,w*5);
      for(let c=0;c<src.length;c++){
        const dry=src[c][k];dst[c][k]=dry+(dst[c][k]/w-dry)*mix;
      }
    }
  }
  for(let c=0;c<src.length;c++){
    const a=src[c],b=dst[c];
    for(let i=0;i<len;i++)if(weights[i]<.001)b[i]=a[i];
  }
  return result;
}
