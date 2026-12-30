// Only the foreground tab owns the transport, devices and autosave timer.
// Parked snapshots retain immutable PCM by reference. No WAV round trip, and
// the two undo stacks never contain a transition between different projects.
const tabDesk={tabs:[],active:null,serial:0,switching:false,signature:''};
function openTabFor(id){
  return id?tabDesk.tabs.find(t=>t.session.meta?.id===id):null;
}
function projectTabName(t){
  return t.session.meta?.name||(t===tabDesk.active?state.title:t.saved?.snap.title)||'未命名项目';
}
function tabHasChanges(s){return !!(s.error||s.saving||s.rev>s.saved)}
function projectTabBusy(){
  return !!(tabDesk.switching||state.recording||state.busy||projects.loading||room.editDrag||freezeJob||editHistory.restoring);
}
function updateTabLock(){
  const bar=$('projectTabs');if(!bar||bar.hidden)return;
  // A modal task may finish without another render. Only persistent locks
  // make the strip inert, while handlers also check transient editor jobs.
  const lock=!!(state.recording||tabDesk.switching);
  if(bar.inert!==lock)bar.inert=lock;
  const label=state.recording?'录音中 · 暂停切换':tabDesk.switching?'正在切换…':'';
  if($('tabState').textContent!==label)$('tabState').textContent=label;
}
function paintProjectTabs(){
  const active=tabDesk.active,bar=$('projectTabs');
  if(!bar||!active)return;
  active.session=projects.session;
  const visible=!!active.session.meta||active.keep||tabDesk.tabs.length>1;
  if(bar.hidden===visible){
    bar.hidden=!visible;document.body.classList.toggle('hasProjectTabs',visible);
    requestAnimationFrame(()=>{if(room.active){sizeLanes();movePlayhead()}else drawWave(true)});
  }
  if(!visible)return;
  updateTabLock();
  const strip=$('tabStrip'),rows=tabDesk.tabs.map(t=>{
    const s=t.session,status=s.error?'保存失败':s.saving?'保存中':s.rev>s.saved?'待保存':s.meta?'已保存':'未存入项目库';
    return [t.key,projectTabName(t),status,t===active];
  });
  const key=JSON.stringify(rows);
  if(tabDesk.signature===key)return;
  tabDesk.signature=key;
  const selected=strip.querySelector('[aria-selected=true]')?.dataset.tabKey;
  const focused=strip.contains(document.activeElement),scroll=strip.scrollLeft;
  $('tabCount').textContent=rows.length;
  strip.innerHTML=rows.map(([id,title,status,on])=>{
    const name=esc(title),dirty=status!=='已保存';
    return '<div class="ptItem'+(on?' current':'')+'" role="presentation">'+
      '<button type="button" role="tab" aria-selected="'+on+'" data-tab-key="'+id+'" tabindex="'+(on?0:-1)+'" title="'+name+' · '+status+'" aria-label="'+name+' · '+status+'">'+
      '<i class="ptDot" data-error="'+(status==='保存失败')+'" data-dirty="'+dirty+'"></i><span>'+name+'</span></button>'+
      '<button type="button" class="ptClose" data-tab-close="'+id+'" aria-label="关闭项目 '+name+'" title="关闭此标签，不删除已保存的项目">'+icon('close')+'</button></div>';
  }).join('');
  strip.scrollLeft=scroll;
  const button=strip.querySelector('[aria-selected=true]');
  if(selected!==String(active.key))button?.scrollIntoView({block:'nearest',inline:'nearest'});
  if(focused)button?.focus({preventScroll:true});
}
function captureProjectTab(){
  const snap=historySnapshot(),session=projects.session;
  const roomFields=['session','left','zoom','follow','followOff','lastLimit','lastDevice','lastRoute','lastPunch',
    'lastRole','autoRoleB','recordTone','pieceClipboard','trackDirty','micMonitor'];
  const values=Object.fromEntries(roomFields.map(k=>[k,room[k]]));
  return {snap,values,time:current(),inRoom:room.active,view:$('recordRoom').dataset.view||'studio',
    reading:document.body.classList.contains('reading'),scroll:$('roomLanes').scrollTop,prev:{...room.prev},endSection:$('endSection').checked,from:$('takeFrom').value,
    transport:{rate:state.rate,loop:state.loop,metro:state.metro},
    devices:projectDeviceConfig(),calibrations:projectCalibrations(projectLatencyCalibration()),
    past:editHistory.past.filter(e=>e.state.localSession===session),future:editHistory.future.filter(e=>e.state.localSession===session),
    frozen:[...frozenTracks].map(([t,item])=>[t.id,item])};
}
function paintTabReading(on){
  document.body.classList.toggle('reading',on);
  $('focusLyrics').setAttribute('aria-pressed',String(on));
  $('focusLyrics').title=on?'退出专注提词 (K)':'专注提词 (K)';
  $('focusLyrics').setAttribute('aria-label',$('focusLyrics').title);
}
function clearTabRuntime(){
  if(typeof workspace68!=='undefined')workspace68.leave();
  if(typeof closeFloat46==='function')closeFloat46();
  if(typeof clearEngine47==='function')clearEngine47();
  clearTimeout(projects.timer);songKeyDetection++;
  pause();stopVoiceAudition();closeClipMenu();
  if(room.active||room.mic||room.pendingMic)releaseInput();
  if(room.active||state.cam||room.pendingCam)releaseCamera();
  if(room.micMonitor)setMicMonitor(false);
  if(document.body.classList.contains('reading'))paintTabReading(false);
  room.rangePlaying=false;room.selectingRange=false;room.lastTime='';room.cues=null;
  room.pieceClipboard=null;room.armTone=[];room.armBypass=[];room.harmony={};room.recordTone='off';
  room.follow=true;room.followOff=false;room.zoom=1;room.left=0;
  resetTimelineSurface();clearCursorGuide();
}
function advanceProjectTab(mode,replaceId){
  const old=tabDesk.active,keep=mode!=='home'&&old&&(old.keep||old.session.meta||state.takes.length||tabHasChanges(old.session));
  const replace=openTabFor(replaceId);
  const pos=replace?tabDesk.tabs.indexOf(replace):-1;
  if(old&&old!==replace&&keep){
    if(tabHasChanges(old.session))throw Error('请先保存当前项目，再打开另一个项目。');
    old.saved=captureProjectTab();
  }
  if(old)clearTabRuntime();
  if(mode==='home')tabDesk.tabs.length=0;
  else tabDesk.tabs=tabDesk.tabs.filter(t=>t!==replace&&(t!==old||keep));
  const next={key:++tabDesk.serial,keep:mode==='open',session:{},saved:null};
  tabDesk.tabs.splice(pos>=0?Math.min(pos,tabDesk.tabs.length):tabDesk.tabs.length,0,next);
  tabDesk.active=next;resetProjectHistory();
}
function updateParkedMeta(entry){
  const t=openTabFor(entry.id);
  if(!t||t===tabDesk.active)return;
  Object.assign(t.session,{meta:entry,tags:projectTags(entry.tags),favorite:!!entry.favorite});
  paintProjectTabs();
}
function dropParkedProject(id){
  const tab=openTabFor(id);
  if(tab&&tab!==tabDesk.active){tabDesk.tabs=tabDesk.tabs.filter(t=>t!==tab);paintProjectTabs()}
}
function tabLoadSnapshot(t,data){
  const s=data.snap.localSession;
  tabDesk.active=t;t.session=s;
  if(projects.session!==s)mcpLeaveProject(s);
  projects.session=s;state.time=data.time;
  Object.assign(state,data.transport);room.prev={...data.prev};
  Object.assign(editHistory,{past:data.past.slice(),future:data.future.slice(),pending:null});
  frozenTracks.clear();
  historyRestore(data.snap);
  for(const [id,item] of data.frozen){
    const track=state.tracks.find(t=>t.id===id);
    if(track&&freezeKey(track)===item.key)frozenTracks.set(track,item);
  }
  Object.assign(room,data.values);
  setMicMonitor(!!data.values.micMonitor);paintTabReading(data.reading);
  historyUpdateUI();paintLocalStatus();
}
function rollbackProjectTab(old,data){
  tabDesk.tabs=tabDesk.tabs.filter(t=>t!==tabDesk.active);
  if(old&&!tabDesk.tabs.includes(old))tabDesk.tabs.push(old);
  if(old){
    tabLoadSnapshot(old,data);old.saved=null;
    applyProjectArming(data.devices);
    if(room.active){refreshRoom();setConsoleView(data.view);if(typeof workspace68!=='undefined')workspace68.enter(data);drawViewport()}
  }else historyRestore(data.snap);
}
function restoreRoomTab(data){
  room.prev={...data.prev};
  Object.assign(room,data.values);room.session=state.tracks[0].id;
  room.last=data.snap.lastTakeIds.map(id=>state.tracks.find(t=>t.id===id)).filter(Boolean);
  room.reviewing=data.snap.reviewing;room.captureTrack=data.snap.captureTrack;
  applyProjectArming(data.devices);
  $('endSection').checked=data.endSection;
  state.time=data.time;Object.assign(state,data.transport);
}
function tabDisplay(data){
  if(data.inRoom){
    room.session=state.tracks[0].id;
    recordPanel(data.time,data);
    if([...$('takeFrom').options].some(o=>o.value===data.from))$('takeFrom').value=data.from;
    const session=projects.session;
    requestAnimationFrame(()=>{if(room.active&&projects.session===session)$('roomLanes').scrollTop=data.scroll});
  }else{
    document.title=state.title+' · 合拍 RapSync';
    paintWorkspace();paintSongKey();paintTime();paintLoop();paintMetro();paintRate();drawWave(true);
  }
  paintLocalStatus();historyUpdateUI();
}
function tabHideRoom(){
  hideCue62();
  room.active=false;room.rows=[];room.geometry=null;room.session=null;
  $('recordRoom').hidden=true;$('playerPage').hidden=$('playerHeader').hidden=false;
  $('roomLanes').replaceChildren();$('record').disabled=false;document.body.classList.remove('in-room');
}
async function tabFlush(){
  if(editHistory.pending)historyCommit();
  pause();
  await flushLocalProject();
  if(tabHasChanges(projects.session))throw Error(projects.session.error||'自动保存未完成，请稍后再试。');
}
async function switchProjectTab(next,closing=false,verify=null){
  const old=tabDesk.active;
  if(!next||next===old||!next.saved||!tabDesk.tabs.includes(next)||projectTabBusy())return false;
  if($('panel').open&&!$('plHome'))return false;
  tabDesk.switching=true;updateTabLock();
  const target=next.saved;let backup=null,changed=false,problem;
  try{
    if(editHistory.pending)historyCommit();
    const ok=await localTask(async()=>{
      try{
        await tabFlush();
        verify?.();
        backup=captureProjectTab();
        clearTabRuntime();tabHideRoom();changed=true;
        tabLoadSnapshot(next,target);
        const s=next.session;
        await restoreProjectRuntime({projectTags:s.tags,projectFavorite:s.favorite,deviceConfig:target.devices,
          calibrations:target.calibrations});
        if(!closing)old.saved=backup;
        else tabDesk.tabs=tabDesk.tabs.filter(t=>t!==old);
        next.saved=null;return true;
      }catch(e){
        problem=e;
        if(changed){tabLoadSnapshot(old,backup);applyProjectArming(backup.devices)}
        return false;
      }
    });
    if(ok){
      closePanel();tabDisplay(target);
      const latest=projects.list.find(item=>item.id===next.session.meta?.id);
      if(latest&&latest.updated!==next.session.meta.updated)toast('该项目在别处有更新，已保留标签中的内容。可另存副本。');
      return true;
    }
    if(changed)tabDisplay(backup);
    if(problem){if($('panel').open)localError(problem);else toast('切换未完成 · '+problem.message)}
    return false;
  }finally{tabDesk.switching=false;paintProjectTabs();updateTabLock()}
}
async function closeProjectTab(t){
  if(!t||!tabDesk.tabs.includes(t)||projectTabBusy()||$('panel').open)return;
  if(t!==tabDesk.active){
    if(tabHasChanges(t.session))return toast('请先切换到此项目并保存。');
    tabDesk.tabs=tabDesk.tabs.filter(x=>x!==t);paintProjectTabs();return;
  }
  const i=tabDesk.tabs.indexOf(t),other=tabDesk.tabs[i+1]||tabDesk.tabs[i-1];
  if(other)return switchProjectTab(other,true);
  if(editHistory.pending)historyCommit();
  tabDesk.switching=true;updateTabLock();
  try{
    const ok=await localTask(async()=>{
      await tabFlush();
      await loadLibrarySongRaw(librarySongs()[0],{initial:true,fresh:true});
      return true;
    });
    if(ok){tabHideRoom();paintSong();paintSongKey();document.title='合拍 RapSync';await projectsPanel()}
    else toast(projects.session.error||'关闭未完成，已保留当前项目。');
  }finally{tabDesk.switching=false;paintProjectTabs();updateTabLock()}
}
function bindProjectTabs(){
  const strip=$('tabStrip'),find=value=>tabDesk.tabs.find(t=>t.key===+value);
  new ResizeObserver(()=>{
    const item=strip.querySelector('.ptItem.current');
    if(item&&!$('projectTabs').hidden)item.scrollIntoView({block:'nearest',inline:'nearest'});
  }).observe(strip);
  strip.onclick=e=>{
    const close=e.target.closest('[data-tab-close]'),tab=e.target.closest('[data-tab-key]');
    if(close)closeProjectTab(find(close.dataset.tabClose));
    else if(tab)switchProjectTab(find(tab.dataset.tabKey));
  };
  strip.onauxclick=e=>{
    const tab=e.target.closest('.ptItem')?.querySelector('[data-tab-key]');
    if(tab&&e.button===1){e.preventDefault();closeProjectTab(find(tab.dataset.tabKey))}
  };
  strip.addEventListener('wheel',e=>{
    if(Math.abs(e.deltaY)>Math.abs(e.deltaX)&&strip.scrollWidth>strip.clientWidth){
      e.preventDefault();strip.scrollLeft+=e.deltaY;
    }
  },{passive:false});
  $('tabBrowse').onclick=()=>{if(!projectTabBusy())openFromRoom(projectsPanel)};
  $('tabAdd').onclick=()=>{if(!projectTabBusy())openFromRoom(()=>localEditForm('blank'))};
  document.addEventListener('keydown',e=>{
    if(e.isComposing||e.repeat||$('projectTabs').hidden||$('panel').open||projectTabBusy())return;
    const n=tabDesk.tabs.length,i=tabDesk.tabs.indexOf(tabDesk.active),key=e.key;
    let index;
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&['PageUp','PageDown','Tab'].includes(key))index=i+(key==='PageUp'||key==='Tab'&&e.shiftKey?-1:1);
    else if(e.target.closest?.('[data-tab-key]')){
      if(key==='ArrowLeft'||key==='ArrowRight')index=i+(key==='ArrowLeft'?-1:1);
      else if(key==='Home')index=0;else if(key==='End')index=n-1;
      else if(key==='Delete'){e.preventDefault();e.stopImmediatePropagation();closeProjectTab(tabDesk.active);return}
    }
    if(index===undefined||n<2)return;
    e.preventDefault();e.stopImmediatePropagation();
    const focus=strip.contains(document.activeElement);
    switchProjectTab(tabDesk.tabs[(index+n)%n]).then(ok=>{if(ok&&focus)strip.querySelector('[aria-selected=true]')?.focus({preventScroll:true})});
  },true);
}
bindProjectTabs();
