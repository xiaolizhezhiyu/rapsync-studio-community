const room={
  active:false,rows:[],sections:[],zoom:1,left:0,follow:true,last:[],mic:null,micToken:0,camToken:0,
  pendingMic:false,pendingCam:false,reviewing:false,meterHold:[],micMonitor:false,trackDirty:false,outputDevice:'',outputManual:false,snap:studioPreference('room.snap.v1',true)!==false
};
function roomError(message){
  $('roomError').hidden=!message;$('roomError').querySelector('span').textContent=message||'';
}
function armedRoles(){return $('micRoute').value==='pair'?[$('takeRole').value,$('takeRoleB').value]:[$('takeRole').value]}
function recordEnd(start){
  if(room.range)return room.range[1];
  if(!$('endSection').checked)return state.duration;
  return room.sections.find(s=>s.start>start+.0001)?.start??state.duration;
}
function clearMeter(){
  room.meterHold=[];room.clipUntil=0;room.nextMeterAt=0;
  for(const id of ['micMeter','micMeterB']){
    const el=$(id);el.style.setProperty('--level','0%');el.style.setProperty('--hold','0%');
    el.setAttribute('aria-valuenow',-60);el.classList.remove('has-signal');
  }
  $('inputNotice').textContent=$('micRoute').value==='pair'?'输入 1、2 各录一轨':'戴耳机录制，避免串音';
  $('peakDb').textContent='−∞ dBFS';$('peakDb').classList.remove('hot');
}
function setMicMonitor(enabled){
  room.micMonitor=!!enabled;
  cueDispatch39();
  $('liveMonitor39')?.classList.toggle('on',!!(room.liveTuning&&room.micMonitor||room.guideFollow39));
  if(nativeDesktop)windowsSound.monitor();
  if(room.mic?.monitor)room.mic.monitor.gain.setTargetAtTime(room.micMonitor?cueLevel62("mic"):0,ac.currentTime,.012);
  const button=$('micMonitor');
  if(button){
    button.setAttribute('aria-pressed',room.micMonitor);
    const text=room.micMonitor&&room.liveTuning?'修音耳返':'耳返';
    if(button.textContent!==text)button.textContent=text;
    button.classList.toggle('on',room.micMonitor);
    button.title=room.micMonitor?'关闭人声监听，保留录音':'打开人声监听。建议佩戴耳机';
  }
}
// Segments share the same nonlinear scale as the printed meter ticks.
function meterPercent(db){
  const levels=[-60,-36,-24,-12,-6,0];
  for(let i=1;i<levels.length;i++)if(db<=levels[i])return 20*((i-1)+clamp((db-levels[i-1])/(levels[i]-levels[i-1]),0,1));
  return 100;
}
function updateMeter(data){
  const quality39=cueInput39(data);
  const now=performance.now(),values=[],wasClipping=room.clipUntil>now;
  for(const [i,a] of [data.a,data.b].entries()){
    if(!a)continue;
    let peak=0;
    for(let j=0;j<a.length;j++)peak=Math.max(peak,Math.abs(a[j]));
    if(peak>.997)room.clipUntil=now+1700;
    const db=20*Math.log10(Math.max(.00001,peak));
    const held=room.meterHold[i]||(room.meterHold[i]={db:-100,until:0,level:-100});
    if(db>=held.db||now>held.until){held.db=db;held.until=now+850}
    held.level=Math.max(db,held.level-3.3);
    values.push(held.db);
  }
  const clip=room.clipUntil>now,m=Math.max(...values);
  if(document.hidden||now<room.nextMeterAt&&(wasClipping||!clip))return;
  room.nextMeterAt=now+32;
  if(nativeDesktop&&now>=(room.nextCueStat||0)){
    room.nextCueStat=now+300;paintCueQueue39();
  }
  for(const [i,held] of room.meterHold.entries()){
    if(!held)continue;
    const el=$(i?'micMeterB':'micMeter');
    el.style.setProperty('--level',meterPercent(held.level)+'%');
    el.style.setProperty('--hold',meterPercent(held.db)+'%');
    el.classList.toggle('has-signal',held.db>-60);
    el.setAttribute('aria-valuenow',Math.round(clamp(held.level,-60,0)));
  }
  $('peakDb').classList.toggle('hot',clip);
  const peak=(m<=-90?'−∞':m.toFixed(1))+' dBFS';
  const notice=clip?'过载，请降低输入增益':quality39||(m>-6?'电平偏高，稍离开麦克风':m<-48?'输入较轻，请靠近麦克风':data.b?'双轨输入 · 1 / 2':'输入正常');
  if($('peakDb').textContent!==peak)$('peakDb').textContent=peak;
  if($('inputNotice').textContent!==notice)$('inputNotice').textContent=notice;
}
function roleCues(role){
  let match=r=>r===role;
  // Named leads in a multi-artist sidecar share the main prompter. The
  // harmony hints often have the same timestamps and must stay on their lane.
  const original=activeVocalSong(),named=original?.localEdition&&original.vocalPlan.players.length>1;
  if(named&&(role==='主唱'||/叠唱/.test(role))){
    const names=new Set(['主唱',...original.vocalPlan.players.map(p=>p.name)]);
    match=r=>names.has(r);
  }else if(/叠唱/.test(role))match=r=>r==='主唱';
  else if(role==='和声')match=r=>/和声/.test(r);
  else if(role==='和声高'||role==='和声低')match=r=>r===role||r==='和声';
  const cues=state.groups.map(g=>({time:g.time,parts:g.parts.filter(p=>match(p.role))})).filter(g=>g.parts.length);
  return cues.length?cues:state.groups;
}
function updateRoomRoles(){
  const pair=$('micRoute').value==='pair';
  // A second lead must not inherit harmony EQ, panning or attenuation.
  // Keep a role the performer already chose, including when re-recording.
  if(pair&&room.autoRoleB&&$('takeRoleB').value===room.autoRoleB){
    room.autoRoleB=duetInputs()&&$('takeRole').value==='主唱'?'主唱':$('takeRole').value==='和声高'?'和声低':'和声高';
    $('takeRoleB').value=room.autoRoleB;
  }
  $('roleB').hidden=$('micMeterB').hidden=!pair;
  $('recordRoom').classList.toggle('rs-pair',pair);
  for(const id of ['takeRole','takeRoleB'])$(id).parentElement.style.setProperty('--role-c',color($(id).value));
  paintHarmonyInputs();room.cues=armedRoles().map(roleCues);room.cueKey='';room.noteKey='';
  if(!room.mic)clearMeter();
  roomTime();
}
function showCue(){
  const t=state.time,notes=harmonyAt(t);
  const name=room.sections.findLast(s=>s.start<=t)?.name||'同步提词';
  const plan=state.vocalPlan;
  const row=plan?.enabled&&!state.fx.rack&&plan.players.length>=2?vocalRowAt(t,plan):null;
  const noteKey=(notes?notes.join('|'):name)+'/'+(row?.start??'');
  if(room.noteKey!==noteKey){
    const part=row?(row.together?plan.players.map(v=>v.id).join(' + ')+' 合唱':row.singer+' · '+vocalPartName(row,plan)):'';
    $('cueSection').textContent=(row?vocalKinds[row.kind]:notes?.[0]||name)+(part?'  ·  '+part:'');
    $('cueSection').title=$('cueSection').textContent;
    $('cueChord').textContent=notes?.[1]||'';
    $('cueHigh').textContent=notes?'高  '+notes[2]:'';
    $('cueLow').textContent=notes?'低  '+notes[3]:'';
    room.noteKey=noteKey;
  }
  const indexes=room.cues.map(lines=>lineAt(t,lines)),key=indexes.join('/');
  if(room.cueKey===key)return;
  room.cueKey=key;
  const line=(which,index)=>room.cues[which]?.[index]?.parts.map(p=>p.text).join('  ·  ')||'';
  const i=indexes[0],currentLine=line(0,i),nextLine=line(0,i+1);
  const roles=armedRoles(),two=roles.length>1&&roles[0]!==roles[1];
  const main=currentLine||(nextLine?'准备进入 · '+timeText(room.cues[0][0].time):state.title);
  $('cueNow').textContent=(two?roles[0]+'  ·  ':'')+main;
  $('cueNow').classList.toggle('rs-long',main.length>18);
  $('cueNext').textContent=two?roles[1]+'  ·  '+(line(1,indexes[1])||line(1,0)||'等待进入'):nextLine||(!room.cues[0].length?'可在播放台导入同步歌词':'');
  $('cueNow').title=$('cueNow').textContent;$('cueNext').title=$('cueNext').textContent;
}
function roomTime(position=state.time){
  if(!room.active||!room.cues)return;
  paintRoomPulse();
  const s=timeText(state.time);
  if(s!==room.lastTime){
    const whole=s.slice(0,-3),clock=$('roomNow');
    if(clock.firstChild.nodeValue!==whole){
      clock.firstChild.nodeValue=whole;
      const cursor=$('takeFrom').options[0];
      if(cursor)cursor.text='光标 · '+whole;
    }
    clock.lastElementChild.textContent=s.slice(-3);
    const head=$('playhead'),at=state.playing?Math.floor(state.time*10)/10:roundTime(state.time);
    if(head.getAttribute('aria-valuenow')!==String(at)){
      head.setAttribute('aria-valuenow',at);head.setAttribute('aria-valuetext',s);
    }
    room.lastTime=s;
  }
  if(state.recording?.started&&!state.recording.finishing){
    const label='录音中  '+mmss(state.time-state.recording.start);
    if($('roomStatus').textContent!==label)$('roomStatus').textContent=label;
  }
  showCue();movePlayhead(position);paintVocalPosition(true);
}
function roomSeek(t,follow=true){
  if(state.recording||state.busy)return;
  if(room.range&&(t<room.range[0]||t>room.range[1]))useRange(null);
  $('takeFrom').value='cursor';room.follow=follow&&!room.followOff;room.liveDirty=true;
  if(follow&&room.followOff&&room.zoom>1&&(ratioAt(t)<0||ratioAt(t)>1)){
    room.left=t-viewLength()*.16;drawViewport(t);
  }
  seek(t);$('followTime').setAttribute('aria-pressed',room.follow);
}
function roomStep(direction){
  const lines=room.cues[0],i=lineAt(state.time,lines)+direction;
  roomSeek(!lines.length?state.time+direction*5:i<0?0:lines[i]?.time??state.duration);
}
function roomVolume(){
  const pct=Math.round((state.muted?0:state.level)*100);
  $('roomVolume').value=pct;rangeFill($('roomVolume'));
  $('monitorValue').textContent=pct+'%';
  btnIcon('roomMute',pct?'headphones':'mute',pct?'监听静音 (M)':'恢复监听 (M)');
}
function roomTransport(){
  updateTabLock();
  if(!room.active)return;
  const t=state.recording,lock=!!t||state.busy,done=!!t?.finishing,live=!!t?.started&&!done;
  const ready=room.mic?.ready,requesting=room.pendingMic||room.pendingCam;
  const stage=done?'finishing':live?'live':t?.counting?'count':t||requesting?'connecting':state.playing?'playing':ready?'test':'ready';
  const labels={ready:'准备就绪',connecting:'连接设备中',test:'正在试音',count:t?.lead?'预听伴奏':'预备倒数',live:'录音中  00:00',finishing:'正在写入音轨',playing:state.reviewEnd?'正在回听':room.rangePlaying&&room.repeat?'循环试听':'正在试听'};
  const root=$('recordRoom');root.dataset.stage=stage;
  $('playhead').setAttribute('aria-valuemax',state.duration);
  $('playhead').setAttribute('aria-disabled',String(lock));$('playhead').tabIndex=lock?-1:0;
  $('roomStatus').textContent=playPending?'准备回听中…':labels[stage];
  for(const id of ['roomBack','roomProduce','liveMonitor39','punch39','drift39','roomVoiceColor','roomVoice60','roomVoiceFit','roomPitch','roomMix','roomSave','roomExport','micDevice','micRoute','outputDevice','chooseOutput','refreshDevices','takeRole','takeRoleB','countMode','takeFrom','recordTone','roomKeyRoot','roomKeyScale','roomKeyDetect','roomVoice','roomVocalPlan','endSection','roomAdd','addLane','roomProjects','roomTakes','roomComp','roomStart','roomPlay','roomMetro','review','retryTake','overdub','midiDevice','midiConnect'])$(id).disabled=lock;
  if(nativeDesktop)$('midiDevice').disabled=lock||!midiState.ports?.length;
  $('recordCam').disabled=lock;camPaintControls(lock);
  for(const id of ['pickRange','rangeText','rangeLoop','rangeClear'])$(id).disabled=lock;
  $('goTake').disabled=done||state.busy||(!t&&requesting);
  $('goTake').title=t?'停止或取消录音 (Esc)':'开始录音 (R)';
  $('goTake').querySelector('i').innerHTML=icon(t?'stop':'record');
  $('goTake').querySelector('span').textContent=done?'写入中…':live?'停止录音':t?'取消录制':'开始录音';
  $('refreshDevices').disabled=lock||!!room.scanning;
  $('testMic').disabled=lock;$('testMic').textContent=room.pendingMic?'取消':ready?(t?'已连接':'结束试音'):'试音';
  $('testMic').setAttribute('aria-pressed',!!ready);
  setMicMonitor(room.micMonitor);
  $('roomMetro').setAttribute('aria-pressed',state.metro);
  $('roomSave').classList.toggle('rs-dirty',!!state.unsavedTakes||room.trackDirty);
  $('roomBpm').textContent=bpmAt()+' BPM';
  $('roomProfile').textContent=state.fxBypass?'混音已旁通':rackLabel();
  $('roomProfile').title=$('roomProfile').textContent;paintVocalPosition();
  $('roomInfo').textContent=ac.sampleRate/1000+' kHz';
  paintHarmonyInputs();paintArmSwitches();
  $('roomHover').hidden=true;
  $('takeActions').hidden=lock||!room.last.length;
  $('review').querySelector('span').textContent=state.playing&&state.reviewEnd?'暂停回听':'回听本次';
  $('review').querySelector('i').innerHTML=icon(state.playing&&state.reviewEnd?'pause':'play');
  btnIcon('roomPlay',playPending?'stop':state.playing?'pause':'play',playPending?'取消准备播放':state.playing?'暂停 (空格)':'试听 (空格)');
  for(const el of all('.rs-trackname,.rs-options,.rs-lock,.rs-empty,.rs-new-lane-zone,[data-arm] button,#sectionBar button',root))el.disabled=lock;
  for(const el of all('[data-mix-track] button',root))el.disabled=state.busy||!!t&&!live;
  for(const el of all('.rs-arm-state',root))el.textContent=live?'录音中':t?.counting?'倒数中':done?'写入中':'待录';
  paintLatency();roomVolume();historyUpdateUI();paintClipTools();paintRecording62();
}
function refreshRoom(reset=false){
  if(!room.active)return;
  room.last=room.last.filter(t=>state.tracks.includes(t));
  if(!room.last.length)room.reviewing=false;
  const song=librarySongs().find(s=>s.id===state.libraryId);
  room.sections=librarySections(song||{});
  // Keep the score's punch points intact. A local song without score markers
  // can use its own mix boundaries for seeking and recording to the next cue.
  if(!room.sections.length&&state.vocalPlan?.enabled&&state.vocalPlan.rows.length>1){
    room.sections=state.vocalPlan.rows.map(r=>({
      start:r.start,kind:r.kind,name:(state.vocalPlan.players.length>1?(r.together?state.vocalPlan.players.map(v=>v.id).join('+'):r.singer)+' · ':'')+
        (r.name==='新分段'?vocalKinds[r.kind]:r.name)
    }));
  }
  for(const img of [$('roomArt'),$('cueArtwork')]){
    const art=state.photoURL||(demo.library.includes(song)||isPersonalSong(song)?song.cover:'');
    const key=state.photoURL||song?.id||'';
    img.hidden=!art;
    if(art&&img.dataset.key!==key){img.src=art;img.dataset.key=key}
    if(!art&&img.hasAttribute('src')){img.removeAttribute('src');delete img.dataset.key}
  }
  $('roomSong').textContent=projects.session.meta?.name||state.title;$('roomSong').title=state.title+' · '+state.artist;
  const activeKey=autoToneKey();
  $('roomKey').textContent=state.key?activeKey.label+(activeKey.scale==='minor'?'m':''):song?.key||'';$('roomKey').hidden=!state.key&&!song?.key;
  bindKeyControls('room');
  $('roomDuration').textContent=mmss(state.duration);
  $('takeFrom').replaceChildren(new Option('光标 · '+mmss(state.time),'cursor'),new Option('歌曲开头 · 00:00','start'));
  for(const [i,s] of room.sections.entries())$('takeFrom').add(new Option(s.name+' · '+timeText(s.start),String(i)));
  $('endSection').parentElement.hidden=!room.sections.length;
  if(!room.sections.length)$('endSection').checked=false;
  updateRoomRoles();renderLanes(reset);roomTime();
}
function recordPanel(start=state.time,restored=null){
  if(room.active||state.busy||state.recording||!state.tracks.length)return;
  pause();stopVoiceAudition();closePanel();
  const same=room.session===state.tracks[0].id;
  room.session=state.tracks[0].id;
  room.prev={rate:state.rate,loop:state.loop,metro:state.metro};
  room.active=true;room.follow=true;room.followOff=false;room.selectingRange=false;
  room.lastTime='';room.left=0;room.zoom=1;room.rows=[];room.cues=null;
  if(!same){
    room.driftTicket39=null;detectAfter39(null);
    room.armTone=[];room.armBypass=[];room.harmony={};
    const last=state.takes.find(t=>state.tracks.includes(t.track));
    const batch=last?.batch?state.takes.filter(t=>t.batch===last.batch&&state.tracks.includes(t.track)).slice(0,2):last?[last]:[];
    room.last=batch.map(t=>t.track);room.lastLimit=false;room.lastDevice=last?.devices?.mic||'';room.lastPunch=null;
    room.lastRoute=last?.route==='pair'&&batch.length===1?(last.channel?'right':'left'):last?.route||'mono';
    $('endSection').checked=false;$('micRoute').value='mono';
  }
  room.reviewing=false;
  const keepRole=same?$('takeRole').value:'',keepB=same?$('takeRoleB').value:'';
  $('takeRole').innerHTML=$('takeRoleB').innerHTML=roleOptions();
  if(!same)room.autoRoleB=duetInputs()?'主唱':'和声高';
  $('takeRole').value=room.entryRole||state.filter||keepRole||'主唱';$('takeRoleB').value=keepB||room.autoRoleB||'和声高';
  room.entryRole='';
  if(!same)applyProjectArming(projects.session.deviceConfig);
  state.rate=1;state.loop=false;state.metro=false;state.reviewEnd=null;
  state.time=start>=state.duration-.2?0:clamp(start,0,state.duration);
  $('playerPage').hidden=$('playerHeader').hidden=true;$('recordRoom').hidden=false;
  // Restore a parked tab before measuring the lanes. Building a default room
  // first forces a second layout, loses its scroll position and repaints PCM.
  if(restored)restoreRoomTab(restored);
  setConsoleView(restored?.view||'studio');
  if(typeof workspace68!=='undefined')workspace68.enter(restored);
  document.body.classList.add('in-room');
  $('record').disabled=true;$('rates').hidden=true;$('countdown').hidden=true;
  document.title=state.title+' · 多轨录音台 | RapSync';
  vpAutoPaint();checkRecordingSpace();
  roomError(projects.session.routeNotice||'');refreshRoom(true);refreshInputs().catch(deviceError);
  room.recordTone=room.recordTone||'off';paintArmSwitches();
  if(state.cam)cameraPreview(state.cam);
  $('roomTitle').focus({preventScroll:true});
}
function exitRoom(){
  if(!room.active||state.busy||state.recording)return;
  if(room.editDrag?.kind==='order')room.editDrag.cancel();else room.cancelClipDrag?.();
  if(typeof workspace68!=='undefined')workspace68.leave();
  closeClipMenu();
  hideCue62();pause();releaseInput();releaseCamera();room.active=false;
  Object.assign(state,room.prev);
  $('recordRoom').hidden=true;$('playerPage').hidden=$('playerHeader').hidden=false;
  $('record').disabled=false;document.body.classList.remove('in-room');
  resetTimelineSurface();$('roomLanes').replaceChildren();room.rows=[];room.geometry=null;
  document.title=state.title+' · 合拍 RapSync';
  paintTrackSummary();paintSongKey();
  paintRate();paintLoop();paintMetro();paintVolume();paintTime();focusLine(true);drawWave(true);
  $('record').focus({preventScroll:true});
}
function lastBounds(){
  const a=room.last.filter(t=>trackFrames(t));
  if(!a.length)return [0,0];
  return [clamp(Math.min(...a.map(t=>t.offset)),0,state.duration),clamp(Math.max(...a.map(t=>t.offset+trackDuration(t))),0,state.duration)];
}
function afterTake(added,t){
  if(!room.active)return;
  if(!added.length&&t.view){Object.assign(room,t.view)}
  if(added.length){
    room.reviewing=true;room.selectedClip={track:added[0].id,id:1,autoTake:true};
    room.lastPunch=room.range?.slice()||null;
    const span=added[0].buffer.duration;
    const z=2**Math.max(0,Math.floor(Math.log2(state.duration/Math.max(4,span*1.35))));
    room.zoom=clamp(z,1,maxZoom());
    room.left=clamp(t.start-viewLength()*.12,0,state.duration-viewLength());room.follow=!room.followOff;
  }
  refreshRoom();
  if(added.length){
    const row=room.rows.find(r=>r.track===added[0]);
    if(row){
      const host=$('roomLanes'),first=row.el.offsetTop;
      host.scrollTop=Math.max(0,first+(row.el.offsetHeight*added.length)-host.clientHeight);
    }
    detectAfter39(added[0]);
    if(t.punch39)toast(t.punch39.joined?'已衔接补录片段 · 原音频保留，可撤回':'补录已独立成轨，原轨不变。');
    else if(t.protected62)toast('重录输入异常，上一遍继续播放，本遍已静音保留。');
    else if(t.replace.length)toast('已保留原轨并静音，可在轨道列表中切换版本。');
  }
  $('goTake').focus({preventScroll:true});
}
function reviewLast(){
  if(!room.last.length||state.recording)return;
  if((state.playing||playPending)&&state.reviewEnd){pause();return}
  const [start,end]=lastBounds();
  if(end<=start)return roomError('这次录音已移出歌曲范围，请先调整轨道偏移。');
  pause();roomSeek(start);state.reviewEnd=end;play();
}
function overdub(){
  if(!room.last.length||state.recording)return;
  useRange(room.lastPunch?.slice()||null,false);
  pause();roomSeek(lastBounds()[0]);
  const roles=['主唱','叠唱左','叠唱右','和声高','和声低','Ad-lib'];
  const used=new Set(state.tracks.filter(voiceEligible).map(t=>t.role));
  $('takeRole').value=roles.find(s=>!used.has(s))||'和声';
  if($('micRoute').value==='pair'){$('takeRoleB').value=$('takeRole').value==='和声高'?'和声低':'和声高';room.autoRoleB=null}
  room.reviewing=false;updateRoomRoles();renderLanes(true);$('takeRole').focus({preventScroll:true});
}
function retryTake(){
  if(!room.last.length||state.recording||room.pendingMic||room.pendingCam)return;
  const old=room.last;
  useRange(room.lastPunch?.slice()||null,false);
  pause();roomSeek(lastBounds()[0]);
  if(room.lastDevice&&!all('option',$('micDevice')).some(o=>o.value===room.lastDevice)){
    roomError('上次的输入设备已断开，请重新连接，或用当前设备另录一轨。');return;
  }
  releaseInput();
  $('micRoute').value=old.length===2?'pair':room.lastRoute==='pair'?'mono':room.lastRoute||'mono';
  $('micDevice').value=room.lastDevice||'';
  $('takeRole').value=old[0].role;if(old[1]){$('takeRoleB').value=old[1].role;room.autoRoleB=null}
  $('endSection').checked=room.lastLimit&&room.sections.length>0;
  updateRoomRoles();beginTake(old);
}
function openFromRoom(fn){
  if(state.recording||state.busy)return;
  if(room.active){pause();releaseInput();releaseCamera();roomError('');roomTransport()}
  else pause();
  fn();
}
async function saveFromRoom(){
  if(!room.active||state.recording||state.busy)return;
  pause();releaseInput();releaseCamera();roomError('');
  state.busy=true;roomTransport();$('recordRoom').inert=true;
  try{await saveLocalAndNotify()}
  catch(e){roomError(e.message||'工程未能保存，请稍后重试。')}
  finally{state.busy=false;$('recordRoom').inert=false;roomTransport()}
}
function editRoomTrack(t){
  if(!state.tracks.includes(t)||state.recording||state.busy)return;
  const idx=state.tracks.indexOf(t),isTake=state.takes.some(tk=>tk.track===t);
  const movable=idx>0||state.freeTimeline,removable=movable&&state.tracks.length>1;
  const labelPan=v=>v===0?'居中':(v>0?'右 ':'左 ')+Math.abs(v);
  const calibration=voiceEligible(t)?timingProfile61(t):null;
  let alignedMs=t.latencyMs||0,residual=timingResidual61(t);
  openFromRoom(()=>modal('轨道设置 · '+pad(idx+1),'<div class="stack rs-edit">'+
    '<label class="field">轨道名称<input id="editName" maxlength="120" value="'+esc(t.name)+'"></label>'+
    '<div class="between"><span>声像</span><output id="panRead">'+labelPan(t.pan)+'</output></div>'+
    '<div class="row"><span>L</span><input aria-label="声像" id="editPan" type="range" min="-100" max="100" value="'+t.pan+'"><span>R</span><button id="panCenter" class="chip">居中</button></div>'+
    (movable?'<div class="between wrapRow"><label for="editOffset">起点偏移（毫秒）</label><div class="row rs-adjust"><button class="chip" id="earlier">−10</button><input id="editOffset" type="number" step="1" value="'+Math.round(t.offset*1000)+'"><button class="chip" id="later">+10</button></div></div>':'')+
    (movable&&voiceEligible(t)?'<div class="between wrapRow alignRow"><small id="alignedRead">本轨补偿 · '+latencyDescription(alignedMs)+(residual?' · 开口已'+timingMovement61(residual):'')+'</small><button class="chip" type="button" id="alignTrack" '+(!calibration?'disabled':'')+'>'+(calibration?(residual?'替换开口对齐':'用录制设备校准')+' · '+calibration.ms+' ms':timingKey61(t)?'录制设备未校准':'无设备记录')+'</button></div>':'')+
    (movable&&voiceEligible(t)?'<label class="inline" title="拖动整轨、调整起点或整轨对齐时同步移动智能混音区间。剪切、跨轨复制和逐句对齐不改变区间。"><input type="checkbox" id="fitFollowsTrack" '+(t.fitFollowsTrack?'checked':'')+'>分段适配跟随整轨移动</label>':'')+
    (voiceEligible(t)?'<label class="field">本轨歌手与预设<select id="editTrackProfile">'+vocalTrackOptions(t)+'</select></label>':'')+
    '<button id="roomRackEdit" class="rxLaunch" type="button" title="如有待应用的轨道设置，会先应用再打开效果器">'+icon('mixer')+'<span>本轨效果器 · '+esc(rackLabel(t))+'</span>'+icon('plus')+'</button>'+
    (vfIsTake(t)?'<button type="button" class="rxLaunch" id="editVoiceColor">'+vcIcon()+'<span>人声音色转换 · '+vcLabel(t)+'</span>'+icon('plus')+'</button>':'')+
    (vfIsTake(t)?'<button type="button" id="editPolish" class="rxLaunch">'+icon('mixer')+'<span>人声精修 · '+vpLabel(t)+'</span>'+icon('plus')+'</button>':'')+
    (vfIsTake(t)?'<button type="button" id="editVoiceFit" class="rxLaunch" title="先应用本页修改，再测量本轨干声与现有混音">'+icon('fxBox')+'<span>智能混音 · '+(vfEnabled(t)?(t.voiceFit.ranges?.length?'已适配 '+t.voiceFit.ranges.length+' 段':'已适配 '+t.voiceFit.amount+'%'):t.voiceFit?'已暂停':'分析本轨声线')+'</span>'+icon('plus')+'</button>':'')+
    (voiceEligible(t)?trackFxMarkup(t)+autoToneMarkup(t):'<p class="hint">Auto Tone 仅用于人声轨，伴奏保持原样。</p>')+'<div class="row wrapRow"><button class="chip" id="hearTrack">'+icon('play')+'独听本轨</button>'+auButton(t)+(voiceEligible(t)?'<button class="chip" id="hearTrackDry">对比干声</button>':'')+freezeButton(t)+'<button class="chip" id="saveTrackDry">'+icon('download')+'保存干声</button></div>'+
    '<p class="hint">'+(movable?'偏移为正会推迟声音，负值会提前。':'伴奏默认锁定。点轨名旁的锁头可解锁、拖动和剪辑。')+(isTake?'移出后仍可从本次录音历史加回。':'')+'</p>'+errBox+
    '<div class="foot">'+(removable?'<button id="dropTrack" class="link danger" style="margin-right:auto">移出混音</button>':'')+'<button class="secondary" id="undoTrack">取消</button><button class="primary" id="applyTrack">应用</button></div></div>'));
  const pan=$('editPan'),offset=$('editOffset'),preset=$('editTrackProfile'),readAutoTone=voiceEligible(t)?autoToneBind(t):()=>t.autoTone||autoToneDefaults();
  if(preset)preset.value=vocalSelection(t);
  const readFX=preset?bindTrackFx(t):()=>({});
  pan.oninput=()=>{rangeFill(pan);$('panRead').textContent=labelPan(+pan.value)};pan.oninput();
  $('panCenter').onclick=()=>{pan.value=0;pan.oninput()};
  if(offset){
    $('earlier').onclick=()=>{offset.value=Number(offset.value)-10};
    $('later').onclick=()=>{offset.value=Number(offset.value)+10};
  }
  if($('alignTrack')&&calibration)$('alignTrack').onclick=()=>{
    const next=+offset.value+Math.round(timingDelta61({latencyMs:alignedMs,smartAlignOffset:residual},calibration.ms)*1000);
    if(!offset.value||(trackFrames(t)>0&&next<=-trackDuration(t)*1000)||next>=state.duration*1000){fail('对齐会把音轨移出歌曲，请检查偏移值。');return}
    offset.value=next;alignedMs=calibration.ms;residual=0;$('alignTrack').textContent='已预览 · '+alignedMs+' ms';
    $('alignedRead').textContent='本轨补偿 · '+latencyDescription(alignedMs);
    offset.dispatchEvent(new Event('input',{bubbles:true}));
  };
  function options(){
    const name=$('editName').value.trim();
    if(!name)throw Error('请填写轨道名称。');
    if(offset&&(!offset.value||!Number.isFinite(+offset.value)||+offset.value/1000>=state.duration||(trackFrames(t)>0&&+offset.value/1000<=-trackDuration(t))))throw Error('请让音轨至少有一部分位于歌曲内。');
    return {name,fitFollowsTrack:!!$('fitFollowsTrack')?.checked,latencyMs:alignedMs,smartAlignOffset:residual,pan:+pan.value,offset:offset&&+offset.value!==Math.round(t.offset*1000)?+offset.value/1000:t.offset,...vocalChoice(preset?.value||'',t),autoTone:readAutoTone(),...readFX()};
  }
  let preview=null,previewSerial=0,previewMode='';
  const wet=$('hearTrack'),dry=$('hearTrackDry');
  function stopPreview(){
    previewSerial++;previewMode='';
    if(preview){
      const {source,gain}=preview;source.onended=null;
      try{source.stop()}catch{}source._rackGraph?.dispose();source.disconnect();gain.disconnect();preview=null;
    }
    wet.innerHTML=icon('play')+'独听本轨';
    if(dry)dry.textContent='对比干声';
  }
  $('panel').addEventListener('close',stopPreview,{once:true});
  wet.closest('.rs-edit').addEventListener('input',stopPreview);
  const audition=async mode=>{
    if(previewMode===mode){stopPreview();return}
    stopPreview();previewMode=mode;
    const ticket=previewSerial,button=mode==='dry'?dry:wet;
    try{
      const tr={...t,...options()};button.textContent='准备中…';
      if(tr.fitFollowsTrack)tr.voiceFit=vfShiftRanges(t.voiceFit,tr.offset-t.offset);
      if(!trackFrames(tr))throw Error('当前轨道没有片段，请先还原或粘贴片段。');
      const [buffer]=await Promise.all([mode==='dry'?arrangedBuffer(t):prepareTrackAudio(tr),ensureMonitorOutput()]);
      if(ticket!==previewSerial||!wet.isConnected||!$('panel').open)return;
      const source=ac.createBufferSource(),gain=ac.createGain();preview={source,gain};
      source.buffer=buffer;gain.gain.value=t.volume;
      if(mode==='dry')source.connect(gain);
      else source._rackGraph=voiceChain(ac,source,gain,tr,ac.currentTime,Math.max(0,tr.offset));
      connectTrack(ac,gain,bus,tr,ac.currentTime,mode==='dry'?null:Math.max(0,tr.offset));
      source.onended=stopPreview;source.start(0,Math.max(0,-tr.offset),Math.min(buffer.duration,state.duration-Math.max(0,tr.offset)));
      button.innerHTML=icon('stop')+(mode==='dry'?'停止干声':'停止独听');
    }catch(e){if(ticket===previewSerial){stopPreview();fail(e.message)}}
  };
  wet.onclick=()=>audition('wet');
  if(dry)dry.onclick=()=>audition('dry');
  $('saveTrackDry').onclick=()=>download(makeWav(arrangedBuffer(t)),state.title+'_'+t.name+'.wav');
  $('undoTrack').onclick=closePanel;
  if(removable)$('dropTrack').onclick=()=>{
    const b=$('dropTrack');
    if(!b.dataset.confirm){b.dataset.confirm='1';b.textContent='确定移出';return}
    historyAction('移出音轨',()=>{state.tracks.splice(idx,1);room.trackDirty=true;if(idx===0)lastPixel=-1;if(room.captureTrack===t.id)room.captureTrack=null;if(isTake)state.unsavedTakes=true});
    stopPreview();closePanel();
  };
  let draftDirty=false;
  wet.closest('.rs-edit').addEventListener('input',()=>{draftDirty=true});
  wet.closest('.rs-edit').addEventListener('click',e=>{if(e.target.closest('#earlier,#later,#panCenter,#alignTrack,#toneStrong,#toneNatural,#toneTight'))draftDirty=true});
  if($('editPitch'))$('editPitch').onclick=()=>{if(draftDirty)applyTrack('pitch');else{stopPreview();openNoteEditor(t,'track')}};
  if($('editVoiceColor'))$('editVoiceColor').onclick=()=>{if(draftDirty)applyTrack('color');else{stopPreview();openVoiceColor(t,'track')}};
  if($('editPolish'))$('editPolish').onclick=()=>{if(draftDirty)applyTrack('polish');else{stopPreview();openPolish(t,'track')}};
  if($('editVoiceFit'))$('editVoiceFit').onclick=()=>{if(draftDirty)applyTrack('fit');else{stopPreview();openVoiceFit(t,'track')}};
  $('roomRackEdit').onclick=()=>{
    if(draftDirty)applyTrack(true);
    else{stopPreview();rackPanel(t)}
  };
  const auto=$('panelContent').querySelector('[data-au-track]');
  if(auto)auto.onclick=()=>{stopPreview();if(draftDirty)applyTrack('automation');else openAutomation(t,'track')};
  const freeze=$('panelContent').querySelector('[data-freeze-track]');
  if(freeze)freeze.onclick=()=>{stopPreview();if(draftDirty){applyTrack('freeze');return}toggleFreeze(t)};
  $('applyTrack').onclick=()=>applyTrack(false);
  function applyTrack(openRack){
    try{
      const props=options(),priorTone60=t.autoTone?.enabled?t.autoTone.strength:null;
      historyAction('编辑音轨',()=>{
        setTrackPosition(t,props.offset,props.fitFollowsTrack);
        Object.assign(t,props);room.trackDirty=true;if(isTake)state.unsavedTakes=true;
      });
      if(preset&&priorTone60!=null&&t.autoTone?.enabled&&t.autoTone.mode!=='midi')
        v60LearnMove(t,{tune:(t.autoTone.strength-priorTone60)*2},'修音力度');
      autoToneChanged(t);
      if(room.last.includes(t))state.lastRegion=lastBounds().map(roundTime);
      stopPreview();if(openRack==='automation')openAutomation(t,'track');else if(openRack==='freeze'){closePanel();toggleFreeze(t)}else if(openRack==='pitch')openNoteEditor(t,'track');else if(openRack==='color')openVoiceColor(t,'track');else if(openRack==='polish')openPolish(t,'track');else if(openRack==='fit')openVoiceFit(t,'track');else if(openRack)rackPanel(t);else closePanel();
    }catch(e){fail(e.message)}
  };
}
function bindRoom(){
  $('roomKeyRoot').innerHTML=keyRootNames.map(k=>'<option value="'+k+'">'+k+'</option>').join('');
  bindKeyControls('room');
  $('roomBack').onclick=exitRoom;
  $('roomSave').onclick=saveFromRoom;
  $('roomMix').onclick=()=>openFromRoom(mixPanel);
  $('roomVoiceColor').onclick=()=>openFromRoom(()=>openVoiceColor());
  $('roomPolishAuto').onclick=()=>vpSetAuto(!vpAuto());
  $('roomVoiceFit').onclick=()=>openFromRoom(()=>openVoiceFit());
  $('roomPitch').onclick=()=>openFromRoom(()=>openNoteEditor());
  $('roomHarmony').onclick=harmonyPanel;
  $('roomVoice').onclick=()=>openFromRoom(()=>rackPanel());
  $('roomVocalPlan').onclick=()=>openFromRoom(()=>vocalEditor('room'));
  $('roomExport').onclick=()=>openFromRoom(exportPanel);
  $('roomTakes').onclick=()=>openFromRoom(takesPanel);$('roomComp').onclick=()=>openFromRoom(compPanel);
  $('roomAdd').onclick=()=>openFromRoom(newTracks);
  $('roomGuide').onclick=()=>historyAction('提示轨静音',()=>{
    const mute=state.tracks.some(t=>t.guide&&!t.mute);
    for(const t of state.tracks)if(t.guide){t.solo=false;t.mute=mute||t.role==='主唱'}
    updateGains();setLaneMix();
  });
  $('roomStart').onclick=()=>roomSeek(0);
  $('roomPlay').onclick=playRoom;
  $('roomMetro').onclick=()=>{toggleMetro();roomTransport()};
  $('roomMute').onclick=()=>{$('muteBtn').click();roomVolume()};
  $('roomMonoBtn').onclick=()=>setMonitorMono(!monitorMonoMode);
  $('roomVolume').oninput=e=>{if(!editHistory.pending)historyBegin('调整监听音量');state.level=+e.target.value/100;state.muted=false;paintVolume();roomVolume()};
  $('roomVolume').onchange=()=>historyCommit();
  toneRecordSetup();
  $('recordTone').onchange=e=>{
    room.recordTone=e.target.value;room.armTone=[];
    if(room.recordTone!=='off')room.lastTone=room.recordTone;
    projectSettingsChanged('录音修音设置');
    roomTransport();
  };
  $('midiConnect').onclick=midiConnect;
  $('midiDevice').onchange=async e=>{await midiBind(e.target.value);projectSettingsChanged('MIDI 输入','midi')};
  $('countMode').onchange=()=>projectSettingsChanged('录音倒数');
  $('testMic').onclick=tryInput;
  $('latencyOpen').onclick=openLatencyPanel;
  $('smartAlign').onclick=()=>{try{smartAlignLast()}catch(e){roomError(e.message)}};
  $('refreshDevices').onclick=refreshAudioDevices;
  room.guideFollow39=studioPreference('room.followGuide39',false)===true;
  $('liveMonitor39').onclick=liveSetup39;
  $('punch39').onclick=punchPanel39;
  $('drift39').onclick=()=>alignPanel39(true);
  $('guideFollow39').setAttribute('aria-pressed',String(room.guideFollow39));
  $('guideFollow39').onclick=()=>{
    room.guideFollow39=!room.guideFollow39;
    $('guideFollow39').setAttribute('aria-pressed',String(room.guideFollow39));
    storeStudioPreference('room.followGuide39',room.guideFollow39);
    if(!room.guideFollow39)cueReset39();
    else if(!state.tracks.some(t=>t.guide&&!t.mute&&/主唱|原唱|领唱|参考人声|lead/i.test(t.name+' '+t.role)))toast('原唱跟随已开 · 请先取消参考原唱静音。');
  };
  $('micMonitor').onclick=()=>setMicMonitor(!room.micMonitor);
  $('outputDevice').onchange=async()=>{
    const output=$('outputDevice').value,input=$('micDevice').value;
    if(!nativeDesktop||!output.startsWith('asio:')&&!input.startsWith('asio:'))return setOutputDevice(output,true,true);
    if(state.recording||room.pendingMic||state.busy||room.outputPromise)return;
    const listening=!!room.mic?.ready&&!room.retro62,owner=projects.session;
    try{
      await releaseInput();
      if(owner!==projects.session||!room.active)return;
      if(await setOutputDevice(output,true,true)&&owner===projects.session){
        $('micDevice').value=output.startsWith('asio:')?output:'';
        $('micRoute').value='mono';$('micDevice').title=$('micDevice').selectedOptions[0]?.text||'输入设备';
        rememberDevices();projectSettingsChanged('录音输入及驱动','input');
        updateRoomRoles();renderLanes(true);
      }
      if(listening&&room.active&&!room.mic&&!room.pendingMic&&!state.recording&&owner===projects.session)await tryInput();
    }catch(e){deviceError(e)}
  };
  $('chooseOutput').onclick=chooseOutputDevice;
  bindRoomCamera();
  $('clearRoomError').onclick=()=>roomError('');
  $('goTake').onclick=()=>state.recording?finishTake():beginTake();
  $('review').onclick=reviewLast;$('retryTake').onclick=retryTake;$('overdub').onclick=overdub;
  $('micRoute').onchange=$('micDevice').onchange=async event=>{
    const live=!!room.mic?.ready&&!room.retro62;
    const closed=releaseInput();roomError('');room.reviewing=false;
    if(nativeDesktop&&event.target===$('micDevice')){
      const id=event.target.value,out=room.outputDevice||'',owner=projects.session;
      if(id!==out&&(id.startsWith('asio:')||out.startsWith('asio:'))){
        try{
          await closed;if(owner!==projects.session||!room.active)return;
          if(!await setOutputDevice(id.startsWith('asio:')?id:'',false,true)){
            if(owner===projects.session)$('micDevice').value=out.startsWith('asio:')?out:'';
            return;
          }
          if(owner!==projects.session)return;
          $('micRoute').value='mono';
        }catch(e){deviceError(e);return}
      }
    }
    if(event.target===$('micDevice')&&isHead(room.audioDevices?.find(d=>d.deviceId===event.target.value)))$('micRoute').value='mono';
    updateRoomRoles();renderLanes(true);
    $('micDevice').title=$('micDevice').selectedOptions[0]?.text||'输入设备';
    rememberDevices();projectSettingsChanged('录音输入和通道','input');
    try{await closed;if(live&&room.active&&!room.mic&&!room.pendingMic&&!state.recording)await tryInput()}catch(e){deviceError(e)}
  };
  $('takeRole').onchange=$('takeRoleB').onchange=e=>{
    if(e.target===$('takeRoleB'))room.autoRoleB=null;
    projectSettingsChanged('录音声部');
    room.reviewing=false;updateRoomRoles();renderLanes(true);
  };
  $('takeFrom').onchange=e=>{
    const v=e.target.value;
    if(v!=='cursor'){pause();useRange(null);roomSeek(v==='start'?0:room.sections[+v].start)}
  };
  $('endSection').onchange=()=>{room.liveDirty=true;roomTime()};
  $('panel').addEventListener('close',()=>{if(room.active&&!$('panel').open)refreshRoom()});
  document.addEventListener('keydown',e=>{
    if(!room.active||room.editDrag||$('panel').open||e.altKey||e.isComposing||state.busy)return;
    const key=e.key.toLowerCase();
    if(e.ctrlKey||e.metaKey){
      if(key==='s'){e.preventDefault();if(!e.repeat)saveFromRoom()}return;
    }
    if(key==='escape'&&!$('cuePanel62').hidden){e.preventDefault();hideCue62(true);return}
    if(key==='escape'){
      e.preventDefault();if(e.repeat)return;
      if(state.recording)finishTake();
      else if(room.mic||room.pendingMic||room.pendingCam||state.cam){releaseInput();releaseCamera();roomTransport()}
      else if(state.playing||playPending)pause();else exitRoom();
      return;
    }
    if(e.target.matches('input,select,textarea')&&key!=='r')return;
    if(key==='r'&&e.shiftKey){e.preventDefault();if(!e.repeat)againTake62();return}
    if(key==='r'){e.preventDefault();if(!e.repeat)$('goTake').click();return}
    if(state.recording)return;
    const f={' ':()=>$('roomPlay').click(),home:()=>$('roomStart').click(),arrowleft:()=>roomStep(-1),arrowright:()=>roomStep(1),m:()=>$('roomMute').click(),b:()=>$('roomMetro').click(),l:()=>{if(room.range)$('rangeLoop').click()},'+':()=>$('zoomMore').click(),'=':()=>$('zoomMore').click(),'-':()=>$('zoomLess').click()}[key];
    if(f){e.preventDefault();if(!e.repeat||key.startsWith('arrow'))f()}
  });
  bindTimeline();bindAudioDevices();
}
bindRoom();
