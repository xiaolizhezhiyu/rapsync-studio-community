// Windows and HTML share the device picker. Windows supplies stable endpoint
// IDs and explicit connection states, the browser supplies its scoped IDs.
let inputRefresh=null,webSink=null,previewAudio=null;
const webRoute={id:'',choice:'',active:null,headset:null,blocked:false,serial:0,queue:Promise.resolve()};
const deviceLive=d=>d.status==null||d.status===1;
const deviceText=d=>d?.label||'未命名设备';
const routeStatus=d=>d?.status===2?'已禁用':deviceLive(d)?'已连接':'未连接';
const physicalDevices=(list,kind)=>list.filter(d=>d.kind===kind&&d.deviceId&&!['default','communications'].includes(d.deviceId));
function rememberDevices(){
  if(!nativeDesktop)return;
  try{
    localStorage.setItem('rapsync.windows.devices.v1',JSON.stringify({
      input:$('micDevice').value,output:room.outputDevice,manual:room.outputManual,
      label:room.audioDevices?.find(d=>d.deviceId===room.outputDevice)?.label||room.outputLabel||''
    }));
  }catch{}
  if(typeof paintLatency==='function')paintLatency();
}
function fillDevicePicker(select,list,kind,selected,missing=''){
  const input=kind==='audioinput',def=list.find(d=>d.kind===kind&&d.deviceId==='default');
  const main=input?'系统默认麦克风':'系统默认输出';
  const next=[new Option(def?.label?'默认 · '+def.label.replace(/^(default|默认)\s*[-–·]\s*/i,''):main,'')];
  const active=list.filter(d=>d.kind===kind&&d.deviceId&&d.deviceId!=='default'&&deviceLive(d));
  for(const [i,d] of active.entries())next.push(new Option(d.label||((input?'音频输入 ':'音频输出 ')+(i+1)),d.deviceId));
  if(nativeDesktop){
    for(const d of windowsSound.deviceList.filter(d=>d.kind===kind&&!deviceLive(d))){
      if(active.some(a=>sameHeadset(a,d))&&d.deviceId!==selected)continue;
      const opt=new Option(deviceText(d)+' · '+routeStatus(d),d.deviceId);opt.disabled=true;next.push(opt);
    }
  }
  if(selected&&!next.some(o=>o.value===selected)){
    const opt=new Option((missing||'上次选择的设备')+' · 未连接',selected);opt.disabled=true;next.push(opt);
  }
  const key=JSON.stringify(next.map(o=>[o.text,o.value,o.disabled]));
  if(select.dataset.deviceKey!==key){select.replaceChildren(...next);select.dataset.deviceKey=key}
  select.value=selected||'';
  select.title=select.selectedOptions[0]?.text||main;
}
function paintAudioRoute(){
  const outSel=$('outputDevice');if(!outSel)return;
  const id=outputPreference(),list=room.audioDevices||[];
  const target=nativeDesktop?windowsSound.target():webRoute.blocked?null:
    webRoute.active||list.find(d=>d.kind==='audiooutput'&&d.deviceId===(id||'default'));
  if([...outSel.options].some(o=>o.value===id))outSel.value=id;
  outSel.title=outSel.selectedOptions[0]?.text||'监听输出';
  const label=$('audioRouteStatus');if(!label)return;
  const name=target?.label?.replace(/^(default|默认)\s*[-–·]\s*/i,'')||'系统默认输出';
  const lost=(nativeDesktop||!!id||webRoute.blocked)&&!target;
  const note=lost?'输出未连接 · 点「设备」检查':nativeDesktop?(windowsSound.ready()?(target?.deviceId.startsWith('asio:')?'':'WASAPI · '):'输出 · ')+name:'输出 · '+name;
  label.textContent=note;label.title=note;label.dataset.lost=String(lost);
  if($('desktopDevices'))$('desktopDevices').title=note+' · 音频设备';
}
function loadDevicePreferences(list){
  if(!nativeDesktop||room.devicePrefsLoaded)return;
  room.devicePrefsLoaded=true;
  try{
    const stored=JSON.parse(localStorage.getItem('rapsync.windows.devices.v1')||'null');
    if(!stored)return;
    if(typeof stored.output==='string'&&stored.output.length<512){
      room.outputDevice=stored.output;room.outputManual=!!stored.manual;
      room.outputLabel=typeof stored.label==='string'?stored.label:'';
    }
    if(typeof stored.input==='string'&&stored.input.length<512)room.savedInput=stored.input;
  }catch{}
}
async function refreshInputs(unlock=false){
  if(inputRefresh){
    if(!unlock)return inputRefresh;
    await inputRefresh;
  }
  const job=(async()=>{
    let list=[];
    if(nativeDesktop)list=await windowsSound.scan();
    else{
      if(!navigator.mediaDevices?.enumerateDevices)throw Error('当前环境无法列出声音设备。');
      if(unlock&&!room.mic&&!room.pendingMic&&!state.recording){
        const probe=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
        try{list=await navigator.mediaDevices.enumerateDevices()}finally{stopStream(probe)}
      }else list=await navigator.mediaDevices.enumerateDevices();
    }
    room.audioDevices=list;
    loadDevicePreferences(list);
    const waiting=pendingProjectOutput();
    if(waiting&&list.some(d=>d.kind==='audiooutput'&&d.deviceId===waiting.output&&deviceLive(d))&&!room.outputPromise){
      if(!nativeDesktop)await browserOutput(waiting.output);
      room.outputDevice=waiting.output;room.outputLabel=waiting.outputLabel;room.outputManual=waiting.outputManual;
      projects.session.missingOutput=false;
      projects.session.routeNotice=projects.session.missingInput?'原麦克风未连接，录音前请检查输入。':'';
    }
    const input=$('micDevice'),chosen=room.savedInput??input.value;delete room.savedInput;
    fillDevicePicker(input,list,'audioinput',chosen);
    fillDevicePicker($('outputDevice'),list,'audiooutput',outputPreference(),pendingProjectOutput()?.outputLabel||room.outputLabel);
    paintAudioRoute();syncAudioPanel();
    return list;
  })();
  inputRefresh=job;
  try{return await job}
  catch(e){
    deviceError(e.name==='NotAllowedError'?'没有取得麦克风授权，设备名称可能被隐藏。':e);
    if(unlock||nativeDesktop)throw e;
    return room.audioDevices||[];
  }finally{if(inputRefresh===job)inputRefresh=null}
}
async function refreshAudioDevices(){
  if(state.recording||state.busy||room.scanning)return;
  roomError('');room.scanning=true;
  const b=$('refreshDevices');b.disabled=true;b.textContent='扫描中';
  try{
    const devices=await refreshInputs(true);
    const count=kind=>physicalDevices(devices,kind).filter(deviceLive).length;
    const message='检测到 '+count('audioinput')+' 个输入 · '+count('audiooutput')+' 个输出';
    if($('audioIssue'))$('audioIssue').textContent=message;else toast(message);
  }catch(e){deviceError(e.name==='NotAllowedError'?'请允许麦克风权限，再刷新设备。':e)}
  finally{room.scanning=false;b.textContent='刷新';b.disabled=!!state.recording||state.busy;roomTransport()}
}
async function openBrowserSink(id){
  if(typeof ac.setSinkId==='function'){
    await ac.setSinkId(id);return;
  }
  if(!HTMLMediaElement.prototype.setSinkId){
    if(id)throw Error('当前环境不能切换输出，请使用合拍桌面版或更改系统默认设备。');
    return;
  }
  if(!webSink){
    const stream=ac.createMediaStreamDestination(),el=new Audio();
    el.srcObject=stream.stream;webSink={stream,el,active:false};
  }
  const {el,stream}=webSink;
  if(!id){
    if(webSink.active){webGate.disconnect(stream);webGate.connect(ac.destination);el.pause();webSink.active=false}
    return;
  }
  await el.setSinkId(id);await el.play();
  if(!webSink.active){webGate.disconnect(ac.destination);webGate.connect(stream);webSink.active=true}
}
function browserOutput(id,device,choice=id,headset){
  const serial=++webRoute.serial;
  const active=device||room.audioDevices?.find(d=>d.kind==='audiooutput'&&d.deviceId===(id||'default'));
  // setSinkId may complete out of order on a Bluetooth profile change.
  const job=webRoute.queue.catch(()=>{}).then(async()=>{
    if(serial!==webRoute.serial)return;
    await openBrowserSink(id);
    if(serial!==webRoute.serial)return;
    Object.assign(webRoute,{id,choice,active,headset:headset||(isHead(active)?active:null),blocked:false});
    webGate.gain.value=1;
  });
  webRoute.queue=job;
  return job;
}
function blockBrowserOutput(){
  ++webRoute.serial;
  webGate.gain.value=0;webRoute.blocked=true;
  paintAudioRoute();
}
function browserTarget(list){
  const id=outputPreference();
  const input=room.mic?.webInput;
  const direct=list.find(d=>d.kind==='audiooutput'&&d.deviceId===(id||'default')&&deviceLive(d));
  const saved=webRoute.choice===id?webRoute.headset:null;
  const wanted=saved||direct||(id&&{deviceId:id,label:room.outputLabel});
  const talk=isHead(input)&&(!room.outputManual||sameHeadset(input,wanted));
  const headset=talk?input:isHead(wanted)?wanted:null;
  if(pendingProjectOutput())return;
  if(headset){
    // Prefer the hands-free endpoint only when using that headset's mic.
    // Never follow a newly promoted Windows default speaker mid-take.
    const selected=id&&direct&&sameHeadset(headset,direct);
    const physical=!talk&&selected?direct:headsetOutput(headset,list,talk);
    if(physical)return {id:physical.deviceId,active:physical,headset,choice:id};
    if(!id&&sameHeadset(headset,direct))return {id:'',active:direct,headset,choice:id};
    return;
  }
  if(id&&!direct)return;
  return {id,active:direct,choice:id};
}
async function checkBrowserOutput(refresh=false,force=false){
  if(nativeDesktop)return;
  if(room.outputPromise)await room.outputPromise;
  if(refresh)await refreshInputs();
  const next=browserTarget(room.audioDevices||[]);
  if(!next){
    blockBrowserOutput();
    throw Error('监听输出未连接。请连接原耳机，或在录音台明确选择其他输出。');
  }
  try{
    if(force||webRoute.blocked||webRoute.id!==next.id||webRoute.choice!==next.choice){
      await browserOutput(next.id,next.active,next.choice,next.headset);
    }
    paintAudioRoute();
  }catch(e){
    blockBrowserOutput();
    throw Error('浏览器没有接通所选输出。请检查耳机连接和音频输出权限。');
  }
}
function browserDevicesChanged(delay=135,hotplug=false){
  if(nativeDesktop)return;
  if(hotplug&&(webRoute.headset||webRoute.id))blockBrowserOutput();
  clearTimeout(webRoute.scanTimer);
  webRoute.scanTimer=setTimeout(async()=>{
    if(room.pendingMic||room.outputPromise){browserDevicesChanged(280);return}
    const wasLost=webRoute.warned;
    try{
      await checkBrowserOutput(true);
      if(wasLost&&state.recording)toast('耳机已重新连接，伴奏监听已恢复。');
      webRoute.warned=false;
    }catch(e){
      if(!state.recording&&state.playing)pause();
      if(!wasLost)deviceError(state.recording?'监听输出已断开，干声仍在录制。请重新连接耳机。':e);
      webRoute.warned=true;
      if(state.recording)browserDevicesChanged(1800);
    }
  },delay);
}
async function setOutputDevice(id,notify=true,manual=true){
  const value=id||'',previous=room.outputDevice||'';
  const action=(async()=>{
    if(nativeDesktop)await windowsSound.start(value,true);
    else await browserOutput(value);
  })();
  room.outputPromise=action;
  try{
    await action;
    if(room.outputPromise!==action)return false;
    if(value!==previous&&room.retro62){
      releaseInput().catch(deviceError);roomTransport();
    }
    room.outputDevice=value;room.outputManual=manual;
    room.outputLabel=room.audioDevices?.find(d=>d.deviceId===value)?.label||'';
    if(manual)projectSettingsChanged("伴奏输出","output");
    rememberDevices();paintAudioRoute();
    if(notify)toast(value?'伴奏输出已切换':'伴奏输出跟随 Windows 默认设备');
    return true;
  }catch(e){
    if(room.outputPromise!==action)return false;
    room.outputDevice=previous;paintAudioRoute();
    if(nativeDesktop&&!windowsSound.ready()&&windowsSound.endpoint('audiooutput',previous)){
      try{await windowsSound.start(previous)}catch{}
    }
    deviceError(e.name==='Error'?e:new Error('未切换输出，请确认耳机仍连接，再刷新设备。'));
    return false;
  }finally{if(room.outputPromise===action)room.outputPromise=null}
}
async function matchOutputDevice(inputId,devices,track){
  const input=devices.find(d=>d.kind==='audioinput'&&d.deviceId===inputId)||{label:track?.label,groupId:track?.getSettings?.().groupId};
  const mic=room.mic;
  if(!mic||mic.track!==track)throw staleInput();
  mic.webInput=input;
  for(const ms of (isHead(input)||webRoute.headset)?[0,240,600,1050]:[0]){
    if(ms){await audioDelay(ms);if(room.mic!==mic)throw staleInput();await refreshInputs()}
    if(room.mic!==mic)throw staleInput();
    try{await checkBrowserOutput(false,true);return}
    catch(e){if(ms===1050||(!isHead(input)&&!webRoute.headset))throw e}
  }
}
async function chooseOutputDevice(){
  if(state.recording||state.busy)return;
  if(nativeDesktop){openAudioPanel();return}
  if(typeof navigator.mediaDevices?.selectAudioOutput!=='function'){
    await refreshAudioDevices();
    $('outputDevice').focus();
    return;
  }
  try{
    const info=await navigator.mediaDevices.selectAudioOutput(room.outputDevice?{deviceId:room.outputDevice}:undefined);
    const sel=$('outputDevice');
    if(![...sel.options].some(o=>o.value===info.deviceId))sel.add(new Option(info.label||'已选择输出',info.deviceId));
    if(await setOutputDevice(info.deviceId))await refreshInputs();
  }catch(e){
    if(e.name!=='AbortError')deviceError('没有切换到所选耳机，请检查系统连接和音频输出权限。');
  }
}
function availableHeadphones(){
  const list=physicalDevices(windowsSound.deviceList,'audiooutput');
  return list.filter(isHead).sort((a,b)=>{
    const score=d=>(deviceLive(d)?100:0)+(/airpods/i.test(d.label)?20:0)+(d.systemDefault?5:0)+(handsPattern.test(d.label)?0:1);
    return score(b)-score(a);
  });
}
function syncAudioPanel(){
  if(!nativeDesktop||!$('hardwareInput'))return;
  const list=room.audioDevices||[],headsets=availableHeadphones();
  const uiIn=$('hardwareInput'),uiOut=$('hardwareOutput');
  const currentIn=uiIn.options.length?uiIn.value:$('micDevice').value;
  const currentOut=uiOut.options.length?uiOut.value:outputPreference();
  const hp=headsets.find(d=>d.deviceId===currentOut&&deviceLive(d))||headsets[0];
  fillDevicePicker(uiIn,list,'audioinput',currentIn);
  fillDevicePicker(uiOut,list,'audiooutput',currentOut,pendingProjectOutput()?.outputLabel||room.outputLabel);
  const linked=hp&&deviceLive(hp);
  const local=physicalDevices(list,'audioinput').filter(d=>!d.deviceId.startsWith('asio:')&&!isHead(d)&&!/virtual|远程|虚拟|loopback|stereo mix/i.test(d.label)).sort((a,b)=>Number(b.systemDefault)-Number(a.systemDefault))[0];
  const headsetMic=linked&&physicalDevices(list,'audioinput').find(d=>sameHeadset(d,hp));
  $('headsetName').textContent=hp?hp.label:'未检测到耳机';
  $('headsetState').textContent=hp?routeStatus(hp):'等待连接';
  $('headsetBox').classList.toggle('ready',!!linked);
  $('headsetAdvice').textContent=linked?'用电脑麦克风录音可保留耳机的立体声。使用耳机麦克风时，Windows 可能切换到通话音质。':'在 Windows 蓝牙设置中连接耳机。音频输出可用后，这里会自动更新。';
  $('musicRoute').disabled=!linked||!local||!!previewAudio;
  $('talkRoute').disabled=!linked||!headsetMic||!!previewAudio;
  $('musicRoute').onclick=()=>{uiIn.value=local.deviceId;uiOut.value=hp.deviceId;audioPanelChanged('已选电脑麦克风和耳机输出。点「开麦试伴奏」检查录音时的声音。')};
  $('talkRoute').onclick=()=>{uiIn.value=headsetMic.deviceId;uiOut.value=hp.deviceId;audioPanelChanged('已选同一副耳机的麦克风和输出。')};
  $('hardwareRefresh').disabled=!!previewAudio;
  showEndpointVolume();
}
let volumeCheck=0;
async function showEndpointVolume(){
  const field=$('hardwareOutput'),badge=$('endpointVolume');
  if(!field||!badge)return;
  const check=++volumeCheck;
  const target=previewAudio&&windowsSound.ready()?windowsSound.lastOutput:windowsSound.endpoint('audiooutput',field.value);
  const volume=target?await windowsSound.call('volume',target.deviceId).catch(()=>null):null;
  if(check!==volumeCheck||!badge.isConnected)return;
  badge.textContent=!volume?'':volume.muted?'Windows 已静音':'Windows 音量 '+volume.level+'%';
  badge.classList.toggle('quiet',!!volume&&(volume.muted||!volume.level));
  if(previewAudio)previewAudio.volume=volume;
}
function paintProbeMeters(){
  if(!$('probeOut'))return;
  const running=!!previewAudio?.src;
  const values=[running?windowsSound.read(5):0,running&&previewAudio.input?windowsSound.read(22):0];
  for(const [i,id] of ['probeOut','probeIn'].entries()){
    const level=values[i]?20*Math.log10(values[i]/10000):-Infinity;
    $(id).style.setProperty('--level',clamp(100+level*1.67,0,100)+'%');
    $(id+'Text').textContent=i&&!previewAudio?.input?'未开启':level>-60?Math.round(level)+' dB':'—';
  }
}
function audioPanelChanged(note=''){
  if($('audioIssue'))$('audioIssue').textContent=note;
  if(!previewAudio)showEndpointVolume();
}
async function applyDevicePair(){
  if(!$('hardwareInput')||room.pendingMic||state.recording||state.busy)return false;
  const input=$('hardwareInput').value,output=$('hardwareOutput').value;
  if(!windowsSound.endpoint('audiooutput',output))throw Error('这个输出当前不可用，请先连接耳机，或改选其他输出。');
  if(input&&!windowsSound.endpoint('audioinput',input))throw Error('所选麦克风未连接，请更换录音输入。');
  if((input.startsWith('asio:')||output.startsWith('asio:'))&&input!==output)throw Error('ASIO 输入和输出需要选择同一个驱动。');
  const changedInput=input!==$('micDevice').value;
  if(room.mic)await releaseInput();
  if(windowsSound.stoppingInput)await windowsSound.stoppingInput;
  if(!await setOutputDevice(output,false,true))return false;
  $('micDevice').value=input;$('micDevice').title=$('micDevice').selectedOptions[0]?.text||'输入设备';
  if(changedInput||isHead(windowsSound.endpoint('audioinput',input)))$('micRoute').value='mono';
  rememberDevices();projectSettingsChanged('录音与伴奏设备','input');
  if(room.active){updateRoomRoles();renderLanes()}
  return true;
}
function stopDevicePreview(){
  const prev=previewAudio;previewAudio=null;
  if(!prev)return;
  clearInterval(prev.meter);
  if(prev.src){prev.src.onended=null;try{prev.src.stop()}catch{}prev.src.disconnect();prev.gain?.disconnect()}
  paintProbeMeters();
  if(prev.input&&(room.mic||room.pendingMic))releaseInput().catch(deviceError);
  if(!state.playing&&!state.recording)windowsSound.stopOutput().catch(deviceError);
  if($('audioProbe')){
    for(const id of ['hardwareInput','hardwareOutput','hardwareApply','hardwareRefresh'])$(id).disabled=false;
    $('audioProbe').textContent='开麦试伴奏';$('audioProbe').disabled=false;
    $('outputProbe').textContent='只试伴奏';$('outputProbe').disabled=false;
    syncAudioPanel();
    if($('audioIssue').textContent.includes('试听 4 秒'))audioPanelChanged('试听已停止。');
  }
  roomTransport();
}
async function testDevicePair(input){
  if(previewAudio){stopDevicePreview();audioPanelChanged('试听已停止。');return}
  const request=previewAudio={input,output:$('hardwareOutput').value,mic:$('hardwareInput').value};
  try{
    const button=$(input?'audioProbe':'outputProbe'),other=$(input?'outputProbe':'audioProbe');
    button.textContent='停止试听';other.disabled=true;
    for(const id of ['hardwareInput','hardwareOutput','hardwareApply','hardwareRefresh','musicRoute','talkRoute'])$(id).disabled=true;
    audioPanelChanged('正在连接 Windows 音频设备…');
    if(state.muted||!state.level)throw Error('总监听已静音，请先调高底部音量。');
    if(!windowsSound.endpoint('audiooutput',request.output))throw Error('所选输出当前未连接，请先连接耳机或改选其他输出。');
    if(input&&!windowsSound.endpoint('audioinput',request.mic))throw Error('所选麦克风未连接，请更换录音输入。');
    if(input){await connectInput();if(request!==previewAudio)return}
    await ensureMonitorOutput();if(request!==previewAudio)return;
    const backing=referenceTrack();
    if(!backing)throw Error('先录一段人声或拖入音频，再试听输出。');
    const audio=arrangedBuffer(backing);
    const start=clamp((state.time||room.sections.find(hookAt)?.start||8)-backing.offset,0,Math.max(0,audio.duration-4));
    const src=request.src=ac.createBufferSource(),g=request.gain=ac.createGain(),now=ac.currentTime+.045;
    const duration=Math.min(4,audio.duration-start);
    src.buffer=audio;src.connect(g);g.connect(out);
    g.gain.value=0;g.gain.linearRampToValueAtTime(.45,now+.035);g.gain.setValueAtTime(.45,now+Math.max(.04,duration-.1));g.gain.linearRampToValueAtTime(0,now+duration);
    const before=windowsSound.read(4);
    src.onended=()=>{
      g.disconnect();if(request!==previewAudio)return;
      const ok=windowsSound.ready()&&windowsSound.read(4)>before;
      const quiet=request.volume&&(request.volume.muted||!request.volume.level);
      stopDevicePreview();
      audioPanelChanged(!ok?'未检测到伴奏信号，请检查所选输出。':quiet?'伴奏已送出，但 Windows 输出已静音或音量为零。请打开「声音设置」检查。':'Windows 已接收伴奏信号。若耳机仍无声，请检查音量混合器与耳机连接。');
    };
    src.start(now,start,duration);
    request.meter=setInterval(paintProbeMeters,65);showEndpointVolume();
    audioPanelChanged(input?'麦克风已开启，正在试听 4 秒伴奏。不会保存录音。':'正在试听 4 秒伴奏。麦克风未开启。');
  }catch(e){if(previewAudio===request){stopDevicePreview();deviceError(e)}}
}
async function openAudioPanel(){
  if(state.recording||state.busy||room.pendingMic||$('panel').open)return;
  pause();stopVoiceAudition();roomError('');
  if(room.mic)await releaseInput();
  modal('音频设备','<div class="stack audioDialog"><div class="between"><span class="audioEngine">Windows · WASAPI / ASIO</span><button id="hardwareRefresh" class="chip">刷新设备</button></div>'+
    '<div id="headsetBox"><div class="between"><strong id="headsetName">正在查找耳机…</strong><span id="headsetState"></span></div><p id="headsetAdvice"></p>'+
    '<div class="row wrapRow"><button class="chip" id="musicRoute" disabled>电脑麦克风 + 耳机</button><button class="chip" id="talkRoute" disabled>耳机麦克风 + 耳机</button></div></div>'+
    '<label class="field"><span class="between">伴奏与耳返输出<small id="endpointVolume"></small></span><select id="hardwareOutput"></select></label><label class="field">录音输入<select id="hardwareInput"></select></label>'+
    '<div class="row wrapRow audioTests"><button class="chip" id="outputProbe">只试伴奏</button><button class="chip" id="audioProbe">开麦试伴奏</button></div>'+
    '<div class="probeMeters"><div>伴奏<i id="probeOut"></i><output id="probeOutText">—</output></div><div>麦克风<i id="probeIn"></i><output id="probeInText">未开启</output></div></div>'+
    '<p id="audioIssue" role="status">开麦试听会使用所选麦克风，持续 4 秒，不保存录音。</p>'+
    '<div class="foot"><button class="link" id="windowsBluetooth">蓝牙设置</button><button class="link" id="windowsSound">声音设置</button><button class="primary" id="hardwareApply">应用</button></div></div>');
  $('panel').addEventListener('close',stopDevicePreview,{once:true});
  $('hardwareRefresh').onclick=refreshAudioDevices;
  const pair=(source,target)=>{
    if(source.value.startsWith('asio:'))target.value=source.value;
    else if(target.value.startsWith('asio:'))target.value='';
    syncAudioPanel();audioPanelChanged();
  };
  $('hardwareInput').onchange=()=>pair($('hardwareInput'),$('hardwareOutput'));
  $('hardwareOutput').onchange=()=>pair($('hardwareOutput'),$('hardwareInput'));
  $('audioProbe').onclick=()=>testDevicePair(true);
  $('outputProbe').onclick=()=>testDevicePair(false);
  $('windowsBluetooth').onclick=()=>windowsSound.call('bluetooth').catch(deviceError);
  $('windowsSound').onclick=()=>windowsSound.call('sound').catch(deviceError);
  $('hardwareApply').onclick=async()=>{
    if(previewAudio)return;
    const apply=$('hardwareApply');apply.disabled=true;
    try{if(await applyDevicePair())closePanel()}catch(e){deviceError(e)}finally{apply.disabled=false}
  };
  try{await refreshInputs()}catch(e){deviceError(e)}
}
function bindAudioDevices(){
  $('desktopDevices').hidden=!nativeDesktop;
  if(!nativeDesktop){
    navigator.mediaDevices?.addEventListener?.('devicechange',()=>{
      if(room.active||room.mic||state.playing||webRoute.headset||webRoute.blocked)browserDevicesChanged(135,true);
    });
    window.addEventListener('focus',()=>{if(room.active||webRoute.blocked)browserDevicesChanged()});
    return;
  }
  document.body.classList.add('windows-desktop');
  $('desktopDevices').onclick=openAudioPanel;
  $('chooseOutput').textContent='设备';$('chooseOutput').title='音频设备 · 选择耳机，开麦试听伴奏';
  $('refreshDevices').title='刷新 Windows 麦克风与输出设备，不打开麦克风';
  windowsSound.attach().catch(deviceError);refreshInputs().catch(deviceError);
  window.addEventListener('focus',()=>{if(!state.recording&&!room.pendingMic)windowsSound.changed()});
}
