// These trims sit on the live monitor path only. The offline mixer, track
// faders, automation, and project metadata never read them.
const cueChannels62={bed:'伴奏',lead:'主唱',harmony:'和声 / 叠唱',adlib:'Ad-lib',guide:'原唱 / 导音',mic:'麦克风耳返',click:'节拍 / 倒数'};
const cueMix62=Object.fromEntries(Object.keys(cueChannels62).map(key=>[key,100]));
function cueLevel62(key){return room.active?(cueMix62[key]??100)/100:1}
function cueFactor62(t){
  if(!room.active)return 1;
  return cueLevel62(t.guide?'guide':t.master||t.role==='成品混音'?'bed':(typeof autoGroup64==='function'?autoGroup64(t):mix40Group(t)));
}
function applyCue62(){
  updateGains();setMicMonitor(room.micMonitor);
  $('cueDesk62').classList.toggle('trimmed62',Object.values(cueMix62).some(v=>v!==100));
}
function hideCue62(focus=false){
  $('cuePanel62').hidden=true;$('cueDesk62').setAttribute('aria-expanded','false');
  if(focus)$('cueDesk62').focus({preventScroll:true});
}
function retryAvailable62(t){
  return !!(t?.started&&!t.finishing&&!t.fitTrial&&!t.loop46&&!t.punch39&&!room.pendingMic&&t.mic===room.mic&&t.mic?.ready);
}
function againTake62(){
  if(!room.active||state.busy||room.editDrag||$('panel').open)return;
  const t=state.recording;
  if(!t){if(room.last.length&&!room.pendingMic&&!room.pendingCam){hideCue62();retryTake()}return}
  if(!retryAvailable62(t))return;
  hideCue62();t.again62=true;finishTake();
}
function continueAgain62(t,added,note){
  // A device error, cancel, or session change must not open a new microphone.
  if(!room.active||note||state.busy||room.mic!==t.mic||!t.mic.ready||t.mic.track.readyState!=='live'||$('panel').open){
    if(room.mic===t.mic){releaseInput().catch(deviceError);if(t.withCam)releaseCamera()}
    roomTransport();return;
  }
  roomSeek(t.start);
  // Muting a take is deferred to successful completion of its successor.
  // A false start shorter than 200 ms leaves the previous candidate intact.
  beginTake(added.length?added:t.replace);
}
function paintRecording62(){
  const t=state.recording,again=retryAvailable62(t);
  $('again62').hidden=!again;$('roomStart').hidden=again;
  $('cueAgain62').disabled=!!(state.busy||room.pendingMic||room.pendingCam||(t?!again:!room.last.length));
  $('cueComp62').disabled=!!(state.busy||t||!state.takes.length);
  $('retroArm62').disabled=!!(state.busy||t||room.pendingMic||room.latencyRun);
  $('retroLength62').disabled=!!t;
  paintRetro62();
}
function retroText62(id,value){
  const el=$(id);if(el.textContent!==value)el.textContent=value;
}
function paintRetro62(){
  const r=room.retro62,seconds=r?Math.min(30,Math.max(0,r.end-r.first)/ac.sampleRate):0;
  const label=seconds.toFixed(1)+' s';
  const draining=r?.stopFrame!=null;
  retroText62('retroTime62',r?(draining?'接收尾音 · ':r.held?'已暂停 · ':'缓存中 · ')+label:'未开启');
  $('retroBar62').firstElementChild.style.width=100*seconds/30+'%';
  $('retroArm62').setAttribute('aria-pressed',String(!!r));
  retroText62('retroArm62',r?'关闭并清空':'开启麦克风缓存');
  $('retroSave62').disabled=!!(state.recording||state.busy||!r||draining||seconds<.2);
  const badge=$('cueBadge62');badge.hidden=!r;
  if(r)retroText62('cueBadge62',Math.floor(seconds)+'s');
  $('cueDesk62').classList.toggle('armed62',!!r);
  retroText62('retroHint62',r?(r.held?'伴奏已暂停，取回后按原位置落轨。重新播放会开始新的缓存。':
    r.clock?'跟随伴奏位置，已计入录音补偿。跳转或重新播放会重新计时。':'清唱将从光标处放入。开始播放会重新计时。')+' 正式开录或关闭会清空缓存。':
    '主动开启后，仅在内存保留最近 30 秒干声。关闭、换设备或离开录音台会清空。');
  if(r&&!state.recording){
    retroText62('roomStatus',draining?'接收尾音':r.held?'回溯已暂停':'回溯中 · '+Math.floor(seconds)+'s');
    retroText62('testMic','停止缓存');
  }
}
function forgetRetro62(){
  if(!room.retro62)return;
  clearTimeout(room.retro62.timer);room.retro62.chunks.length=0;room.retro62=null;paintRetro62();
}
async function armRetro62(){
  if(!room.active||state.busy||state.recording||room.pendingMic||room.latencyRun)return;
  roomError('');
  if(room.retro62){
    try{await releaseInput()}catch(e){deviceError(e)}
    roomTransport();return;
  }
  const session=projects.session;
  try{
    const mic=await connectInput();
    if(!room.active||room.mic!==mic||projects.session!==session||state.recording)return;
    room.retro62={mic,session,first:0,end:0,chunks:[],clock:null,held:false,paintAt:0};
    roomTransport();
  }catch(e){if(e.name!=='AbortError')roomError(micMessage(e));roomTransport()}
}
function anchorRetro62(r){
  clearTimeout(r.timer);r.stopFrame=null;
  r.clock={anchor,start:startPoint,lag:renderLag47,rate:state.rate,calibration:projectLatencyCalibration()};
  const c=r.clock;
  c.firstFrame=Math.round(c.anchor*ac.sampleRate)+Math.round(c.lag*ac.sampleRate)+timingPlan61(c.calibration?.ms).captureShift;
  r.chunks=[];r.first=r.end=0;r.held=false;
}
function freezeRetro62(r){
  if(r!==room.retro62)return;
  clearTimeout(r.timer);r.stopFrame=null;r.held=true;paintRetro62();
}
function pauseRetro62(r){
  if(!r.clock||r.held||r.stopFrame!=null)return;
  const c=r.clock,sr=ac.sampleRate;
  // Retain packets already in flight, including the calibrated wireless tail.
  const lag=Math.max(0,timingPlan61(c.calibration?.ms).ms)/1000;
  r.stopFrame=Math.round((c.anchor+c.lag+(state.time-c.start)/c.rate+lag)*sr);
  if(r.end>=r.stopFrame){r.end=Math.min(r.end,r.stopFrame);freezeRetro62(r);return}
  r.timer=setTimeout(()=>freezeRetro62(r),Math.ceil(1000*(lag+c.lag))+260);
  paintRetro62();
}
function pushRetro62(mic,data){
  const r=room.retro62;
  if(!r||r.mic!==mic||state.recording||!room.active||room.latencyRun||!data.a?.length||!Number.isSafeInteger(data.frame))return;
  if(projects.session!==r.session){releaseInput().catch(deviceError);return}
  const sr=ac.sampleRate,playing=state.playing,now=performance.now();
  // Freeze on pause, so taking time to open the panel doesn't erase a phrase.
  // A transport jump starts a new window instead of gluing unrelated bars.
  if(!playing&&r.clock&&r.stopFrame==null){if(!r.held)freezeRetro62(r);return}
  if(playing&&(!r.clock||r.held||anchor!==r.clock.anchor||startPoint!==r.clock.start))anchorRetro62(r);
  if(r.stopFrame!=null&&data.frame>=r.stopFrame){freezeRetro62(r);return}
  const end=Math.min(data.frame+data.a.length,r.stopFrame??Infinity);
  if(r.clock&&end<=r.clock.firstFrame)return;
  if(r.chunks.length&&end<=r.end)return;
  r.chunks.push(data);r.end=end;
  const floor=end-30*sr;
  while(r.chunks.length&&(r.chunks[0].frame+r.chunks[0].a.length<=floor||r.chunks.length>16384))r.chunks.shift();
  r.first=Math.max(floor,r.chunks[0].frame,r.clock?r.clock.firstFrame:-Infinity);
  if(end===r.stopFrame){freezeRetro62(r);return}
  if(now>=r.paintAt){r.paintAt=now+125;paintRetro62()}
}
function retroBounds62(r,seconds,rate,calibration,cursor,duration){
  let from=Math.max(r.first,r.end-Math.round(seconds*rate)),end=r.end;
  let start=cursor;
  if(r.clock){
    if(r.clock.rate!==1)throw Error('请以原速播放伴奏后重新缓存。');
    start=r.clock.start+from/rate-r.clock.anchor-r.clock.lag-calibration/1000;
    if(start<0){from+=Math.round(-start*rate);start=0}
    end=Math.min(end,from+Math.round((duration-start)*rate));
  }else{
    from=Math.max(from,end-Math.floor(duration*rate));
    start=clamp(cursor,0,Math.max(0,duration-(end-from)/rate));
  }
  if(end-from<rate*.2)throw Error('可用干声不足 0.2 秒，请再唱一小段。');
  return {from,length:end-from,start};
}
function retrieveRetro62(){
  const r=room.retro62;
  if(!r||r.stopFrame!=null||r.mic!==room.mic||r.session!==projects.session||state.recording||state.busy||room.editDrag||!room.active)return;
  try{
    const sr=ac.sampleRate,roles=armedRoles(),devices=projectDeviceConfig(true);
    const calibration=r.clock?.calibration,ms=r.clock?timingPlan61(calibration?.ms).ms:0;
    const {from,length,start}=retroBounds62(r,+$('retroLength62').value,sr,ms,current(),state.duration);
    const source={chunks:r.chunks,startFrame:from,captureShift:0};
    const next=state.takes.reduce((n,x)=>Math.max(n,x.serial||0),state.takes.length)+1;
    const takes=roles.map((role,i)=>{
      const dry=assembleDry(source,length,i,sr),tone=recordingTone(i);
      const tr=track(role+' · 回溯 '+pad(next+i),role,dry,1,false,start);
      tr.latencyMs=ms;tr.polish=vpSafe(vpNewTake(role,start));tr.singer=inputSinger(i);
      tr.rack=harmonyRack(harmonyInput(i,role)?.id);tr.fxBypass=armFxOff(i,role);
      tr.autoTone={...autoToneDefaults(),enabled:tone!=='off'&&tone!=='midi',mode:'scale',
        key:autoToneKey().label,scale:autoToneKey().scale,followSong:true,...tonePresetSettings(tone)};
      v60PrepareTake(tr,{devices,start},i);
      tr.solo=state.tracks.some(t=>t.solo);
      return {track:tr,serial:next+i,batch:next,channel:i,route:r.mic.route,createdAt:Date.now(),
        device:r.mic.device?.label||r.mic.track?.label||devices?.micLabel||'',devices,latencyMs:ms,
        calibration:r.clock?calibration:null,captureReport:retroReport62(source,length,i,dry),mix:projectTakeMix(tr,i,tone==='midi'?'off':tone)};
    });
    const added=takes.map(x=>x.track);
    pause();hideCue62();releaseInput().catch(deviceError);
    historyAction('取回最近的录音',()=>{
      state.tracks.push(...added);state.takes.unshift(...takes);state.unsavedTakes=true;
      state.lastRegion=[start,start+length/sr];room.last=added;room.lastRoute=r.mic.route;
      room.lastDevice=$('micDevice').value;room.lastLimit=false;
      room.selectedClip={track:added[0].id,id:1,autoTake:true};
    });
    for(const t of added)if(t.autoTone.enabled)autoToneChanged(t);
    $('takesBtn').classList.add('ready');useRange(null,false);seek(start);
    afterTake(added,{start,replace:[]});saveTakeVersion(added);
    const levelNote=takeLevelNote62(takes.map(x=>x.captureReport));
    if(takes.some(x=>x.captureReport.missing))roomError('回溯中有输入缺口，已保留收到的干声，请在录音历史检查。');
    else if(levelNote)roomError(levelNote);
    else toast('已取回 '+(length/sr).toFixed(1)+' 秒 · '+timeText(start)+' · 可撤回');
  }catch(e){$('retroHint62').textContent=e.message;roomError(e.message)}
}
function bindCue62(){
  $('cueDesk62').onclick=()=>{
    if(!$('cuePanel62').hidden){hideCue62();return}
    $('cuePanel62').hidden=false;$('cueDesk62').setAttribute('aria-expanded','true');paintRecording62();
  };
  $('cueClose62').onclick=()=>hideCue62(true);
  document.addEventListener('pointerdown',e=>{
    if(!$('cuePanel62').hidden&&!e.target.closest('#cuePanel62,#cueDesk62'))hideCue62();
  },true);
  $('retroArm62').onclick=armRetro62;$('retroSave62').onclick=retrieveRetro62;
  $('again62').onclick=$('cueAgain62').onclick=againTake62;
  $('cueComp62').onclick=()=>{hideCue62();$('roomComp').click()};
  for(const [key,name] of Object.entries(cueChannels62)){
    const label=document.createElement('label'),id='cueLevel62-'+key;
    label.innerHTML='<span>'+name+'</span><input id="'+id+'" type="range" min="0" max="100" value="100" aria-label="'+name+'监听比例"><output for="'+id+'">100%</output>';
    $('cueSliders62').append(label);const slider=$(id);
    slider.oninput=()=>{
      cueMix62[key]=+slider.value;label.lastElementChild.value=slider.value+'%';
      rangeFill(slider);applyCue62();
    };
    slider.ondblclick=()=>{slider.value=100;slider.oninput()};rangeFill(slider);
  }
  $('cueReset62').onclick=()=>{
    for(const key in cueMix62){
      const el=$('cueLevel62-'+key);el.value=100;cueMix62[key]=100;el.nextElementSibling.value='100%';rangeFill(el);
    }
    applyCue62();
  };
}
bindCue62();
