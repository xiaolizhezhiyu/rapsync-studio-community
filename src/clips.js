// All edits use integer sample frames relative to the track's first piece.
// The full decoded take is immutable and shared by the timeline, pitch engine
// and undo stack. Only a changed arrangement needs a new playback buffer.
function trackPieces(t){
  return t.regions??[{id:1,at:0,from:0,frames:t.buffer.length}];
}
function trackFrames(t){
  if(!t.regions)return t.buffer.length;
  let end=0;for(const c of t.regions)end=Math.max(end,c.at+c.frames);
  return end;
}
function trackDuration(t){return trackFrames(t)/t.buffer.sampleRate}
function trackIntersects(t,start,end){
  const sr=t.buffer.sampleRate;
  return trackPieces(t).some(c=>t.offset+c.at/sr<end&&t.offset+(c.at+c.frames)/sr>start);
}
function pieceStart(t,c){return t.offset+c.at/t.buffer.sampleRate}
function pieceEnd(t,c){return t.offset+(c.at+c.frames)/t.buffer.sampleRate}
function pieceAt(t,songTime){
  const frame=Math.round((songTime-t.offset)*t.buffer.sampleRate);
  return trackPieces(t).findLast(c=>frame>=c.at&&frame<c.at+c.frames);
}
// Video is stored once. Gaps show the project image. Reordered pieces seek
// into the original video, retaining its calibrated lead relative to the audio.
// The two video markers refer to sample *boundaries* on the original take.
// Trims/reversals alter the current clip, never its shared source map. Compose
// both clocks when printing a slice, so repeated edits need only one mapping.
function clipVideoWindow46(t,c){
  const src=pieceSource(t,c),map=c.videoMap46;
  const first=map?.from??0,last=map?.to??src.length;
  const lerp=i=>i===0?first:i===src.length?last:first+(last-first)*(i/src.length);
  const lo=lerp(c.from),hi=lerp(c.from+c.frames);
  return {source:map?.source||src,from:c.reverse?hi:lo,to:c.reverse?lo:hi};
}
function clipVideoSource46(t,c){return c.videoMap46?.source||pieceSource(t,c)}
function clipVideoHit(clip,time){
  const original=clip?.track;
  if(!original)return null;
  // Prefer the original take when several copies exist at the same time.
  for(const t of [original,...state.tracks.filter(t=>t!==original&&t.regions)]){
    const c=trackPieces(t).findLast(p=>clipVideoSource46(t,p)===original.buffer&&time>=pieceStart(t,p)&&time<pieceEnd(t,p));
    if(c){
      const map=clipVideoWindow46(t,c);
      return {t,c,map,rate:(map.to-map.from)/c.frames};
    }
  }
  return null;
}
function videoInRange(clip,start,end){
  const t=clip?.track;
  if(!t)return clip&&clip.start<end&&clip.start+clip.duration>start;
  if(!t.regions&&clip.start<end&&clip.start+clip.duration>start)return true;
  return state.tracks.some(other=>trackPieces(other).some(c=>
    clipVideoSource46(other,c)===t.buffer&&pieceStart(other,c)<end&&pieceEnd(other,c)>start));
}
function clipVideoTime(clip,time,hit=clipVideoHit(clip,time)){
  if(!clip)return null;
  const orig=clip.track;
  let local=time-clip.start;
  if(orig){
    if(hit){
      const {t,c,map,rate}=hit,elapsed=time-pieceStart(t,c);
      const lead=clip.lead??((orig.clipOrigin??orig.offset)-clip.start);
      const frame=map.from+(rate<0?-1:0)+rate*elapsed*t.buffer.sampleRate;
      local=lead+clamp(frame,Math.min(map.from,map.to),Math.max(map.from,map.to))/map.source.sampleRate;
    }else if(orig.regions)return null;
  }
  return local>=0&&local<clip.duration?local:null;
}
function editLocked(t){
  return t.locked??(!!t.master||(!state.freeTimeline&&t===state.tracks[0])||t.role==='伴奏');
}
function setTrackPosition(t,value,follow=t.fitFollowsTrack){
  const delta=value-t.offset;
  if(Math.abs(delta)<1e-10)return;
  if(follow&&t.voiceFit?.ranges?.length)t.voiceFit=vfShiftRanges(t.voiceFit,delta);
  t.offset=value;
  if(Number.isFinite(t.clipOrigin))t.clipOrigin+=delta;
  if(state.clip?.track===t)state.clip.start+=delta;
}
function replacePieces(t,parts,base=t.offset){
  if(!Number.isFinite(t.clipOrigin))t.clipOrigin=base;
  const first=parts.length?parts.reduce((n,c)=>Math.min(n,c.at),Infinity):0;
  t.offset=base+first/t.buffer.sampleRate;
  t.regions=parts.map(c=>({...c,at:c.at-first}));
  t._arrangement=null;
}
function clipIsSelected(t,c){return room.selectedClip?.multi63?.get(t.id)?.has(c.id)||room.selectedClip?.track===t.id&&room.selectedClip.id===c.id}
function getClipSelection(){
  const ref=room.selectedClip,t=ref&&state.tracks.find(item=>item.id===ref.track);
  return t?{t,c:trackPieces(t).find(c=>c.id===ref.id)}:null;
}
function selectPiece(t,c,multi63=null){
  room.selectedClip=t?{track:t.id,id:c?.id??null,...(multi63?{multi63}:{})}:null;
  for(const row of room.rows){
    if(!row.track)continue;
    row.el.classList.toggle('rs-selected',multi63?.has(row.track.id)||room.selectedClip?.track===row.track.id);
    for(const el of row.el.querySelectorAll('.rs-piece')){
      const selected=!!(multi63?.get(row.track.id)?.has(+el.dataset.piece)||row.track===t&&Number(el.dataset.piece)===c?.id);
      el._selected=selected;
      el.classList.toggle('selected',selected);el.setAttribute('aria-pressed',String(selected));
    }
  }
  paintClipTools();paintAlignTarget();
}
function clipEditDone(t){
  if(room.last.includes(t)){
    const kept=room.last.filter(x=>trackFrames(x));
    state.lastRegion=kept.length?lastBounds().map(roundTime):null;
  }
  if(state.takes.some(take=>take.track===t))state.unsavedTakes=true;
  room.trackDirty=true;room.liveDirty=true;
  if(t===state.tracks[0])lastPixel=-1;
  if(state.playing)refreshTrackSound(t);
  for(const row of room.rows)if(row.track===t)drawClip(row);
  syncClip();roomTransport();paintClipTools();
}
function editorClipboard(){
  const copy=room.pieceClipboard;
  if(!copy)return null;
  const t=state.tracks.find(x=>x.id===copy.track)||{buffer:copy.source,name:copy.name};
  return {t,c:{...copy.c,source:copy.source},at:copy.at};
}
function clipAction(action){
  if(state.recording||state.busy||room.editDrag||!room.active||$('panel').open)return;
  closeClipMenu();
  if(typeof intercept63==='function'&&intercept63(action))return;
  if(action==='paste'||action==='pasteHere')return pasteRegion(null,action==='pasteHere');
  if(action==='addTrack')return addBlankLane();
  const sel=getClipSelection();
  if(!sel)return toast(action==='paste'?'先剪切或复制片段。':'先点选波形，再编辑片段。');
  const {t,c}=sel;
  if(action==='copyLane')return duplicateLane(t);
  if(action==='copyNew'&&c)return copyToNewLane(sel);
  if(action==='copy'&&c){storeRegionCopy(t,c);paintClipTools();toast('已复制 · 点选目标轨后按 Ctrl+V，原时间粘贴用 Ctrl+Shift+V');return}
  if(action==='loop'&&c)return playRegionLoop(t,c);
  if(action==='properties'&&c)return regionPanel(t,c);
  if(action==='reverse'&&c)return quickRegionEdit('反向播放片段',p=>{p.reverse=!p.reverse});
  if(action==='focus'&&c){
    const span=c.frames/t.buffer.sampleRate;
    const zoom=2**Math.max(0,Math.floor(Math.log2(state.duration/Math.max(.1,span*1.15))));
    setZoom(zoom,(pieceStart(t,c)+pieceEnd(t,c))/2,.5);room.follow=false;drawViewport();return;
  }
  if(editLocked(t))return toast('此轨已锁定。点轨名旁的锁头可解锁。');
  if(!c&&action!=='restore'&&action!=='cutRange')return toast('请先点选一个片段。');
  const rate=t.buffer.sampleRate,parts=trackPieces(t);
  const id=parts.reduce((n,p)=>Math.max(n,p.id),0)+1;
  const now=clamp(current(),0,state.duration),frame=Math.round((now-t.offset)*rate);
  let next,selected,label;
  if(action==='cut')storeRegionCopy(t,c);
  if(action==='cutRange'){
    if(!room.range||!trackIntersects(t,...room.range))return toast('请在上方时间尺拖选要剪掉的区间。');
    const [a,b]=room.range.map(x=>Math.round((x-t.offset)*rate));
    let serial=id;next=[];
    for(const part of parts){
      const end=part.at+part.frames;
      if(part.at>=b||end<=a){next.push(part);continue}
      if(part.at<a)next.push(regionSlice(part,0,a-part.at));
      if(end>b)next.push({...regionSlice(part,b-part.at,part.frames),id:part.at<a?serial++:part.id});
    }
    selected=next.find(p=>p.at===b)||next.find(p=>p.at+p.frames===a)||null;
    label='剪掉本轨选区';
  }else if(action==='split'){
    const n=frame-c.at,min=Math.max(1,Math.round(.005*rate));
    if(n<min||c.frames-n<min)return toast('把播放头放在选中片段内，距离两端至少 5 ms。');
    const a=regionSlice(c,0,n),b={...regionSlice(c,n,c.frames),id};
    next=parts.flatMap(p=>p.id===c.id?[a,b]:[p]);selected=b;label='分割片段';
  }else if(action==='delete'||action==='cut'){
    next=parts.filter(p=>p.id!==c.id);selected=null;label=action==='cut'?'剪切片段':'删除片段';
  }else if(action==='duplicate'){
    const at=c.at+c.frames;
    if(t.offset+at/rate>=state.duration-.00001)return toast('当前位置已到曲尾，请把播放头向前移。');
    selected={...c,id,at};next=[...parts,selected];label='复制片段';
  }else if(action==='restore'&&t.regions&&!t.blank){
    label='还原整轨';next=null;selected={id:1};
  }else return;
  if(next?.length>10000)return toast('请减少片段数量后重试。');
  historyAction(label,()=>{
    if(next)replacePieces(t,next);
    else{t.regions=null;t._arrangement=null;t.offset=t.clipOrigin??t.offset;t.clipOrigin=null}
    if(action==='cutRange')useRange(null,false);
    selectPiece(t,selected);finishRegionChange(t);
  });
  if(action==='split')toast('已分割 · 拖动片段移动，拖两端修剪');
  else if(action==='cut')toast('已剪切 · 点选另一轨，按 Ctrl+V 粘贴');
  else if(action==='cutRange')toast('已剪掉本轨选区 · 其余片段保持原位');
  else if(action==='delete')toast('已删除片段 · 可撤回');
}
