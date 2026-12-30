// A region owns a reference to its immutable take, not the lane it happens
// to be on. Moving and duplicating clips never allocate another PCM buffer.
const laneColors=['#8edfd2','#90bfff','#c4a6ff','#ff92af','#ffbf76','#c4f454'];
function makeBlankLane(name,role='主唱'){
  const t=track(name||'音轨 '+pad(state.tracks.length+1),role,ac.createBuffer(1,1,ac.sampleRate));
  return Object.assign(t,{regions:[],blank:true,locked:false,clipOrigin:0});
}
function revealLane(t,focus=false){
  const row=room.rows.find(r=>r.track===t);
  if(!row)return;
  row.el.scrollIntoView({block:'nearest',inline:'nearest'});
  if(focus)row.el.querySelector('.rs-trackname')?.focus({preventScroll:true});
}
function insertLane(t,after){
  const index=state.tracks.indexOf(after);
  state.tracks.splice(index<0?state.tracks.length:index+1,0,t);
  room.trackDirty=true;
  if(state.playing)refreshTrackSound(t);
}
function addBlankLane(){
  if(!room.active||room.editDrag||state.recording||state.busy)return;
  const chosen=getClipSelection()?.t;
  const t=makeBlankLane();
  historyAction('新增空白音轨',()=>{
    insertLane(t,chosen);renderLanes();selectPiece(t,null);revealLane(t);
  });
  toast('已新增 '+t.name+' · 拖入片段、粘贴或点「录到此轨」');
}
function duplicateLane(t=getClipSelection()?.t){
  if(!t||room.editDrag||state.recording||state.busy)return;
  const twin=historyTrack(t);
  Object.assign(twin,{id:++trackId,name:(t.name+' · 副本').slice(0,64),locked:false,solo:false,master:false});
  historyAction('复制整条音轨',()=>{
    insertLane(twin,t);renderLanes();selectPiece(twin,trackPieces(twin)[0]);revealLane(twin);
  });
}
function regionSlice(c,start,stop){
  // start and stop are in audible order, even for a reversed take.
  const part={...c,at:c.at+start,frames:stop-start,from:c.from+(c.reverse?c.frames-stop:start)};
  for(const [key,n] of [['fadeIn',start],['fadeOut',c.frames-stop]]){
    const skip=(c[key+'Skip']||0)+n;
    if(!c[key]||skip>=c[key]){delete part[key];delete part[key+'Skip'];delete part[key+'Curve']}
    else if(skip)part[key+'Skip']=skip;
  }
  return part;
}
function nextPieceNumber(parts){return parts.reduce((n,p)=>Math.max(n,p.id),0)+1}
function regionAtDestination(sourceTrack,c,target,at,id){
  const buffer=pieceSource(sourceTrack,c);
  if(buffer.sampleRate!==target.buffer.sampleRate)throw Error('音轨采样率不同，请用「导入音轨」转换后再试。');
  const out={...c,id,at:Math.round((at-target.offset)*target.buffer.sampleRate)};
  if(buffer===target.buffer)delete out.source;else out.source=buffer;
  return out;
}
function canPlaceRegion(t,at){
  if(!t||!state.tracks.includes(t))return '请把片段拖到音轨的波形区。';
  if(editLocked(t))return '目标轨已锁定，解锁后再放入片段。';
  if(!Number.isFinite(at)||at>=state.duration-.000001)return '已到曲尾，请把落点向前移。';
  if(trackPieces(t).length>=10000)return '目标轨片段过多。';
  return '';
}
function finishRegionChange(t){
  if(!trackFrames(t)&&room.last.includes(t)){
    room.last=room.last.filter(x=>x!==t);state.lastRegion=room.last.length?lastBounds().map(roundTime):null;
    if(!room.last.length)room.reviewing=false;
    $('takeActions').hidden=!room.last.length;
  }
  if(room.captureTrack===t.id&&trackFrames(t))room.captureTrack=null;
  if(!trackFrames(t)&&t.solo)t.solo=false;
  clipEditDone(t);setLaneMix();updateGains();
}
function placeRegion({t,c},target,at,copy=true){
  const problem=canPlaceRegion(target,at);
  if(problem)throw Error(problem);
  if(!copy&&(!state.tracks.includes(t)||editLocked(t)))throw Error('原轨已锁定。');
  if(!copy&&t===target)throw Error('请选择另一条音轨。');
  const sr=target.buffer.sampleRate;
  if(at+c.frames/sr<=0)throw Error('片段完全位于歌曲之前。');
  // Validate everything before touching either lane. Rebase the two lists
  // independently so earlier/later takes stay at their exact song position.
  const current=trackPieces(target);
  const part=regionAtDestination(t,c,target,at,nextPieceNumber(current));
  const dest=current.concat(part);
  const left=copy?null:trackPieces(t).filter(p=>p.id!==c.id);
  if(!copy&&left.length===trackPieces(t).length)throw Error('原片段已改变，请重新选择。');
  const original=[target,...(copy?[]:[t])].map(track=>[track,{autoTone:track.autoTone,offset:track.offset,regions:track.regions,clipOrigin:track.clipOrigin,_arrangement:track._arrangement,solo:track.solo}]);
  const last=room.last.slice(),selection=room.selectedClip,region=state.lastRegion,review=room.reviewing;
  try{
    if(!copy)replacePieces(t,left);
    replacePieces(target,dest);
    if(!current.length&&part.pitchEdits?.length&&voiceEligible(target)&&!target.autoTone?.enabled&&t.autoTone?.enabled!==false)
      target.autoTone={...autoToneDefaults(),...target.autoTone,enabled:true,localOnly:true};
    if(!copy)finishRegionChange(t);
    const selected=trackPieces(target).find(p=>p.id===part.id);
    selectPiece(target,selected);finishRegionChange(target);return selected;
  }catch(error){
    for(const [track,old] of original)Object.assign(track,old);
    room.last=last;room.reviewing=review;room.selectedClip=selection;state.lastRegion=region;
    if(state.playing)pause();
    if(room.active)renderLanes();
    throw error;
  }
}
function laneForRegion(t,c,copy=true){
  const out=makeBlankLane((c.label||t.name).slice(0,48)+(copy?' · 副本':' · 片段'),t.role);
  out.singer=t.singer||'';out.profile=t.profile||'';out.pan=t.pan;out.volume=t.volume;
  out.route64=storedRoute64(t.route64);out.macro=trackMacro(t);out.polish=vpSafe(t.polish);out.rack=historyClone(t.rack);out.voiceFit=vfSafeFit(t.voiceFit);out.voiceColor=vcSafe(t.voiceColor);out.pluginChain=t.pluginChain?.slice()??null;
  out.bypassVoiceTools=!!t.bypassVoiceTools;out.fitFollowsTrack=!!t.fitFollowsTrack;
  out.fxBypass=t.fxBypass;out.autoTone=historyClone(t.autoTone);
  if(t.guide||t.master)out.profile='dry';
  return out;
}
function copyToNewLane(sel=getClipSelection()){
  if(!sel?.c||room.editDrag||state.busy||state.recording)return;
  const {t,c}=sel,out=laneForRegion(t,c);
  const at=pieceStart(t,c);
  if(at>=state.duration||pieceEnd(t,c)<=0)return toast('片段不在当前时间范围内。');
  historyAction('复制片段到新轨',()=>{
    insertLane(out,t);renderLanes();placeRegion(sel,out,at,true);revealLane(out);
  });
}
function storeRegionCopy(t,c){
  // Snapshot both the region and source. It survives deleting the original lane.
  room.pieceClipboard={track:t.id,source:pieceSource(t,c),c:{...c},at:pieceStart(t,c),name:t.name};
}
function pasteRegion(target,keepTime=false){
  const clip=editorClipboard();
  if(!clip)return toast('请先复制或剪切一个片段。');
  const to=target||getClipSelection()?.t||clip.t;
  const at=keepTime?clip.at:current(),problem=canPlaceRegion(to,at);
  if(problem)return toast(problem);
  try{
    historyAction('粘贴片段到 '+to.name,()=>placeRegion(clip,to,at,true));
    revealLane(to);toast('已粘贴到 '+to.name+' · '+timeText(at));
  }catch(e){toast(e.message)}
}
function laneDragTarget(d){
  const list=$('roomLanes').getBoundingClientRect(),area=$('rulerArea').getBoundingClientRect();
  if(d.lastY<list.top||d.lastY>=list.bottom||d.lastX<area.left-4||d.lastX>area.right+4)return null;
  const zone=$('roomLanes').querySelector('.rs-new-lane-zone'),box=zone?.getBoundingClientRect();
  if(box?.height&&d.lastY>=box.top&&d.lastY<box.bottom){
    if(!d.newRow)d.newRow={el:zone,create:true,track:{name:'新音轨',regions:[],buffer:d.track.buffer}};
    const strip=zone.querySelector('.rs-extra-strip');
    strip.style.left=(area.left-box.left)+'px';strip.style.width=area.width+'px';
    return d.newRow;
  }
  const stride=room.geometry?.stride;
  if(stride){
    const i=Math.floor((d.lastY-list.top+$('roomLanes').scrollTop)/stride);
    const candidate=room.rows[i];
    if(candidate){
      const rect=candidate.el.getBoundingClientRect();
      if(d.lastY>=rect.top&&d.lastY<rect.bottom)return candidate.track?candidate:null;
    }
  }
  const lane=document.elementFromPoint(d.lastX,d.lastY)?.closest('.rs-lane[data-track]');
  return lane?room.rows.find(r=>r.el===lane)||null:null;
}
function clearLaneDrop(d){
  d.preview?.remove();d.preview=null;
  d.targetRow?.el.classList.remove('rs-drop-ok','rs-drop-error');d.targetRow=null;
  d.lane.classList.remove('rs-transferring');d.transfer=false;d.invalid='';
}
function laneDropPreview(d){
  const row=laneDragTarget(d);
  if(!d.copy&&row?.track===d.track){clearLaneDrop(d);return false}
  const target=row?.track,src=d.track,sr=src.buffer.sampleRate,c=d.piece;
  resetClipDrag(d);
  const start=d.base+c.at/sr,shift=d.delta+room.left-d.left;
  let at=start+shift;
  if(Math.abs(d.lastX-d.startX)<=5&&room.left===d.left)at=start;
  if(d.snap)at=snapTrackOffset(at,target||src);
  // Snap to the original time on a vertical transfer. Do not lop the tail
  // off a full-length take when the pointer drifts by a few screen pixels.
  const duration=c.frames/sr,grip=viewLength()*5/Math.max(1,room.geometry?.width||$('rulerArea').clientWidth);
  if(Math.abs(at-start)<grip&&!d.snap)at=start;
  if(start>=0&&start+duration<=state.duration+.0001)at=clamp(at,0,Math.max(0,state.duration-duration));
  else at=clamp(at,-duration+1/sr,state.duration-1/sr);
  if(row!==d.targetRow)clearLaneDrop(d);
  d.transfer=true;d.targetRow=row;d.placeAt=at;d.invalid=row?.create?'':canPlaceRegion(target,at);
  d.change=Math.round((at-start)*sr);
  d.lane.classList.toggle('rs-transferring',!d.copy&&!d.invalid);
  if(row){
    row.el.classList.toggle('rs-drop-ok',!d.invalid);row.el.classList.toggle('rs-drop-error',!!d.invalid);
    let box=d.preview;
    if(!box){
      box=d.preview=document.createElement('div');box.className='rs-drop-preview';
      box.append(document.createElement('canvas'),document.createElement('b'));
      row.el.querySelector(row.create?'.rs-extra-strip':'.rs-strip').append(box);
    }
    const left=clamp(ratioAt(at),0,1),right=clamp(ratioAt(at+duration),0,1);
    const width=room.geometry?.width||$('rulerArea').clientWidth;
    box.style.left='0';box.style.transform='translate3d('+(left*width).toFixed(3)+'px,0,0)';
    box.style.width=Math.max(0,right-left)*100+'%';
    const overlap=trackIntersects(target,at,at+duration);
    const mode=d.copy?'复制':'移到';
    const caption=d.invalid?'已锁定':mode+' · '+target.name+(overlap?' · 叠放':'');
    if(box.lastChild.textContent!==caption)box.lastChild.textContent=caption;
    // Moving an uncropped ghost only changes its transform. Redraw when
    // scrolling or trimming exposes a different part of the source.
    const s=(room.left+left*viewLength()-at)*sr,frames=viewLength()*(right-left)*sr;
    const key=[Math.round(s),Math.round(frames),width,room.geometry?.lane?.h,devicePixelRatio].join('/');
    if(box.waveKey===key)return true;
    const p=canvasContext(box.firstChild);
    if(p){
      box.waveKey=key;
      const {c:ctx,w,h}=p,env=envelope(pieceSource(src,c)),level=regionLevel(c);
      ctx.fillStyle='#dffef690';const stride=frames/Math.max(1,w);
      for(let i=0;i<w;i++){
        const j=clamp(Math.floor(s+i*stride),0,c.frames-1);
        const k=Math.floor((c.from+(c.reverse?c.frames-1-j:j))/peakBlock);
        const a=clamp(Math.max(env.hi[k]||0,-(env.lo[k]||0))*env.scale*regionGain(c,j,level),0,1);
        ctx.fillRect(i,(h-a*(h-10))*.5,1,Math.max(1,a*(h-10)));
      }
    }
  }
  return true;
}
function overlapWinner(t,time,c){
  const list=trackPieces(t).filter(p=>pieceStart(t,p)<=time&&pieceEnd(t,p)>time);
  if(list.length<2)return c;
  const here=list.findIndex(p=>clipIsSelected(t,p));
  return list[here<0?list.length-1:(here+1)%list.length];
}
function quickRegionEdit(label,fn){
  const sel=getClipSelection();
  if(!sel?.c||editLocked(sel.t)||state.busy||state.recording||room.editDrag)return;
  const {t,c}=sel;
  historyAction(label,()=>{
    const next={...c};fn(next,t);
    replacePieces(t,trackPieces(t).map(p=>p.id===c.id?next:p));selectPiece(t,next);clipEditDone(t);
  });
}
function playRegionLoop(t,c){
  const a=clamp(pieceStart(t,c),0,state.duration),b=clamp(pieceEnd(t,c),0,state.duration);
  if(b-a<.2)return toast('循环至少需要 0.2 秒的片段。');
  if(state.playing)pause();
  room.repeat=true;useRange([a,b],false);roomSeek(a);playRoom();
}
function captureDestination(){
  const t=state.tracks.find(x=>x.id===room.captureTrack);
  return t?.blank&&!trackFrames(t)&&!editLocked(t)&&$('micRoute').value!=='pair'?t:null;
}
function toggleCaptureLane(t){
  if(!t?.blank||trackFrames(t)||state.recording||state.busy||editLocked(t))return;
  if($('micRoute').value==='pair')return toast('双轨并录会新建两条录音轨。请先切换到单路输入。');
  room.captureTrack=room.captureTrack===t.id?null:t.id;
  if(projects.session.meta)projectChanged();
  room.reviewing=false;updateRoomRoles();renderLanes();selectPiece(t,null);revealLane(t);
  toast(room.captureTrack?'下次单轨录音将写入「'+t.name+'」':'下次录音将新增音轨');
}
