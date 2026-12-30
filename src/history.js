const editHistory={past:[],future:[],pending:null,restoring:false,limit:80};
function historyClone(value){
  if(value==null||typeof value!=='object')return value;
  if(Array.isArray(value))return value.map(historyClone);
  const out={};for(const [k,v] of Object.entries(value))out[k]=historyClone(v);
  return out;
}
function historyTrack(t){
  const copy={...t,gain:null,route64:historyClone(t.route64),polish:vpSafe(t.polish),automation:historyClone(t.automation),macro:historyClone(t.macro),voiceColor:vcSafe(t.voiceColor),voiceFit:vfSafeFit(t.voiceFit),rack:historyClone(t.rack),regions:t.regions?.map(c=>({...c}))??null,comp:historyClone(t.comp),autoTone:historyClone(t.autoTone),pluginChain:t.pluginChain?.slice()??null};
  for(const k of Object.keys(copy))if(k.startsWith('_'))delete copy[k];
  if(t.score68)copy.score68=scoreValidate(t.score68);
  return copy;
}
// A parked project or undo entry already owns its dry PCM. Derived buffers
// are only weak hints: never pin an extra render in each of the 80 undo slots.
// Reuse only finished work and leave the normal source/signature checks active.
const historyAudio=new WeakMap();
function captureHistoryTrack(t){
  const copy=historyTrack(t);
  if(typeof WeakRef!=='function')return copy;
  const refs={};
  for(const k of ['_arrangement','_pitchedArrangement'])if(t[k]?.buffer)refs[k]=new WeakRef(t[k]);
  if(t._autoToneBuffer&&t._autoToneSource){
    refs.pitch=new WeakRef(t._autoToneBuffer);refs.source=new WeakRef(t._autoToneSource);
    refs.signature=t._autoToneSignature;
  }
  if(t._vcAudio?.buffer)refs.color=new WeakRef(t._vcAudio);
  if(refs.pitch||refs.color||refs._arrangement||refs._pitchedArrangement)historyAudio.set(copy,refs);
  return copy;
}
function restoreHistoryTrack(copy){
  const t=historyTrack(copy),refs=historyAudio.get(copy);
  if(!refs)return t;
  for(const k of ['_arrangement','_pitchedArrangement']){
    const stored=refs[k]?.deref();
    if(stored&&t.regions){
      const entry={...stored,parts:t.regions};
      if(regionArrangementMatches(entry,t,entry.source))t[k]=entry;
    }
  }
  const pitch=refs.pitch?.deref(),source=refs.source?.deref(),color=refs.color?.deref();
  if(pitch&&source){
    t._autoToneSource=source;t._autoToneBuffer=pitch;t._autoToneSignature=refs.signature;
  }
  if(color)t._vcAudio={key:color.key,source:color.source,buffer:color.buffer};
  return t;
}
function historySnapshot(){
  const index=new Map(state.tracks.map((t,i)=>[t,i]));
  return {
    localSession:projects.session,freeTimeline:!!state.freeTimeline,demo:state.demo,title:state.title,artist:state.artist,bpm:state.bpm,duration:state.duration,level:state.level,muted:state.muted,
    key:state.key,scale:state.scale,keySource:state.keySource,keyConfidence:state.keyConfidence,keyMap65:state.keyMap65,
    raw:state.raw,filter:state.filter,libraryId:state.libraryId,beatOffset:state.beatOffset,tempoMap:state.tempoMap,
    mixProfile:state.mixProfile,mixScenes:historyClone(state.mixScenes),vocalPlan:historyClone(state.vocalPlan),fxBypass:state.fxBypass,fx:historyClone(state.fx),
    photo:state.photo||null,crop:historyClone(state.crop),lastRegion:state.lastRegion?.slice()||null,
    unsavedTakes:!!state.unsavedTakes,
    rackView:rackHistoryView(),captureTrack:room.captureTrack??null,selectedClip:room.selectedClip?{...room.selectedClip}:null,reviewing:!!room.reviewing,
    range:room.range?.slice()||null,repeat:!!room.repeat,
    lastTakeIds:typeof room==='undefined'?[]:room.last.map(t=>t.id),
    tracks:state.tracks.map(captureHistoryTrack),
    takes:(state.takes||[]).map(t=>({...t,url:null,track:index.get(t.track)??historyTrack(t.track)})),
    clip:state.clip?{...state.clip,url:null,track:index.get(state.clip.track),trackId:state.clip.track?.id}:null
  };
}
function historyUpdateUI(){
  const busy=!!state.recording||!!state.busy||!!room.editDrag;
  for(const [ids,stack,label,keys] of [[['undoBtn','roomUndo','panelUndo'],editHistory.past,'撤回','Ctrl+Z'],[['redoBtn','roomRedo','panelRedo'],editHistory.future,'重做','Ctrl+Y / Ctrl+Shift+Z']]){
    const next=stack.at(-1);
    for(const id of ids){
      const el=$(id);if(!el)continue;
      el.disabled=busy||!next;
      el.title=label+(next?'「'+next.label+'」 · 可用 '+stack.length+' 步':'')+'  ('+keys+')';
      el.setAttribute('aria-keyshortcuts',label==='撤回'?'Control+z':'Control+y Control+Shift+z');
    }
  }
}
function historyBegin(label){
  if(editHistory.restoring||editHistory.pending)return;
  editHistory.pending={label,before:historySnapshot()};
}
function historyCommit(){
  const pending=editHistory.pending;if(!pending)return;
  editHistory.pending=null;
  editHistory.past.push({label:pending.label,state:pending.before});
  if(editHistory.past.length>editHistory.limit)editHistory.past.shift();
  editHistory.future.length=0;historyUpdateUI();
  if(typeof checkFrozenTracks==='function')checkFrozenTracks();
  if(pending.before.localSession===projects.session)projectChanged(pending.label);
}
function historyCancel(){editHistory.pending=null;historyUpdateUI()}
function historyAction(label,fn){
  historyBegin(label);
  try{
    const result=fn();
    if(result&&typeof result.then==='function')return result.then(v=>{historyCommit();return v},e=>{historyCancel();throw e});
    historyCommit();return result;
  }catch(e){historyCancel();throw e}
}
function historyRestore(snap){
  songKeyDetection++;
  editHistory.restoring=true;
  try{
    pause();stopSources();
    const keepURL=state.photoURL,keepClipURL=state.clip?.url;
    if(snap.localSession&&snap.localSession!==projects.session){mcpLeaveProject(snap.localSession);projects.session=snap.localSession;}
    Object.assign(state,{
      freeTimeline:!!snap.freeTimeline,demo:snap.demo,title:snap.title,artist:snap.artist,bpm:snap.bpm,duration:snap.duration,level:snap.level,muted:snap.muted,
      key:snap.key,scale:snap.scale,keySource:snap.keySource,keyConfidence:snap.keyConfidence,keyMap65:snap.keyMap65||null,raw:snap.raw,
      filter:snap.filter,libraryId:snap.libraryId,beatOffset:snap.beatOffset,tempoMap:snap.tempoMap,mixProfile:snap.mixProfile,mixScenes:safeMixScenes(snap.mixScenes),vocalPlan:historyClone(snap.vocalPlan),
      fxBypass:snap.fxBypass,fx:historyClone(snap.fx),photo:snap.photo,crop:historyClone(snap.crop),
      lastRegion:snap.lastRegion?.slice()||null,unsavedTakes:snap.unsavedTakes
    });
    state.tracks=snap.tracks.map(restoreHistoryTrack);
    if(typeof reconnectFrozenTracks==='function')reconnectFrozenTracks();
    state.groups=parseLyrics(state.raw,state.duration);
    for(const take of state.takes||[])if(take.url)URL.revokeObjectURL(take.url);
    state.takes=(snap.takes||[]).map(t=>({...t,track:Number.isInteger(t.track)?state.tracks[t.track]:historyTrack(t.track)}));
    state.clip=snap.clip?{...snap.clip,track:state.tracks[snap.clip.track]||state.takes.find(t=>t.track.id===snap.clip.trackId)?.track||null}:null;
    if(keepClipURL)try{URL.revokeObjectURL(keepClipURL)}catch{}
    if(!state.clip){const v=$('clip');v.pause();v.hidden=true;v.removeAttribute('src');v.onloadeddata=null}
    if(state.clip?.blob){state.clip.url=URL.createObjectURL(state.clip.blob);const v=$('clip');v.classList.toggle('mirror',!!state.clip.mirror);v.src=state.clip.url;v.onloadeddata=syncClip;syncClip()}
    if(keepURL)try{URL.revokeObjectURL(keepURL)}catch{}
    if(state.photo){
      state.photoURL=URL.createObjectURL(state.photo);
      $('portrait').alt='自定义照片';$('portrait').src=state.photoURL;
    }else{
      state.photoURL=null;
      if(typeof applyAlbumCover==='function')applyAlbumCover();
    }
    if(typeof room!=='undefined'){
      room.captureTrack=snap.captureTrack??null;
      room.selectedClip=snap.selectedClip?{...snap.selectedClip}:null;
      room.range=snap.range?.slice()||null;room.repeat=!!snap.repeat;room.reviewing=!!snap.reviewing;
      room.last=(snap.lastTakeIds||[]).map(id=>state.tracks.find(t=>t.id===id)).filter(Boolean);
      room.trackDirty=true;room.liveDirty=true;
    }
    state.time=clamp(state.time,0,state.duration);
    $('takesBtn').classList.toggle('ready',state.takes.length>0);
    paintRate();paintSong();paintVolume();updateGains();
    if($('panel').open&&$('mix40Studio'))openMix40();
    if($('panel').open&&$('producer42'))producer42Restore();
    if($('panel').open&&$('studio50')&&studio50)openStudio50(studio50.page,studio50.id);
    if($('panel').open&&$('vocal49Studio')){
      const target=state.tracks.find(t=>t.id===vocal49Session?.t?.id);
      if($('voice60'))openVoice60(target,vocal49Session?.page60);else openVocal49(target,vocal49Session?.page);
    }
    if($('panel').open&&$('voiceFitStudio')){const target=state.tracks.find(t=>t.id===vfSession?.t?.id);openVoiceFit(target,vfSession?.originPanel)}
    const editingPlan=$('panel').open&&!!$('vocalEditor');
    const mixer=$('panel').open&&!!$('tracks'),voice=$('panel').open&&!!$('pluginChain');
    if($('panel').open&&$('rackStudio'))restoreRackSurface(snap.rackView);
    if(editingPlan)restoreVocalEditor();
    if(mixer||voice){
      const scroll=$('panelContent').scrollTop,bank=$('stripBank')?.scrollLeft||0;
      stopVoiceAudition();if(mixer)mixPanel();else voicePanel();
      $('panelContent').scrollTop=scroll;
      if(bank&&$('stripBank'))$('stripBank').scrollLeft=bank;
    }
    if(typeof refreshVoice==='function')refreshVoice();
    if(typeof refreshRoom==='function'&&typeof room!=='undefined'&&room.active)refreshRoom();
  }finally{editHistory.restoring=false;paintLocalStatus()}
}
function historyUndo(){
  if(state.busy||state.recording||room.editDrag||rackSession?.gesture||rackSession?.drag)return;
  if(editHistory.pending)historyCommit();
  if(!editHistory.past.length)return;
  const entry=editHistory.past.pop(),current=historySnapshot();
  editHistory.future.push({label:entry.label,state:current});
  historyRestore(entry.state);if(current.localSession===projects.session)projectChanged('撤回 · '+entry.label);historyUpdateUI();toast('已撤回 · '+entry.label);
}
function historyRedo(){
  if(state.busy||state.recording||room.editDrag||rackSession?.gesture||rackSession?.drag)return;
  if(editHistory.pending)historyCommit();
  if(!editHistory.future.length)return;
  const entry=editHistory.future.pop(),current=historySnapshot();
  editHistory.past.push({label:entry.label,state:current});
  historyRestore(entry.state);if(current.localSession===projects.session)projectChanged('重做 · '+entry.label);historyUpdateUI();toast('已重做 · '+entry.label);
}
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing||e.target.matches?.('input:not([type=range]):not([type=checkbox]),textarea,select,[contenteditable]'))return;
  if($('automationStudio')||$('macroApply')||$('voiceColorStudio')||$('noteEditor')||$('latencyPanel')||$('editName')||$('rackDrawer')&&!$('rackDrawer').hidden||rackSession?.gesture||rackSession?.drag)return;
  const key=e.key.toLowerCase();
  if(key==='z'&&!e.shiftKey){e.preventDefault();historyUndo()}
  else if(key==='y'||(key==='z'&&e.shiftKey)){e.preventDefault();historyRedo()}
});
