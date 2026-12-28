// Acoustic round-trip probe. This module has no device, project or DOM dependencies.
// The output clock and the capture clock must share a time origin and sample rate.
// Five different frequency contours avoid locking on another probe one period away.
function createLatencyDSP(){
  const offsets=[.310,.633,1.004,1.353,1.747],duration=.104;
  const contours=[
    [540,1720,2980,1150,720,2190,2770,1450,890,2470,1550],
    [2930,1380,630,1950,2450,970,1640,2820,2100,750,1220],
    [910,2550,1630,660,2830,1840,1140,2280,730,1390,2690],
    [2290,710,1840,2720,1010,1440,590,2640,1720,2100,870],
    [1450,2890,2010,950,1540,2420,660,1170,2940,1730,570]
  ];
  const validRate=sr=>Number.isFinite(sr)&&sr>=8000&&sr<=384000;
  function generate(sr){
    if(!validRate(sr))throw new RangeError('校准需要 8–384 kHz 采样率。');
    const starts=offsets.map(t=>Math.round(t*sr)),n=Math.round(sr*duration);
    const samples=new Float32Array(starts[starts.length-1]+n+Math.round(.035*sr));
    for(let p=0;p<starts.length;p++){
      let phase=0;
      const row=contours[p];
      for(let j=0;j<n;j++){
        const u=(row.length-1)*j/n,i=Math.floor(u),a=.5-.5*Math.cos(Math.PI*(u-i));
        // Smooth both the sweep and the 12 ms ends. No hard edges or ultrasonic energy.
        const gain=.142*Math.sin(.5*Math.PI*Math.min(1,j/(sr*.012),(n-1-j)/(sr*.012)))**2;
        samples[starts[p]+j]=gain*Math.sin(phase);
        phase+=2*Math.PI*(row[i]+(row[i+1]-row[i])*a)/sr;
      }
    }
    return {samples,starts};
  }
  // A short Hann-windowed low-pass before downsampling. Apply the very same
  // zero-phase front end to the templates and capture so its lag cancels.
  function reduce(input,n,step,sr){
    const out=new Float32Array(Math.ceil(n/step)),half=step*4,fc=Math.min(3550,sr*.46)/sr;
    const h=new Float64Array(2*half+1);
    for(let j=-half;j<=half;j++){
      const ideal=j?Math.sin(2*Math.PI*fc*j)/(Math.PI*j):2*fc;
      h[j+half]=ideal*(.5+.5*Math.cos(Math.PI*j/half));
    }
    // Block DC and suppress rumble below the probe band.
    const alpha=Math.exp(-2*Math.PI*310*step/sr);
    let last=0,hp=0;
    for(let i=0,t=0;i<out.length;i++,t+=step){
      let z=0;
      const stop=Math.min(n-1,t+half);
      for(let k=Math.max(0,t-half);k<=stop;k++)z+=input[k]*h[k-t+half];
      hp=(hp+z-last)*alpha;last=z;out[i]=hp;
    }
    return out;
  }
  // Analytic matched filter for tolerance to polarity, driver phase and
  // fractional delays. Scale the quadrature channel to unit norm, orthogonal
  // to the measured template. No FFT or large per-lag temporary arrays.
  function quadrature(a){
    const b=new Float32Array(a.length);
    let aa=0,ab=0,bb=0;
    for(let j=0;j<a.length;j++){
      let q=0;
      for(let k=1;k<=29;k+=2){
        q+=((a[j-k]||0)-(a[j+k]||0))*(1+Math.cos(Math.PI*k/30))/(Math.PI*k);
      }
      b[j]=q;aa+=a[j]*a[j];ab+=a[j]*q;
    }
    if(!(aa>1e-14))return null;
    for(let j=0;j<a.length;j++){b[j]-=a[j]*ab/aa;bb+=b[j]*b[j]}
    if(!(bb>1e-14))return null;
    const ga=1/Math.sqrt(aa),gb=1/Math.sqrt(bb);
    for(let i=0;i<a.length;i++){a[i]*=ga;b[i]*=gb}
    return b;
  }
  function match(a,samples,energy,base,maxLag,rate){
    const b=quadrature(a),n=a.length;
    const last=Math.min(maxLag,samples.length-base-n);
    if(!b||last<0)return [];
    const q=new Float32Array(last+1);
    let best=0;
    for(let lag=0;lag<=last;lag++){
      const k=base+lag,power=energy[k+n]-energy[k];
      if(power<n*1e-12)continue;
      let r=0,s=0;
      for(let i=0;i<n;i++){
        const v=samples[k+i];r+=v*a[i];s+=v*b[i];
      }
      const v=(r*r+s*s)/power;
      q[lag]=v;if(v>best)best=v;
    }
    // Correlation thresholds are amplitudes. Keep multiple arrivals: an
    // early, repeatable direct path can be quieter than a later reflection.
    const min=Math.max(.235**2,best*(.33**2)),peaks=[];
    for(let j=0;j<=last;j++){
      const v=q[j],left=q[j-1]||0,right=q[j+1]||0;
      if(v<min||v<left||v<=right)continue;
      const frac=j&&j<last?Math.max(-.5,Math.min(.5,.5*(right-left)/(2*v-left-right||1))):0;
      peaks.push({ms:1000*(j+frac)/rate,corr:Math.sqrt(v),relative:Math.sqrt(v/best)});
    }
    peaks.sort((a,b)=>b.corr-a.corr);
    const out=[];
    for(const p of peaks){
      if(!out.some(v=>Math.abs(p.ms-v.ms)<1.6))out.push(p);
      if(out.length>=9)break;
    }
    return out;
  }
  function measure(recorded,sr,probe){
    const total=offsets.length;
    const fail=(reason,hits=0,spread=0)=>({ok:false,ms:0,spread,hits,total,reason});
    if(!validRate(sr)||!recorded||!Number.isSafeInteger(recorded.length)||!probe?.samples||
      !Array.isArray(probe.starts)||probe.starts.length!==total)return fail('校准信号格式不正确。');
    const n=Math.round(sr*duration),starts=probe.starts;
    if(starts.some((v,i)=>!Number.isSafeInteger(v)||v<0||v+n>probe.samples.length||(i>0&&v<starts[i-1]+n)))return fail('校准信号缺少完整的探针。');
    if(recorded.length<starts[2]+n)return fail('采集时间太短，请再试一次。');
    const step=Math.max(1,Math.floor(sr/8000)),rate=sr/step,maxLag=Math.round(rate);
    const len=Math.min(recorded.length,starts[total-1]+n+Math.ceil(1.01*sr));
    let peak=0;
    for(let i=0;i<len;i++){
      const v=Math.abs(recorded[i]);
      if(!Number.isFinite(v))return fail('采集信号包含无效采样。');
      if(v>peak)peak=v;
    }
    if(peak<.00001)return fail('没有收到校准声，请检查麦克风和耳机位置。');
    const y=reduce(recorded,len,step,sr),x=reduce(probe.samples,probe.samples.length,step,sr);
    const energy=new Float64Array(y.length+1);
    for(let i=0;i<y.length;i++)energy[i+1]=energy[i]+y[i]*y[i];
    const sets=starts.map(s=>{
      // A driver may report a larger output queue than the actual delay.
      // Look back into the probe's quiet lead-in for a signed residual.
      const base=Math.round(s/step),early=Math.min(base,Math.round(.25*rate));
      const matches=match(x.slice(base,base+Math.floor(n/step)),y,energy,base-early,maxLag+early,rate);
      for(const candidate of matches)candidate.ms-=1000*early/rate;
      return matches;
    });
    const matches=sets.filter(a=>a.length).length;
    if(matches<3)return fail(matches?'只收到少量校准声，请靠近麦克风再测。':'没有识别到校准声，请减小环境噪声或调整耳机位置。',matches);
    // One vote per distinct contour. Windows are small enough to discriminate
    // successive room reflections but allow normal sample-clock drift and jitter.
    const candidates=[];
    for(const seed of sets.flat()){
      const chosen=[];
      for(const list of sets){
        const p=list.find(p=>Math.abs(p.ms-seed.ms)<=4.5);
        if(p)chosen.push(p);
      }
      if(chosen.length<3)continue;
      chosen.sort((a,b)=>a.ms-b.ms);
      const hits=chosen.length,mid=hits>>1;
      const ms=(chosen[mid].ms+chosen[(hits-1)>>1].ms)*.5;
      const spread=chosen[hits-1].ms-chosen[0].ms;
      const corr=chosen.reduce((s,p)=>s+p.corr,0)/hits;
      const relative=chosen.reduce((s,p)=>s+p.relative,0)/hits;
      if(spread>7||corr<.275||relative<.37)continue;
      candidates.push({ms,hits,spread,corr,relative});
    }
    if(!candidates.length)return fail('多次校准的延迟不一致，请保持设备静止并重试。',0);
    const count=Math.max(...candidates.map(c=>c.hits));
    // A split 3:2 set with two contradictory, reliable detections does not
    // establish a stable clock. Three votes are allowed for two missing tones.
    if(count===3&&matches===5)return fail('校准结果分成多组，请重新测量。',count);
    const eligible=candidates.filter(c=>c.hits>=Math.max(3,count-1)&&c.hits>=matches-1);
    eligible.sort((a,b)=>a.ms-b.ms||b.hits-a.hits);
    const first=eligible[0];
    if(!first)return fail('稳定的校准信号不足，请重新测量。',count);
    const near=eligible.filter(c=>c.ms-first.ms<4.6);
    near.sort((a,b)=>b.hits-a.hits||b.corr-a.corr||a.spread-b.spread);
    const {ms,spread,hits}=near[0];
    return {ok:true,ms:Math.round(ms*100)/100,spread:Math.round(spread*100)/100,hits,total,reason:''};
  }
  return {generate,measure};
}
const latencyDSP=createLatencyDSP();
function latencyProbe(sr){return latencyDSP.generate(sr)}
function latencyMeasure(recorded,sr,probe){return latencyDSP.measure(recorded,sr,probe)}
