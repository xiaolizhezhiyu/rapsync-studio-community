// The native recorder has already subtracted its software queue. Calibrate
// against the very same input timestamps used by the recorder, exactly once.
const latencyStore='rapsync.latency.v1';
let latencyProfiles=[];
try{
  const saved=JSON.parse(localStorage.getItem(latencyStore)||'[]');
  if(Array.isArray(saved))latencyProfiles=saved.slice(0,40).map(safeProjectCalibration).filter(p=>p&&!p.unset);
}catch{}
let timingResolved61=null;
function latencyRoute(plannedOnly=false){
  const list=room.audioDevices||[],sel=$('micDevice').value,outId=room.outputDevice||'';
  const pick=(kind,id)=>list.find(d=>d.kind===kind&&d.deviceId===(id||'default'));
  const mic=!plannedOnly&&room.mic?.ready?room.mic:null;
  const actual=mic?.track?.getSettings?.().deviceId;
  let device=mic?.device||mic?.webInput||(actual&&pick('audioinput',actual))||pick('audioinput',sel);
  if(!nativeDesktop&&actual&&actual!=='default'&&actual!=='communications')device={...device,actualId:actual};
  const playback=pick('audiooutput',outId);
  const inId=device?.actualId||device?.deviceId||sel;
  let target=playback;
  if(nativeDesktop){
    const input=mic?.device||windowsSound.endpoint('audioinput',sel);
    const planned={input,output:windowsSound.endpoint('audiooutput',outId),preference:outId,manual:room.outputManual};
    target=mic&&windowsSound.ready()?windowsSound.lastOutput:routedEndpoint(outId,windowsSound.deviceList,planned)||playback;
  }else if(mic&&!webRoute.blocked&&webRoute.active)target=webRoute.active;
  else if(!room.outputManual||sameHeadset(device,playback))target=pairedOutput(device,list)||target;
  const id=(d,choice)=>{
    let actual=d?.actualId||d?.deviceId||choice;
    if(!nativeDesktop&&(!actual||actual==='default'||actual==='communications')&&d?.groupId){
      const peers=list.filter(x=>x.kind===d.kind&&x.groupId===d.groupId&&x.deviceId&&!['default','communications'].includes(x.deviceId));
      if(peers.length===1)actual=peers[0].deviceId;
    }
    if(actual&&actual!=='default'&&actual!=='communications')return actual;
    return [choice||'default',d?.groupId||'',d?.label||''];
  };
  const backend=nativeDesktop?((target?.actualId||target?.deviceId||outId).startsWith('asio:')?'asio':'wasapi'):'browser';
  const key=JSON.stringify([backend,id(device,inId),id(target,outId),mic?.route||$('micRoute').value,ac.sampleRate]);
  const label=[device?.label||'系统默认麦克风',target?.label||'系统默认输出'].join(' → ');
  const route={key,label,selection:JSON.stringify([sel,outId,$('micRoute').value,room.outputManual])};
  // Some headsets replace Stereo with Hands-Free only while the mic is
  // open. A remembered mapping is for idle display only. Always resolve
  // the real endpoints again before accepting a take or a measurement.
  if(!plannedOnly&&!mic&&timingResolved61?.planned===key&&timingResolved61.actual.selection===route.selection)
    return timingResolved61.actual;
  return route;
}
function latencyProfile(route=latencyRoute()){
  const local=projects.session.calibrations?.find(p=>p.key===route.key);
  if(local)return local.unset?undefined:local;
  return latencyProfiles.find(p=>p.key===route.key);
}
function saveLatencyProfile(route,ms,method,details=null,scope='device'){
  if(!Number.isFinite(ms))throw Error('请输入有效的毫秒数。');
  const entry=safeProjectCalibration({key:route.key,label:route.label,ms:Math.round(clamp(ms,-250,1000)),method,
    ...timingInfo61(details),scope});
  if(!entry)throw Error('无法确认当前设备组合，请刷新设备后重试。');
  projects.session.calibrations=projectCalibrations(entry);
  projectSettingsChanged('延迟校准 · '+entry.ms+' ms');
  if(scope==='project')return true;
  latencyProfiles=[entry,...latencyProfiles.filter(p=>p.key!==route.key)].slice(0,40);
  try{localStorage.setItem(latencyStore,JSON.stringify(latencyProfiles));return true}catch{return false}
}
function latencyDescription(ms){return !ms?'不补偿':(ms>0?'提前 ':'延后 ')+Math.abs(ms)+' ms'}
function paintLatency(){
  const b=$('latencyOpen');if(!b||!room.active)return;
  const route=latencyRoute(),p=state.recording?.calibration?
    (state.recording.calibration.unset?null:state.recording.calibration):latencyProfile(route);
  b.textContent=p?latencyDescription(p.ms):'延迟校准';
  b.dataset.saved=String(!!p);
  const summary=$('latencySummary');
  if(summary){
    summary.textContent=p?(timingOrigin61(route).project?'工程补偿':p.method==='clap'?'跟拍估算':p.method==='auto'?'实测补偿':'手动补偿'):'尚未校准';
    const captured=state.recording?.calibration;
    if(captured&&captured.key!==route.key)summary.textContent='录制中设备已变更';
    summary.title=(captured?.label||route.label)+' · '+(p?timingStatus61(p.ms):'未校准')+'。设备补偿只改变新录音落点，耳返延迟另计。';
    summary.setAttribute('aria-label',summary.textContent+'，'+summary.title);
  }
  const align=$('smartAlign');
  if(align){
    align.disabled=!!state.recording||state.busy||room.pendingMic||!!room.scanning||!!room.editDrag;
    paintAlignTarget();
  }
  b.title=route.label+' · '+(p?latencyDescription(p.ms):'一键测量录音延迟');
  b.disabled=!!state.recording||state.busy||room.pendingMic||!!room.scanning;
}
function latencyTrackOffset(t,ms){return t.offset+timingDelta61(t,ms)}
function latencyMoveTracks(tracks,ms,route=latencyRoute()){
  if(!tracks.length)return;
  if(!Number.isFinite(ms)||ms< -250||ms>1000)throw Error('录音补偿超出允许范围。');
  if(tracks.some(t=>editLocked(t)))throw Error('录音已锁定，未移动。');
  if(tracks.some(t=>!timingKey61(t)||timingKey61(t)!==route.key))throw Error('录制设备与当前组合不同，已保留原位。');
  const plan=tracks.map(t=>[t,latencyTrackOffset(t,ms)]);
  if(plan.some(([t,offset])=>!state.tracks.includes(t)||offset<=-trackDuration(t)||offset>=state.duration))throw Error('对齐会把整条录音移出歌曲，请减小补偿量。');
  if(plan.every(([t])=>(t.latencyMs||0)===ms&&!timingResidual61(t)))return;
  historyAction('对齐本次录音',()=>{
    for(const [t,offset] of plan){moveTrackOffset(t,offset);t.latencyMs=ms;t.smartAlignOffset=0}
    room.trackDirty=true;
  });
}
// Find rising edges, never a point inside a held syllable. Bounds are in
// track-local seconds. The short look-behind only rejects an already-open
// phrase at the left edge, it can never contribute a match outside the range.
function alignmentOnsetWindow(buffer,start,end,around=null){
  if(!buffer?.length||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;
  const sr=buffer.sampleRate,hop=Math.max(1,Math.round(sr*.005)),first=Math.max(0,Math.ceil(start*sr)),to=Math.min(buffer.length,Math.ceil(end*sr));
  if(to-first<3*hop)return null;
  const from=Math.max(0,first-8*hop),ch=buffer.getChannelData(0),other=buffer.numberOfChannels>1?buffer.getChannelData(1):null;
  const env=new Float32Array(Math.ceil((to-from)/hop));
  let peak=0;
  for(let at=from,i=0;at<to;at+=hop,i++){
    const stop=Math.min(to,at+hop);let energy=0,n=0;
    for(let j=at;j<stop;j+=3){energy+=ch[j]*ch[j]+(other?other[j]*other[j]:0);n++}
    env[i]=Math.sqrt(energy/Math.max(1,n));if(at>=first)peak=Math.max(peak,env[i]);
  }
  if(peak<.0007)return null;
  const sorted=env.slice().sort(),floor=sorted[Math.floor(env.length*.2)];
  const threshold=Math.max(.0007,peak*.105,Math.min(floor*3.2,peak*.44));
  // Do not open the gate on a steady noise bed at the start of a long take.
  let best=null,distance=Infinity,quiet=from===0&&floor*2<peak?8:0;
  for(let i=0;i<env.length-2;i++){
    if(env[i]<threshold*.72){quiet++;continue}
    if(env[i]<threshold)continue;
    const at=from+i*hop;
    const onset=quiet>=3&&env[i+1]>=threshold*.85&&env[i+2]>=threshold*.72;
    quiet=0;
    if(!onset||at<first)continue;
    const seconds=at/sr;
    if(around==null)return seconds;
    const delta=Math.abs(seconds-around);
    if(delta<distance){best=seconds;distance=delta}
  }
  return best;
}
const alignRadius=1.25;
function alignmentOnset(buffer,limit=8,around=null){
  if(!buffer?.length||!Number.isFinite(limit)||limit<=0)return null;
  if(around!=null)return alignmentOnsetWindow(buffer,around-alignRadius,around+alignRadius,around);
  const duration=buffer.length/buffer.sampleRate;
  for(let start=0;start<duration;start+=limit){
    const at=alignmentOnsetWindow(buffer,start,Math.min(start+limit+.04,duration));
    if(at!=null)return at;
  }
  return null;
}
function smartAlignTracks(targets,reference,selectedRange=null){
  if(state.recording||state.busy||room.editDrag)throw Error('请先结束录音或拖动，再进行智能对齐。');
  const list=targets.filter(t=>t&&state.tracks.includes(t)&&trackFrames(t)&&t!==reference);
  if(!list.length||!reference||!trackFrames(reference))throw Error('请选择录音，并确认有独立原唱或导唱轨。若有多条参考，请在「漂移」里指定。');
  const refBuffer=arrangedBuffer(reference),plan=[];
  if(!refBuffer)throw Error('参考轨没有可分析的音频。');
  for(const t of list){
    if(editLocked(t))throw Error('「'+t.name+'」已锁定，请先解锁再对齐。');
    const targetBuffer=arrangedBuffer(t),at=selectedRange?alignmentOnsetWindow(targetBuffer,selectedRange[0]-t.offset,selectedRange[1]-t.offset):alignmentOnset(targetBuffer);
    if(at==null)throw Error('「'+t.name+'」'+(selectedRange?'在选区内':'')+'没有清晰开口，请选入开口前的一小段空白。');
    const expected=t.offset+at-reference.offset;
    const start=Math.max(expected-alignRadius,selectedRange?selectedRange[0]-reference.offset:-Infinity);
    const end=Math.min(expected+alignRadius,selectedRange?selectedRange[1]-reference.offset:Infinity);
    const refAt=alignmentOnsetWindow(refBuffer,start,end,expected);
    if(refAt==null)throw Error('参考轨在 '+timeText(t.offset+at)+' 附近没有清晰开口。请框选同一句，音轨位置已保留。');
    const shift=refAt-expected;
    if(Math.abs(shift)>.004){
      const next=t.offset+shift;
      if(next<=-trackDuration(t)||next>=state.duration)throw Error('对齐会把「'+t.name+'」移出歌曲范围。');
      plan.push([t,next,shift]);
    }
  }
  if(!plan.length)return {count:0,max:0};
  historyAction(selectedRange?'选区内智能对齐人声':'智能对齐人声',()=>{
    for(const [t,next,shift] of plan){moveTrackOffset(t,next);t.smartAlignOffset=timingResidual61(t)+shift}
    room.trackDirty=true;room.liveDirty=true;
  });
  if(state.playing)for(const [t] of plan)refreshTrackSound(t);
  return {count:plan.length,max:Math.max(...plan.map(x=>Math.abs(x[2])))};
}
function wholeAlignTargets(){
  const selected=getClipSelection()?.t;
  if(room.selectedClip){
    if(!selected||!vfIsTake(selected))return [];
    if(!room.selectedClip.autoTake||room.last[0]!==selected)return [selected];
  }
  const latest=room.last.filter(t=>state.tracks.includes(t)&&vfIsTake(t));
  if(latest.length)return latest;
  const single=state.tracks.filter(vfIsTake);
  return single.length===1?single:[];
}
function paintAlignTarget(){
  const el=$('smartAlign');if(!el)return;
  const targets=wholeAlignTargets(),label=targets.length>1?'双轨对齐':'整轨对齐';
  const hint=targets.length?'将平移'+targets.map(t=>'「'+t.name+'」').join('、')+'。选区只限定开口查找范围。只改一句请用逐句对齐。':'请先选中要移动的正式人声轨。';
  if(el.textContent!==label)el.textContent=label;
  el.title=hint;el.setAttribute('aria-label',label+'。'+hint);
}
function smartAlignLast(){
  const targets=wholeAlignTargets();
  if(!targets.length)throw Error('请在时间线上选中要对齐的人声轨。');
  const reference=timingReference61(targets);
  const selectedRange=room.range?.[1]>room.range?.[0]?room.range.slice():null;
  const result=smartAlignTracks(targets,reference,selectedRange);
  toast(result.count?((selectedRange?'按选区开口平移整轨 · ':'整轨对齐完成 · ')+result.count+' 条人声，最大移动 '+Math.round(result.max*1000)+' ms'):'已对齐 · 没有需要移动的音轨');
  renderLanes();roomTransport();
}
// Fallback for sealed earbuds. Record short hand claps on seven slow beats.
// Ignore the first two beats, then look for repeated transient onsets. The
// measured delay includes the performer's own timing and remains editable.
function latencyClapProbe(sr){
  const starts=Array.from({length:7},(_,i)=>Math.round((.36+i*1.02)*sr));
  const samples=new Float32Array(starts.at(-1)+Math.round(.08*sr));
  for(const [j,start] of starts.entries())for(let i=0;i<sr*.062;i++){
    const t=i/sr;
    samples[start+i]=.13*Math.sin(2*Math.PI*(j<2?760:1060)*t)*Math.min(1,t/.003)*Math.exp(-t*70);
  }
  return {samples,starts};
}
function latencyClapMeasure(data,sr,probe){
  const hop=Math.max(1,Math.round(sr*.003)),bins=new Float32Array(Math.ceil(data.length/hop));
  for(let i=0;i<data.length;i++)bins[Math.floor(i/hop)]+=data[i]*data[i]/hop;
  const q=[...bins].sort((a,b)=>a-b),floor=Math.max(1e-6,q[Math.floor(q.length*.6)]*14);
  const diffs=[];
  for(const at of probe.starts.slice(2)){
    const begin=Math.max(1,Math.floor((at-.045*sr)/hop)),end=Math.min(bins.length,Math.ceil((at+.9*sr)/hop));
    let best=0,peak=-1;
    for(let i=begin;i<end;i++){
      const level=bins[i],rise=level/(floor+(bins[i-3]||0)+(bins[i-4]||0));
      if(level<floor||rise<2)continue;
      const score=level*Math.min(8,rise);
      if(score>best){best=score;peak=i}
    }
    if(peak===-1)continue;
    const threshold=Math.max(floor*.5,bins[peak]*.04),lo=Math.max(begin,peak-8);
    while(peak>lo&&bins[peak-1]>threshold)peak--;
    diffs.push(1000*(peak*hop-at)/sr);
  }
  diffs.sort((a,b)=>a-b);
  const mid=a=>a[Math.floor(a.length/2)],m=mid(diffs),good=diffs.filter(d=>Math.abs(d-m)<=58);
  const spread=good.length?good.at(-1)-good[0]:0,ok=good.length>=4&&spread<=90;
  return {ok,ms:ok?Math.max(0,mid(good)):0,hits:good.length,total:5,spread,reason:ok?'':'跟拍不够稳定。请先听两拍，再连续拍手五次，或手动微调。'};
}
function collectLatencySamples(mic,data){
  const run=room.latencyRun;
  if(!run?.tapes||run.mic!==mic||run.cancelled)return;
  const diff=data.frame-run.start,skip=Math.max(0,-diff),dst=Math.max(0,diff);
  for(const [i,tape] of run.tapes.entries()){
    const x=i?data.b:data.a;if(!x)continue;
    const n=Math.min(x.length-skip,tape.length-dst);
    if(n>0)tape.set(x.subarray(skip,skip+n),dst);
  }
  run.written=Math.max(run.written,diff+data.a.length);
}
function stopLatencyRun(run){
  if(!run||run.cancelled)return;
  run.cancelled=true;run.abortAnalysis?.();
  if(run.source){try{run.source.stop()}catch{}run.source.disconnect()}
  run.tapes=null;
  if(room.latencyRun!==run)return;
  room.latencyRun=null;
  if(!run.existing&&(room.mic||room.pendingMic))releaseInput().catch(deviceError);
  setMicMonitor(run.monitor);roomTransport();
}
async function runLatencyTest(method,report){
  if(room.latencyRun||state.recording||state.busy||room.pendingMic||!room.active)return;
  const run=room.latencyRun={existing:room.mic,monitor:room.micMonitor,method,written:0};
  const valid=()=>room.latencyRun===run&&!run.cancelled&&room.active&&$('latencyPanel')&&$('panel').open;
  const check=()=>{if(!valid())throw staleInput()};
  try{
    if(state.muted||!state.level)throw Error('总监听已静音。请关闭校准窗口，在录音台恢复监听后重试。');
    setMicMonitor(false);report('正在连接当前麦克风与伴奏输出…');
    run.mic=await connectInput();check();await ensureMonitorOutput();check();
    if(nativeDesktop){
      const vol=await windowsSound.call('volume',windowsSound.outputId).catch(()=>null);check();
      if(vol&&(vol.muted||!vol.level))throw Error('Windows 的当前输出已静音，请调整后重试。');
    }
    const route=latencyRoute(),sr=ac.sampleRate,clap=method==='clap';
    const probe=clap?latencyClapProbe(sr):latencyProbe(sr);
    const b=ac.createBuffer(1,probe.samples.length,sr);b.copyToChannel(probe.samples,0);
    const src=run.source=ac.createBufferSource();src.buffer=b;src.connect(out);
    const n=probe.samples.length+Math.round(sr*1.03);
    run.tapes=Array.from({length:run.mic.route==='pair'?2:1},()=>new Float32Array(n));
    run.start=Math.round((ac.currentTime+.12)*sr);
    src.start(run.start/sr);
    const timeout=performance.now()+n*1000/sr+3100;
    report(clap?'先听两拍，从第三拍开始跟着声音拍手五次。':'正在测量，请保持安静，等五声测试音结束。',null,route);
    while(run.written<n){
      await audioDelay(40);check();
      if(room.mic!==run.mic||run.mic.track.readyState!=='live')throw Error('麦克风已断开，请重新连接后校准。');
      if(performance.now()>timeout)throw Error('没有收到完整的麦克风信号，请检查设备后重试。');
      if($('latencyProgress'))$('latencyProgress').value=clamp(run.written/n,0,1);
    }
    check();
    if(route.key!==latencyRoute().key)throw Error('测量期间设备发生了变化，请重新校准。');
    report('正在核对五次测量的时间差…');
    const results=await timingMeasure61(run,sr,probe,clap);check();
    if(route.key!==latencyRoute().key||room.mic!==run.mic||run.mic.track.readyState!=='live')throw Error('设备已变化，结果没有应用。请重新校准。');
    const result=timingResult61(results,clap);
    report((clap?'跟拍估算':'自动测量')+' · '+result.hits+'/'+result.total+' 次一致，波动 '+result.spread.toFixed(1)+' ms。'+(clap?'结果含个人跟拍偏差。':'')+'确认后点「应用校准」。',result,route);
  }catch(e){
    if(valid()&&e.name!=='AbortError')report(e.name==='Error'?e.message:micMessage(e),null,null,true);
  }finally{stopLatencyRun(run)}
}
// Audition the same passage with backing + last take only. Use temporary
// sources, so dragging a control never moves the project's clips or clock.
function latencyAudition(last,showError){
  const buttons=[$('latencyBefore'),$('latencyAfter')];
  let active=null;
  const stop=()=>{
    if(!active)return;
    const {sources,master,timer}=active;active=null;clearTimeout(timer);
    for(const source of sources){source.onended=null;try{source.stop()}catch{}source._rackGraph?.dispose();source.disconnect()}
    master?.disconnect();
    buttons.forEach((b,i)=>{b.textContent=i?'对齐试听':'原位试听';b.setAttribute('aria-pressed','false')});
  };
  const play=async(adjusted,ms)=>{
    const toggle=active?.adjusted===adjusted;stop();if(toggle||room.latencyRun)return;
    const request=active={adjusted,sources:[]},button=buttons[adjusted?1:0];
    button.textContent='准备中…';button.setAttribute('aria-pressed','true');
    try{
      if(state.muted||!state.level)throw Error('总监听已静音，请先恢复监听。');
      const backing=referenceTrack(last);
      if(!backing)throw Error('需要另一条有声音的参考轨。请先拖入伴奏，再对比对齐效果。');
      if(!last.some(t=>t.volume)||!backing.volume)throw Error('伴奏或本次录音音量为零，请先调高音量。');
      await Promise.all([ensureMonitorOutput(),...[backing,...last].map(prepareTrackAudio)]);
      if(active!==request||!button.isConnected||!$('panel').open)return;
      const from=t=>adjusted?latencyTrackOffset(t,ms):t.offset;
      if(last.some(t=>from(t)>=state.duration||from(t)+trackDuration(t)<=0))throw Error('当前补偿会把录音移出歌曲，请减小补偿量。');
      // Leave a little backing before the first audible phrase even if the
      // recording has a silent count-in. Compare on a common song time axis.
      let first=Infinity;
      for(const t of last){
        const at=alignmentOnset(arrangedBuffer(t))??0;
        first=Math.min(first,t.offset+at,latencyTrackOffset(t,ms)+at);
      }
      const start=clamp(first-.65,0,Math.max(0,state.duration-1));
      const end=Math.min(state.duration,start+8,Math.max(...last.map(t=>Math.max(t.offset,latencyTrackOffset(t,ms))+trackDuration(t)))+.45);
      const when=ac.currentTime+.05,master=request.master=ac.createGain();
      master.gain.setValueAtTime(0,when);master.gain.linearRampToValueAtTime(.83,when+.012);
      master.gain.setValueAtTime(.83,when+Math.max(.015,end-start-.04));master.gain.linearRampToValueAtTime(0,when+end-start);
      master.connect(bus);
      for(const t of [backing,...last]){
        const offset=t===backing?t.offset:from(t),songAt=Math.max(start,offset);
        const local=songAt-offset,duration=Math.min(trackDuration(t)-local,end-songAt);
        if(duration<=0)continue;
        const s=ac.createBufferSource(),gain=ac.createGain();request.sources.push(s);
        s.buffer=bufferForTrack(t);gain.gain.value=t.volume;
        s._rackGraph=voiceChain(ac,s,gain,t,when+songAt-start,songAt);connectTrack(ac,gain,master,t,when+songAt-start,songAt);
        s.start(when+songAt-start,local,duration);
      }
      if(!request.sources.length)throw Error('当前没有可试听的音轨。');
      request.timer=setTimeout(()=>{if(active===request)stop()},Math.ceil((end-start+.1)*1000));
      button.textContent='停止试听';
    }catch(e){if(active===request){stop();showError(e.message)}}
  };
  return {play,stop};
}
function openLatencyPanel(){
  if(!room.active||room.pendingMic||state.recording||state.busy||$('panel').open)return;
  pause();
  const owner=projects.session,origin=latencyRoute(true);
  let route=latencyRoute(),saved=timingOrigin61(route),ms=0,method='',details={},measured=false;
  const last=room.last.filter(t=>state.tracks.includes(t)&&trackFrames(t));
  const channel=({mono:'单声道',left:'输入 1',right:'输入 2',pair:'双路'})[$('micRoute').value]||'单声道';
  modal('录音同步','<div id="latencyPanel" class="stack">'+
    '<div class="timingTop"><span class="timingDot"></span><span id="latencyDevices"></span><small>'+channel+' · '+ac.sampleRate/1000+' kHz</small></div>'+
    '<section class="timingGrid"><div><small>设备测量</small><strong id="timingBase"></strong><span id="timingQuality"></span></div>'+
    '<div><small>手动微调</small><strong id="timingFine"></strong><span id="timingTrim"></span></div>'+
    '<div><small>下次录音</small><strong id="latencyValue"></strong><span id="latencySource"></span></div></section>'+
    '<div class="timingBlock"><div class="timingHead"><b>校准设备</b><div class="row latencyTests">'+
    '<button id="latencyAuto" class="secondary">一键测量</button><button id="latencyClap" class="secondary">跟拍校准</button><button id="latencyStop" class="secondary" hidden>停止测量</button></div></div>'+
    '<progress id="latencyProgress" max="1" value="0" hidden></progress><p role="status" aria-live="polite" class="hint" id="latencyStatus"></p></div>'+
    '<section class="timingBlock"><div class="timingHead"><label for="latencyNumber"><b>总补偿</b></label><div class="row timingSteps">'+
    '<button id="latencyMinus" class="chip" title="减少 5 毫秒">−5</button><button id="timingMinus" class="chip" title="减少 1 毫秒">−1</button>'+
    '<input id="latencyNumber" type="number" min="-250" max="1000" step="1"><span>ms</span>'+
    '<button id="timingPlus" class="chip" title="增加 1 毫秒">+1</button><button id="latencyPlus" class="chip" title="增加 5 毫秒">+5</button></div></div>'+
    '<input id="latencyRange" type="range" min="-250" max="1000" step="1" aria-label="录音总补偿毫秒">'+
    '<div class="timingEnds"><span>← 抢拍就左调</span><button id="timingMeasured" class="link" hidden>恢复测量值</button><span>拖拍就右调 →</span></div></section>'+
    (last.length?'<section class="timingBlock" id="timingReview"><div class="timingHead"><b>最近录音</b><div class="row"><button class="chip" id="latencyBefore" aria-pressed="false">原位试听</button><button class="chip" id="latencyAfter" aria-pressed="false">对齐试听</button></div></div>'+
    '<p class="hint" id="timingMove"></p><label class="inline"><input type="checkbox" id="latencyLast"><span id="timingConsent">同时更新本次录音，可撤销</span></label></section>':'')+
    '<div class="timingHead timingSave"><select id="latencyScope" aria-label="校准保存范围"><option value="device">记住这组设备</option><option value="project">仅当前工程</option></select>'+
    '<button id="timingDevice" class="link" hidden></button><button id="latencyReset" class="link">归零</button></div>'+
    '<details id="timingHelp"><summary>校准、耳返和开口对齐有什么区别？</summary><p id="timingClock"></p>'+
    '<p>录音补偿只改变录下来的位置。耳返是实时听到自己的声音，若有明显回声，可以关掉软件耳返或使用有线监听。</p>'+
    '<p>只想修一句时，在时间线选中人声并框选同一句，再点「智能对齐」。它会移动整条所选人声，不会更改设备校准。逐句调整请用「漂移」。</p></details>'+
    '<div class="foot"><small id="timingHint"></small><button class="secondary" id="latencyCancel">取消</button><button id="latencyApply" class="primary">应用校准</button></div></div>');
  const panel=$('latencyPanel'),num=$('latencyNumber'),range=$('latencyRange'),status=$('latencyStatus'),scope=$('latencyScope');
  const confirm=$('latencyLast'),apply=$('latencyApply');
  const active=()=>panel.isConnected&&$('panel').open&&owner===projects.session;
  const message=(text,error=false)=>{
    if(!active())return;
    status.textContent=text;status.classList.toggle('error',error);
  };
  const audition=last.length?latencyAudition(last,text=>message(text,true)):null;
  const usable=()=>last.length>0&&last.every(t=>state.tracks.includes(t)&&timingKey61(t)===route.key&&!editLocked(t));
  const mode=kind=>({auto:'一键测量',clap:'跟拍估算',manual:'手动设置'})[kind]||'尚未校准';
  const instructions='一键测量会短暂开麦并播放五声测试音。把耳机靠近麦克风，保持舒适音量。收不到测试音时，选跟拍校准，先听两拍，再跟拍五次。';
  const update=()=>{
    const base=details.measuredMs,hasBase=Number.isFinite(base),delta=ms-(hasBase?base:0);
    $('latencyDevices').textContent=route.label;
    $('timingBase').textContent=hasBase?base+' ms':'未测量';
    $('timingQuality').textContent=hasBase?(details.hits&&Number.isFinite(details.spread)?details.hits+'/5 · 波动 '+details.spread+' ms':mode(details.probe)):'可直接手调';
    $('timingQuality').title=details.measuredAt?new Date(details.measuredAt).toLocaleString():'';
    $('timingFine').textContent=(delta>0?'+':'')+delta+' ms';
    $('timingTrim').textContent=hasBase?'相对测量值':'从零开始';
    $('latencyValue').textContent=latencyDescription(ms);
    $('latencySource').textContent=mode(method)+(hasBase&&delta?' · 已微调':'');
    $('timingMeasured').hidden=!hasBase||!delta;
    $('timingDevice').hidden=!saved.global||saved.global.ms===ms&&saved.global.method===method&&!saved.project;
    $('timingDevice').textContent=saved.global?'用本机值 '+saved.global.ms+' ms':'';
    $('timingHint').textContent=scope.value==='project'?'仅此工程的新录音':'按输入、输出和通道保存';
    if(!confirm)return;
    const ok=usable(),residual=last.some(t=>timingResidual61(t));
    if(!ok)confirm.checked=false;
    confirm.disabled=!ok||!!room.latencyRun;
    if(confirm.checked)$('timingHint').textContent=scope.value==='project'?'更新本次及此工程新录音':'更新本次并记住设备';
    apply.textContent=confirm.checked?'应用并对齐':'应用校准';
    $('latencyAfter').disabled=!ok||!!room.latencyRun;
    $('timingConsent').textContent=residual?'用设备补偿替换本次开口对齐，可撤销':'同时更新本次录音，可撤销';
    $('timingMove').textContent=!ok?(last.some(t=>editLocked(t))?'轨道已锁定，保留原位。':'原录音的设备不同或未标记，保留原位。'):
      last.map(t=>t.name+' · 已用 '+(t.latencyMs||0)+' ms · '+timingMovement61(timingDelta61(t,ms))).join('　');
  };
  const set=(value,manual=true)=>{
    audition?.stop();
    ms=Math.round(clamp(value,-250,1000));
    if(manual)method=Number.isFinite(details.measuredMs)?details.probe:'manual';
    num.value=range.value=ms;rangeFill(range);num.removeAttribute('aria-invalid');apply.disabled=false;
    update();
  };
  const loadProfile=p=>{
    method=p?.method||'';details=timingInfo61(p);
    // A legacy calibration has no quality record. Keep the original value
    // but never invent a new accuracy rating or timestamp for it.
    if(!Number.isFinite(details.measuredMs)&&['clap','auto'].includes(method))details={measuredMs:p.ms,probe:method};
    set(p?.ms||0,false);
  };
  const report=(text,result,current,error=false)=>{
    if(!active())return;
    if(result?.ok&&current&&room.latencyRun){
      const changed=route.key!==current.key;
      route=current;saved=timingOrigin61(route);measured=true;
      if(changed&&saved.project)scope.value='project';
      method=room.latencyRun.method;
      details={measuredMs:Math.round(result.ms),hits:result.hits,spread:Math.round(result.spread*10)/10,probe:method,measuredAt:Date.now()};
      if(confirm)confirm.checked=false;
      set(details.measuredMs,false);
    }
    message(text,error);
  };
  const busy=on=>{
    if(!active())return;
    for(const id of ['latencyAuto','latencyClap'])$(id).hidden=on;
    for(const id of ['latencyMinus','latencyPlus','timingMinus','timingPlus','latencyRange','latencyNumber','latencyReset','latencyApply','timingDevice','timingMeasured','latencyScope'])$(id).disabled=on;
    if(on)audition?.stop();
    if(audition){$('latencyBefore').disabled=on;$('latencyAfter').disabled=on||!usable();confirm.disabled=on||!usable()}
    $('latencyStop').hidden=$('latencyProgress').hidden=!on;$('latencyProgress').value=0;
    if(!on)apply.disabled=!num.value||!num.validity.valid;
  };
  const test=async kind=>{busy(true);try{await runLatencyTest(kind,report)}finally{if(!room.latencyRun)busy(false)}};
  if(audition){
    $('latencyBefore').onclick=()=>audition.play(false,ms);
    $('latencyAfter').onclick=()=>{if(usable())audition.play(true,ms)};
  }
  $('latencyAuto').onclick=()=>test('auto');$('latencyClap').onclick=()=>test('clap');
  $('latencyStop').onclick=()=>{stopLatencyRun(room.latencyRun);busy(false);message('已停止。之前保存的校准值未改动。')};
  for(const [id,d] of [['latencyMinus',-5],['latencyPlus',5],['timingMinus',-1],['timingPlus',1]])$(id).onclick=()=>set(ms+d);
  range.oninput=()=>set(+range.value);
  num.oninput=()=>{
    const valid=num.value!==''&&num.validity.valid;
    apply.disabled=!valid;num.setAttribute('aria-invalid',String(!valid));audition?.stop();
    if(valid){ms=+num.value;method=details.probe||'manual';range.value=ms;rangeFill(range);update()}
  };
  num.onchange=()=>{if(num.value&&num.validity.valid)set(+num.value);else message('请输入 −250 到 1000 之间的整数毫秒。',true)};
  $('timingMeasured').onclick=()=>set(details.measuredMs);
  $('timingDevice').onclick=()=>{loadProfile(saved.global);message('已载入本机校准值，确认应用后生效。')};
  $('latencyReset').onclick=()=>{details={};set(0);message('归零后新录音不补偿，点击取消可保留原设置。')};
  scope.onchange=update;if(confirm)confirm.onchange=update;
  $('latencyCancel').onclick=closePanel;
  apply.onclick=()=>{
    if(room.latencyRun||!active()||!num.value||!num.validity.valid)return;
    const actual=latencyRoute(),planned=latencyRoute(true);
    if(actual.selection!==route.selection||planned.selection!==origin.selection||
       (actual.key!==route.key&&(!measured||room.mic?.ready||planned.key!==origin.key))||
       (planned.key!==origin.key&&planned.key!==route.key)){
      message('输入或输出设备已切换。保留原校准，请关闭窗口后再测。',true);return;
    }
    try{
      if(confirm?.checked)latencyMoveTracks(last,ms,route);
      if(measured)timingResolved61={actual:route,planned:planned.key};
      const persisted=saveLatencyProfile(route,ms,method||'manual',details,scope.value);
      paintLatency();closePanel();
      if(confirm?.checked){renderLanes();roomTransport()}
      toast((persisted?(scope.value==='project'?'本工程已保存':'设备校准已保存'):'本次有效，未能写入本机')+' · '+timingStatus61(ms));
    }catch(e){message(e.message,true)}
  };
  $('panel').addEventListener('close',()=>{audition?.stop();stopLatencyRun(room.latencyRun)},{once:true});
  scope.value=saved.project?'project':'device';loadProfile(saved.profile);
  const queue=timingQueue61(),plugin=liveActive47()?.lag||0;
  $('timingClock').textContent=(nativeDesktop?'系统队列 '+(queue==null?'待测':queue+' ms')+'，已由录音时钟处理。':'浏览器输出估计 '+(queue==null?'待测':queue+' ms')+'，已包含在往返测量里。')+
    (plugin?'实时插件 '+Math.round(plugin*1000/ac.sampleRate)+' ms，由伴奏时钟处理。':'')+'这些数值都不用再加进总补偿。'+
    (isHead(route)?'蓝牙耳机切换通话模式或更换输入设备后，建议重新测量。':'');
  message((saved.different?'本工程与本机值不同，请确认保存范围。':'')+instructions);
}
