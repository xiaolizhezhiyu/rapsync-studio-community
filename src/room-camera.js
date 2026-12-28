// Camera permissions are requested only in response to an explicit open or
// switch. Microphone capture stays on the existing WASAPI / Web Audio path.
function camSafePrefs(raw={}){
  return {id:typeof raw?.id==='string'?raw.id.slice(0,512):'',label:typeof raw?.label==='string'?raw.label.slice(0,160):'',
    height:[0,480,720,1080,2160].includes(raw?.height)?raw.height:1080,
    fps:[0,24,30,60].includes(raw?.fps)?raw.fps:30,mirror:raw?.mirror!==false,capture:raw?.capture!==false};
}
let camPrefs=camSafePrefs(studioPreference('room.camera.v1',{}));
const camHub={pending:null,seen:[],scan:0,previousView:'studio',timer:null,recheck:null};
function camSave(cfg){
  camPrefs=camSafePrefs(cfg);storeStudioPreference('room.camera.v1',camPrefs);
}
function camSettings(stream=state.cam){return stream?.getVideoTracks?.()[0]?.getSettings?.()||{}}
function camShort(stream=state.cam){
  const s=camSettings(stream),v=$('roomCamera'),w=s.width||v.videoWidth,h=s.height||v.videoHeight;
  return [w&&h?w+' × '+h:'',s.frameRate?Math.round(s.frameRate)+' fps':''].filter(Boolean).join(' · ');
}
// A recording remembers what the camera actually delivered. The hardware
// device identifier stays in local preferences and is never put in an export.
function camTakeInfo(){
  if(!state.cam||!camPrefs.capture)return '';
  return [state.cam.getVideoTracks()[0]?.label||'摄像头',camShort(),camPrefs.mirror?'镜像':'原方向'].filter(Boolean).join(' · ').slice(0,240);
}
function camPaintControls(lock=!!state.recording||state.busy){
  const on=!!state.cam,large=$('recordRoom').hasAttribute('data-camera-large');
  for(const id of ['roomCameraSettings','cueCameraSettings','camGear'])$(id).disabled=lock;
  $('camOff').disabled=lock;
  $('camEnlarge').disabled=!on;
  $('camEnlarge').setAttribute('aria-pressed',String(large));
  $('camEnlarge').title=large?'恢复小窗':'放大取景';
  $('camEnlarge').setAttribute('aria-label',$('camEnlarge').title);
  $('roomCameraSettings').setAttribute('aria-pressed',String(on));
  $('cueCameraSettings').setAttribute('aria-pressed',String(on));
  const live=!!(state.recording?.started&&state.recording?.rec?.state==='recording');
  $('camBadge').textContent=live?'录像中':state.recording?.started||!camPrefs.capture?'仅预览':'待录像';
  $('camBadge').classList.toggle('live',live);
  $('camLiveSize').textContent=on?camShort():'';
  $('camMonitor').title=on?((state.cam.getVideoTracks()[0]?.label||'摄像头')+' · '+camShort()):'';
  $('camMonitor').classList.toggle('mirror',camPrefs.mirror);
  $('camMonitor').classList.toggle('waiting',!on&&room.pendingCam);
  const paused=on&&state.cam.getVideoTracks()[0]?.muted;
  $('camWaiting').hidden=!paused&&(on||!room.pendingCam);
  $('camWaiting').textContent=paused?'摄像头暂停送帧':'正在连接摄像头…';
  $('camMonitor').hidden=!on&&!room.pendingCam;
  $('recordCam').checked=on||room.pendingCam;
  if(!$('camStudio'))return;
  const preview=$('camLargeVideo');
  if(preview.srcObject!==state.cam){preview.srcObject=state.cam||null;if(state.cam)preview.play().catch(()=>{})}
  preview.hidden=!on;preview.style.transform=$('camMirror').checked?'scaleX(-1)':'none';
  $('camEmpty').hidden=on;
  $('camEmpty').textContent=room.pendingCam?'等待摄像头送来画面…':'点击「开启预览」查看取景';
  $('camActual').textContent=on?[state.cam.getVideoTracks()[0]?.label||'摄像头',camShort()].filter(Boolean).join(' · '):'摄像头未开启';
  $('camLaunch').textContent=room.pendingCam?'取消连接':on?'切换 / 更新预览':'开启预览';
  $('camPanelOff').hidden=!on;$('camDone').disabled=room.pendingCam;
  for(const id of ['camDevice','camQuality','camFPS','camRefresh','camCapture','camMirror'])$(id).disabled=room.pendingCam;
}
function camZoom(expand,restore=true){
  const root=$('recordRoom');
  if(expand&&state.cam){
    if(!root.hasAttribute('data-camera-large'))camHub.previousView=root.dataset.view||'studio';
    root.setAttribute('data-camera-large','');setConsoleView('sing');
  }else{
    const was=root.hasAttribute('data-camera-large');root.removeAttribute('data-camera-large');
    if(was&&restore&&room.active)setConsoleView(camHub.previousView||'studio');
  }
  camPaintControls();
}
function camNotice(message,error=false){
  if($('camStudio')&&$('panel').open){
    $('camNotice').textContent=message;$('camNotice').classList.toggle('error',error);
  }else if(room.active&&message&&error)roomError(message);
}
function camConstraints(config){
  const video={};
  if(config.id)video.deviceId={exact:config.id};
  if(config.height){video.height={ideal:config.height};video.width={ideal:Math.round(config.height*16/9)}}
  if(config.fps)video.frameRate={ideal:config.fps};
  return {audio:false,video:Object.keys(video).length?video:true};
}
async function camGetStream(cfg){
  if(!navigator.mediaDevices?.getUserMedia)throw Error('当前无法访问摄像头，请使用合拍桌面版并检查系统权限。');
  let stream;
  try{stream=await navigator.mediaDevices.getUserMedia(camConstraints(cfg))}
  catch(e){
    if(!['OverconstrainedError','TypeError'].includes(e.name)||e.constraint==='deviceId')throw e;
    // Relax format requests only. Never substitute the laptop webcam when the
    // user explicitly selected an external camera.
    stream=await navigator.mediaDevices.getUserMedia({audio:false,video:cfg.id?{deviceId:{exact:cfg.id}}:true});
  }
  const track=stream.getVideoTracks()[0],identity=track?.getSettings?.()?.deviceId;
  if(!track||track.readyState==='ended'||(cfg.id&&identity&&identity!==cfg.id)){
    stopStream(stream);throw Error('所选摄像头已断开，连接后请刷新列表。');
  }
  return stream;
}
function camFirstFrame(stream,signal){
  const v=document.createElement('video');
  v.muted=true;v.playsInline=true;v.autoplay=true;v.setAttribute('aria-hidden','true');
  v.style.cssText='position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.001;pointer-events:none';
  document.body.append(v);
  return new Promise((resolve,reject)=>{
    const track=stream.getVideoTracks()[0];
    let finished=false,frame=0;
    const noVideo=()=>done(new DOMException('摄像头未能送来画面，请重新连接或关闭占用摄像头的软件。','NotReadableError'));
    const timer=setTimeout(noVideo,6500);
    function done(error){
      if(finished)return;finished=true;clearTimeout(timer);if(frame)v.cancelVideoFrameCallback?.(frame);
      v.onloadeddata=v.onplaying=v.onerror=null;
      signal.removeEventListener('abort',abort);track.removeEventListener('ended',ended);
      v.pause();v.srcObject=null;v.remove();
      if(error)reject(error);else resolve();
    }
    const abort=()=>done(new DOMException('已取消摄像头连接','AbortError'));
    const ended=noVideo;
    const ready=()=>{if(v.videoWidth&&v.videoHeight&&v.readyState>=2)done()};
    if(signal.aborted){abort();return}
    signal.addEventListener('abort',abort,{once:true});track.addEventListener('ended',ended,{once:true});
    v.onloadeddata=v.onplaying=ready;v.onerror=ended;v.srcObject=stream;
    if(v.requestVideoFrameCallback)frame=v.requestVideoFrameCallback(ready);
    v.play().then(ready).catch(e=>{if(!finished)done(e)});
  });
}
function camRollbackFormat(pending){
  const restore=pending?.restore;
  if(!restore)return;
  pending.restore=null;
  if(state.cam===restore.source&&restore.track.readyState==='live'){
    restore.track.applyConstraints(restore.format).catch(()=>{});
  }
}
function camAbortPending(){
  const pending=camHub.pending;camHub.pending=null;
  if(pending){pending.controller.abort();camRollbackFormat(pending);if(pending.stream&&pending.stream!==state.cam)stopStream(pending.stream)}
  room.pendingCam=false;room.camToken++;
}
function cameraPreview(stream){
  const old=state.cam,video=$('roomCamera'),track=stream.getVideoTracks()[0];
  $('camera').srcObject=null;$('camera').hidden=true;
  video.muted=true;video.playsInline=true;video.autoplay=true;
  if(old&&old!==stream)old.getVideoTracks().forEach(t=>t.onended=null);
  state.cam=stream;video.hidden=false;video.srcObject=stream;
  video.onloadedmetadata=video.onresize=()=>{if(state.cam===stream)camPaintControls()};
  video.play().catch(e=>{
    if(state.cam===stream&&e.name!=='AbortError')camNotice('无法显示取景，点摄像头设置重新开启预览。',true);
  });
  track.onended=()=>{
    if(state.cam!==stream)return;
    const t=state.recording;
    if(t?.rec?.state==='recording')try{t.rec.stop()}catch{}
    if(t&&!t.started){t.rec=null;t.video=null}
    releaseCamera();camNotice(t?'摄像头已断开，人声录制继续。':'摄像头已断开，请重新选择或连接设备。',true);
    if(room.active)roomTransport();
    camRescanSoon();
  };
  track.onmute=()=>{
    if(state.cam!==stream)return;
    $('camWaiting').textContent='摄像头暂停送帧';$('camWaiting').hidden=false;
  };
  track.onunmute=()=>{if(state.cam===stream){$('camWaiting').hidden=true;$('camWaiting').textContent='正在连接摄像头…'}};
  camPaintControls();
  if(old&&old!==stream)stopStream(old);
  if(room.active)requestAnimationFrame(()=>{if(room.active)sizeLanes()});
}
function releaseCamera(){
  camAbortPending();
  const video=$('roomCamera');video.onresize=video.onloadedmetadata=null;
  video.pause();video.srcObject=null;video.hidden=true;
  if(state.cam){
    state.cam.getVideoTracks().forEach(t=>{t.onended=t.onmute=t.onunmute=null});
    stopCamera();
  }
  if($('camLargeVideo'))$('camLargeVideo').srcObject=null;
  $('camWaiting').textContent='正在连接摄像头…';
  camZoom(false);camPaintControls();
  if(room.active)requestAnimationFrame(()=>{if(room.active)sizeLanes()});
}
async function camStart(config){
  if(!room.active||state.recording||state.busy)return false;
  camAbortPending();roomError('');
  const pending=camHub.pending={controller:new AbortController(),token:room.camToken,stream:null};
  const active=()=>room.active&&pending===camHub.pending&&pending.token===room.camToken&&!pending.controller.signal.aborted;
  room.pendingCam=true;camPaintControls();roomTransport();camNotice('正在连接摄像头…');
  try{
    const cfg=camSafePrefs(config),prior=state.cam,priorTrack=prior?.getVideoTracks()[0];
    const same=priorTrack?.readyState==='live'&&
      (cfg.id?cfg.id===camSettings(prior).deviceId:!camPrefs.id);
    // A UVC driver can accept a high-resolution configuration and then
    // fail on the first frame. Retry the same device once at a lighter
    // format. A denial, a cancellation or a missing ID must never retry.
    let stream,fallback=false;
    const acquire=async()=>{
      if(same){
        const options=camConstraints(cfg).video;
        if(options!==true)delete options.deviceId;
        if(fallback||cfg.fps!==camPrefs.fps||cfg.height!==camPrefs.height){
          if(!pending.restore){
            const prev={...priorTrack.getConstraints()};delete prev.deviceId;
            pending.restore={source:prior,track:priorTrack,format:prev};
          }
          await priorTrack.applyConstraints(options===true?{}:options);
        }
        stream=prior;
      }else{
        stream=await camGetStream(cfg);
        if(!active()){stopStream(stream);return}
        pending.stream=stream;
      }
      if(!active())return;
      await camFirstFrame(stream,pending.controller.signal);
    };
    try{await acquire()}catch(e){
      if(!active()||!['NotReadableError','OverconstrainedError'].includes(e.name)||e.constraint==='deviceId'||
          !(cfg.height>720||cfg.fps>30)||same&&priorTrack.readyState!=='live')throw e;
      if(pending.stream){stopStream(pending.stream);pending.stream=null}
      cfg.height=cfg.height?Math.min(720,cfg.height):720;
      cfg.fps=cfg.fps?Math.min(30,cfg.fps):30;
      fallback=true;
      camNotice('原画质没有画面，正在用较低画质重试同一台摄像头…');
      await acquire();
    }
    if(!active())return false;
    if(fallback&&$('camStudio')){
      $('camQuality').value=String(cfg.height);$('camFPS').value=String(cfg.fps);
    }
    cfg.label=cfg.id?stream.getVideoTracks()[0].label||cfg.label:'';
    camSave(cfg);cameraPreview(stream);pending.stream=null;pending.restore=null;
    camNotice((fallback?'已降低画质并恢复取景。':'取景已连接。')+(cfg.capture?'按录音键后会同时录制画面。':'仅预览，不会保存画面。'));
    await camScan(false);
    return true;
  }catch(e){
    if(active()){
      camRollbackFormat(pending);
      if(pending.stream&&pending.stream!==state.cam)stopStream(pending.stream);
      camNotice(micMessage(e,true)+(state.cam?' 已保留原摄像头。':''),true);
      if($('camDevice')&&state.cam){
        $('camDevice').value=camPrefs.id;
        $('camQuality').value=String(camPrefs.height);$('camFPS').value=String(camPrefs.fps);
      }
    }
    return false;
  }finally{
    if(active()){
      camHub.pending=null;room.pendingCam=false;camPaintControls();roomTransport();
    }
  }
}
async function toggleRoomCamera(){
  if(state.recording||state.busy)return;
  if(!$('recordCam').checked){releaseCamera();roomTransport();return}
  const ok=await camStart(camPrefs);
  if(!ok&&room.active&&!room.pendingCam&&!state.cam&&!$('panel').open&&!$('roomError').hidden){
    const detail=$('roomError').querySelector('span').textContent;
    openRoomCamera();camNotice(detail,true);
  }
}
async function camScan(manual=false){
  if(!navigator.mediaDevices?.enumerateDevices){if(manual)camNotice('此环境无法枚举摄像头。',true);return}
  const serial=++camHub.scan,select=$('camDevice');
  if(select&&manual)$('camRefresh').disabled=true;
  try{
    const list=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
    if(serial!==camHub.scan)return;
    camHub.seen=list;
    if(!select||select!==$('camDevice')||!$('panel').open)return;
    const wanted=select.dataset.loaded?select.value:camPrefs.id;
    const prior=select.selectedOptions[0]?.textContent||camPrefs.label;
    select.replaceChildren(new Option('系统默认摄像头',''));select.dataset.loaded='1';
    const ids=new Set();
    for(const d of list){
      if(!d.deviceId||ids.has(d.deviceId))continue;
      select.add(new Option(d.label||'摄像头 '+(ids.size+1),d.deviceId));ids.add(d.deviceId);
    }
    if(wanted&&!ids.has(wanted)){
      const name=(wanted===camPrefs.id?camPrefs.label:prior)||'上次使用的摄像头';
      select.add(new Option(name.replace(/（未连接）$/,'')+'（未连接）',wanted));
    }
    select.value=wanted;
    $('camCount').textContent=list.length?list.length+' 台设备':'尚未识别设备';
    $('camDeviceHint').textContent=!list.length?'接好 USB 摄像头，再点刷新。也可以先开启预览，允许系统访问相机。':
      list.some(x=>!x.label||!x.deviceId)?'首次授权后能看到完整设备名称。':
      wanted&&!ids.has(wanted)?'所选设备不在当前列表，重新插入后可刷新。':'切换画面不会改变麦克风和耳机。';
    if(manual)camNotice('已刷新摄像头列表。');
  }catch(e){if(serial===camHub.scan&&manual)camNotice(micMessage(e,true),true)}
  finally{if(serial===camHub.scan&&select&&select===$('camDevice'))$('camRefresh').disabled=room.pendingCam}
}
function camRescanSoon(){
  if(!room.active||!$('camStudio')&&!state.cam)return;
  clearTimeout(camHub.timer);clearTimeout(camHub.recheck);
  camHub.timer=setTimeout(()=>camScan(false),180);
  camHub.recheck=setTimeout(()=>{if(room.active&&($('camStudio')||state.cam))camScan(false)},1150);
}
function camFromPanel(){
  const id=$('camDevice').value;
  return camSafePrefs({id,label:camHub.seen.find(d=>d.deviceId===id)?.label||camPrefs.label,
    fps:+$('camFPS').value,height:+$('camQuality').value,mirror:$('camMirror').checked,capture:$('camCapture').checked});
}
function camPanelDetach(){
  const v=$('camLargeVideo');if(v)v.srcObject=null;
  camHub.scan++;
  if(room.pendingCam){camAbortPending();camPaintControls();if(room.active)roomTransport()}
}
function openRoomCamera(){
  if(!room.active||state.recording||state.busy)return;
  modal('摄像头设置','<section id="camStudio">'+
    '<div class="camStage"><video id="camLargeVideo" muted autoplay playsinline hidden disablepictureinpicture></video>'+
    '<div id="camEmpty">点击「开启预览」查看取景</div><span id="camActual"></span></div>'+
    '<div class="camSettings"><div class="camSettingTop"><label for="camDevice">画面来源</label><small id="camCount"></small></div>'+
    '<div class="camPick"><select id="camDevice" aria-label="摄像头设备"><option value="">系统默认摄像头</option></select><button id="camRefresh" class="chip" title="重新搜索内置、USB 和虚拟摄像头">'+icon('repeat')+'刷新</button></div>'+
    '<small id="camDeviceHint">连接 USB 摄像头后，点刷新更新设备列表。</small>'+
    '<div class="camPair"><label>分辨率<select id="camQuality"><option value="0">自动</option><option value="480">480p</option><option value="720">720p</option><option value="1080">1080p</option><option value="2160">4K</option></select></label>'+
    '<label>帧率<select id="camFPS"><option value="0">自动</option><option value="24">24 fps</option><option value="30">30 fps</option><option value="60">60 fps</option></select></label></div>'+
    '<small>按设备能力选择最接近的画质，取景框内显示实际参数。</small>'+
    '<div class="camChoices"><label><input type="checkbox" id="camMirror">镜像画面</label><label><input type="checkbox" id="camCapture">录音时同步录像</label></div>'+
    '<small>关闭同步录像时只取景。镜像设置也会用于本次录像回放和导出。</small>'+
    '<div role="status" aria-live="polite" id="camNotice"></div></div>'+
    '<div class="camFooter"><button class="link" id="camPanelOff">关闭摄像头</button><button class="secondary" id="camLaunch">开启预览</button><button class="primary" id="camDone">返回录音台</button></div></section>',true);
  $('camQuality').value=String(camPrefs.height);$('camFPS').value=String(camPrefs.fps);
  $('camMirror').checked=camPrefs.mirror;$('camCapture').checked=camPrefs.capture;
  if(camPrefs.id){
    $('camDevice').add(new Option(camPrefs.label||'上次使用的摄像头',camPrefs.id));$('camDevice').value=camPrefs.id;
  }
  const update=async()=>{
    if(room.pendingCam){camAbortPending();camPaintControls();roomTransport();camNotice('已取消连接。');return false}
    return camStart(camFromPanel());
  };
  $('camDevice').onchange=()=>{if(state.cam)update();else camNotice('点「开启预览」检查所选摄像头。')};
  $('camMirror').onchange=()=>{$('camLargeVideo').style.transform=$('camMirror').checked?'scaleX(-1)':'none'};
  $('camRefresh').onclick=()=>camScan(true);$('camLaunch').onclick=update;
  $('camPanelOff').onclick=()=>{releaseCamera();roomTransport();camNotice('摄像头已关闭。')};
  $('camDone').onclick=async()=>{
    const cfg=camFromPanel();
    if(state.cam&&(cfg.id!==camPrefs.id||cfg.fps!==camPrefs.fps||cfg.height!==camPrefs.height)){
      if(!await update()||!$('camStudio'))return;
    }else{
      camSave(cfg);camPaintControls();
    }
    closePanel();
  };
  camPaintControls();camScan(false);
}
function bindRoomCamera(){
  $('recordCam').onchange=toggleRoomCamera;
  for(const id of ['roomCameraSettings','cueCameraSettings','camGear'])$(id).onclick=openRoomCamera;
  $('camEnlarge').onclick=()=>camZoom(!$('recordRoom').hasAttribute('data-camera-large'));
  $('camOff').onclick=()=>{if(!state.recording){releaseCamera();roomTransport()}};
  navigator.mediaDevices?.addEventListener?.('devicechange',camRescanSoon);
  window.addEventListener('focus',camRescanSoon);
}
