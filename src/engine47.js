// Only the effect process and the Web Audio rendering thread touch the live
// buffers. Missed deadlines fall back to time-aligned dry samples, never a wait.
let live47=null,liveBuffer47=null,liveModule47=null,liveSeq47=0;
if(nativeDesktop)chrome.webview.addEventListener('sharedbufferreceived',e=>{
  if(e.additionalData?.view==='liveVst')liveBuffer47=e.getBuffer();
});
function register47(){
  class Insert47 extends AudioWorkletProcessor{
    constructor(){
      super();this.generation=0;this.w=0;this.underruns=0;
      this.port.onmessage=({data:d})=>{
        if(d.buffer){
          this.h=new Int32Array(d.buffer,0,64);this.input=new Float32Array(d.buffer,256,65536);
          this.output=new Float32Array(d.buffer,256+262144,65536);this.lag=d.lag;this.wet=d.wet;this.probe=d.probe;
        }
        if(d.stop){this.finished=true;return}
        if(d.reset&&this.h){
          this.w=0;this.underruns=0;this.first=null;this.starved=0;this.failed=false;this.epoch=d.epoch||0;
          Atomics.store(this.h,0,0);
          this.generation=Atomics.add(this.h,3,1)+1;
        }
      };
    }
    fail(reason){
      if(this.failed)return;
      this.failed=true;this.port.postMessage({fault:reason,epoch:this.epoch});
    }
    process(inputs,outputs){
      if(this.finished)return false;
      const h=this.h;if(!h)return true;
      const input=inputs[0],out=outputs[0],l=input[0],r=input[1]||l;
      const ack=Atomics.load(h,4)===this.generation,ready=Atomics.load(h,2)>>>0;
      // A worker may still exist while blocked inside a plug-in. Keep the
      // delayed dry clock running until the outer graph has taken over.
      if(ack&&((this.w-Atomics.load(h,1))>>>0)>30000)this.fail('stall');
      if(ack&&this.w>=0xf0000000){
        this.w=0;Atomics.store(h,0,0);this.generation=Atomics.add(h,3,1)+1;return true;
      }
      let missing=false;
      for(let i=0;i<out[0].length;i++){
        const w=this.w++,j=(w&32767)*2;
        this.input[j]=l?l[i]:0;this.input[j+1]=r?r[i]:0;
        if(this.probe&&this.first==null&&Math.abs(this.input[j])>.01)this.first=w;
        if(w<this.lag)continue;
        const pos=w-this.lag,k=(pos&32767)*2;
        let valid=!this.failed&&ack&&ready>pos&&ready-pos<=32768;
        if(valid&&(!Number.isFinite(this.output[k])||!Number.isFinite(this.output[k+1]))){
          this.fail('invalid');valid=false;
        }
        if(this.probe&&valid&&this.first!=null&&Math.abs(this.output[k])>.01){
          this.port.postMessage({probe:w-this.first});this.probe=false;
        }
        const a=this.input[k],b=this.input[k+1];
        if(valid){
          this.starved=0;
          out[0][i]=a+(this.output[k]-a)*this.wet;
          out[1][i]=b+(this.output[k+1]-b)*this.wet;
        }else{
          missing=true;out[0][i]=a;out[1][i]=b;
          if(++this.starved>=19200)this.fail('stall');
        }
      }
      Atomics.store(h,0,this.w);
      if(missing&&!this.failed&&++this.underruns%50===1)this.port.postMessage({missed:this.underruns,epoch:this.epoch});
      return true;
    }
  }
  registerProcessor('hepai-live47',Insert47);
}
function liveActive47(){
  const s=live47;
  return s&&s.owner===projects.session&&!state.fxBypass&&state.tracks.some(t=>t.id===s.id&&!t.fxBypass)?s:null;
}
function liveRoute47(gain,t){
  const live=liveActive47(),lag=live?live.lag/48000:renderLag47;
  if(!lag)return gain;
  const delay=ac.createDelay(1);delay.delayTime.value=lag;gain.connect(delay);
  if(!live||live.id!==t.id)return delay;
  // This parallel path is independent of the worklet. It already carries
  // time-aligned samples if the entire processor fails mid-recording.
  const backup=ac.createGain(),sum=ac.createGain();backup.gain.value=0;
  delay.connect(backup);backup.connect(sum);
  gain.connect(live.node);live.node.connect(sum);live.backup=backup;
  return sum;
}
function liveReset47(){
  if(!live47)return;
  live47.backup=null;live47.missed=0;
  live47.node.disconnect();live47.node.port.postMessage({reset:true,epoch:++live47.epoch});
}
function failLive47(item,reason){
  if(live47!==item)return;
  // seek() deliberately ignores recording. Switch the existing graph in
  // place, retaining the original compensation until the next schedule().
  if(item.backup)item.backup.gain.value=1;
  liveStop47(false);
  const text='实时插件'+reason+'，已切回本机效果。'+(state.recording?'录音继续。':'');
  if(room.active)roomError(text);else deviceError(text);
}
function liveStop47(restart=true){
  ++liveSeq47;
  const s=live47;live47=null;
  if(s){
    clearInterval(s.timer);
    if(state.recording&&s.backup)s.backup.gain.value=1;
    try{s.node.port.postMessage({stop:true})}catch{}
    s.node.disconnect();
    if(nativeDesktop)vstCall42('liveStop').catch(()=>{});
    if(restart&&state.playing)seek(current());
  }
  if($('vstLiveOff'))$('vstLiveOff').hidden=true;
  if($('vstResume47'))$('vstResume47').hidden=true;
}
async function liveStart47(s,name,wet){
  if(!nativeDesktop||s.plugin.instrument||state.recording||s.track.locked||state.busy||s.track.fxBypass||state.fxBypass)
    throw Error('请停止录音，选择未锁定且已开启效果的音轨和 VST3 效果器。');
  if(!Number.isFinite(wet)||wet<0||wet>1)throw Error('请检查干湿比。');
  pause();liveStop47(false);
  const seq=liveSeq47;
  try{
    liveModule47??=ac.audioWorklet.addModule('data:text/javascript;charset=utf-8,'+encodeURIComponent('('+register47.toString()+')()'));
    try{await liveModule47}catch(error){liveModule47=null;throw error}
    if(s!==vstSession42||s.cancel||seq!==liveSeq47)return;
    liveBuffer47=null;
    const latency=await vstCall42('liveStart',{name,params:s.params});
    for(let i=0;i<100&&!liveBuffer47;i++)await audioDelay(10);
    if(seq!==liveSeq47||s.cancel||s!==vstSession42||!liveBuffer47)throw Error('已取消实时插入。');
    const node=new AudioWorkletNode(ac,'hepai-live47',{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:'explicit',outputChannelCount:[2]});
    const lag=3072+Math.ceil(latency/128)*128;
    const b=liveBuffer47;liveBuffer47=null;
    node.port.postMessage({buffer:b,wet,lag,reset:true,probe:!!window.__probeVst},[b]);
    const item=live47={id:s.track.id,name:s.plugin.name,node,lag,latency,owner:projects.session,missed:0,epoch:0,
      type:name,plugin:s.plugin,params:{...s.params},wet,tail:$('p42Tail').valueAsNumber};
    node.port.onmessage=({data})=>{
      if(item!==live47||data.epoch!=null&&data.epoch!==item.epoch)return;
      if(data.fault)failLive47(item,data.fault==='invalid'?'返回了无效采样':'连续 400 毫秒未响应');
      else if(data.probe!=null)item.probeSamples=data.probe;
      else item.missed=data.missed;
    };
    node.onprocessorerror=()=>failLive47(item,'已中断');
    item.timer=setInterval(async()=>{
      if(live47!==item||item.checking)return;
      item.checking=true;
      try{if(!await vstCall42('liveHealth'))throw Error()}
      catch{failLive47(item,'已退出')}
      finally{item.checking=false}
    },1200);
    $('vstLiveOff').hidden=false;$('vstResume47').hidden=false;
    $('vstPrintChain47').checked=true;
    $('p42VstStatus').textContent=item.name+' 已插入 · 同步补偿 '+(lag/48).toFixed(1)+' ms · 可播放工程，改参数后请重新插入。';
    return item;
  }catch(e){if(seq===liveSeq47)await vstCall42('liveStop').catch(()=>{});throw e}
}
function bindLive47(s,job,pick){
  const off=$('vstLiveOff');off.hidden=!live47;
  off.onclick=()=>{liveStop47();$('p42VstStatus').textContent='实时插件已卸载'};
  $('vstLiveGo').onclick=()=>job(()=>liveStart47(s,pick.value,$('p42Wet').valueAsNumber/100));
  $('vstLivePlay').onclick=()=>{if(state.recording)return;toggle();$('vstLivePlay').textContent=state.playing||playPending?'暂停工程':'播放工程'};
}

// Disk-backed playback of pre-rendered stereo strips.
// The file cache is disposable. The raw project and export graph never depend
// on these pages. Limit retained PCM independently of the active audio nodes.
const disk47=new Map(),page47=48000*3,streamLimit47=48*1024*1024;
const pageLru47=new Set(),streamQueue47=new Set();
let warm47=null,primeTimer47=0,streamBytes47=0,streamReads47=0;
function makeStreamStats47(){
  return {peakReads:0,evictions:0,cold:0,slow:0,errors:0,hits:0};
}
let streamCounters47=makeStreamStats47();
function streamStats47(){
  return {...streamCounters47,bytes:streamBytes47,reading:streamReads47,waiting:streamQueue47.size};
}
function diskItem47(t){
  const entry=disk47.get(t);
  if(entry&&entry.key===freezeKey(t)){
    // The backing track needs its live sidechain whenever vocals are ducking.
    if(t.role==='伴奏'&&vfLiveKey())return null;
    return entry;
  }
  if(entry)diskRemove47(t);return null;
}
function dropStreamPage47(job){
  if(!job||job.retired)return;
  job.retired=true;
  if(pageLru47.delete(job))streamBytes47-=job.bytes;
  streamQueue47.delete(job);
  if(job.e.pages.get(job.n)===job)job.e.pages.delete(job.n);
  job.resolve(null);
}
function discardPages47(e){
  e.released=true;
  for(const job of e.pages.values())dropStreamPage47(job);
}
async function diskRemove47(t){
  const entry=disk47.get(t);disk47.delete(t);
  if(entry){discardPages47(entry);try{await entry.root.removeEntry(entry.name)}catch{}}
}
function clearEngine47(){
  liveStop47(false);if(warm47)warm47.cancel=true;lastWarm47='';
  clearTimeout(primeTimer47);streamCounters47=makeStreamStats47();
  for(const t of disk47.keys())diskRemove47(t);
}
async function readStreamPage47(job){
  const {e,n,samples}=job;
  try{
    const first=n*page47*8,raw=await e.file.slice(first,first+job.bytes).arrayBuffer();
    // In-flight file reads cannot be revoked. Ignore stale completions before
    // allocating an AudioBuffer or touching the current session.
    if(job.retired)return;
    if(raw.byteLength!==job.bytes)throw Error('预渲染缓存不完整。');
    const b=ac.createBuffer(2,samples,48000);
    b.copyToChannel(new Float32Array(raw,0,samples),0);
    b.copyToChannel(new Float32Array(raw,samples*4,samples),1);
    job.buffer=b;pageLru47.add(job);streamBytes47+=job.bytes;
    while(streamBytes47>streamLimit47){
      dropStreamPage47(pageLru47.values().next().value);streamCounters47.evictions++;
    }
    job.resolve(b);
  }catch(error){
    if(!job.retired){job.reject(error);dropStreamPage47(job)}
  }finally{streamReads47--;pumpStreamPages47()}
}
function pumpStreamPages47(){
  while(streamReads47<6&&streamQueue47.size){
    const job=streamQueue47.values().next().value;streamQueue47.delete(job);
    streamReads47++;streamCounters47.peakReads=Math.max(streamCounters47.peakReads,streamReads47);
    readStreamPage47(job);
  }
}
function diskPage47(e,n){
  const samples=Math.min(page47,e.length-n*page47);
  if(e.released||!Number.isSafeInteger(n)||n<0||samples<=0)return Promise.resolve(null);
  const cached=e.pages.get(n);
  if(cached){
    if(cached.buffer){pageLru47.delete(cached);pageLru47.add(cached);streamCounters47.hits++}
    return cached.promise;
  }
  // Seek to a neighbour in either direction without dropping the page that
  // will play immediately after the seek. Pending reads share one promise.
  for(const [index,job] of e.pages)if(Math.abs(index-n)>1)dropStreamPage47(job);
  if(e.pages.size>=2)dropStreamPage47(e.pages.get(n-1)||e.pages.values().next().value);
  const job={e,n,samples,bytes:samples*8};
  job.promise=new Promise((resolve,reject)=>{job.resolve=resolve;job.reject=reject});
  e.pages.set(n,job);streamQueue47.add(job);pumpStreamPages47();
  return job.promise;
}
function badStream47(t,e){
  if(disk47.get(t)!==e)return;
  streamCounters47.errors++;diskRemove47(t);
  toast('缓存读取失败，本次按原轨实时处理。');
}
function primeDisk47(position){
  if(!disk47.size||state.rate!==1)return;
  for(const [t,e] of disk47){
    if(e.released||position-t.offset>=e.duration)continue;
    const local=Math.max(0,position-t.offset),n=Math.floor(local/3);
    diskPage47(e,n).catch(()=>badStream47(t,e));
    if((n+1)*3-local<.4)diskPage47(e,n+1).catch(()=>badStream47(t,e));
  }
}
function primePaused47(){
  if(!disk47.size)return;
  clearTimeout(primeTimer47);
  primeTimer47=setTimeout(()=>{
    if(!state.playing&&!state.recording&&!playPending)primeDisk47(state.time);
  },40);
}
function diskSource47(t,e){
  const root=ac.createGain(),strip=ac.createGain(),active=new Set();
  strip.connect(root);
  let stopped=false,switched=false,timer,deadline;
  function haltReads(){clearTimeout(timer);clearTimeout(deadline)}
  const s={
    _frozen:true,_disk:true,playbackRate:{value:1},connect:dest=>root.connect(dest),disconnect:()=>root.disconnect(),
    stop(when){stopped=true;haltReads();for(const x of active)try{x.stop(when)}catch{}},
    start(when,offset){
      const first=Math.floor(offset*48000/page47);
      // A disk miss must not restart the timeline, plug-ins, or the recording
      // clock. Feed the same downstream fader from the editable source.
      const fallback=reason=>{
        if(stopped||switched)return;
        const now=ac.currentTime,at=now<when?when:now+(active.size ? .006 : 0),local=offset+(at-when);
        const buffer=bufferForTrack(t);
        // A cached reverb tail may extend beyond the editable source. Keep
        // the read alive in that case, even when its deadline has passed.
        if(local>=buffer.duration)return false;
        switched=true;haltReads();
        if(reason==='cold')streamCounters47.cold++;
        if(reason==='slow')streamCounters47.slow++;
        const source=ac.createBufferSource(),input=ac.createGain();
        source.buffer=buffer;input.connect(root);
        s._rackGraph=voiceChain(ac,source,input,t,at,t.offset+local,1);
        s._vfDuck=source._vfDuck;s._disk=false;s._frozen=false;
        if(now<when||!active.size)strip.gain.value=0;
        else{
          strip.gain.setValueAtTime(1,at);strip.gain.linearRampToValueAtTime(0,at+.012);
          input.gain.setValueAtTime(0,at);input.gain.linearRampToValueAtTime(1,at+.012);
        }
        active.add(source);source.onended=()=>{active.delete(source);source.disconnect()};
        source.start(at,local);return true;
      };
      const queue=n=>{
        if(stopped||switched||n*page47>=e.length)return;
        const at=when+n*page47/48000-offset,start=Math.max(when,at);
        const remaining=start-ac.currentTime;
        if(remaining>3.001){
          timer=setTimeout(()=>queue(n),(remaining-3)*1000);return;
        }
        const submit=b=>{
          if(stopped||switched)return;
          clearTimeout(deadline);
          if(!b)return fallback('slow');
          if(ac.currentTime>start&&fallback('slow'))return;
          const begin=Math.max(start,ac.currentTime);
          if(begin-at<b.duration){
            const node=ac.createBufferSource();node.buffer=b;node.connect(strip);active.add(node);
            node.onended=()=>{active.delete(node);node.disconnect()};
            node.start(begin,Math.max(0,begin-at));
          }
          queue(n+1);
        };
        const job=diskPage47(e,n),ready=e.pages.get(n)?.buffer;
        if(ready){submit(ready);return}
        // Future pages are fetched a full page ahead. Retain a short margin
        // for the live graph if the disk or the browser cannot meet its deadline.
        job.then(submit,()=>{
          if(stopped)return;
          badStream47(t,e);fallback('error');
        });
        if(remaining<=.08)fallback('cold');
        else deadline=setTimeout(()=>fallback('slow'),(remaining-.08)*1000);
      };
      queue(first);
    }
  };
  return s;
}
async function diskRender47(t,check){
  if(!navigator.storage?.getDirectory||location.protocol==='file:')throw Error('磁盘预渲染需要桌面版或安全站点。当前可使用声部混音里的冻结本轨。');
  const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('hepai-preview',{create:true});
  if(!swept47){swept47=true;discardOld47(root).catch(()=>{})}
  const name=crypto.randomUUID()+'.pcm',handle=await root.getFileHandle(name,{create:true});
  let writer,graph,item;
  try{
    const key=freezeKey(t);
    await prepareTrackAudio(t);check();
    const length=Math.ceil(Math.min(trackDuration(t)+6,state.duration-t.offset)*48000);
    if(length<=0)throw Error('该轨超出工程。');
    if(length>48000*600)throw Error('单轨缓存最长 10 分钟。');
    const ctx=new OfflineAudioContext(2,length,48000),src=ctx.createBufferSource();
    src.buffer=bufferForTrack(t);graph=voiceChain(ctx,src,ctx.destination,t,0,t.offset,1,[]);src.start();
    const buffer=await ctx.startRendering();check();
    writer=await handle.createWritable();
    for(let i=0;i<length;i+=page47){
      check();
      for(let c=0;c<2;c++)await writer.write(buffer.getChannelData(c).subarray(i,i+page47));
    }
    await writer.close();writer=null;check();
    item={key,name,root,file:await handle.getFile(),length,duration:length/48000,pages:new Map()};
    const local=Math.max(0,current()-t.offset),page=Math.min(Math.floor((length-1)/page47),Math.floor(local/3));
    await diskPage47(item,page);
    if((page+1)*3-local<.4)await diskPage47(item,page+1);
    check();if(key!==freezeKey(t))throw Error('音轨发生改变，未采用旧缓存。');
    diskRemove47(t);disk47.set(t,item);
  }catch(e){
    if(item)discardPages47(item);
    try{await writer?.abort()}catch{}try{await root.removeEntry(name)}catch{}throw e;
  }finally{graph?.dispose?.()}
}
async function warmTracks47(tracks,status){
  if(warm47)throw Error('已有预渲染任务。');
  if(state.playing||state.recording||state.busy||freezeJob)throw Error('请停止播放或录音后准备缓存。');
  const todo=tracks.filter(t=>!t.guide&&trackFrames(t)&&!cachedFreeze(t)&&!diskItem47(t)&&!(t.role==='伴奏'&&vfLiveKey()));
  if(!todo.length)throw Error('没有需要预渲染的音轨。');
  const s=warm47={owner:projects.session,rev:projects.session.rev,cancel:false};
  const check=()=>{if(s.cancel||s.owner!==projects.session||s.rev!==projects.session.rev||state.recording||state.playing)throw Error('已暂停后台预渲染，完成的缓存仍保留。')};
  const total=todo.length;
  let done=0;lastWarm47='';
  const run=async()=>{while(todo.length){
    check();const t=todo.shift();await diskRender47(t,check);
    lastWarm47='已准备 '+(++done)+' / '+total+' 轨';status(lastWarm47);
  }};
  try{
    // Each OfflineAudioContext runs on a render thread. Avoid preparing two
    // very long intermediates at once, even on a high core count machine.
    const count=navigator.hardwareConcurrency>=4&&todo.length>1&&todo.every(t=>trackDuration(t)<100)?2:1;
    const result=await Promise.allSettled(Array.from({length:count},()=>run().catch(e=>{s.cancel=true;throw e})));
    const error=result.find(r=>r.status==='rejected');if(error)throw error.reason;
  }catch(e){if(s.owner===projects.session)lastWarm47=e.message;throw e}finally{warm47=null}
}
addEventListener('pagehide',clearEngine47);

let swept47=false,autoWarm47=studioPreference('autoWarm47',false)===true,idleMark47=0,idleTimer47,lastWarm47='';
async function discardOld47(root){
  // Keep files in simultaneous windows intact. Stale remnants from a crash
  // are removed only inside the app's own cache namespace.
  for await(const [name,entry] of root.entries()){
    if(entry.kind!=='file'||!(/^[0-9a-f-]{36}\.pcm$/i.test(name)))continue;
    try{if(Date.now()-(await entry.getFile()).lastModified>86400000)await root.removeEntry(name)}catch{}
  }
}
function startIdle47(){
  clearInterval(idleTimer47);
  if(!autoWarm47||location.protocol==='file:')return;
  let lastOwner=null,lastRev=null;
  idleTimer47=setInterval(()=>{
    if(!autoWarm47||warm47||freezeJob||state.busy||state.recording||state.playing||playPending||room.pendingMic||
       room.editDrag||editHistory.pending||projects.loading||!projects.session||document.hidden||$('panel').open){
      idleMark47=0;return;
    }
    if(!idleMark47||lastOwner!==projects.session||lastRev!==projects.session.rev){
      lastOwner=projects.session;lastRev=lastOwner.rev;idleMark47=performance.now();return;
    }
    if(performance.now()-idleMark47<8500)return;
    idleMark47=Infinity;
    const todo=state.tracks.filter(t=>vfIsTake(t)&&!t.mute&&!diskItem47(t)&&!cachedFreeze(t)&&trackDuration(t)<=600);
    if(todo.length)warmTracks47(todo,()=>{}).catch(()=>{});
  },2200);
}
startIdle47();
function showLiveExport47(){
  pause();
  const id=live47.id;
  modal('实时效果尚未写入','<div class="stack"><p>当前实时插件 '+esc(live47.name)+' 只用于回放。若要在作品中保留效果，请先在插件页离线渲染并写入新轨。</p><div class="foot"><button class="secondary" id="skipLive47">不含实时插件，继续导出</button><button class="primary" id="printLive47">返回插件页</button></div></div>');
  $('skipLive47').onclick=()=>exportPanel(true);
  $('printLive47').onclick=()=>openProducer42('vst',id);
}

async function vstChainInput47(t,tail,check){
  // Print the same pre-fader signal as the insert hears. The ordinary dry
  // print remains available for compatibility with older projects.
  const source=await prepareTrackAudio(t);check();
  const n=Math.ceil(Math.min(600,source.duration+Math.min(6,tail))*48000);
  const ctx=new OfflineAudioContext(2,n,48000),src=ctx.createBufferSource();
  src.buffer=source;
  const graph=voiceChain(ctx,src,ctx.destination,t,0,t.offset,1);
  try{src.start();const audio=await ctx.startRendering();check();return audio}
  finally{graph?.dispose?.()}
}
