// The recorded AudioBuffer is immutable. Adjust the pulse spacing first,
// then warp a smooth spectral envelope while retaining the phase of each bin.
// A single curve derived from all channel powers keeps stereo phase intact.
const VC_PRESETS=[
  {id:'feminine',name:'女声化',hint:'清亮 · 原调',pitch:0,formant:3.6,air:1.5,mode:'plain',tint:'#efadcf'},
  {id:'masculine',name:'男声化',hint:'厚实 · 原调',pitch:0,formant:-3.1,air:-.5,mode:'plain',tint:'#91c8ff'},
  {id:'child',name:'童声',hint:'轻巧 · 升五度',pitch:7,formant:5,air:1,mode:'plain',tint:'#ffcf85'},
  {id:'deep',name:'低沉',hint:'浑厚 · 降八度',pitch:-12,formant:-3.8,air:-1.5,mode:'plain',tint:'#b7a1ff'},
  {id:'robot',name:'机器人',hint:'机械 · 金属感',pitch:0,formant:.7,air:.5,mode:'robot',tint:'#8fdfcf'},
  {id:'phone',name:'电话音',hint:'窄频 · 复古',pitch:0,formant:0,air:1,mode:'phone',tint:'#c4e997'}
];
function vcPreset(id){
  const p=VC_PRESETS.find(x=>x.id===id)||VC_PRESETS[0];
  return {version:2,enabled:true,preset:p.id,pitch:p.pitch,formant:p.formant,air:p.air,mode:p.mode,mix:100,
    depth:100,protect:true};
}
function vcSafe(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  if(raw.version===3)return vcRapSafe(raw);
  if(![1,2].includes(raw.version))return null;
  const number=(n,max,min=-max,fallback=0)=>Number.isFinite(n)?Math.round(clamp(n,min,max)*10)/10:fallback;
  const c={version:raw.version,enabled:raw.enabled===true,preset:'custom',pitch:number(raw.pitch,12),
    formant:number(raw.formant,6),air:number(raw.air,6),mix:Math.round(number(raw.mix,100,0,100)),
    mode:['robot','phone'].includes(raw.mode)?raw.mode:'plain'};
  // Preserve 2.8.0 processing byte for byte on existing projects. V2
  // settings are explicit and included in the buffer identity.
  if(c.version===2){
    c.depth=Math.round(number(raw.depth,150,40,100));
    c.protect=raw.protect!==false;
  }
  const match=VC_PRESETS.find(p=>['pitch','formant','air','mode'].every(k=>p[k]===c[k]));
  if(match)c.preset=match.id;
  return c;
}
function vcEngaged(c){return !!(c?.enabled&&c.mix&&(c.pitch||c.formant||c.air||c.mode!=='plain'))}
function vcName(c){return !c?'未设置':((c.version===3?VC_RAP:VC_PRESETS).find(p=>p.id===c.preset)?.name||'自定义')}
function vcKey(c){
  if(!vcEngaged(c))return 'off';
  if(c.version===3)return [3,c.preset,c.formant,c.air,c.drive,c.motion,c.division,c.mix].join('/');
  return [c.version,c.mode,c.pitch,c.formant,c.air,c.mix,c.depth??100,c.protect===false?0:1].join('/');
}

// In-place complex FFT. The inverse scale is combined with the synthesis
// window. Periodic square-root Hann with 75% overlap sums to exactly 2.
function vcTransform(n){
  const rev=new Uint16Array(n),cos=new Float64Array(n/2),sin=new Float64Array(n/2);
  for(let i=0;i<n;i++){
    rev[i]=(rev[i>>1]>>1)|((i&1)?n>>1:0);
    if(i<n/2){cos[i]=Math.cos(2*Math.PI*i/n);sin[i]=Math.sin(2*Math.PI*i/n)}
  }
  return (x,y,inverse=false)=>{
    for(let i=0;i<n;i++){
      const j=rev[i];if(j<=i)continue;
      let a=x[i];x[i]=x[j];x[j]=a;a=y[i];y[i]=y[j];y[j]=a;
    }
    for(let step=1;step<n;step*=2){
      const stride=n/(2*step);
      for(let base=0;base<n;base+=step*2)for(let j=0,k=0;j<step;j++,k+=stride){
        const a=base+j,b=a+step,c=cos[k],s=inverse?sin[k]:-sin[k];
        const u=x[b]*c-y[b]*s,v=x[b]*s+y[b]*c;
        x[b]=x[a]-u;y[b]=y[a]-v;x[a]+=u;y[a]+=v;
      }
    }
  };
}
function vcSmooth(input,out,w){
  const last=input.length-1;
  let sum=input[0]*(w+1);
  for(let i=1;i<=w;i++)sum+=input[i];
  const scale=1/(2*w+1);
  for(let i=0;i<=last;i++){
    out[i]=sum*scale;
    sum+=input[Math.min(last,i+w+1)]-input[Math.max(0,i-w)];
  }
}
// Render either in a worker or cooperatively on the main thread. Tiny buffers,
// silence and hard cuts are zero-padded, including the first and last windows.
async function vcSpectral(input,sr,cfg,shiftAt,control){
  const enhanced=cfg.version===2&&cfg.mode==='plain';
  const n=(sr>=70000?2048:sr>=30000?1024:512)*(enhanced?2:1),hop=n/4,h=n/2,len=input[0].length;
  const win=new Float64Array(n),fft=vcTransform(n);
  const adaptive=enhanced?vcVocalFilter(n,sr,cfg,fft):null;
  const windowSum=enhanced?1.5:2;
  for(let j=0;j<n;j++){
    const w=Math.sin(Math.PI*(j+.5)/n);
    win[j]=enhanced?w*w:w;
  }
  const planes=input.map(()=>[new Float64Array(n),new Float64Array(n)]);
  const out=input.map(()=>new Float32Array(len)),bins=()=>new Float64Array(h+1);
  const power=bins(),amp=bins(),tmp=bins(),env=bins(),mask=bins(),shape=bins(),gain=bins();
  const hz=sr/n,width=clamp(Math.round(150/hz),2,24),alpha=1-Math.exp(-hop/(sr*.009));
  for(let k=0;k<=h;k++){
    const f=k*hz;
    // Leave sub-bass and the highest sibilants in place. A gentle shelf is
    // independent of formant position, so either control also works alone.
    mask[k]=clamp((f-65)/155,0,1)*clamp((8700-f)/2800,0,1);
    shape[k]=10**(cfg.air/20*(f*f/(f*f+3300*3300)));
    if(cfg.mode==='phone')shape[k]*=1/Math.sqrt((1+(335/Math.max(1,f))**8)*(1+(f/3450)**10));
  }
  let primed=false,deadline=toneClock()+12;
  for(let at=hop-n,block=0;at<len;at+=hop,block++){
    if(!(block&15)&&toneClock()>deadline){
      await control(Math.max(0,at/len));deadline=toneClock()+12;
    }
    const a=Math.max(0,-at),b=Math.min(n,len-at);
    let total=0;
    power.fill(0);
    for(let ch=0;ch<input.length;ch++){
      const samples=input[ch],[x,y]=planes[ch];
      let peak=0;
      x.fill(0);y.fill(0);
      for(let j=a;j<b;j++){const v=samples[at+j]*win[j];x[j]=v;peak+=v*v}
      if(peak<1e-19)continue;
      total+=peak;
      fft(x,y);
      for(let k=0;k<=h;k++)power[k]+=x[k]*x[k]+y[k]*y[k];
    }
    if(total<1e-19){primed=false;adaptive?.clear();continue}
    const scale=shiftAt(at+h),warp=Math.abs(scale-1)>.0001;
    let modern=null,trim=1;
    if(adaptive)modern=adaptive.curve(power,scale,total);
    else{
      if(warp){
        // Three boxes approximate a Gaussian. Smooth magnitudes, not individual
        // harmonics. The floor follows frame energy instead of the input level.
        for(let k=0;k<=h;k++)amp[k]=Math.sqrt(power[k]+total*1e-7);
        vcSmooth(amp,env,width);vcSmooth(env,tmp,width);vcSmooth(tmp,env,width);
      }
      let before=0,after=0;
      for(let k=0;k<=h;k++){
        let v=1;
        if(warp&&mask[k]){
          const p=Math.min(h-1e-6,k/scale),i=Math.floor(p);
          const desired=env[i]+(p-i)*(env[i+1]-env[i]);
          // Compensate for envelope smoothing without exploding in deep notches.
          const raw=clamp(desired/Math.max(1e-15,env[k]),.14,7);
          const ratio=clamp(raw*(.72+.28*raw),.115,7.9);
          v=1+(ratio-1)*mask[k];
        }
        gain[k]=primed?gain[k]+alpha*(v-gain[k]):v;
        before+=power[k];after+=power[k]*gain[k]*gain[k];
      }
      primed=true;
      // Match short-term power gently before applying the user-selected shelf.
      trim=clamp(Math.sqrt(before/Math.max(1e-18,after)),.56,1.7);
    }
    for(let k=0;k<=h;k++){
      const g=modern?modern[k]:shape[k]*gain[k]*trim;
      for(let ch=0;ch<input.length;ch++){
        const [x,y]=planes[ch];
        x[k]*=g;y[k]*=g;
        if(k>0&&k<h){x[n-k]*=g;y[n-k]*=g}
      }
    }
    for(let ch=0;ch<input.length;ch++){
      const [x,y]=planes[ch],dst=out[ch];
      fft(x,y,true);
      for(let j=a;j<b;j++)dst[at+j]+=x[j]*win[j]/(windowSum*n);
    }
  }
  return out;
}
function vcArrayBuffer(channels,sr){
  return {sampleRate:sr,numberOfChannels:channels.length,length:channels[0].length,getChannelData:i=>channels[i]};
}
async function vcProcess(channels,sr,cfg,control){
  if(!vcEngaged(cfg))return channels;
  if(cfg.version===3)return vcRapProcess(channels,sr,cfg,control);
  const source=vcArrayBuffer(channels,sr),length=source.length,robot=cfg.mode==='robot';
  let input=channels,compensate=()=>1,from=0;
  const ratio=2**(cfg.pitch/12),resonance=2**(cfg.formant/12);
  if(cfg.pitch||robot){
    await control(.01);
    const analysis=await toneAnalyse(source),{pitch,hop}=analysis,target=new Float32Array(pitch.length);
    // Lock the robot carrier to the middle of the singer's range. Limit large
    // jumps at breaths to keep synthesis periods bounded on both sides.
    const values=robot?pitch.filter(x=>x>0).sort():null,anchor=robot?(values[values.length>>1]||155):0;
    const rate=new Float32Array(pitch.length);
    let common=false;
    for(let i=0;i<pitch.length;i++){
      const f=pitch[i];
      const r=robot&&f?clamp(anchor*ratio/f,.5,2):ratio;
      target[i]=f*r;
      // Large pitch intervals in the shared PSOLA engine include resampling.
      // Undo that part of the spectral displacement, only in voiced frames.
      rate[i]=f?r/clamp(r,.84,1.19):1;
      if(f&&Math.abs(rate[i]-1)>.001)common=true;
    }
    if(common)compensate=at=>{
      const p=clamp(at/hop-.5,0,rate.length-1),i=Math.floor(p);
      return rate[i]+(p-i)*(rate[Math.min(i+1,rate.length-1)]-rate[i]);
    };
    await control(.24);
    if(pitch.some(f=>f>0)){
      const pitched=await toneSynthesize(source,analysis,target);
      input=channels.map((_,i)=>pitched.getChannelData(i));
    }
    from=.38;await control(from);
    if(!common&&!cfg.formant&&!cfg.air&&cfg.mode==='plain')from=1;
  }
  const wet=from===1?input:await vcSpectral(input,sr,cfg,at=>resonance/compensate(at),p=>control(from+(.97-from)*p));
  await control(.97);
  const mix=cfg.mix/100,mod=2*Math.PI*42/sr;
  for(let c=0;c<wet.length;c++){
    const original=channels[c],colored=wet[c]===original?wet[c].slice():wet[c];
    wet[c]=colored;
    for(let i=0;i<length;i++){
      let x=colored[i];
      if(robot)x*=.63+.91*Math.sin(mod*i);
      if(cfg.mode==='phone')x=Math.tanh(2.25*x)*.69;
      if(!Number.isFinite(x))x=0;
      if(Math.abs(x)>.88)x=Math.sign(x)*(.88+.115*Math.tanh((Math.abs(x)-.88)/.115));
      colored[i]=original[i]+(x-original[i])*mix;
    }
  }
  await control(1);return wet;
}
// Use a dedicated local worker so long performances do not stall transport
// controls. Only *copies* are transferable. Never detach a recorded channel.
function vcWorkerMain(){
  self.onmessage=async({data:{channels,sr,cfg}})=>{
    try{
      const output=await vcProcess(channels,sr,cfg,p=>self.postMessage({progress:p}));
      self.postMessage({output},output.map(x=>x.buffer));
    }catch(error){self.postMessage({failure:error.message})}
  };
}
function vcWorkerSource(){
  return "'use strict';\nconst clamp=(n,a,b)=>Math.max(a,Math.min(n,b)),toneClock=()=>performance.now(),toneYield=()=>Promise.resolve();\n"+
    'const ac={createBuffer:(count,len,sr)=>vcArrayBuffer(Array.from({length:count},()=>new Float32Array(len)),sr)};\n'+
    [toneDetector,toneAnalyse,toneSynthesize,vcEngaged,vcArrayBuffer,vcTransform,vcSmooth,vcVocalFilter,vcSpectral,vcRapGrid,vcRapPhrase,vcRapProcess,vcProcess,vcWorkerMain]
      .map(f=>f.toString()).join('\n')+'\nvcWorkerMain();';
}
function vcCancelled(){return new DOMException('音色转换已取消','AbortError')}
function vcRunWorker(buffer,cfg,notify,signal){
  return new Promise((resolve,reject)=>{
    let worker,url,done=false;
    function finish(error,output){
      if(done)return;
      done=true;signal?.removeEventListener('abort',abort);worker?.terminate();if(url)URL.revokeObjectURL(url);
      if(error)reject(error);else resolve(output);
    }
    const abort=()=>finish(vcCancelled());
    try{
      if(signal?.aborted)return abort();
      url=URL.createObjectURL(new Blob([vcWorkerSource()],{type:'text/javascript'}));
      worker=new Worker(url);signal?.addEventListener('abort',abort,{once:true});
      worker.onerror=e=>{e.preventDefault();finish(Error(e.message||'无法启动音色处理线程。'))};
      worker.onmessageerror=()=>finish(Error('无法读取音色处理结果。'));
      worker.onmessage=({data})=>{
        if(data.output)finish(null,data.output);
        else if(data.failure)finish(Error(data.failure));
        else notify(data.progress);
      };
      const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i).slice());
      worker.postMessage({channels,sr:buffer.sampleRate,cfg},channels.map(x=>x.buffer));
    }catch(e){finish(e)}
  });
}
async function vcRender(buffer,cfg,notify=()=>{},signal=null){
  if(!vcEngaged(cfg))return buffer;
  if(signal?.aborted)throw vcCancelled();
  let channels;
  if(typeof Worker==='function'&&typeof URL?.createObjectURL==='function'){
    try{channels=await vcRunWorker(buffer,cfg,notify,signal)}
    catch(e){
      if(signal?.aborted||e.name==='AbortError')throw e;
      // Restricted webviews can disallow blob workers. Preserve the exact DSP.
      console.warn('音色转换切换至本机分段处理',e.message);
    }
  }
  if(!channels){
    const data=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
    channels=await vcProcess(data,buffer.sampleRate,cfg,async p=>{
      if(signal?.aborted)throw vcCancelled();
      notify(p);await toneYield();
    });
  }
  if(signal?.aborted)throw vcCancelled();
  const output=ac.createBuffer(channels.length,buffer.length,buffer.sampleRate);
  for(let i=0;i<channels.length;i++)output.copyToChannel(channels[i],i);
  return output;
}
