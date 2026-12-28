// A source-filter model for vocal conversion. All analysis is done locally.
// This factory is serialized into the same worker as vcSpectral. It owns
// scratch arrays for one render only, with no shared state between takes.
function vcVocalFilter(n,sr,cfg,fft){
  const h=n>>1,hz=sr/n,hop=n>>2,plane=()=>new Float64Array(h+1);
  const mag=plane(),fine=plane(),tmp=plane(),env=plane(),body=plane(),mask=plane(),shelf=plane();
  const acf=new Float64Array(n),im=new Float64Array(n),winCorr=plane(),logGain=plane(),gains=plane();
  const low=Math.max(2,Math.floor(sr/760)),high=Math.min(h-2,Math.ceil(sr/65));
  const strength=clamp((cfg.depth??100)*.01,.4,1.5),protect=cfg.protect!==false;
  const character=clamp(cfg.formant/3.6,-1.35,1.35);
  const db=Math.LN10/20,epsilon=1e-16;
  const smooth=x=>{const t=clamp(x,0,1);return t*t*(3-2*t)};
  for(let k=0;k<=h;k++){
    // Analytical autocorrelation of the periodic Hann, for unbiased NSDF
    // peak scoring. Avoid overcorrecting the smallest window overlap.
    const u=k/n,phase=2*Math.PI*u;
    winCorr[k]=1/Math.max(.37,((1-u)*(2+Math.cos(phase))+3*Math.sin(phase)/(2*Math.PI))/3);
    const f=k*hz,f2=f*f;
    mask[k]=smooth((f-62)/150)*smooth((8250-f)/3100);
    const bass=1/(1+(f/335)**3.1);
    const forward=smooth((f-480)/1250)*smooth((6500-f)/2700);
    // Separate vocal weight from the high shelf. Restore the lower harmonics
    // progressively for downward morphs without shifting the fundamental.
    body[k]=db*character*strength*(-3.5*bass+1.9*forward)*smooth((f-45)/95);
    shelf[k]=db*cfg.air*f2/(f2+3300*3300);
  }
  const response=1-Math.exp(-hop/(sr*.014)),relax=1-Math.exp(-hop/(sr*.0038));
  let primed=false,previous=0,pitch=150,confidence=0,trimLog=0;
  return {
    clear(){primed=false;confidence=0;previous=0;trimLog=0},
    curve(power,scale,total){
      // Use multi-channel power (not a mono downmix) to keep the estimate
      // stable even when the two microphone channels have opposite phase.
      let sum=0,top=0,voice=0;
      acf.fill(0);im.fill(0);
      for(let k=1;k<h;k++){
        const f=k*hz,p=power[k];sum+=p;if(f>=4400)top+=p;
        const e=p*smooth((f-45)/65)*smooth((4900-f)/1500);
        acf[k]=acf[n-k]=e;voice+=e;
      }
      let best=0,period=0;
      if(voice>.035*sum&&total/n>2e-10){
        fft(acf,im,true);
        const inv=1/Math.max(epsilon,acf[0]);
        for(let j=low-1;j<=high+1;j++)acf[j]=clamp(acf[j]*inv*winCorr[j],-1,1);
        for(let j=low;j<=high;j++){
          const v=acf[j];
          if(v>best&&v>=acf[j-1]&&v>acf[j+1]){period=j;best=v}
        }
        // Select the first strong period so a long multiple of a high note
        // does not cause individual harmonics to appear in the envelope.
        for(let j=low;j<period;j++){
          if(acf[j]>.89*best&&acf[j]>=acf[j-1]&&acf[j]>acf[j+1]){period=j;break}
        }
      }
      const hiss=top/Math.max(epsilon,sum);
      let voiced=smooth((best-.37)/.43)*smooth((.73-hiss)/.57);
      if(primed&&total>previous*4)voiced*=.42;
      if(period&&best>.43)pitch=primed&&confidence>.4 ? .62*pitch+.38*sr/period : sr/period;
      else if(!primed)pitch=155;
      const rising=voiced>confidence;
      confidence=primed?confidence+(rising?response:relax)*(voiced-confidence):voiced;
      // Leave dry s, sh, breath and plosive attacks almost unchanged. An
      // unvoiced frame cannot inherit a bright boost from the preceding vowel.
      const emphasis=protect ? .035+.965*confidence : 1;
      const ambient=protect ? .055+.945*confidence : 1;
      const width=clamp(Math.round((58+.37*clamp(pitch,75,510))/hz),2,30);
      for(let k=0;k<=h;k++)mag[k]=Math.sqrt(power[k]+total*1e-8);
      // Three symmetric boxes smooth out the harmonic comb. Adaptive width
      // follows register while preserving separate vowel peaks on low voices.
      vcSmooth(mag,fine,width);vcSmooth(fine,tmp,width);vcSmooth(tmp,env,width);
      let before=0,after=0;
      const warped=Math.abs(scale-1)>.0001;
      const transition=primed?(protect&&voiced<.28?relax:response):1;
      for(let k=0;k<=h;k++){
        let g=body[k]*emphasis+shelf[k]*ambient;
        if(warped&&mask[k]){
          const q=Math.min(h-1e-6,k/scale),j=Math.floor(q);
          const sample=env[j]+(q-j)*(env[j+1]-env[j]);
          const ratio=Math.log(Math.max(epsilon,sample)/Math.max(epsilon,env[k]));
          // Smoothly knee the boosts near spectral zeros instead of lifting
          // noise out of notches. Cuts remain deep enough to suppress the old
          // formant instead of leaving two superimposed vowel resonances.
          const delta=ratio*(1.09+.21*strength)*strength;
          const knee=delta>0?2.44:2.73;
          g+=knee*Math.tanh(delta/knee)*mask[k]*emphasis;
        }
        logGain[k]+=transition*(g-logGain[k]);
        const v=Math.exp(logGain[k]);gains[k]=v;before+=power[k];after+=power[k]*v*v;
      }
      const trim=clamp(.5*Math.log(Math.max(epsilon,before)/Math.max(epsilon,after)),-.8,.72);
      trimLog+=(!primed?1:protect&&voiced<.28?relax:.54)*(trim-trimLog);
      const norm=Math.exp(trimLog);
      for(let k=0;k<=h;k++)gains[k]*=norm;
      previous=total;primed=true;
      return gains;
    }
  };
}
