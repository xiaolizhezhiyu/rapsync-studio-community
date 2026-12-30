// Each block is timestamped on the same AudioContext clock as the backing.
// Capture stays dry in the project file. A separate, user-controlled monitor
// send lets the performer hear the live input without changing the recording.
let captureModule=null;
const pcmProcessor=`${CuePitch39.toString()}
class DryCapture extends AudioWorkletProcessor {
  constructor(o){
    super();
    this.route=o.processorOptions.route;
    this.cue=[new CuePitch39(sampleRate),new CuePitch39(sampleRate)];this.settings=[];
    this.size=0;this.reported=0;this.done=false;
    this.a=new Float32Array(2048);
    this.b=this.route==='pair'?new Float32Array(2048):null;
    this.port.onmessage=e=>{
      if(e.data?.op==='tune'){
        this.settings=e.data.settings;
        this.cue.forEach((p,i)=>{if(!this.settings[i])p.reset()});
      }
      if(e.data==='stop'){this.done=true;this.flush();this.port.postMessage('end')}
    };
  }
  flush(){
    if(!this.size)return;
    const a=this.a.slice(0,this.size),b=this.b?.slice(0,this.size);
    this.port.postMessage({frame:this.first,a,b},b?[a.buffer,b.buffer]:[a.buffer]);
    this.size=0;
  }
  process(inputs,outputs){
    if(this.done)return false;
    // Silence and disconnected quanta must not slide later samples into an earlier packet.
    if(this.size&&this.first+this.size!==currentFrame)this.flush();
    const channels=inputs[0];
    if(!channels.length)return true;
    if(this.reported!==channels.length){
      this.reported=channels.length;this.port.postMessage({channels:this.reported});
    }
    const left=channels[0],right=channels[1],mix=this.route==='mono'&&right;
    if(!this.size)this.first=currentFrame;
    if(this.size+left.length>this.a.length){this.flush();this.first=currentFrame}
    for(let i=0;i<left.length;i++){
      const j=this.size+i;
      this.a[j]=mix?(left[i]+right[i])*.5:this.route==='right'?(right?.[i]??0):left[i];
      if(this.b)this.b[j]=right?.[i]??0;
      if(outputs?.[0]?.[0]){
        outputs[0][0][i]=this.cue[0].tick(this.a[j],this.settings[0]);
        if(outputs[0][1])outputs[0][1][i]=this.b?this.cue[1].tick(this.b[j],this.settings[1]):outputs[0][0][i];
      }
    }
    this.size+=left.length;
    if(this.size===this.a.length)this.flush();
    return true;
  }
}
registerProcessor('dry-capture',DryCapture);`;
const stopStream=stream=>stream?.getTracks().forEach(t=>t.stop());
const staleInput=()=>new DOMException('已取消','AbortError');
function micMessage(e,cam=false){
  if(cam&&nativeDesktop&&e.name==='NotAllowedError')return '未取得摄像头权限。请在 Windows 设置 → 隐私和安全性 → 相机里允许桌面应用访问相机。';
  if(e.name==='NotAllowedError')return '未取得'+(cam?'摄像头':'麦克风')+'权限，请在浏览器或系统设置中允许访问后重试。';
  if(!cam&&e.name==='OverconstrainedError'&&$('micDevice')?.value)return '所选输入设备当前不接受这组录音参数。请先改用单声道，再重新选择蓝牙耳机麦克风。';
  if(e.name==='NotFoundError'||e.name==='OverconstrainedError')return '未找到所选'+(cam?'摄像头':'输入设备')+'，请重新连接或切换设备。';
  if(e.name==='NotReadableError')return '设备正被占用或无法启动，请关闭其他占用设备的软件后重试。';
  if(e.name==='Error'&&e.message)return e.message;
  return '未能打开'+(cam?'摄像头':'麦克风')+'，请检查设备和权限。';
}
function handleInputSamples(mic,data){
  const t=state.recording;
  if(mic===room.mic){updateMeter(data);if(room.retro62)pushRetro62(mic,data)}
  if(room.latencyRun)collectLatencySamples(mic,data);
  if((t?.started||t?.lead)&&!t.captureClosed&&t.mic===mic&&data.frame+data.a.length>t.startFrame){
    t.chunks.push(data);
    rescueSample(t,data);
    if(!t.finishing)appendLivePeaks(t,data);
  }
}
function releaseInput(){
  if(room.retro62)forgetRetro62();
  room.micToken++;
  const mic=room.mic;
  room.mic=null;room.pendingMic=false;
  cueReset39();clearMeter();if(!mic)return Promise.resolve();
  mic.track.onended=null;
  if(!nativeDesktop&&isHead(mic.webInput))browserDevicesChanged(300);
  const closed=mic.close();stopStream(mic.stream);return closed;
}
async function connectInput(){
  if(room.mic?.ready&&room.mic.track.readyState==='live')return room.mic;
  if((!nativeDesktop&&!navigator.mediaDevices?.getUserMedia)||!ac.audioWorklet)throw Error('请用支持本机录音的新版 Edge 或 Chrome 打开。');
  const token=++room.micToken,testing=nativeDesktop&&previewAudio?.input;
  const route=testing?'mono':$('micRoute').value,device=testing?previewAudio.mic:$('micDevice').value;
  const requested=route==='mono'?1:2;
  const check=()=>{if(token!==room.micToken||(!room.active&&!(nativeDesktop&&previewAudio?.input)))throw staleInput()};
  room.pendingMic=true;roomTransport();
  let stream,mic;
  try{
    if(nativeDesktop)return await windowsSound.startMic(device,route,check);
    await ac.resume();check();
    if(!captureModule)captureModule=ac.audioWorklet.addModule('data:text/javascript;charset=utf-8,'+encodeURIComponent(pcmProcessor)).catch(e=>{captureModule=null;throw e});
    await captureModule;check();
    if(inputRefresh)await inputRefresh;check();
    const base={echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:{ideal:requested}};
    const attempts=[];
    if(device){
      attempts.push({...base,deviceId:{exact:device}});
      // Bluetooth HFP microphones commonly expose only one channel and reject
      // an ideal stereo request while still working with a relaxed constraint.
      attempts.push({deviceId:{exact:device},channelCount:{ideal:1}});
      attempts.push({deviceId:{exact:device}});
    }else{
      attempts.push(base,{});
    }
    let lastError;
    for(const audio of attempts){
      try{stream=await navigator.mediaDevices.getUserMedia({audio,video:false});break}
      catch(e){lastError=e;check();if(!['OverconstrainedError','NotReadableError'].includes(e.name))throw e}
    }
    if(!stream)throw lastError||Error('未能打开输入设备');
    check();
    const track=stream.getAudioTracks()[0];
    if(!track||track.readyState!=='live')throw Error('麦克风已断开，请重新连接。');
    const src=ac.createMediaStreamSource(stream),monitor=ac.createGain();
    // Do not send live microphone audio to the old sink while a Bluetooth
    // headset is still switching into its capture profile.
    monitor.gain.value=0;
    const node=new AudioWorkletNode(ac,'dry-capture',{numberOfInputs:1,numberOfOutputs:1,channelCountMode:'max',outputChannelCount:[2],processorOptions:{route}});
    let end,report;
    const done=new Promise(resolve=>end=resolve),detected=new Promise(resolve=>report=resolve);
    mic=room.mic={stream,track,ready:false,route,monitor,cueNode:node,close:async()=>{
      if(mic.closing)return;mic.closing=true;report(0);
      node.port.postMessage('stop');
      await Promise.race([done,new Promise(ok=>setTimeout(ok,600))]);
      src.disconnect();node.disconnect();monitor.disconnect();node.port.close();
    }};
    const needsPair=route==='pair'||route==='right';
    function lost(message){
      if(room.mic!==mic)return;
      if(state.recording)finishTake(message);
      else{releaseInput();roomError(message);roomTransport()}
    }
    node.onprocessorerror=()=>lost('录音处理已中断，请重新试音。');
    track.onended=()=>lost('麦克风已断开，请检查输入设备。');
    node.port.onmessage=e=>{
      const data=e.data;
      if(data==='end'){end();return}
      if(data.channels){
        report(data.channels);
        if(mic.ready&&needsPair&&data.channels<2)lost('第二路输入已断开。');
        return;
      }
      handleInputSamples(mic,data);
    };
    // One branch goes to the dry recorder. The other is a live monitor send
    // into the normal master bus, so the monitor volume and mute still work.
    src.connect(node);node.connect(monitor);monitor.connect(bus);
    const n=await Promise.race([detected,new Promise(ok=>setTimeout(()=>ok(0),2800))]);check();
    if(!n)throw Error('未检测到输入，请检查麦克风连接后重试。');
    if(needsPair&&(n<2||track.getSettings?.().channelCount===1))throw Error('当前设备只提供一个输入通道。请选「单声道」逐轨叠录，或切换到双通道声卡。');
    mic.channels=n;
    const actual=track.getSettings?.().deviceId;
    const devices=await refreshInputs();check();
    await matchOutputDevice(actual||device,devices||room.audioDevices||[],track);check();
    mic.ready=true;room.pendingMic=false;monitor.gain.value=room.micMonitor?cueLevel62("mic"):0;
    roomTransport();return mic;
  }catch(e){
    if(nativeDesktop&&token===room.micToken&&room.mic?.native)await releaseInput();
    else if(mic&&mic===room.mic)await releaseInput();
    else if(stream)stopStream(stream);
    if(token===room.micToken)room.pendingMic=false;
    throw e;
  }
}
async function tryInput(){
  if(state.recording||state.busy)return;
  roomError('');
  if(room.mic||room.pendingMic){try{await releaseInput();await refreshInputs()}catch(e){deviceError(e)}roomTransport();return}
  try{await connectInput()}catch(e){if(e.name!=='AbortError')roomError(micMessage(e))}
  if(room.active)roomTransport();
}
function videoCapture(t){
  const mime=window.MediaRecorder&&['video/webm;codecs=vp8','video/webm;codecs=vp9','video/mp4'].find(s=>MediaRecorder.isTypeSupported(s));
  if(!mime||!state.cam?.active)throw Error('摄像头当前不可录制，请关闭摄像头后重试。');
  const stream=new MediaStream(state.cam.getVideoTracks());
  const data=stream.getVideoTracks()[0]?.getSettings?.()||{};
  const pixels=(data.width||1280)*(data.height||720);
  const bitrate=Math.round(clamp(pixels*(data.frameRate||30)*.115,1800000,16000000));
  const rec=t.rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:bitrate});
  const parts=[];
  t.video=new Promise(ok=>{
    rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
    rec.onstop=()=>ok(parts.length?new Blob(parts,{type:mime}):null);
    rec.onerror=()=>{
      ok(null);
      if(state.recording===t&&!t.finishing){
        t.rec=null;
        roomError('摄像头录像已中断，人声仍在录制。');camPaintControls();
      }
    };
  });
}
async function countIn(t){
  const choice=t.punch39?'lead':(t.loop46?.lead??$('countMode').value),mode=choice==='lead'?4:Number(choice);
  const n=Math.abs(mode),period=mode<0?1:60/bpmAt(t.start);
  const first=ac.currentTime+.055;
  let target=first+n*period;
  t.clicks=[];
  if(!n)return target;
  t.counting=true;roomTransport();
  if(choice==='lead'&&t.start>=.15){
    const before=Math.min(t.start,n*period);
    t.lead=true;state.time=t.start-before;play();
    target=timingAnchor61(t,anchor+before);
  }else for(let i=0;i<n;i++)t.clicks.push(clickBeat(first+i*period,i));
  $('countdown').hidden=false;
  while(ac.currentTime<target-.046){
    if(t.finishing||state.recording!==t)return;
    const left=clamp(Math.ceil((target-ac.currentTime)/period),1,n);
    if(left!==t.lastCount){$('countdown').textContent=left;t.lastCount=left}
    await new Promise(ok=>setTimeout(ok,18));
  }
  return target;
}
async function beginTake(replace=[],trial=false,punch39=null,loop46=null){
  if(!room.active||room.editDrag||state.recording||room.pendingMic||room.pendingCam||state.busy||$('panel').open)return;
  if(room.range&&room.range[1]-room.range[0]<.199999){roomError('剪辑区间短于 0.2 秒，请先清除或扩大选区再录音。');return}
  pause();roomError('');
  if(room.range)seek(room.range[0]);
  else if(state.time>state.duration-.2)seek(0);
  if(trial&&!room.range&&state.time<.02){
    const onset=state.groups.find(g=>Number.isFinite(g.time)&&g.time>0&&g.time<state.duration-2)?.time;
    if(onset>1.5)seek(Math.max(0,onset-.35));
  }
  const start=state.time,end=trial?Math.min(state.duration,recordEnd(start),start+15):recordEnd(start);
  if(end-start<.199999){roomError('当前段落剩余不足 0.2 秒，请将起点向前移动或取消「录至段尾」。');return}
  if(room.retro62)forgetRetro62();
  const t={roles:armedRoles(),start,end,fitTrial:trial,punch39,loop46,chunks:[],midiEvents:[],peaks:[[],[]],started:false,withCam:!!state.cam&&camPrefs.capture,videoMirror:camPrefs.mirror,replace};
  checkRecordingSpace((end-start)*(loop46?loop46.rounds-loop46.passes.length:1),t.roles.length);
  t.polish=t.roles.map(role=>vpNewTake(role,start));
  t.armTone=t.roles.map((_,ch)=>recordingTone(ch));
  t.armSingers=t.roles.map((_,ch)=>inputSinger(ch));
  // Freeze the choice at record start. Retakes inherit the original track.
  t.harmonyRacks=t.roles.map((role,ch)=>harmonyRack(harmonyInput(ch,role)?.id));
  t.destination=trial||replace.length?null:captureDestination();
  t.armBypass=t.roles.map((role,ch)=>armFxOff(ch,role));
  t.view={zoom:room.zoom,left:room.left,follow:room.follow,reviewing:room.reviewing};
  room.reviewing=false;
  state.recording=t;room.follow=!room.followOff;
  if(viewLength()>28)room.zoom=clamp(2**Math.ceil(Math.log2(state.duration/28)),1,maxZoom());
  room.left=clamp(start-viewLength()*.14,0,state.duration-viewLength());
  roomTransport();renderLanes(true);
  try{
    // Prepare cached pages while opening the device. Never add file I/O
    // to the interval between the count-in anchor and the first sample.
    primeDisk47(t.start);
    await Promise.all(state.tracks.filter(needsTrackAudio).map(prepareTrackAudio));
    if(state.recording!==t||t.finishing)return;
    vpPrimeTracks();
    t.mic=await connectInput();
    if(state.recording!==t||t.finishing)return;
    await ensureMonitorOutput();if(state.recording!==t||t.finishing)return;
    // Resolve only once, after opening the mic has selected the actual Bluetooth profile.
    t.devices=projectDeviceConfig(true);t.cameraInfo=camTakeInfo();
    const actualRoute=latencyRoute(),plannedRoute=latencyRoute(true);
    timingResolved61={actual:actualRoute,planned:plannedRoute.key};
    t.calibration=projectLatencyCalibration();
    const timing=timingPlan61(t.calibration?.ms);
    t.latencyMs=timing.ms;t.captureShift=timing.captureShift;t.placement=timing.offset;
    t.createdAt=Date.now();
    if(t.start+t.placement>=state.duration)throw Error('延后补偿超出歌曲末尾，请把录音起点向前移动。');
    const backing=referenceTrack([],true);
    if(state.muted||!state.level)roomError('总监听已静音。点击下方耳机图标恢复声音。');
    else if(backing&&!cueFactor62(backing))roomError('录音控制里的伴奏监听为零，请调高「耳机混音 → 伴奏」。');
    else if(backing&&!mixValue(backing))roomError('伴奏轨当前静音，请检查伴奏音量和独听设置。');
    else if(nativeDesktop){
      const outputId=windowsSound.outputId;
      windowsSound.call('volume',outputId).then(v=>{
        if(state.recording===t&&!t.finishing&&outputId===windowsSound.outputId&&$('roomError').hidden&&v&&(v.muted||!v.level))
          roomError('Windows 所选输出已静音或音量为零。录音仍在继续，请检查系统音量。');
      }).catch(()=>{});
    }
    if(t.withCam){
      try{videoCapture(t)}
      catch(e){t.rec=null;t.video=null;roomError('摄像头无法录像，继续录制人声。'+(e.message||''))}
    }
    const target=await countIn(t);
    if(state.recording!==t||t.finishing)return;
    t.counting=false;$('countdown').hidden=true;
    if(t.rec){
      try{t.rec.start(500);t.videoAt=ac.currentTime}
      catch{t.rec=null;t.video=null;releaseCamera();roomError('相机未能开始录制，继续保留独立人声。')}
    }
    // No other preview can start between anchor selection and the first block.
    if(!t.lead)play(target);
    if(!state.playing)throw Error('伴奏未能启动，请重试。');
    if(!t.lead)timingAnchor61(t,anchor);
    t.ioStart=windowsSound?.counters();
    t.started=true;
    roomTransport();roomTime();
  }catch(e){
    if(t.finishing||state.recording!==t)return;
    await finishTake(e.name==='AbortError'?'':micMessage(e));
  }
}
function assembleDry(t,length,which,rate=ac.sampleRate){
  const b=ac.createBuffer(1,length,rate),dest=b.getChannelData(0);
  let copied=0;
  for(const data of t.chunks){
    const chunk=which?data.b:data.a;
    if(!chunk)continue;
    copied+=copyCaptureBlock(dest,chunk,data.frame-t.startFrame-(t.captureShift||0));
  }
  if(!copied)throw Error('没有收到第 '+(which+1)+' 路麦克风音频，请检查输入。');
  return b;
}
async function finishTake(note=''){
  const t=state.recording;if(!t||t.finishing)return;
  t.finishing=true;
  t.clicks?.forEach(o=>{try{o.stop()}catch{}});
  $('countdown').hidden=true;
  pause();const end=Math.min(state.time,t.end);
  roomTransport();
  // Keep capture open long enough for the last delayed syllable. The take
  // still has the original region length, including a punch at song end.
  if(!note)await timingDrain61(t,end);
  t.ioEnd=windowsSound?.counters();
  if(t.rec?.state==='recording'){try{t.rec.stop()}catch{}}
  // The next pass reuses the exact hardware session. Holding the same mic
  // avoids a Bluetooth profile switch and keeps the calibrated timebase.
  const keep46=!!t.loop46&&loopCan46(t,end,note);
  const keepAgain=!!t.again62&&!note&&t.mic?.ready&&room.mic===t.mic&&t.mic.track?.readyState==='live';
  const closed=keep46||keepAgain?Promise.resolve():releaseInput();if(!keep46&&!keepAgain)releaseCamera();
  if(t.rescue)t.rescue.info.end=end;
  flushRescue(t);
  let added=[];
  try{
    await closed;
    // Freeze the suffix before reading any disk pages. Loop passes can
    // still share a running device, but later input belongs to the next pass.
    t.captureClosed=true;flushRescue(t);
    const length=Math.round((end-t.start)*ac.sampleRate);
    if(!t.started||length<ac.sampleRate*.2){
      if(!note)toast(t.started?'录制不足 0.2 秒，未添加音轨。':'录制已取消');
      return;
    }
    const audio=await materializeCapture(t,length,ac.sampleRate,(done,total)=>{
      if(state.recording===t&&room.active)$('roomStatus').textContent='整理录音 '+Math.floor(100*done/total)+'%';
    });
    await checkDry62(audio);
    const next=state.takes.reduce((n,s)=>Math.max(n,s.serial||0),state.takes.length)+1;
    added=t.roles.map((role,i)=>{
      const b=audio.buffers[i];
      const name=role+' · 录制 '+pad(next+i);
      const tr=track(name,role,b,1,false,t.start+t.placement);
      tr.latencyMs=t.latencyMs;
      const old=t.replace[i];
      tr.polish=old?vpSafe(old.polish):vpSafe(t.polish?.[i]);
      tr.singer=old?old.singer||'':t.armSingers[i];
      if(old){tr.route64=storedRoute64(old.route64);tr.automation=historyClone(old.automation);tr.macro=trackMacro(old);tr.voiceFit=vfSafeFit(old.voiceFit);tr.voiceColor=vcSafe(old.voiceColor);tr.pan=old.pan;tr.profile=old.profile;tr.volume=old.volume;tr.fxBypass=!!old.fxBypass;tr.bypassVoiceTools=!!old.bypassVoiceTools;tr.fitFollowsTrack=!!old.fitFollowsTrack;tr.rack=safeRack(old.rack);tr.pluginChain=old.pluginChain?.slice()??null}
      if(!old){tr.fxBypass=t.armBypass[i];if(t.harmonyRacks?.[i])tr.rack=t.harmonyRacks[i]}
      const tone=t.armTone[i];
      tr.autoTone={...autoToneDefaults(),enabled:tone!=='off',mode:tone==='midi'?'midi':'scale',key:autoToneKey().label,scale:autoToneKey().scale,followSong:true,midiOrigin:t.start,events:t.midiEvents.slice(),...tonePresetSettings(tone)};
      if(!old)v60PrepareTake(tr,t,i);
      if(t.loop46&&old?.autoTone)tr.autoTone={...historyClone(old.autoTone),midiOrigin:t.start,events:t.midiEvents.slice()};
      return tr;
    });
    const video=t.video?await Promise.race([t.video,new Promise(ok=>setTimeout(()=>ok(null),4000))]):null;
    // Replace only after successful capture. An aborted retake changes no old track.
    const punch=t.punch39&&t.replace[0];
    const join=punch&&t.punch39.join&&!note&&!editLocked(punch)&&state.tracks.includes(punch);
    const rest=join?punchRemaining39(punch,t.start,end):null;
    const partial46=t.loop46&&t.replace.length&&(note||end<t.end-.00001);
    // Keep the previous good take in the mix if a retake loses its input.
    t.protected62=!punch&&!t.loop46&&t.replace.length>0&&!!(note||
      audio.reports.some(r=>r.level.peak<.00032||r.missing>=r.rate*.005||r.io?.gaps||r.io?.drops||r.io?.inputChanged));
    historyBegin(t.loop46?'循环录制 · 第 '+(t.loop46.passes.length+1)+' 遍':punch?'局部重录':'录制人声');
    if(join){
      if(rest.length)replacePieces(punch,rest);
      else{punch.mute=true;punch.solo=false}
      const tr=added[0],fade=Math.min(Math.round(tr.buffer.sampleRate*.009),Math.floor(tr.buffer.length/3));
      tr.regions=[{id:1,at:0,from:0,frames:tr.buffer.length,fadeIn:fade,fadeOut:fade}];
      t.punch39.joined=true;
    }else if(partial46||t.protected62)for(const tr of added)tr.mute=true;
    else if(!punch)for(const old of t.replace){old.mute=true;old.solo=false}
    else if(note)added[0].mute=true;
    const solo=state.tracks.some(s=>s.solo);
    for(const tr of added)tr.solo=solo&&!tr.mute;
    const dest=t.destination,index=state.tracks.indexOf(dest);
    if(index>=0&&added.length===1&&dest.blank&&!trackFrames(dest)&&!editLocked(dest)){
      const tr=added[0];tr.id=dest.id;tr.name=dest.name;tr.pan=dest.pan;tr.volume=dest.volume;
      if(dest.polish)tr.polish=vpSafe(dest.polish);
      tr.route64=storedRoute64(dest.route64);tr.automation=historyClone(dest.automation);tr.macro=trackMacro(dest);tr.voiceFit=vfSafeFit(dest.voiceFit);tr.voiceColor=vcSafe(dest.voiceColor);tr.rack=tr.rack||safeRack(dest.rack);tr.pluginChain=dest.pluginChain?.slice()??null;
      tr.singer=dest.singer||tr.singer;tr.profile=dest.profile||'';tr.locked=false;
      tr.bypassVoiceTools=!!dest.bypassVoiceTools;tr.fitFollowsTrack=!!dest.fitFollowsTrack;
      tr.fxBypass=dest.fxBypass||tr.fxBypass;if(dest.autoTone?.enabled&&!tr.autoTone.enabled)tr.autoTone=historyClone(dest.autoTone);
      state.tracks[index]=tr;room.captureTrack=null;room.selectedClip={track:tr.id,id:1};
    }else state.tracks.push(...added);
    for(const tr of added)if(tr.autoTone?.enabled||vcActive(tr))autoToneChanged(tr);
    const takes=added.map((tr,i)=>({track:tr,video:i?null:video,serial:next+i,batch:next,route:t.mic.route,channel:i,
      cameraInfo:t.cameraInfo,videoMirror:t.videoMirror,videoLead:timingVideo61(t),createdAt:t.createdAt||Date.now(),device:t.mic.device?.label||t.mic.track?.label||t.devices?.micLabel||'',
      captureReport:audio.reports[i],devices:t.devices,latencyMs:t.latencyMs,calibration:t.calibration,mix:projectTakeMix(tr,i,t.armTone[i])}));
    const health=takes.map(take=>takeHealthStatus(take.captureReport));
    if(health.includes('input'))t.qualityNote='本次录音检测到输入异常。已保留收到的干声，请在录音历史中检查。';
    else if(health.includes('monitor'))t.qualityNote='本次监听出现异常，请在录音历史中检查干声。';
    else t.qualityNote=takeLevelNote62(audio.reports);
    state.takes.unshift(...takes);state.unsavedTakes=true;
    historyCommit();
    $('takesBtn').classList.add('ready');
    state.lastRegion=[roundTime(t.start),roundTime(end)];
    if(video&&!keep46){try{await useMedia(video,added[0].offset-takes[0].videoLead,t.videoMirror,added[0])}catch{takes[0].video=null}}
    if(t.withCam&&!takes[0].video&&!note)note='没有可用的相机画面，已保留本次人声。';
    room.last=t.protected62?t.replace:added;
    room.lastRoute=t.mic.route;
    room.lastDevice=$('micDevice').value;
    room.lastLimit=$('endSection').checked;
  }catch(e){note=e.message||'当前录音未能加入工程。';added=[]}
  finally{
    flushRescue(t);
    t.chunks=[];state.recording=null;paintLocalStatus();
    seek(t.start);afterTake(added,t);
    if(note)roomError(note);
    else if(added.length&&t.qualityNote&&!keep46)roomError(t.qualityNote);
    const saved=added.length?saveTakeVersion(added):null;
    closeRescue(t,saved,!t.started||(!note&&end-t.start<.2));
    if(t.loop46)loopNext46(t,added,end,note,keep46);
    if(keepAgain)continueAgain62(t,t.protected62?[]:added,note);
    if(t.fitTrial&&added.length&&!note&&room.active&&!$('panel').open){
      if(t.fitTrial.profile60)v60AfterTrial(added[0],t.fitTrial);else openVoiceFit(added[0]);
    }
  }
}
function takeSetup(take){
  const d=take.devices,m=take.mix;
  if(!d&&!m)return '';
  const route=take.route==='pair'?(take.channel?'双路 · 输入 2':'双路 · 输入 1'):
    ({mono:'单声道',left:'左声道',right:'右声道'})[take.route];
  const tone=m?.tone?toneRecordName(m.tone):'';
  const rows=[['输入',take.device||d?.micLabel],['输出',d?.outputLabel],['摄像头',take.cameraInfo],['录音通道',route],
    ['采样率',d?.sampleRate?d.sampleRate+' Hz':''],['混音',m?.name],['Auto Tone',tone],['MIDI',d?.midiLabel],
    ['录制时补偿',take.calibration?.unset?'未校准':Number.isFinite(take.latencyMs)?latencyDescription(take.latencyMs):''],
    ['当前轨道补偿',take.track?.latencyMs!==take.latencyMs?latencyDescription(take.track?.latencyMs||0):''],
    ['开口对齐',take.track&&timingResidual61(take.track)?timingMovement61(timingResidual61(take.track)):'']];
  return '<details class="takeSetup"><summary>录制设置</summary><dl>'+
    rows.filter(([,value])=>value).map(([label,value])=>'<dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd>').join('')+'</dl></details>';
}
function takesPanel(){
  const takes=state.takes;
  modal('录音历史','<div class="stack">'+(takes.length?'<p class="hint">这里保留每遍干声和录制设置。定位缺口会跳到缺口前半秒，点击播放即可回听。</p>':'<p class="hint">还没有录制。进入录音台录下一条人声，每次录制都可以独立混音。</p>')+
    takes.map((take,i)=>{
      const t=take.track;
      if(!take.url)take.url=URL.createObjectURL(projectAudioRecord(t.buffer).blob);
      const details=[take.createdAt?projectWhen(take.createdAt):'',take.mix?.name||'',Number.isFinite(take.latencyMs)?'补偿 '+take.latencyMs+' ms':'',
        state.tracks.includes(t)?'混音中':'已移出'].filter(Boolean).join(' · ');
      return '<div class="take"><div class="between"><strong>'+esc(t.name)+'</strong><small>'+t.buffer.duration.toFixed(1)+' 秒</small></div><small class="takeDetails">'+esc(details)+'</small>'+takeHealthMarkup(take,i)+takeSetup(take)+'<audio controls preload="none" src="'+take.url+'"></audio>'+
        '<div class="actions" style="margin-top:12px"><button class="chip" data-dry="'+i+'">保存干声</button>'+(take.video?'<button class="chip" data-cam="'+i+'">使用此画面</button>':'')+
        (!state.tracks.includes(t)?'<button class="chip" data-add="'+i+'">加回混音</button>':'')+'</div></div>';
    }).join('')+errBox+'<div class="foot"><button id="takeSave" class="secondary">保存项目</button><button class="primary" id="goRecord">进入录音台</button></div></div>');
  bindTakeHealth(takes);
  all('[data-dry]').forEach(b=>b.onclick=()=>{const t=takes[b.dataset.dry].track;download(makeWav(t.buffer),state.title+'_'+t.name+'.wav')});
  all('[data-cam]').forEach(b=>b.onclick=()=>action(b,async()=>{
    const t=takes[b.dataset.cam];await useMedia(t.video,(t.track.clipOrigin??t.track.offset)-(t.videoLead||0),t.videoMirror!==false,t.track);seek(t.track.offset);
    state.lastRegion=[roundTime(t.track.offset),roundTime(Math.min(state.duration,t.track.offset+trackDuration(t.track)))];$('panel').close();
  }));
  all('[data-add]').forEach(b=>b.onclick=()=>{historyAction('恢复录制音轨',()=>{state.tracks.push(takes[b.dataset.add].track);seek(current())});takesPanel()});
  $('goRecord').textContent=room.active?'返回录音台':'进入录音台';$('goRecord').onclick=()=>{closePanel();if(!room.active)recordPanel()};$('takeSave').onclick=()=>action($('takeSave'),saveLocalAndNotify);
}
$('record').onclick=()=>recordPanel();
$('takesBtn').onclick=()=>{pause();takesPanel()};
window.addEventListener('pagehide',()=>{
  if(room.latencyRun)stopLatencyRun(room.latencyRun);
  room.micToken++;room.camToken++;camAbortPending();stopStream(room.mic?.stream);stopStream(state.cam);
});
window.addEventListener('beforeunload',e=>{
  if(!nativeDesktop&&(state.recording||state.unsavedTakes||room.trackDirty||projects.session.rev>projects.session.saved||projects.session.saving||projects.session.error)){e.preventDefault();e.returnValue=''}
});
