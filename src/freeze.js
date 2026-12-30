// Playback-only renders. Immutable PCM, portable projects, dry takes and the
// final export always use the original track and its editable settings.
const frozenTracks=new Map(),freezeBuffers=new WeakMap(),freezeLimit=256*1024*1024;
let freezeSerial=0,freezeJob=null;
function freezeKey(t){
  const {buffer,regions,role,profile,singer,autoTone,voiceColor,voiceFit,fxBypass,pluginChain,rack,macro,offset}=t;
  const song=state;
  return JSON.stringify([buffer,regions,role,profile,singer,autoTone,voiceColor,voiceFit,fxBypass,pluginChain,rack,macro,offset,
    // Group buses and mastering are downstream of frozen track playback.
    !!t.bypassVoiceTools,t.polish,t.automation?.mix,t.automation?.reverb,t.automation?.delay,song.libraryId,song.key,song.scale,song.keyMap65,song.keySource,song.mixProfile,song.vocalPlan,song.fxBypass,{...song.fx,mix40:undefined},song.bpm,song.beatOffset,song.tempoMap,song.duration],
    (_,v)=>{
      if(!(v instanceof AudioBuffer))return v;
      if(!freezeBuffers.has(v))freezeBuffers.set(v,++freezeSerial);
      return 'source-'+freezeBuffers.get(v);
    });
}
function cachedFreeze(t){
  const item=frozenTracks.get(t);
  if(!item)return null;
  if(item.key===freezeKey(t))return item.buffer;
  frozenTracks.delete(t);paintFreeze(t);return null;
}
function freezeButton(t){
  if(!voiceEligible(t)||!trackFrames(t))return '';
  const frozen=!!cachedFreeze(t);
  return '<button type="button" class="chip trackFreeze" data-freeze-track="'+t.id+'" aria-pressed="'+frozen+'" title="预先渲染本轨效果，减轻正常速度回放负担。编辑效果或片段后自动解冻，导出仍用原轨。">'+
    (freezeJob===t?'冻结中…':frozen?'解冻本轨':'冻结本轨')+'</button>';
}
function paintFreeze(t){
  const frozen=frozenTracks.has(t);
  for(const b of all('[data-freeze-track="'+t.id+'"]')){
    b.textContent=freezeJob===t?'冻结中…':frozen?'解冻本轨':'冻结本轨';
    b.setAttribute('aria-pressed',frozen);b.disabled=freezeJob===t;
  }
  for(const row of all('[data-mix-track="'+t.id+'"]'))row.classList.toggle('isFrozen',frozen);
}
function reconnectFrozenTracks(){
  const entries=[...frozenTracks];frozenTracks.clear();
  for(const [old,item] of entries){
    const t=state.tracks.find(track=>track.id===old.id);
    if(t&&item.key===freezeKey(t))frozenTracks.set(t,item);
  }
}
function checkFrozenTracks(){
  if(typeof disk47!=='undefined')for(const t of disk47.keys()){
    if(!state.tracks.includes(t))diskRemove47(t);
    else if(!diskItem47(t)&&t._source?._disk)refreshTrackSound(t);
  }
  for(const t of frozenTracks.keys()){
    if(!state.tracks.includes(t)){frozenTracks.delete(t);continue}
    if(!cachedFreeze(t)&&t._source?._frozen)refreshTrackSound(t);
  }
}
async function toggleFreeze(t){
  if(state.busy||state.recording||freezeJob||!voiceEligible(t)||!trackFrames(t)||!state.tracks.includes(t)){
    toast('请先结束录音或等待当前处理完成。');return false;
  }
  if(cachedFreeze(t)){
    frozenTracks.delete(t);paintFreeze(t);refreshTrackSound(t);toast('已解冻 · 使用实时效果');return true;
  }
  freezeJob=t;paintFreeze(t);
  let graph;
  try{
    checkFrozenTracks();
    const key=freezeKey(t),rate=ac.sampleRate;
    const seconds=Math.min(trackDuration(t)+6,state.duration-t.offset);
    const length=Math.ceil(seconds*rate);
    const used=[...frozenTracks.values()].reduce((sum,x)=>sum+x.buffer.length*8,0);
    if(length<=0||length*8+used>freezeLimit)throw Error('冻结缓存最多 256 MB，请先解冻其他轨道或缩短片段。');
    const valid=()=>state.tracks.includes(t)&&!state.recording&&key===freezeKey(t);
    await prepareTrackAudio(t);
    if(!valid())throw Error('轨道已变化，已取消冻结。');
    const ctx=new OfflineAudioContext(2,length,rate),source=ctx.createBufferSource();
    source.buffer=bufferForTrack(t);
    graph=voiceChain(ctx,source,ctx.destination,t,0,t.offset,1,[]);
    source.start(0);
    const buffer=await ctx.startRendering();
    if(!valid())throw Error('轨道已变化，已取消冻结。');
    frozenTracks.set(t,{key,buffer});refreshTrackSound(t);
    toast('已冻结 · 正常速度回放使用缓存，编辑效果后自动解冻');return true;
  }catch(e){toast(e.message||'冻结未完成，已保留实时效果。');return false}
  finally{graph?.dispose?.();freezeJob=null;paintFreeze(t)}
}
