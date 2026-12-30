const ac=new AudioContext(nativeDesktop?{sampleRate:48000,sinkId:{type:'none'},latencyHint:'interactive'}:{sampleRate:48000});
const bus=ac.createGain(),masterSafety=ac.createDynamicsCompressor(),masterMeter=ac.createAnalyser(),masterSplit=ac.createChannelSplitter(2),masterLeft=ac.createAnalyser(),masterRight=ac.createAnalyser(),monitorStereo=ac.createGain(),monitorMono=ac.createGain(),monoBus=ac.createGain(),monoMerger=ac.createChannelMerger(2),out=ac.createGain(),webGate=nativeDesktop?null:ac.createGain();
// The monitor bus needs a last-resort ceiling. This is deliberately placed
// after every track and before the device route, so it protects headphones
// without changing the dry recording or offline bounce path.
masterSafety.threshold.value=-1.5;
masterSafety.knee.value=0;
masterSafety.ratio.value=20;
masterSafety.attack.value=.001;
masterSafety.release.value=.065;
masterMeter.fftSize=2048;masterMeter.smoothingTimeConstant=.72;masterMeter.minDecibels=-90;masterMeter.maxDecibels=0;
masterLeft.fftSize=32768;masterRight.fftSize=32768;masterLeft.smoothingTimeConstant=.72;masterRight.smoothingTimeConstant=.72;
monitorStereo.gain.value=1;monitorMono.gain.value=0;
monoBus.channelCount=1;monoBus.channelCountMode='explicit';monoBus.channelInterpretation='speakers';
bus.connect(masterSafety);masterSafety.connect(masterMeter);masterMeter.connect(monitorStereo);monitorStereo.connect(out);masterMeter.connect(monoBus);monoBus.connect(monoMerger,0,0);monoBus.connect(monoMerger,0,1);monoMerger.connect(monitorMono);monitorMono.connect(out);masterSafety.connect(masterSplit);masterSplit.connect(masterLeft,0);masterSplit.connect(masterRight,1);
// A route failure mutes only the physical monitor, never the recorder,
// master fader, bounce or the AudioContext clock that timestamps dry audio.
if(!nativeDesktop){out.connect(webGate);webGate.connect(ac.destination)}
let playbackRequest=0,playPending=false,masterMeterHold=-96,masterReadAt=-Infinity;
let transportFrame=0,transportGuard=0,lastFrameAt=-Infinity,lastDetailAt=-Infinity;
let motionTime=0,motionStamp=null;
const smallTransport=matchMedia('(max-width:850px)');
let monitorMonoMode=false;
try{monitorMonoMode=localStorage.getItem('rapsync.monitorMono')==='1'}catch{}
const masterLeftSamples=new Float32Array(masterLeft.fftSize),masterRightSamples=new Float32Array(masterRight.fftSize);
function paintMasterMeter(now=performance.now()){
  const meter=$('masterMeter');
  if(!meter||state.playing&&(room.active||smallTransport.matches||now-masterReadAt<48))return;
  if(!state.playing){
    if(masterReadAt===-Infinity)return;
    masterReadAt=-Infinity;masterMeterHold=-96;
    $('masterMeterFill').style.setProperty('--meter','0%');
    $('masterMeterText').textContent='−∞';$('masterMeterAvg').textContent='响度 −∞ · 相位 —';
    meter.classList.remove('hot','phaseWarning');return;
  }
  const elapsed=Math.min(200,now-masterReadAt);masterReadAt=now;
  masterLeft.getFloatTimeDomainData(masterLeftSamples);masterRight.getFloatTimeDomainData(masterRightSamples);
  const {peakDb,loudness,side,correlation:corr}=listeningMeter.momentary(masterLeftSamples,masterRightSamples);
  masterMeterHold=Math.max(peakDb,masterMeterHold-.024*elapsed);
  const live=masterMeterHold,phase=side?'仅'+side+'声道':corr==null?'相位 —':'相位 '+(corr>=0?'+':'')+corr.toFixed(2);
  $('masterMeterFill').style.setProperty('--meter',clamp((live+54)/54,0,1)*100+'%');
  $('masterMeterText').textContent=live<=-60?'−∞':live.toFixed(1);
  $('masterMeterAvg').textContent=(loudness>-70?'响度 '+loudness.toFixed(1):'响度 −∞')+' · '+phase;
  meter.classList.toggle('hot',live>-.2);
  meter.classList.toggle('phaseWarning',!!side||corr!=null&&corr<.2);
}
function setMonitorMono(on){
  monitorMonoMode=!!on;
  const now=ac.currentTime;
  monitorStereo.gain.setTargetAtTime(monitorMonoMode?0:1,now,.012);
  monitorMono.gain.setTargetAtTime(monitorMonoMode?1:0,now,.012);
  for(const button of [$('masterMonoBtn'),$('roomMonoBtn')]){
    if(!button)continue;
    button.classList.toggle('on',monitorMonoMode);button.setAttribute('aria-pressed',String(monitorMonoMode));
    button.title=monitorMonoMode?'关闭单声道兼容试听':'单声道兼容试听';button.setAttribute('aria-label',button.title);
  }
  try{localStorage.setItem('rapsync.monitorMono',monitorMonoMode?'1':'0')}catch{}
}
setMonitorMono(monitorMonoMode);
async function ensureMonitorOutput(){
  if(nativeDesktop)return windowsSound.start();
  if(room.outputPromise)await room.outputPromise;
  if(webRoute.blocked||pendingProjectOutput())await checkBrowserOutput(true);
  if(ac.state!=='running')await ac.resume();
}
let anchor=0,startPoint=0,sources=[],lastBeat=-1,trackId=0;
let waveData=[],waveWidth=0,waveHeight=0,waveDpr=0,lastPixel=-1;
const playerWaveCache=new WeakMap();
function track(name,role,buffer,volume=1,mute=false,offset=0){
  return {id:++trackId,name,role,buffer,volume,mute,offset,pan:0,singer:'',autoTone:autoToneDefaults(),solo:false,gain:null,voiceFit:null,voiceColor:null,fxBypass:false,pluginChain:null,rack:null,latencyMs:0,macro:null};
}
// Song projects have a fixed backing track. In a free timeline, ordering
// must not change which source drives key detection or a monitor check.
function referenceTrack(exclude=[],backingOnly=false){
  const usable=t=>!!t&&trackFrames(t)>0&&!exclude.includes(t);
  if(!state.freeTimeline&&usable(state.tracks[0]))return state.tracks[0];
  const lanes=state.tracks.filter(usable);
  const bed=lanes.find(t=>t.role==='伴奏')||lanes.find(t=>t.master)||
    lanes.find(t=>t.regions?.some(c=>c.label&&inferStemRole(c.label)==='伴奏'));
  if(bed||backingOnly)return bed||null;
  return lanes.find(t=>!t.guide&&!t.mute)||lanes[0]||null;
}
function activeSolo(){
  const skip=state.recording?.replace;
  return state.tracks.some(x=>x.solo&&trackFrames(x)&&!skip?.includes(x));
}
function audibleWithSolo(t,solo){
  return !t.mute&&!state.recording?.replace?.includes(t)&&(!solo||t.solo);
}
// Keep the public predicates unary: Array.map/filter supply an index.
function audible(t){return audibleWithSolo(t,activeSolo())}
function mixValue(t){return audible(t)?t.volume:0}
function batchGain(t,solo){return audibleWithSolo(t,solo)?t.volume:0}
function monitorGain62(t,solo){
  if(typeof mix40Session!=='undefined'&&mix40Session?.focus64&&!autoGroup64(t))return 0;
  return batchGain(t,solo)*(typeof cueFactor62==='function'?cueFactor62(t):1);
}
function updateGains(){
  if($('vfUpgrade'))vfUpgradeRefresh();
  const solo=activeSolo(),now=ac.currentTime;
  for(const t of state.tracks)if(t.gain){
    t.gain.gain.setTargetAtTime(monitorGain62(t,solo),now,.009);
    if(t.gain._pre64)t.gain._pre64.gain.setTargetAtTime(preLevel64(t,solo),now,.009);
  }
  out.gain.setTargetAtTime(state.muted?0:state.level,ac.currentTime,.009);
  vfRefreshDucking();
  if(nativeDesktop)windowsSound.monitor();
}
let renderLag47=0;
function stopSources(){
  if(typeof liveReset47==='function')liveReset47();
  if(typeof mix40ResetLive==='function')mix40ResetLive();
  for(const s of sources){try{s.stop();s._rackGraph?.dispose();s.disconnect()}catch{}}
  sources=[];
  for(const t of state.tracks){t.gain?.disconnect();t.gain=null;t._source=null}
}
function current(){
  return state.playing?Math.max(0,startPoint+Math.max(0,ac.currentTime-anchor-renderLag47)*state.rate):state.time;
}
// Clock segments are anchored to beats measured on the source timeline.
// Preserve a reversible mapping through the short pickup before a change.
function safeTempoMap(rows,duration,bpm,offset=0){
  if(!Array.isArray(rows)||rows.length<2||rows.length>64)return null;
  const clean=[];
  for(const r of rows){
    const last=clean.at(-1);
    if(!r||!Number.isFinite(r.start)||r.start<0||r.start>=duration||!Number.isFinite(r.anchor)||
       !Number.isFinite(r.bpm)||r.bpm<30||r.bpm>300||!Number.isSafeInteger(r.beat)||
       !/^[A-G][♯♭#b]?$/.test(r.key)||!['minor','major'].includes(r.scale))return null;
    if(!last){if(r.start!==0||r.beat!==0||r.bpm!==bpm||r.anchor!==offset)return null}
    else if(r.start!==r.anchor||r.start<=last.start||r.beat<=last.beat||Math.abs((r.start-last.anchor)*last.bpm/60+last.beat-r.beat)>.25)return null;
    clean.push({start:r.start,anchor:r.anchor,bpm:r.bpm,beat:r.beat,key:r.key,scale:r.scale,confidence:clamp(Number(r.confidence)||0,0,1)});
  }
  return clean;
}
function clockAt(time=state.time){return state.tempoMap?.findLast(s=>s.start<=time)||state.tempoMap?.[0]||null}
function bpmAt(time=state.time){return clockAt(time)?.bpm||state.bpm}
function beatIndex(time){
  const rows=state.tempoMap;
  if(!rows)return (time-(state.beatOffset||0))*state.bpm/60;
  const i=Math.max(0,rows.findLastIndex(s=>s.start<=time)),s=rows[i],next=rows[i+1];
  const n=s.beat+(time-s.anchor)*s.bpm/60;
  if(!next||n<=next.beat-1)return n;
  const prev=s.anchor+(next.beat-1-s.beat)*60/s.bpm;
  return next.beat-1+(time-prev)/(next.start-prev);
}
function beatTime(n){
  const rows=state.tempoMap;
  if(!rows)return (state.beatOffset||0)+n*60/state.bpm;
  const i=Math.max(0,rows.findLastIndex(s=>s.beat<=n)),s=rows[i],next=rows[i+1];
  if(!next||n<=next.beat-1)return s.anchor+(n-s.beat)*60/s.bpm;
  const prev=s.anchor+(next.beat-1-s.beat)*60/s.bpm;
  return prev+(n-next.beat+1)*(next.start-prev);
}
let lastClockPaint=null,lastKeyPaint65=null;
function paintSongClock(){
  const seg=clockAt();
  const key=songKeyMap65()?.findLast(r=>r.start<=state.time);
  if(key!==lastKeyPaint65){lastKeyPaint65=key;paintSongKey()}
  if(lastClockPaint===seg)return;
  lastClockPaint=seg;
  const label=bpmAt()+' BPM';
  $('tempo').textContent=label;$('roomBpm').textContent=label;
  paintMetro();
}
function connectTrack(ctx,source,output,t,when=0,start=null,rate=1){
  if(t.automation&&start!=null)return auConnectStrip(ctx,source,output,t,when,start,rate);
  if(!t.pan){source.connect(output);return}
  const p=ctx.createStereoPanner();p.pan.value=clamp(t.pan/100,-1,1);
  source.connect(p);p.connect(output);
  if(ctx===ac)source._stripPan=p;
}
// Canonical strip order for live, mixdown and bus prints. Cached sources
// already include the instrument/rack, never the send taps or automation.
function wireTrack70(ctx,t,src,gain,{when,songAt,rate=1,cfg,solo=false,fade=0,at=when,side=null,cached=false,insert=false,lag=0,output}){
  const strip=faderInput64(ctx,gain,t,cfg,solo,at,fade);
  const input=insert?ctx.createGain():strip;
  let graph=null;
  if(cached){src.connect(input);src._frozen=true}
  else graph=voiceChain(ctx,src,input,t,when,songAt,rate,side,cfg);
  if(insert)liveRoute47(input,t).connect(strip);
  connectTrack(ctx,gain,output(gain._pre64),t,when+lag,songAt,rate);
  return graph;
}
function planTracks70(tracks,cfg){
  const solo=tracks.some(t=>trackFrames(t)&&t.solo);
  const audible=t=>!!trackFrames(t)&&!t.mute&&(!solo||t.solo)&&(t.volume>0||hasPre64(t,cfg));
  const routed=tracks.filter(audible);
  return {solo,audible,routed,side:routed.filter(t=>t.volume>0)};
}
async function prepareBatch70(list){
  let next=0,failed=false;
  async function pump(){
    while(!failed&&next<list.length){
      try{await prepareTrackAudio(list[next++])}catch(e){failed=true;throw e}
    }
  }
  await Promise.all(Array.from({length:Math.min(3,list.length)},pump));
}
function engineState70(){
  const io=windowsSound?.counters(),instruments=state.tracks.filter(t=>t.score68);
  return {host:nativeDesktop?'Windows':'Web',sampleRate:ac.sampleRate,exportRate:48000,
    context:ac.state,playing:!!state.playing,recording:!!state.recording,tracks:state.tracks.length,
    instruments:instruments.length,notes:instruments.reduce((a,t)=>a+t.score68.notes.length,0),
    sources:sources.length,outputQueueMs:timingQueue61()??null,
    underruns:io?.output?io.xruns:null,inputDroppedFrames:io?.input?io.drops:null,
    realtimeInsert:!!liveActive47(),insertDelaySamples:Math.round(renderLag47*48000)};
}
function startTrackSource(t,at,position,fade=0,solo=activeSolo()){
  const local=position-t.offset;
  const frozen=state.rate===1&&typeof cachedFreeze==='function'&&!t._macroPreview?cachedFreeze(t):null;
  const stream=!frozen&&state.rate===1&&!t._macroPreview&&typeof diskItem47==='function'?diskItem47(t):null;
  if(!trackFrames(t)||local>=(frozen?.duration??stream?.duration??trackDuration(t)))return;
  const s=stream?diskSource47(t,stream):ac.createBufferSource(),gain=ac.createGain(),when=at+Math.max(0,-local)/state.rate;
  if(!stream)s.buffer=frozen||bufferForTrack(t);s.playbackRate.value=state.rate;
  if(fade){gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(monitorGain62(t,solo),at+fade)}
  else gain.gain.value=monitorGain62(t,solo);
  const live=typeof liveActive47==='function'?liveActive47():null;
  s._rackGraph=wireTrack70(ac,t,s,gain,{when,songAt:Math.max(t.offset,position),at,fade,solo,
    rate:state.rate,cfg:mix40SideConfig(ac),cached:!!(frozen||stream),insert:!!live||renderLag47>0,
    lag:renderLag47,output:pre=>mix40Destination(ac,bus,t,pre)});
  t.gain=gain;t._source=s;s.start(when,Math.max(0,local));sources.push(s);
}
function schedule(at=0){
  stopSources();
  renderLag47=typeof liveActive47==='function'?(liveActive47()?.lag||0)/48000:0;
  resetMotion();vpPrimeTracks();
  const solo=activeSolo();
  anchor=Math.max(ac.currentTime+.018,at);startPoint=state.time;lastBeat=Math.ceil(beatIndex(startPoint)-.005)-1;
  if(room.retro62)anchorRetro62(room.retro62);
  for(const t of state.tracks){
    // An edit can land between a transport seek and the offline color pass.
    // Never substitute the dry take for a still-pending conversion.
    if(needsTrackAudio(t)){autoToneChanged(t);continue}
    startTrackSource(t,anchor,startPoint,0,solo);
  }
}
// Route only the edited track through its new graph. Crossfade over the same
// song samples without restarting any other source or changing the punch clock.
function refreshTrackSound(t){
  if(!state.playing||!state.tracks.includes(t))return;
  if(needsTrackAudio(t)){autoToneChanged(t);return}
  if(typeof live47!=='undefined'&&live47&&(live47.id===t.id||renderLag47!==((liveActive47()?.lag||0)/48000))){seek(current());return}
  const old=t._source,gain=t.gain,at=Math.max(anchor,ac.currentTime+.012),fade=.012;
  t._source=null;t.gain=null;
  startTrackSource(t,at,startPoint+(at-anchor)*state.rate,fade);
  if(voiceEligible(t))vfRefreshDucking();
  if(!old||!gain)return;
  gain.gain.cancelScheduledValues(at);gain.gain.setValueAtTime(gain.gain.value,at);
  gain.gain.linearRampToValueAtTime(0,at+fade);
  const pre=gain._pre64?.gain;
  if(pre){pre.cancelScheduledValues(at);pre.setValueAtTime(pre.value,at);pre.linearRampToValueAtTime(0,at+fade)}
  try{old.stop(at+fade+.002)}catch{}
  setTimeout(()=>{old._rackGraph?.dispose();old.disconnect();gain._pre64?.disconnect();gain.disconnect();const i=sources.indexOf(old);if(i!==-1)sources.splice(i,1)},Math.max(50,1000*(at+fade-ac.currentTime)+25));
}
function paintPlay(){
  if($('mix40Play'))mix40PaintPlay();
  document.body.classList.toggle('playing',state.playing);
  watchTransport();
  wakeMixMeters?.();
  if($('macroPreview'))$('macroPreview').textContent=playPending?'取消准备':state.playing?'暂停试听':'试听工程';
  if(playPending&&!state.playing){
    btnIcon('play','stop','取消准备播放');
    if($('previewMix'))$('previewMix').innerHTML=icon('stop')+'取消准备';
    if(!$('recordRoom').hidden)roomTransport();
    return;
  }
  btnIcon('play',state.playing?'pause':'play',state.playing?'暂停 (空格)':'播放 (空格)');
  if($('rackStudio'))paintRackPlayback();
  else if($('previewMix'))$('previewMix').innerHTML=icon(state.playing?'pause':'play')+(state.playing?'暂停':'试听');
  if(!$('recordRoom').hidden)roomTransport();
}
function play(at=0){
  if(!state.tracks.length||state.busy)return;
  const pending=state.tracks.filter(needsTrackAudio);
  if(pending.length||(nativeDesktop?(!windowsSound.matches()||ac.state!=='running'):(webRoute.blocked||pendingProjectOutput()||room.outputPromise))){
    const request=++playbackRequest;playPending=true;paintPlay();
    if(typeof primeDisk47==='function')primeDisk47(state.time);
    if(pending.length)toast('正在准备人声回听…');
    Promise.all([ensureMonitorOutput(),prepareBatch70(pending)]).then(()=>{
      if(request!==playbackRequest)return;
      playPending=false;
      if(!state.playing)play(at);
    }).catch(e=>{
      if(request===playbackRequest){
        playPending=false;
        if(room.seamPreview63!=null){state.time=room.seamPreview63;room.seamPreview63=null;state.reviewEnd=null;paintTime()}
        paintPlay();deviceError(e);
      }
    });
    return;
  }
  if(ac.state!=='running')ac.resume().catch(()=>toast('请重新点播放以启用音频。'));
  if(state.time>=state.duration-.002)state.time=0;
  state.playing=true;schedule(Number.isFinite(at)?at:0);paintPlay();paintTime();
}
function pause(){
  playbackRequest++;playPending=false;state.reviewEnd=null;room.seamPreview63=null;
  if(!$('recordRoom').hidden)room.rangePlaying=false;
  if(state.playing){
    state.time=clamp(current(),0,state.duration);
    if(room.retro62)pauseRetro62(room.retro62);
  }
  state.playing=false;stopSources();paintPlay();paintTime();
}
function toggle(){if(state.recording)return;state.playing||playPending?pause():play()}
function seek(t){
  if(state.recording)return;
  state.reviewEnd=null;room.seamPreview63=null;
  state.time=clamp(t,0,state.duration);
  if(state.playing)schedule();
  else if(typeof primePaused47==='function')primePaused47();
  paintTime();
}
// A pointer scrub can produce hundreds of input events. Stop the old graph
// once and make just one new graph at release. A subsequent user action
// invalidates the resume token, as does changing sessions or starting a take.
function beginTransportScrub(){
  const resume=state.playing||playPending,at=current(),range=room.rangePlaying&&room.range;
  if(resume)pause();
  return {resume,at,range,request:playbackRequest,tracks:state.tracks,room:room.active,follow:room.follow};
}
function endTransportScrub(d,cancel=false){
  if(!d||d.request!==playbackRequest||d.tracks!==state.tracks||d.room!==room.active||
      state.recording||state.busy||state.playing||playPending)return;
  if(d.room){
    room.follow=d.follow&&!room.followOff;
    $('followTime').setAttribute('aria-pressed',room.follow);
  }
  if(cancel)seek(d.at);
  if(!d.resume||state.time>=state.duration-.002)return;
  if(d.range&&room.active&&room.range===d.range)room.rangePlaying=true;
  play();
}
function stepLine(n){
  if(state.recording)return;
  if(!state.shown.length)return seek(state.time+n*5);
  const i=state.active+n;
  seek(i<0?0:i>=state.shown.length?state.duration:state.shown[i].time);
}
function paintTime(position=state.time){
  paintSongClock();
  if(!$('recordRoom').hidden){roomTime(position);return}
  paintVocalPosition();
  syncClip();
  paintHarmonyStrip();
  paintPlayerSection();
  const label=mmss(state.time),slider=$('timeline');
  if($('now').textContent!==label)$('now').textContent=label;
  if(slider.getAttribute('aria-valuetext')!==label)slider.setAttribute('aria-valuetext',label);
  if(Math.abs(slider.valueAsNumber-state.time)>=.005)slider.value=state.time;
  focusLine();drawWave(false,position);
}
function paintSong(){
  $('songName').textContent=state.title;$('songName').title=state.title;
  $('artist').textContent=state.artist;$('tempo').textContent=state.bpm+' BPM';
  $('total').textContent=mmss(state.duration+.0001);$('timeline').max=state.duration;
  paintWorkspace();showLyrics();drawWave(true);paintTime();paintLoop();paintMetro();paintVolume();
}
function setSong(data){
  songKeyDetection++;
  if(room.retro62)releaseInput();
  pause();stopSources();Object.assign(state,{freeTimeline:false,libraryId:null,beatOffset:0,tempoMap:null,key:null,scale:null,keySource:'auto',keyConfidence:0,keyMap65:null,mixProfile:null,mixScenes:[],vocalPlan:null,fxBypass:false,fx:safeFX(null)},data,{filter:'',loop:false,metro:false,rate:1});
state.mixScenes=safeMixScenes(state.mixScenes);
  state.tempoMap=safeTempoMap(state.tempoMap,state.duration,state.bpm,state.beatOffset);
  state.keyMap65=safeKeyMap65(state.keyMap65,state.duration);
  if(state.keyMap65){state.key=state.keyMap65[0].key;state.scale=state.keyMap65[0].scale}
  lastClockPaint=undefined;
  state.mixProfile=voiceById(state.mixProfile)?.id||null;
  state.fx=safeFX(state.fx);
  state.vocalPlan=safeVocalPlan(state.vocalPlan,state.duration,activeVocalSong());
  for(const tr of state.tracks)tr.singer=safeSinger(tr.singer);
  state.groups=parseLyrics(state.raw,state.duration);paintRate();paintSong();paintProjectTabs();
}
function startBlankStudio(initial=false){
  newSession(initial?'home':'open');
  const tracks=['主唱','和声','Ad-lib'].map(role=>makeBlankLane(role,role));
  setSong({title:'新建录音',artist:'本地录音',bpm:96,duration:180,time:0,
    raw:'',freeTimeline:true,tracks,demo:false,key:null,scale:'major',keySource:'auto',keyConfidence:0});
  room.captureTrack=tracks[0].id;
}
function buildWave(w){
  waveData=[];
  const t=referenceTrack();if(!t)return;
  const source=arrangedBuffer(t),n=Math.max(12,Math.floor(w/4.55));
  const frames=Math.round(state.duration*t.buffer.sampleRate),origin=Math.round(t.offset*t.buffer.sampleRate);
  const cached=playerWaveCache.get(source);
  if(lastPixel>=0&&cached?.n===n&&cached.frames===frames&&cached.origin===origin){
    waveData=cached.data;return;
  }
  const a=source.getChannelData(0),b=source.numberOfChannels>1?source.getChannelData(1):null;
  let high=0;
  for(let i=0;i<n;i++){
    const at=Math.max(0,Math.floor(i*frames/n)-origin),end=Math.min(a.length,Math.floor((i+1)*frames/n)-origin);
    let s=0,count=0,peak=0;
    const step=Math.max(1,Math.floor((end-at)/600));
    for(let j=at;j<end;j+=step){
      const x=Math.abs(a[j]),y=b?Math.abs(b[j]):x;
      s+=(x*x+y*y)*.5;peak=Math.max(peak,x,y);count++;
    }
    const level=Math.sqrt(s/Math.max(1,count))*.91+peak*.09;
    waveData.push(level);high=Math.max(high,level);
  }
  waveData=waveData.map(x=>Math.pow(x/(high||1),1.38));
  playerWaveCache.set(source,{n,frames,origin,data:waveData});
}
function positionWaveHead(time){
  if(!waveWidth)return;
  const x=clamp(time/(state.duration||1)*waveWidth,1,waveWidth-1);
  const scale=waveWidth/(state.duration||1);
  guideCursor($('waveHead'),x,time,scale,(waveWidth-1)/scale);
}
let waveLayers=[];
function renderWaveLayer(cv,w,h,dpr,color){
  const layer=document.createElement('canvas');
  layer.width=cv.width;layer.height=cv.height;
  const c=layer.getContext('2d'),step=w/waveData.length;
  c.setTransform(dpr,0,0,dpr,0,0);c.strokeStyle=color;c.lineCap='round';c.lineWidth=2.55;
  c.beginPath();
  for(let i=0;i<waveData.length;i++){
    const x=(i+.5)*step,dy=Math.max(.7,(h-7)*.5*waveData[i]);
    c.moveTo(x,h/2-dy);c.lineTo(x,h/2+dy);
  }
  c.stroke();return layer;
}
function drawWave(force=false,position=state.time){
  const cv=$('waveform'),dpr=window.devicePixelRatio||1;
  const rebuild=force||!waveWidth||lastPixel<0||waveDpr!==dpr;
  const w=rebuild?cv.clientWidth:waveWidth,h=rebuild?cv.clientHeight:waveHeight;
  if(!w||!h)return;
  if(rebuild){
    waveWidth=w;waveHeight=h;waveDpr=dpr;
    if(cv.width!==Math.round(w*dpr))cv.width=Math.round(w*dpr);
    if(cv.height!==Math.round(h*dpr))cv.height=Math.round(h*dpr);
    buildWave(w);
    waveLayers=['#535e70',themes[appearance.theme][1]].map(color=>renderWaveLayer(cv,w,h,dpr,color));
  }
  positionWaveHead(position);
  const played=Math.ceil(clamp(position/(state.duration||1),0,1)*waveData.length-.5);
  if(!rebuild&&played===lastPixel)return;
  // Copy at integer device-pixel boundaries, even with fractional OS scaling.
  // Clearing first avoids accumulating antialiased edges on backward seeks.
  const edge=n=>Math.round(n*cv.width/(waveData.length||1)),c=cv.getContext('2d');
  const cut=edge(played),prior=edge(lastPixel);
  const left=rebuild?0:Math.min(prior,cut),right=rebuild?cv.width:Math.max(prior,cut);
  const blit=(i,x,n)=>{if(n>0)c.drawImage(waveLayers[i],x,0,n,cv.height,x,0,n,cv.height)};
  c.clearRect(left,0,right-left,cv.height);
  blit(1,left,cut-left);blit(0,cut,right-cut);lastPixel=played;
}
new ResizeObserver(()=>{if(!$('playerPage').hidden)drawWave(true)}).observe($('waveform'));
function clickBeat(when,num){
  const o=ac.createOscillator(),g=ac.createGain();
  o.frequency.value=num%4?920:1320;const level=.15*(typeof cueLevel62==='function'?cueLevel62('click'):1);
  g.gain.setValueAtTime(level,when);if(level)g.gain.exponentialRampToValueAtTime(.0001,when+.053);
  o.connect(g);g.connect(out);o.start(when);o.stop(when+.06);return o;
}
// Audio time is authoritative for recording, loops, seeks and the metronome.
// Only the displayed cursor interpolates between quantized audio callbacks.
function resetMotion(){clearCursorGuide();motionStamp=null;lastDetailAt=-Infinity;paintDeadline68=0}
// Only gate visual work. The audio clock, end checks and metronome above
// the gate still run for every callback, including background guard ticks.
let motionMode68='auto',paintDeadline68=0;
function motionFrame68(stamp){
  if(motionMode68!=='eco')return true;
  if(paintDeadline68>stamp+.45&&paintDeadline68-stamp<19)return false;
  const step=1000/60;
  paintDeadline68=(paintDeadline68>0&&Math.abs(stamp-paintDeadline68)<step?paintDeadline68:stamp)+step;
  return true;
}
function displayTime(t,stamp){
  const dt=(stamp-motionStamp)/1000,rate=state.rate;
  const predicted=motionTime+dt*rate,drift=t-predicted;
  if(motionStamp===null||dt<=0||dt>.1||Math.abs(drift)>.035*rate||ac.state!=='running'||t<=startPoint){
    motionTime=t;
  }else{
    const corrected=predicted+drift*(1-Math.exp(-dt/.065));
    motionTime=Math.max(motionTime,Math.min(t+.016*rate,corrected));
  }
  motionStamp=stamp;
  return Math.min(state.duration,motionTime);
}
function tick(stamp){
  if(!state.playing)return;
  const t=current();
  if(state.recording?.started&&t>=state.recording.end){finishTake();return}
  if(!$('recordRoom').hidden&&room.rangePlaying&&room.range&&t>=room.range[1]){
    if(room.repeat)seek(room.range[0]);else{pause();seek(room.range[1])}
    return;
  }
  if(state.reviewEnd&&t>=state.reviewEnd){
    const end=room.seamPreview63??state.reviewEnd;pause();state.time=end;paintTime();return;
  }
  if(room.seamPreview63==null&&state.loop&&state.active>=0&&t>=(state.shown[state.active+1]?.time??state.duration)){
    seek(state.shown[state.active].time);return;
  }
  if(t>=state.duration){
    pause();state.time=state.duration;paintTime();
    if(state.recording)finishTake();return;
  }
  state.time=t;
  if(state.metro){
    const n=Math.floor(beatIndex(t+.08*state.rate));
    if(n>lastBeat){lastBeat=n;clickBeat(Math.max(ac.currentTime,anchor+renderLag47+(beatTime(n)-startPoint)/state.rate),n)}
  }
  if(stamp==null||!motionFrame68(stamp))return;
  const position=displayTime(t,stamp);
  // Wavehead movement follows the display. Text and controls cost more,
  // so run them independently even on 144/165/240 Hz displays.
  const detailHz=motionMode68==='smooth'?60:motionMode68==='eco'?20:30;
  if(stamp-lastDetailAt>=1000/detailHz-.5){
    lastDetailAt=stamp;paintTime(position);
  }else if(room.active)movePlayhead(position,false);
  else positionWaveHead(position);
  if(!room.active)paintMasterMeter(stamp);
}
function transportStep(stamp){
  transportFrame=0;
  if(!state.playing||document.hidden)return;
  lastFrameAt=performance.now();
  transportFrame=requestAnimationFrame(transportStep);
  // The frame timestamp can predate a fallback tick or a long layout task.
  tick(lastFrameAt);
}
function watchTransport(){
  if(!state.playing||document.hidden){
    if(transportFrame)cancelAnimationFrame(transportFrame);
    transportFrame=0;resetMotion();
  }else if(!transportFrame){
    lastFrameAt=performance.now();transportFrame=requestAnimationFrame(transportStep);
  }
  if(!state.playing){
    if(transportGuard)clearInterval(transportGuard);
    transportGuard=0;paintMasterMeter();
  }else if(!transportGuard){
    // Hidden windows need only the audio clock. A visible WebView can also
    // stall its animation callbacks briefly while switching workspaces.
    transportGuard=setInterval(()=>{
      if(document.hidden){tick();return}
      const now=performance.now();
      if(now-lastFrameAt>32)tick(now);
    },20);
  }
}
document.addEventListener('visibilitychange',watchTransport);
function paintLoop(){
  $('repeatBtn').classList.toggle('on',state.loop);
  $('repeatBtn').setAttribute('aria-pressed',state.loop);
  $('repeatBtn').title=state.loop?'关闭单句循环 (L)':'循环当前句 (L)';
}
function toggleLoop(){
  if(state.recording)return;
  if(!state.shown.length)return toast('请先添加歌词，再开启单句循环。');
  if(state.active<0)seek(state.shown[0].time);
  if(state.time>=state.duration)seek(state.shown.at(-1).time);
  state.loop=!state.loop;paintLoop();toast(state.loop?'单句循环已开启':'单句循环已关闭');
}
function paintMetro(){
  $('metroBtn').classList.toggle('on',state.metro);
  $('metroBtn').setAttribute('aria-pressed',state.metro);
  $('metroBtn').title='节拍器 · '+bpmAt()+' BPM (B)';
}
function toggleMetro(){
  if(state.recording)return;
  state.metro=!state.metro;lastBeat=Math.floor(beatIndex(state.time));paintMetro();
  toast(state.metro?'节拍器 · '+bpmAt()+' BPM':'节拍器已关闭');
}
function paintVolume(){
  $('volume').value=state.muted?0:state.level*100;rangeFill($('volume'));
  const silent=state.muted||!state.level;
  btnIcon('muteBtn',silent?'mute':'volume',silent?'取消静音 (M)':'静音 (M)');updateGains();
}
$('muteBtn').onclick=()=>historyAction('切换总音量静音',()=>{if(!state.level){state.level=.78;state.muted=false}else state.muted=!state.muted;paintVolume()});
$('masterMonoBtn').onclick=()=>setMonitorMono(!monitorMonoMode);
$('volume').oninput=e=>{if(!editHistory.pending)historyBegin('调整总音量');state.level=e.target.value/100;state.muted=false;paintVolume()};
$('volume').onchange=()=>historyCommit();
$('play').onclick=toggle;$('repeatBtn').onclick=toggleLoop;$('metroBtn').onclick=toggleMetro;
$('prev').onclick=()=>stepLine(-1);$('next').onclick=()=>stepLine(1);
let playerScrub=null;
$('timeline').onpointerdown=e=>{
  if(e.button===0&&e.isPrimary&&!state.recording)playerScrub={id:e.pointerId};
};
$('timeline').oninput=e=>{
  const time=+e.target.value;
  if(playerScrub)playerScrub.drag??=beginTransportScrub();
  seek(time);
};
function finishPlayerScrub(e){
  if(!playerScrub||e.type!=='blur'&&e.pointerId!==playerScrub.id)return;
  const d=playerScrub.drag;playerScrub=null;endTransportScrub(d,e.type==='pointercancel');
}
window.addEventListener('pointerup',finishPlayerScrub,true);
window.addEventListener('pointercancel',finishPlayerScrub,true);
window.addEventListener('blur',finishPlayerScrub);
$('timeline').onpointermove=e=>{
  const r=e.target.getBoundingClientRect(),x=clamp(e.clientX-r.left,0,r.width);
  $('hoverTime').textContent=mmss(x/r.width*state.duration);$('hoverTime').style.left=x+'px';$('hoverTime').hidden=false;
};
$('timeline').onpointerleave=()=>$('hoverTime').hidden=true;
const rateName=n=>Number.isInteger(n)?n.toFixed(1)+'×':n+'×';
function paintRate(){
  $('rateBtn').firstElementChild.textContent=rateName(state.rate);
  $('rates').innerHTML=[.5,.75,.85,1,1.15,1.25,1.5].map(n=>'<button class="'+(state.rate===n?'on':'')+'" data-n="'+n+'">'+rateName(n)+'</button>').join('');
}
$('rateBtn').onclick=()=>$('rates').hidden=!$('rates').hidden;
$('rates').onclick=e=>{
  const btn=e.target.closest('button');if(!btn)return;
  state.time=current();state.rate=+btn.dataset.n;if(state.playing)schedule();paintRate();$('rates').hidden=true;
};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.anchored'))$('rates').hidden=true});
$('fullBtn').onclick=async()=>{
  try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();else await document.exitFullscreen()}
  catch{toast('当前浏览器不支持全屏。')}
};
document.onfullscreenchange=()=>btnIcon('fullBtn',document.fullscreenElement?'shrink':'expand',document.fullscreenElement?'退出全屏 (F)':'全屏 (F)');
document.addEventListener('keydown',e=>{
  if(!$('recordRoom').hidden)return;
  if($('panel').open||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='Escape'){$('rates').hidden=true;return}
  if(state.recording)return;
  if(e.target.matches('input')&&['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key))return;
  const handlers={' ':toggle,'ArrowLeft':()=>stepLine(-1),'ArrowRight':()=>stepLine(1),'ArrowUp':()=>stepLine(-1),'ArrowDown':()=>stepLine(1),'Home':()=>seek(0),'m':()=>$('muteBtn').click(),'f':()=>$('fullBtn').click(),'l':toggleLoop,'b':toggleMetro};
  const f=handlers[e.key]||handlers[e.key.toLowerCase()];if(f){e.preventDefault();if(!e.repeat||e.key!==' ')f()}
});
