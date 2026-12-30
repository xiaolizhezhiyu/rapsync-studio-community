// A DOM hit target for each waveform keeps edge trimming usable at any zoom.
// Canvas remains responsible only for the sample envelope.
// A zoom often brings the very same handles back on the next frame.
// Keep a small, per-lane pool. Detached controls hold no clip or audio data.
let pieceHandleTemplate60;
function pieceHandle60(withEdges=true){
  if(!pieceHandleTemplate60){
    const el=pieceHandleTemplate60=document.createElement('div');
    el.className='rs-piece';el.setAttribute('role','button');el.tabIndex=0;
    el.innerHTML='<span data-edge="left" title="拖动修剪开头"></span><span data-edge="right" title="拖动修剪结尾"></span>';
  }
  return pieceHandleTemplate60.cloneNode(withEdges);
}
function drawPieceBoxes(row,width,pieces=trackPieces(row.track),place=true){
  const t=row.track,host=row.boxHost??=row.el.querySelector('.rs-pieces');
  row.boxesPending=!place;
  if(!host)return;
  const locked=editLocked(t);
  width??=host.clientWidth;
  row.el.classList.toggle('rs-selected',room.selectedClip?.multi63?.has(t.id)||room.selectedClip?.track===t.id);
  row.el.classList.toggle('rs-locked',locked);
  const leftEdge=surfaceLeft(),rightEdge=leftEdge+surfaceLength();
  const visible=pieces.filter(c=>pieceEnd(t,c)>leftEdge&&pieceStart(t,c)<rightEdge);
  // Keep hit targets keyed by piece ID. A pan normally moves many clips but
  // adds/removes just one at an edge. Keep keyboard focus on surviving clips.
  const nodes=row.pieceNodes??=new Map();
  const part=pieces.length>1||!!t.regions,fill=clipColor(t);
  let cursor=host.firstElementChild;
  const spare=row.sparePieces??=new Map();
  if(nodes.size&&(nodes.size!==visible.length||visible.some(c=>!nodes.has(c.id)))){
    const keep=new Set(visible.map(c=>c.id));
    for(const [id,el] of nodes)if(!keep.has(id)){
      el.remove();nodes.delete(id);el._piece=null;
      if(spare.size>=16)spare.delete(spare.keys().next().value);
      spare.set(id,el);
    }
    cursor=host.firstElementChild;
  }
  for(const c of visible){
    let el=nodes.get(c.id);
    if(!el){
      el=spare.get(c.id)||pieceHandle60(place);spare.delete(c.id);
      el.dataset.piece=c.id;
      el.onkeydown=e=>{
        if(e.key!=='Enter'||state.recording||state.busy)return;
        const piece=el._piece;
        e.preventDefault();selectPiece(t,piece);roomSeek(clamp(pieceStart(t,piece),0,state.duration),false);
      };
      nodes.set(c.id,el);
    }
    if(el!==cursor)host.insertBefore(el,cursor);
    cursor=el.nextElementSibling;el._piece=c;
    const start=pieceStart(t,c),end=pieceEnd(t,c);
    // Keep tab order and accessible labels intact even for hidden lanes.
    // Populating two trim handles, captions and fade CSS can wait for reveal.
    const active=clipIsSelected(t,c);
    if(el._labelStart!==start||el._labelEnd!==end||el._labelName!==t.name){
      el.setAttribute('aria-label',t.name+' · '+timeText(start)+' 至 '+timeText(end));
      el._labelStart=start;el._labelEnd=end;el._labelName=t.name;
    }
    if(el._selected!==active){
      el.classList.toggle('selected',active);el.setAttribute('aria-pressed',String(active));el._selected=active;
    }
    if(!place)continue;
    if(!el.firstElementChild){
      for(const edge of pieceHandleTemplate60.children)el.append(edge.cloneNode(true));
    }
    const x=(start-leftEdge)/(rightEdge-leftEdge),y=(end-leftEdge)/(rightEdge-leftEdge);
    const left=Math.max(0,x),pixels=(Math.min(1,y)-left)*width;
    const a=el._paint,colour=c.color||fill;
    if(!a||a.start!==start||a.end!==end||a.name!==t.name||a.locked!==locked||a.colour!==colour||
       a.part!==part||a.foreign!==!!c.source||a.gain!==c.gainDb||a.reverse!==c.reverse||a.label!==c.label||
       a.in!==c.fadeIn||a.out!==c.fadeOut||a.skipIn!==c.fadeInSkip||a.skipOut!==c.fadeOutSkip||a.frames!==c.frames){
      el.title=(c.label?c.label+' · ':'')+(locked?'轨道已锁定 · 可按 Alt 拖出副本':'拖到其他轨 · Alt / Ctrl 拖动复制 · Shift 吸附 · S 分割 · 右键更多');
      el.style.setProperty('--region',colour);
      const caption=(c.reverse?'↤  ':'')+(c.label||'')+(c.gainDb?'  '+(c.gainDb>0?'+':'')+c.gainDb+' dB':'');
      el.dataset.caption=caption;el.classList.toggle('part',part);
      el.classList.toggle('foreign',!!c.source);
      el.style.setProperty('--fadein',Math.max(0,(c.fadeIn||0)-(c.fadeInSkip||0))/c.frames*100+'%');
      el.style.setProperty('--fadeout',Math.max(0,(c.fadeOut||0)-(c.fadeOutSkip||0))/c.frames*100+'%');
      el._paint={start,end,name:t.name,locked,colour,part,caption,foreign:!!c.source,gain:c.gainDb,
        reverse:c.reverse,label:c.label,in:c.fadeIn,out:c.fadeOut,skipIn:c.fadeInSkip,skipOut:c.fadeOutSkip,frames:c.frames};
    }
    const paint=el._paint;
    if(paint.left!==left){el.style.left=left*100+'%';paint.left=left}
    if(paint.width!==pixels){
      paint.width=pixels;el.style.width=Math.max(2,pixels)+'px';
      el.classList.toggle('has-caption',!!paint.caption&&pixels>62);
    }
    const l=locked||pixels<27||x<-.000001,r=locked||pixels<27||y>1.000001;
    if(paint.hideL!==l){el.firstElementChild.hidden=l;paint.hideL=l}
    if(paint.hideR!==r){el.children[1].hidden=r;paint.hideR=r}
    if(typeof handles63==='function'&&editing63())handles63(el,t,c,active,locked,pixels,x,y);
  }
  const empty=row.el.querySelector('.rs-empty');
  if(empty){
    empty.hidden=!!pieces.length;
    if(!pieces.length){
      const armed=room.captureTrack===t.id;
      empty.textContent=t.blank?(armed?'● 录音目标 · 取消':'录到此轨'):'还原整轨';
      empty.title=t.blank?'单轨录音时使用此空白轨，也可拖入或粘贴片段':'还原最初录音';
      empty.classList.toggle('is-armed',!!t.blank&&armed);
    }
  }
  row.el.classList.toggle('rs-blank',!!t.blank&&!pieces.length);
}
function paintClipTools(){
  if(!$('splitClip'))return;
  const sel=getClipSelection(),t=sel?.t,c=sel?.c,copy=editorClipboard();
  const blocked=!!state.recording||state.busy||!!room.editDrag;
  const active=!!c&&!editLocked(t);
  const canCut=!!(t&&!editLocked(t)&&room.range&&trackIntersects(t,...room.range));
  $('cutRange').hidden=!room.range;$('cutRange').disabled=blocked||!canCut;
  $('splitClip').disabled=$('deleteClip').disabled=$('regionEdit').disabled=blocked||!active;
  $('copyDrag').disabled=blocked;
  $('regionCopy').disabled=blocked||!c;
  $('regionPaste').disabled=blocked||!copy||!t||editLocked(t);
  $('regionPaste').title=copy&&t?'粘贴到「'+t.name+'」 · 按住 Shift 原位粘贴':'先复制片段，然后点选目标轨';
  $('compactGuide').hidden=$('roomGuide').hidden;
  $('copyDrag').setAttribute('aria-pressed',String(!!room.copyDrag));
  $('clipMore').disabled=blocked;
  $('splitClip').title=active?'在播放头处分割选中片段 (S)':t&&editLocked(t)?'请先解锁此轨':'点选波形，再在播放头处分割 (S)';
  $('clipMenuName').textContent=c?t.name+' · '+(c.frames/t.buffer.sampleRate).toFixed(2)+' s':t?t.name:'点选波形后编辑';
  for(const b of all('[data-clip-action]',$('clipMenu'))){
    const action=b.dataset.clipAction;
    if(action==='cutRange')b.hidden=!room.range;
    const enabled=action==='addTrack'?true:action==='copyLane'?t:action==='cutRange'?canCut:
      ['copy','copyNew','loop','focus'].includes(action)?c:action==='restore'?t?.regions&&!t.blank&&!editLocked(t):
      ['paste','pasteHere'].includes(action)?copy&&!!(t||copy.t)&&!editLocked(t||copy.t):active;
    b.disabled=blocked||!enabled;
  }
  if(blocked)closeClipMenu();
  if(typeof paintDesk63==='function')paintDesk63();
}
function closeClipMenu(){
  $('clipMenu').hidden=true;$('clipMore').setAttribute('aria-expanded','false');
}
function openClipMenu(x,y){
  if(state.recording||state.busy||room.editDrag)return;
  const el=$('clipMenu'),r=$('clipMore').getBoundingClientRect();
  paintClipTools();el.hidden=false;$('clipMore').setAttribute('aria-expanded','true');
  el.style.left=clamp(x??r.left,6,innerWidth-el.offsetWidth-6)+'px';
  el.style.top=clamp(y??r.bottom+4,6,innerHeight-el.offsetHeight-6)+'px';
  el.querySelector('button:enabled')?.focus({preventScroll:true});
}
// Only song-based sessions pin their backing track. Move the original objects
// so takes, video links and mixer routing stay attached to their lane.
function reorderTrack(t,to){
  const from=state.tracks.indexOf(t),min=state.freeTimeline?0:1;
  if(from<min||from===to||to<min||to>=state.tracks.length||state.recording||state.busy)return;
  historyAction('调整轨道顺序',()=>{
    state.tracks.splice(from,1);state.tracks.splice(to,0,t);room.trackDirty=true;if(from===0||to===0)lastPixel=-1;
  });
  renderLanes();
  const row=room.rows.find(row=>row.track===t);
  row?.el.scrollIntoView({block:'nearest'});
  row?.el.querySelector('.rs-trackname').focus({preventScroll:true});
}
function bindTrackOrder(host){
  let drag=null;
  function mark(){
    const d=drag;if(!d?.moved)return;
    const rows=room.rows.filter(row=>row.index>=(state.freeTimeline?0:1));
    const target=rows.find(row=>row.el.getBoundingClientRect().bottom>d.y)||rows.at(-1);
    if(!target||d.target===target)return;
    d.target?.el.classList.remove('rs-place-before','rs-place-after');
    d.target=target;
    if(target.index!==d.row.index)target.el.classList.add(target.index<d.row.index?'rs-place-before':'rs-place-after');
  }
  function scroll(){
    const d=drag;if(!d?.moved)return;
    const {top,bottom}=host.getBoundingClientRect();
    const speed=d.y<top+22?-6:d.y>bottom-22?6:0;
    if(speed){host.scrollTop+=speed;mark()}
    d.raf=requestAnimationFrame(scroll);
  }
  function end(cancel){
    const d=drag;if(!d)return;
    drag=null;
    if(!d.moved)return;
    cancelAnimationFrame(d.raf);room.editDrag=null;
    d.row.el.classList.remove('rs-ordering');d.target?.el.classList.remove('rs-place-before','rs-place-after');
    if(!cancel&&d.target)reorderTrack(d.row.track,d.target.index);
    historyUpdateUI();paintClipTools();
  }
  host.addEventListener('pointerdown',e=>{
    const label=e.target.closest('.rs-trackname');
    if(!label||drag||e.button!==0||room.editDrag||state.recording||state.busy||state.tracks.length<(state.freeTimeline?2:3))return;
    const row=room.rows.find(row=>row.el===label.closest('.rs-lane'));
    if(!row?.track||(!state.freeTimeline&&!row.index))return;
    label.dataset.suppressClick='';label.setPointerCapture(e.pointerId);
    drag={kind:'order',id:e.pointerId,row,label,start:e.clientY,cancel:()=>end(true)};
  });
  host.addEventListener('pointermove',e=>{
    const d=drag;if(!d||e.pointerId!==d.id)return;
    d.y=e.clientY;
    if(!d.moved){
      if(Math.abs(d.start-d.y)<5)return;
      d.moved=true;room.editDrag=d;d.label.dataset.suppressClick='1';
      d.row.el.classList.add('rs-ordering');historyUpdateUI();paintClipTools();scroll();
    }
    mark();
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    host.addEventListener(type,e=>{if(drag?.id===e.pointerId)end(type!=='pointerup')});
  }
  host.addEventListener('click',e=>{
    const label=e.target.closest('.rs-trackname');
    if(e.detail&&label?.dataset.suppressClick){e.preventDefault();e.stopImmediatePropagation();label.dataset.suppressClick=''}
  },true);
  window.addEventListener('blur',()=>end(true));
}
function bindClipTools(){
  bindTrackOrder($('roomLanes'));
  bindLaneFileDrop($('roomLanes'));
  $('addLane').onclick=addBlankLane;
  $('regionEdit').onclick=()=>clipAction('properties');
  $('copyDrag').onclick=()=>{
    room.copyDrag=!room.copyDrag;paintClipTools();
    toast(room.copyDrag?'复制拖动已开启 · 原片段会保留':'移动模式 · 按住 Alt 或 Ctrl 可临时复制');
  };
  $('regionCopy').onclick=()=>clipAction('copy');
  $('regionPaste').onclick=e=>clipAction(e.shiftKey?'pasteHere':'paste');
  $('compactTakes').onclick=()=>{closeClipMenu();$('roomTakes').click()};
  $('compactGuide').onclick=()=>{closeClipMenu();$('roomGuide').click()};
  $('splitClip').onclick=()=>clipAction('split');
  $('deleteClip').onclick=()=>clipAction('delete');
  $('cutRange').onclick=()=>clipAction('cutRange');
  $('arrange').addEventListener('dblclick',e=>{
    // Pointer capture on the timeline can retarget a double click to the host.
    const hit=document.elementFromPoint(e.clientX,e.clientY);
    if(typeof editing63==='function'&&editing63()&&(tool63!=='select'||hit?.closest('[data-grip63]')||room.selectedClip?.multi63))return;
    if(hit?.closest('.rs-piece')&&!hit.closest('[data-edge]')&&!room.editDrag)clipAction('focus');
  });
  $('clipMore').onclick=()=>$('clipMenu').hidden?openClipMenu():closeClipMenu();
  for(const b of all('[data-clip-action]',$('clipMenu')))b.onclick=()=>clipAction(b.dataset.clipAction);
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('#clipMenu,#clipMore'))closeClipMenu()});
  window.addEventListener('resize',closeClipMenu);
  $('roomLanes').addEventListener('contextmenu',e=>{
    if(!room.active||state.recording||state.busy||!e.target.closest('.rs-strip'))return;
    e.preventDefault();
    const clip=movableTrackAt(e);
    if(clip){if(!room.selectedClip?.multi63||!clipIsSelected(clip.track,clip.piece))selectPiece(clip.track,clip.piece);roomSeek(viewTime(e.clientX),false)}
    else{
      const target=room.rows.find(r=>r.el===e.target.closest('.rs-lane'))?.track;
      if(target)selectPiece(target,null);roomSeek(viewTime(e.clientX),false);
    }
    openClipMenu(e.clientX,e.clientY);
  });
  document.addEventListener('keydown',e=>{
    if(!room.active||$('panel').open||e.isComposing||state.recording||state.busy)return;
    const key=e.key.toLowerCase();
    if(key==='escape'&&(!$('clipMenu').hidden||room.editDrag)){
      e.preventDefault();e.stopImmediatePropagation();
      if(room.editDrag?.kind==='order')room.editDrag.cancel();else if(room.editDrag)room.cancelClipDrag?.();else{closeClipMenu();$('clipMore').focus()}
      return;
    }
    if(e.target.matches('input:not([type=range]),textarea,select,[contenteditable]')||room.editDrag)return;
    if(e.shiftKey&&!e.altKey&&['t','d','v'].includes(key)){
      const ctrl=e.ctrlKey||e.metaKey;
      const action=ctrl&&key==='v'?'pasteHere':ctrl&&key==='d'?'copyNew':!ctrl&&key==='d'?'copyLane':!ctrl&&key==='t'?'addTrack':'';
      if(action){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)clipAction(action);return}
    }
    if(e.altKey&&(key==='arrowup'||key==='arrowdown')){
      const label=e.target.closest('.rs-trackname'),t=label?room.rows.find(r=>r.el===label.closest('.rs-lane'))?.track:getClipSelection()?.t;
      if(!t)return;
      e.preventDefault();e.stopImmediatePropagation();
      reorderTrack(t,state.tracks.indexOf(t)+(key==='arrowup'?-1:1));return;
    }
    if(e.altKey&&(key==='arrowleft'||key==='arrowright')){
      const sel=getClipSelection();if(!sel?.c||editLocked(sel.t))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(typeof editing63==='function'&&editing63())stepEdit63(key==='arrowleft'?-1:1,e.shiftKey);
      else nudgePiece(sel,(key==='arrowleft'?-1:1)*(e.shiftKey?.001:.01));return;
    }
    if(e.altKey)return;
    const action=(e.ctrlKey||e.metaKey)?({x:'cut',c:'copy',v:'paste',d:'duplicate',e:'split'})[key]:({s:'split',delete:'delete',backspace:'delete'})[key];
    if(!action||e.shiftKey)return;
    if(action!=='paste'&&!getClipSelection()?.c)return;
    e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)clipAction(action);
  },true);
}
function clipDragOrigin(t,c,edge){
  return {track:t,piece:c,edge,parts:trackPieces(t),base:t.offset,regions:t.regions,fit:t.voiceFit,origin:t.clipOrigin,video:state.clip?.start,arrangement:t._arrangement};
}
function resetClipDrag(d){
  const t=d.track;t.offset=d.base;t.regions=d.regions;t.voiceFit=d.fit;t.clipOrigin=d.origin;t._arrangement=d.arrangement;
  if(state.clip?.track===t)state.clip.start=d.video;
}
function movePieceFrom(d,delta,snap){
  const t=d.track,c=d.piece,sr=t.buffer.sampleRate,base=d.base;
  const right=d.edge==='right',at=base+(c.at+(right?c.frames:0))/sr;
  if(snap)delta=snapTrackOffset(at+delta,t)-at
  const min=typeof editing63==='function'&&editing63()?1:Math.max(1,Math.min(c.frames,Math.round(.005*sr)));
  let frames=Math.round(delta*sr);
  const head=c.reverse?pieceSource(t,c).length-c.from-c.frames:c.from;
  const tail=c.reverse?c.from:pieceSource(t,c).length-c.from-c.frames;
  if(d.edge==='left')frames=clamp(frames,-head,Math.min(c.frames-min,Math.floor((state.duration-at)*sr)-1));
  else if(right)frames=clamp(frames,Math.max(min-c.frames,1-Math.ceil(at*sr)),tail);
  else frames=clamp(frames,1-c.frames-Math.ceil(at*sr),Math.ceil((state.duration-at)*sr)-1);
  resetClipDrag(d);
  if(!frames)return 0;
  if(!d.edge&&(!d.regions||t.fitFollowsTrack&&d.parts.length===1)){
    setTrackPosition(t,base+frames/sr);
  }else{
    const updated=d.parts.map(p=>{
      if(p.id!==c.id)return p;
      if(d.edge==='left')return {...p,at:p.at+frames,from:p.from+(p.reverse?0:frames),frames:p.frames-frames};
      if(right)return {...p,from:p.from-(p.reverse?frames:0),frames:p.frames+frames};
      return {...p,at:p.at+frames};
    });
    replacePieces(t,updated,base);
  }
  return frames;
}
function nudgePiece({t,c},delta){
  const d=clipDragOrigin(t,c,null);historyBegin('微调片段位置');
  if(!movePieceFrom(d,delta,false)){historyCancel();return}
  clipEditDone(t);historyCommit();
}
function beginPieceDrag(clip,e,host){
  const {track:t,piece:c,lane}=clip,edge=clip.locked?null:e.target.closest('[data-edge]')?.dataset.edge;
  const previous=clipIsSelected(t,c);
  selectPiece(t,c);historyBegin(edge?'修剪片段':'移动片段');
  const d={...clipDragOrigin(t,c,edge),kind:'track',id:e.pointerId,lane,startX:e.clientX,startY:e.clientY,lastX:e.clientX,lastY:e.clientY,
    left:room.left,top:$('roomLanes').scrollTop,follow:room.follow,moved:false,touch:e.pointerType==='touch',change:0,delta:0,
    previous,forceCopy:!!(!edge&&(clip.locked||room.copyDrag||e.ctrlKey||e.altKey||e.metaKey)),locked:clip.locked};
  room.editDrag=d;historyUpdateUI();paintClipTools();lane.classList.add('rs-dragging');
  if(!d.touch||edge||previous)host.setPointerCapture(e.pointerId);
  e.preventDefault();return d;
}
function paintPieceDrag(d,host,scroll=false){
  const rect=host.getBoundingClientRect();
  const previous=d.transfer,transfer=!d.edge&&laneDropPreview(d),sr=d.track.buffer.sampleRate;
  if(!transfer)d.change=movePieceFrom(d,d.delta+room.left-d.left,d.snap);
  if(scroll)drawViewport();
  else if(!previous||!transfer){const row=room.rows.find(r=>r.track===d.track);if(row)drawClip(row)}
  const c=trackPieces(d.track).find(p=>p.id===d.piece.id);
  const label=transfer?(d.invalid||((d.copy?'复制到 ':'移到 ')+d.targetRow.track.name+' · '+timeText(d.placeAt))):
    (d.edge==='right'?'结尾 ':d.edge==='left'?'开头 ':'起点 ')+timeText(d.edge==='right'?pieceEnd(d.track,c):pieceStart(d.track,c))+
    ' · '+(d.change>0?'+':'')+Math.round(d.change*1000/sr)+' ms';
  const bubble=$('roomHover');bubble.textContent=label+(!transfer&&!d.edge&&d.parts.length===1&&d.track.fitFollowsTrack&&d.fit?.ranges?.length?' · 分段跟随':'')+(d.snap&&!d.invalid?' · 吸附':'');bubble.hidden=false;
  bubble.classList.toggle('rs-bad-drop',!!d.invalid);
  // Numeric fields use tabular figures. Re-measure only on a label change
  // that can alter its width, not after every canvas and clip position write.
  const kind=bubble.textContent.replace(/[0-9]/g,'0');
  if(d.bubbleKind!==kind){d.bubbleKind=kind;d.bubbleWidth=bubble.offsetWidth}
  const pad=Math.min(rect.width/2,d.bubbleWidth/2+4);
  bubble.style.left=clamp(d.lastX-rect.left,pad,rect.width-pad)+'px';
}
function scrollPieceDrag(d,host,now){
  d.raf=0;if(room.editDrag!==d||(!d.speed&&!d.ySpeed))return;
  const seconds=clamp(now-d.stamp,0,50)/1000;d.stamp=now;
  const list=$('roomLanes'),before=list.scrollTop,old=room.left;
  room.left=clamp(old+d.speed*seconds*viewLength(),0,state.duration-viewLength());
  if(d.ySpeed)list.scrollTop+=d.ySpeed*seconds;
  if(room.left===old&&list.scrollTop===before&&seconds>.003)return;
  paintPieceDrag(d,host,true);
  if(d.edge){
    const c=trackPieces(d.track).find(p=>p.id===d.piece.id);
    if(d.edge==='left'&&d.speed<0&&(c.reverse?c.from+c.frames===pieceSource(d.track,c).length:c.from===0)||
       d.edge==='right'&&d.speed>0&&(c.reverse?c.from===0:c.from+c.frames===pieceSource(d.track,c).length))return;
  }
  d.raf=requestAnimationFrame(time=>scrollPieceDrag(d,host,time));
}
function previewPieceDrag(d,e,host){
  const dx=e.clientX-d.startX,dy=e.clientY-d.startY;
  if(!d.moved&&Math.abs(dx)<(d.edge?2:4)&&(d.edge||Math.abs(dy)<5))return;
  d.moved=true;room.follow=false;$('followTime').setAttribute('aria-pressed','false');
  if(d.touch)try{host.setPointerCapture(e.pointerId)}catch{}
  const area=$('rulerArea').getBoundingClientRect(),list=$('roomLanes').getBoundingClientRect();
  d.delta+=(e.clientX-d.lastX)/Math.max(1,area.width)*viewLength()*(d.edge&&e.altKey?.1:1);
  d.lastX=e.clientX;d.lastY=e.clientY;d.snap=room.snap||e.shiftKey;
  d.copy=!d.edge&&(d.forceCopy||e.ctrlKey||e.metaKey||e.altKey);
  paintPieceDrag(d,host);
  const margin=Math.min(34,area.width*.12);
  const speed=(Math.max(0,d.lastX-area.right+margin)-Math.max(0,area.left+margin-d.lastX))/margin;
  d.speed=room.zoom>1?clamp(speed,-1,1)*.68:0;
  d.ySpeed=d.edge?0:clamp((Math.max(0,d.lastY-list.bottom+21)-Math.max(0,list.top+21-d.lastY))/21,-1,1)*370;
  if((d.speed||d.ySpeed)&&!d.raf){d.stamp=performance.now();d.raf=requestAnimationFrame(time=>scrollPieceDrag(d,host,time))}
}
function endPieceDrag(d,cancel=false){
  if(d.raf)cancelAnimationFrame(d.raf);
  room.editDrag=null;d.lane.classList.remove('rs-dragging');$('roomHover').hidden=true;
  $('roomHover').classList.remove('rs-bad-drop');
  const transfer=d.transfer,create=d.targetRow?.create,error=d.invalid;
  let target=d.targetRow?.track;
  clearLaneDrop(d);
  if(transfer&&!cancel&&!error&&target){
    resetClipDrag(d);
    try{
      if(create){target=laneForRegion(d.track,d.piece,d.copy);insertLane(target,state.tracks.at(-1))}
      if(editHistory.pending)editHistory.pending.label=d.copy?'复制片段到 '+target.name:'移动片段到 '+target.name;
      placeRegion({t:d.track,c:d.piece},target,d.placeAt,d.copy);
      if(create){renderLanes();selectPiece(target,trackPieces(target)[0])}
      historyCommit();revealLane(target);
      toast((d.copy?'已复制到 ':'已移到 ')+target.name+' · '+timeText(d.placeAt));
      paintClipTools();historyUpdateUI();return;
    }catch(e){
      if(create&&state.tracks.includes(target)){state.tracks.splice(state.tracks.indexOf(target),1);renderLanes()}
      toast(e.message);cancel=true;
    }
  }
  if(cancel||error||!d.change){
    resetClipDrag(d);historyCancel();
    if(d.moved){room.follow=d.follow;room.left=d.left;$('roomLanes').scrollTop=d.top;drawViewport()}
    if(error&&!cancel)toast(error);
    if(!cancel&&!d.moved&&!d.edge){
      const time=viewTime(d.lastX);
      if(d.previous)selectPiece(d.track,overlapWinner(d.track,time,d.piece));
      roomSeek(time,false);
    }
    const row=room.rows.find(r=>r.track===d.track);if(row)drawClip(row);
  }else{
    clipEditDone(d.track);historyCommit();
  }
  paintClipTools();historyUpdateUI();
}
