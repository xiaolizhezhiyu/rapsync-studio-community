// Timeline tools are live only in the editing layout. One pointer gesture
// owns one immutable draft until pointerup. Escape/blur discards it.
let tool63='select';
const modes63={
  select:['选择','M5 3l13 10-6 1 3 6-3 1-3-6-4 4z','Shift 点选多个片段 · Alt 拖动复制'],
  box:['框选','M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M8 12h8m-4-4v8','在波形上框选 · Shift 追加 · 自动跳过锁定轨'],
  blade:['刀片','M4 16 15 5l5 5L9 21H4zM7 13l5 5M12 2v2M19 16v5','点击波形落刀 · Shift 同时分割已选片段'],
  slip:['滑移','M3 4v16m18-16v16M6 12h12M9 9l-3 3 3 3m6-6 3 3-3 3','左右拖动更换片段内的音源 · 位置与时长不变'],
  roll:['滚动','M12 3v18M3 12h6m-3-3 3 3-3 3m15-3h-6m3-3-3 3 3 3','拖动相邻片段的切口 · 外侧起止点不变']
};
function handles63(el,t,c,active,locked,width,x,y){
  if(!active||locked||width<72){
    if(el._grips63)el.classList.remove('has-grips63');
    return;
  }
  if(!el._grips63){
    const group=document.createElement('div');group.className='grips63';
    for(const [key,title] of [['in','向右拖动淡入'],['out','向左拖动淡出'],['gain','上下拖动增益，双击归零']]){
      const grip=document.createElement('i');grip.dataset.grip63=key;grip.title=title;group.append(grip);
    }
    el._grips63=group;el.append(group);
  }
  el.classList.add('has-grips63');
  const [a,b]=el._grips63.children;
  a.hidden=x<-.000001;b.hidden=y>1.000001;
  a.style.left=clamp(((c.fadeIn||0)-(c.fadeInSkip||0))/c.frames*100,0,100)+'%';
  b.style.right=clamp(((c.fadeOut||0)-(c.fadeOutSkip||0))/c.frames*100,0,100)+'%';
}
function paintHandles63(){
  if(!editing63())return;
  for(const row of room.rows){
    if(!row.track||!row.pieceNodes)continue;
    for(const el of row.pieceNodes.values()){
      if(!el._piece||!el._paint)continue;
      const p=el._paint,c=el._piece;
      if(!el._selected&&!el._grips63)continue;
      handles63(el,row.track,c,el._selected,p.locked,p.width,surfaceRatio(pieceStart(row.track,c)),surfaceRatio(pieceEnd(row.track,c)));
    }
  }
}
function toolSelect63(key){
  tool63=key;$('recordRoom').dataset.tool63=key;
  for(const b of $('modes63').children)b.setAttribute('aria-pressed',String(key===b.dataset.mode63));
  $('tip63').textContent=modes63[key][2];$('tip63').title=modes63[key][2];
}
function viewDesk63(view){
  if(view!=='edit'&&room.zoom>maxZoom())setZoom(maxZoom());
  if(view!=='edit'&&room.range&&room.range[1]-room.range[0]<.199999)useRange(null,false);
  if(view==='edit'){toolSelect63('select');paintDesk63();paintHandles63()}
  else if(room.selectedClip?.multi63){
    const s=getClipSelection();selectPiece(s?.t,s?.c);
  }
}
function property63(t,c,key){
  if(key==='gain')return c.gainDb||0;
  const field=key==='in'?'fadeIn':'fadeOut';
  return Math.round(100000*Math.max(0,(c[field]||0)-(c[field+'Skip']||0))/t.buffer.sampleRate)/100;
}
function changeProperty63(t,c,key,value){
  if(key==='gain')c.gainDb=clamp(Math.round(value*10)/10,-48,18);
  else{
    const field=key==='in'?'fadeIn':'fadeOut';
    c[field]=clamp(Math.round(value*t.buffer.sampleRate/1000),0,c.frames);
    delete c[field+'Skip'];
  }
  return c;
}
function paintDesk63(){
  if(!editing63()||!$('desk63'))return;
  const selected=picks63(),n=selected.length,disabled=!!(state.busy||state.recording||room.editDrag);
  const locked=selected.some(x=>editLocked(x.t)),can=!!n&&!disabled&&!locked;
  const focus=getClipSelection(),count=touched63(selected).size;
  const audition=room.seamPreview63!=null?'停止试听':'试听切口';
  if($('listen63').textContent!==audition)$('listen63').textContent=audition;
  const text=n===1?(locked?'已锁定 · ':'')+(selected[0].c.label||selected[0].t.name)+' · '+(selected[0].c.frames/selected[0].t.buffer.sampleRate).toFixed(3)+' s':
    n?count+' 轨 · '+n+' 个片段':focus?.t?.name||'未选择片段';
  $('pick63').textContent=text;$('pick63').title=text;
  for(const b of $('modes63').children)b.disabled=disabled;
  for(const id of ['zero63','scope63','curve63','step63','grid63','listen63','setIn63','setOut63','zoomSel63'])$(id).disabled=disabled;
  for(const id of ['less63','more63'])$(id).disabled=!can;
  $('clean63').disabled=!can||n!==1;
  $('xf63').disabled=!can||n>2||count!==1;
  for(const id of ['lift63','ripple63','insert63'])$(id).disabled=disabled||!room.range||($('scope63').value!=='all'&&(!focus||editLocked(focus.t)));
  for(const key of ['gain','in','out']){
    const el=$(key+'63');el.disabled=!can;
    const v=n?property63(selected[0].t,selected[0].c,key):null;
    const same=selected.every(({t,c})=>property63(t,c,key)===v);
    if(document.activeElement!==el){el.value=same&&v!=null?v:'';el.placeholder=n&&!same?'混合':'—'}
  }
  if(n>1){
    $('clipMenuName').textContent=text;
    $('cutRange').disabled=disabled||!room.range||!selected.some(({t})=>room.range&&trackIntersects(t,...room.range));
  }
  if(!disabled&&room.selectedClip!==room.painted63){room.painted63=room.selectedClip;paintHandles63()}
  const range=room.range;
  if(range){
    const ms=(range[1]-range[0])*1000;
    $('tip63').textContent=editClock63(range[0])+' – '+editClock63(range[1])+' · '+(ms<1000?ms.toFixed(1)+' ms':(ms/1000).toFixed(3)+' s');
  }else $('tip63').textContent=modes63[tool63][2];
}
function editClock63(t){
  const ms=Math.max(0,Math.round(t*1000));
  return mmss(Math.floor(ms/1000))+'.'+String(ms%1000).padStart(3,'0');
}
function zoomSelection63(){
  const list=picks63();
  const range=room.range||(list.length?[Math.min(...list.map(({t,c})=>pieceStart(t,c))),Math.max(...list.map(({t,c})=>pieceEnd(t,c)))]:null);
  if(!range)return toast('先拖选一段时间或选择波形。');
  const [a,b]=range;
  setZoom(2**Math.max(0,Math.floor(Math.log2(state.duration/Math.max(.001,(b-a)*1.12)))),(a+b)/2,.5);
  room.follow=false;drawViewport();
}
function editSelection63(t,a,b){
  if(!editing63())return rangeWithinSong(a,b);
  const rate=t?.buffer?.sampleRate||ac.sampleRate;
  const start=clamp(Math.round(Math.min(a,b)*rate)/rate,0,state.duration);
  const end=clamp(Math.round(Math.max(a,b)*rate)/rate,0,state.duration);
  return end-start>=.00099999?[start,end]:null;
}
function pointEdit63(out){
  const at=clamp(current(),0,state.duration);
  if(state.playing)pause();
  const old=room.range,end=out?at:old&&old[1]>at?old[1]:state.duration;
  const start=out?(old&&old[0]<at?old[0]:0):at;
  const range=editSelection63(getClipSelection()?.t,start,end);
  if(!range)return toast('选区至少需要 1 ms。');
  useRange(range,false);roomSeek(at,false);
}
function stepEdit63(dir,fine=false){
  const list=picks63();if(!list.length||!allowed63())return;
  const key=fine?'1':$('step63').value;
  const time=pieceStart(list[0].t,list[0].c);
  const delta=key==='beat'?beatTime(beatIndex(time)+dir)-time:key==='0'?dir/list[0].t.buffer.sampleRate:dir*Number(key)/1000;
  do63(()=>move63(list,delta));
}
function handlesAt63(t,c){
  const head=c.reverse?pieceSource(t,c).length-c.from-c.frames:c.from;
  const tail=c.reverse?c.from:pieceSource(t,c).length-c.from-c.frames;
  return {head,tail};
}
function slip63(t,c,delta){
  const {head,tail}=handlesAt63(t,c),n=clamp(Math.round(delta*t.buffer.sampleRate),-head,tail);
  if(!head&&!tail)throw Error('片段已使用整个音源。先修剪两端，再滑移。');
  return {c:{...c,from:c.from+(c.reverse?-n:n)},n};
}
function seam63(t,c,where,cross=false,ids=null){
  const sorted=trackPieces(t).slice().sort((x,y)=>x.at-y.at||x.id-y.id);
  const matches=[];
  for(let i=1;i<sorted.length;i++){
    const l=sorted[i-1],r=sorted[i],end=l.at+l.frames,overlap=end-r.at;
    if(ids&&(!ids.has(l.id)||!ids.has(r.id)))continue;
    if((l.id!==c.id&&r.id!==c.id)||overlap<0||!cross&&overlap!==0||l.at>=r.at||end>=r.at+r.frames)continue;
    if(sorted.some(p=>p!==l&&p!==r&&p.at<=end&&p.at+p.frames>r.at&&p.at<r.at+r.frames&&p.at<end+1))continue;
    const cut=pieceStart(t,r);
    matches.push({l,r,overlap,cut,distance:Math.abs(cut-where)});
  }
  const match=matches.sort((x,y)=>x.distance-y.distance)[0];
  if(!match)throw Error(cross?'选中首尾相接或交叠的两个片段之一。':'滚动需要两个首尾相接的片段。');
  return match;
}
function roll63(t,pair,delta){
  const {l,r}=pair,sr=t.buffer.sampleRate;
  const lo=Math.max(1-l.frames,-handlesAt63(t,r).head),hi=Math.min(r.frames-1,handlesAt63(t,l).tail);
  if(lo===0&&hi===0)throw Error('切口两边没有可延伸的音源。');
  const n=clamp(Math.round(delta*sr),lo,hi);
  const left={...l,frames:l.frames+n,from:l.from-(l.reverse?n:0)};
  const right={...r,frames:r.frames-n,at:r.at+n,from:r.from+(r.reverse?0:n)};
  return {left,right,n};
}
function join63(){
  const {t,c}=getClipSelection(),list=picks63(),p=seam63(t,c,current(),true,list.length>1?new Set(list.map(x=>x.c.id)):null);
  let {l,r,overlap}=p;
  if(!overlap){
    const cap=Math.min(Math.round(.012*t.buffer.sampleRate),Math.floor(Math.min(l.frames,r.frames)/3));
    const head=handlesAt63(t,r).head,tail=handlesAt63(t,l).tail;
    let left=Math.min(Math.floor(cap/2),head),right=Math.min(tail,cap-left);
    left=Math.min(head,cap-right);overlap=left+right;
    if(overlap<2)throw Error('没有足够的延伸素材，请先将两个片段稍微交叠。');
    l={...l,frames:l.frames+right,from:l.from-(l.reverse?right:0)};
    r={...r,at:r.at-left,frames:r.frames+left,from:r.from-(r.reverse?0:left)};
  }
  if(overlap<2)throw Error('交叠不足两个采样。');
  l={...l,fadeOut:overlap-1};r={...r,fadeIn:overlap-1};
  delete l.fadeOutSkip;delete r.fadeInSkip;
  const curve=$('curve63').value;
  if(curve==='linear'){delete l.fadeOutCurve;delete r.fadeInCurve}
  else l.fadeOutCurve=r.fadeInCurve=curve;
  const out=trackPieces(t).map(q=>q.id===l.id?l:q.id===r.id?r:q);
  if(out.some(q=>q!==l&&q!==r&&q.at<l.at+l.frames&&q.at+q.frames>r.at))throw Error('交叠处有第三个片段，请先整理。');
  apply63('交叉淡化',new Map([[t,out]]),[{t,c:r}],{seek:t.offset+(r.at+overlap/2)/t.buffer.sampleRate});
  toast($('curve63').selectedOptions[0].textContent+'交叉淡化 · '+(1000*overlap/t.buffer.sampleRate).toFixed(1)+' ms');
}
function listen63(){
  if(room.seamPreview63!=null){const saved=room.seamPreview63;pause();seek(saved);return}
  const at=current();pause();seek(Math.max(0,at-.7));room.seamPreview63=at;
  state.reviewEnd=Math.min(state.duration,at+.7);play();paintDesk63();
}
function drag63(e,kind,move,commit){
  e.preventDefault();e.stopImmediatePropagation();
  if(state.playing||playPending)pause();
  const host=$('arrange'),start={x:e.clientX,y:e.clientY},id=e.pointerId;
  const box=document.createElement('div');box.className='ed63-preview';host.append(box);
  const bounds=host.getBoundingClientRect(),area=$('rulerArea').getBoundingClientRect();
  const ac63=new AbortController(),option={signal:ac63.signal,capture:true};
  let plan=null,moved=false,failed=false;
  const test=ev=>{
    if(ev.pointerId!==id)return;
    ev.preventDefault();ev.stopImmediatePropagation();
    const dx=ev.clientX-start.x,dy=ev.clientY-start.y;
    if(!moved&&Math.abs(dx)<2&&Math.abs(dy)<2)return;
    moved=true;box.hidden=false;
    try{
      const m=move(ev,{dx,dy,dt:dx*viewLength()/Math.max(1,area.width),box,bounds,area,start});
      plan=m;failed=false;
      $('roomHover').textContent=m.label;
    }catch(err){failed=true;plan=null;box.replaceChildren();$('roomHover').textContent=err.message}
    const bubble=$('roomHover');bubble.hidden=false;bubble.classList.toggle('rs-bad-drop',failed);
    bubble.style.left=clamp(ev.clientX-bounds.left,74,Math.max(75,bounds.width-74))+'px';
  };
  const end=(ev,cancel=false)=>{
    if(room.editDrag!==d||ev?.pointerId!=null&&ev.pointerId!==id)return;
    if(ev&&!cancel)test(ev);
    ac63.abort();room.editDrag=null;
    box.remove();$('roomHover').hidden=true;$('roomHover').classList.remove('rs-bad-drop');
    if(host.hasPointerCapture(id))host.releasePointerCapture(id);
    if(!cancel&&plan&&!failed)do63(()=>commit(plan));
    else if(!cancel&&failed)toast($('roomHover').textContent);
    else if(!cancel&&!moved&&kind==='box'&&!e.shiftKey)selectPiece(null,null);
    paintClipTools();historyUpdateUI();
  };
  const d=room.editDrag={kind:'desk63',operation:kind,cancel:()=>end(null,true)};
  host.setPointerCapture(id);paintClipTools();historyUpdateUI();
  host.addEventListener('pointermove',test,option);host.addEventListener('pointerup',end,option);
  host.addEventListener('pointercancel',d.cancel,option);host.addEventListener('lostpointercapture',ev=>{if(ev.target===host&&ev.pointerId===id)d.cancel()},option);
  window.addEventListener('blur',d.cancel,{signal:ac63.signal});
}
function ghost63(view,items){
  const {area,bounds,box}=view;box.replaceChildren();
  const rows=new Map(room.rows.map(r=>[r.track,r])),rects=new Map();
  for(const {t,c} of items){
    const row=rows.get(t);if(!row)continue;
    if(!rects.has(t))rects.set(t,row.el.getBoundingClientRect());
    const r=rects.get(t),a=clamp(ratioAt(pieceStart(t,c)),0,1),b=clamp(ratioAt(pieceEnd(t,c)),0,1);
    if(b<=a||r.bottom<area.bottom||r.top>bounds.bottom)continue;
    const el=document.createElement('i');
    el.style.cssText='left:'+(area.left-bounds.left+a*area.width)+'px;top:'+(r.top-bounds.top+6)+'px;width:'+Math.max(1,(b-a)*area.width)+'px;height:'+Math.max(1,r.height-12)+'px';
    box.append(el);
  }
}
function mouse63(e){
  if(!allowed63()||e.button!==0||!e.target.closest('.rs-strip')||e.target.closest('.rs-empty'))return;
  const hit=movableTrackAt(e),t=hit?.track,c=hit?.piece,where=viewTime(e.clientX),grip=e.target.closest('[data-grip63]')?.dataset.grip63;
  const consume=()=>{e.preventDefault();e.stopImmediatePropagation()};
  if(tool63==='box'){
    const initial=e.shiftKey?picks63().filter(({t})=>!editLocked(t)):[];
    const lanes=room.rows.filter(r=>r.track&&!editLocked(r.track)).map(r=>({t:r.track,rect:r.el.getBoundingClientRect()}));
    drag63(e,'box',(ev,v)=>{
      const {box,bounds,start,area}=v;
      const x=clamp(ev.clientX,area.left,area.right),y=clamp(ev.clientY,area.bottom,bounds.bottom);
      box.classList.add('box63');
      box.style.cssText='left:'+(Math.min(x,start.x)-bounds.left)+'px;top:'+(Math.min(y,start.y)-bounds.top)+'px;width:'+Math.abs(x-start.x)+'px;height:'+Math.abs(y-start.y)+'px';
      const time=viewTime(x),list=initial.slice(),ids=touched63(initial);
      for(const {t,rect} of lanes){
        if(Math.min(y,start.y)>=rect.bottom||Math.max(y,start.y)<=rect.top)continue;
        for(const c of trackPieces(t)){
          if(pieceStart(t,c)>=Math.max(where,time)||pieceEnd(t,c)<=Math.min(where,time)||ids.get(t)?.has(c.id))continue;
          list.push({t,c});
        }
      }
      return {list,label:touched63(list).size+' 轨 · '+list.length+' 个片段'};
    },p=>{mark63(p.list);if(p.list.length)toolSelect63('select')});
    return;
  }
  if(!hit)return;
  if(tool63==='blade'){
    consume();if(hit.locked)return toast('此轨已锁定。');
    const list=e.shiftKey&&clipIsSelected(t,c)?picks63():[{t,c}];
    do63(()=>razor63(list,where,$('zero63').getAttribute('aria-pressed')==='true'));return;
  }
  if(tool63==='select'&&e.shiftKey&&!grip&&!e.target.closest('[data-edge]')){
    consume();togglePick63(t,c);return;
  }
  if(hit.locked)return;
  const sr=t.buffer.sampleRate,ms=n=>(n>0?'+':'')+(n*1000/sr).toFixed(2)+' ms';
  if(tool63==='roll'||tool63==='slip'){
    const roll=tool63==='roll';let pair;
    if(roll)try{pair=seam63(t,c,where)}catch(err){consume();return toast(err.message)}
    selectPiece(t,c);
    drag63(e,tool63,(ev,v)=>{
      const dt=v.dt*(ev.altKey?.1:1);
      const p=roll?roll63(t,pair,room.snap&&!ev.altKey?snapTrackOffset(pair.cut+dt,t)-pair.cut:dt):slip63(t,c,dt);
      const changes=roll?[{t,c:p.left},{t,c:p.right}]:[{t,c:p.c}];
      ghost63(v,changes);
      if(!roll&&v.box.firstChild){
        const face=v.box.firstChild;
        face.style.backgroundPositionX=(-v.dx)+'px';
        face.style.backgroundImage='repeating-linear-gradient(90deg,#bbf56b33 0 2px,transparent 2px 10px)';
      }
      return {changes,n:p.n,label:(roll?'切口 ':'音源偏移 ')+ms(p.n)};
    },p=>{
      if(!p.n)return;
      const parts=trackPieces(t).map(q=>p.changes.find(v=>v.c.id===q.id)?.c||q);
      apply63(roll?'滚动剪辑':'滑移音源',new Map([[t,parts]]),[{t,c}],roll?{seek:pair.cut+p.n/sr}:{});
    });return;
  }
  if(grip){
    const list=picks63();
    drag63(e,'handle',(ev,v)=>{
      const gain=grip==='gain';
      const delta=gain?-v.dy*(ev.shiftKey?.025:.2):v.dt*1000*(grip==='in'?1:-1);
      const adjusted=list.map(({t,c})=>({t,c:changeProperty63(t,{...c},grip,property63(t,c,grip)+delta)}));
      ghost63(v,adjusted);
      const first=adjusted.find(x=>x.t===t&&x.c.id===c.id);
      const value=property63(t,first.c,grip);
      for(const [i,el] of Array.from(v.box.children).entries()){
        const p=adjusted[i];
        if(!p)continue;
        if(gain)el.style.opacity=clamp((value+52)/70,.25,1);
        else{
          const percent=clamp(property63(p.t,p.c,grip)*p.t.buffer.sampleRate/10/p.c.frames,0,100);
          el.style.background='linear-gradient(to '+(grip==='in'?'right':'left')+',#c3fa68aa 0 '+percent+'%,transparent '+percent+'% 100%)';
        }
      }
      return {adjusted,label:(gain?'增益 ':grip==='in'?'淡入 ':'淡出 ')+value+(gain?' dB':' ms'),delta};
    },p=>{if(p.delta)modify63('调整片段包络',list,(c,t)=>changeProperty63(t,c,grip,property63(t,c,grip)+p.delta))});
    return;
  }
  if(!room.selectedClip?.multi63||!clipIsSelected(t,c)||e.target.closest('[data-edge]'))return;
  const list=picks63(),base=state.tracks.indexOf(t),at=pieceStart(t,c);
  const copy=e.altKey||e.ctrlKey||e.metaKey||room.copyDrag;
  drag63(e,'group',(ev,v)=>{
    const row=room.rows.find(r=>{
      if(!r.track)return false;const rect=r.el.getBoundingClientRect();return ev.clientY>=rect.top&&ev.clientY<rect.bottom;
    });
    const vertical=row?state.tracks.indexOf(row.track)-base:0;
    const dt=room.snap&&!ev.shiftKey?snapTrackOffset(at+v.dt,t)-at:v.dt;
    const plan=shiftPlan63(list,dt,copy,vertical);
    ghost63(v,plan.selected);
    return {...plan,vertical,label:(copy?'复制 ':'移动 ')+list.length+' 个 · '+ms(plan.delta*sr)};
  },p=>{if(p.vertical||Math.abs(p.delta)*sr>=.5)apply63(copy?'多轨复制':'多轨移动',p.map,p.selected,p)});
}
function keys63(e){
  if(typeof workspace68!=='undefined'&&workspace68.hasLayer()&&e.key==='Escape')return;
  if(!allowed63()||e.isComposing||e.target.closest('input:not([type=range]),textarea,select,[contenteditable]'))return;
  const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
  let fn;
  if(!e.altKey&&!ctrl&&!e.shiftKey)fn=({i:()=>pointEdit63(false),o:()=>pointEdit63(true),z:zoomSelection63})[k];
  if(!e.altKey&&!ctrl&&!e.shiftKey&&/^[1-5]$/.test(k))fn=()=>toolSelect63(Object.keys(modes63)[Number(k)-1]);
  if(k==='escape'&&$('clipMenu').hidden&&$('cuePanel62').hidden&&(tool63!=='select'||room.selectedClip?.multi63))fn=()=>{
    toolSelect63('select');const s=getClipSelection();selectPiece(s?.t,s?.c);
  };
  if(!e.altKey&&ctrl&&k==='a')fn=()=>{
    const t=getClipSelection()?.t,tracks=e.shiftKey||!t?state.tracks:[t];
    const list=tracks.filter(t=>!editLocked(t)).flatMap(t=>trackPieces(t).map(c=>({t,c})));
    mark63(list);if(!list.length)toast('没有可以选择的片段。');
  };
  if(!ctrl&&!e.altKey&&k==='delete'&&e.shiftKey)fn=()=>rangeEdit63('ripple',$('scope63').value==='all');
  if(!ctrl&&!e.altKey&&!e.shiftKey&&k==='s'&&$('zero63').getAttribute('aria-pressed')==='true'&&picks63().length===1)
    fn=()=>razor63(picks63(),current(),true);
  if(fn){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)do63(fn)}
}
function bindDesk63(){
  const modes=$('modes63');
  for(const [key,[label,path,hint]] of Object.entries(modes63)){
    const b=document.createElement('button'),num=modes.children.length+1;
    b.dataset.mode63=key;b.title=label+' ('+num+') · '+hint;b.setAttribute('aria-keyshortcuts',num);
    b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg><span>'+label+'</span><kbd>'+num+'</kbd>';
    b.onclick=()=>toolSelect63(key);modes.append(b);
  }
  $('zero63').onclick=e=>{const b=e.currentTarget;b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true')};
  $('grid63').onchange=()=>{if(!room.snap)$('snapMode').click();drawRuler()};
  $('setIn63').onclick=()=>pointEdit63(false);$('setOut63').onclick=()=>pointEdit63(true);
  $('zoomSel63').onclick=zoomSelection63;
  $('scope63').onchange=paintDesk63;
  $('less63').onclick=()=>stepEdit63(-1);$('more63').onclick=()=>stepEdit63(1);
  for(const key of ['gain','in','out']){
    const el=$(key+'63');
    el.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();el.blur()}};
    el.onchange=()=>{
      const value=el.valueAsNumber;
      if(allowed63()&&Number.isFinite(value))do63(()=>modify63(key==='gain'?'设置片段增益':'设置片段淡化',picks63(),(c,t)=>changeProperty63(t,c,key,value)));
      paintDesk63();
    };
    el.onblur=()=>requestAnimationFrame(paintDesk63);
  }
  for(const kind of ['lift','ripple','insert'])$(kind+'63').onclick=()=>{
    if(allowed63())do63(()=>rangeEdit63(kind,$('scope63').value==='all'));
  };
  $('xf63').onclick=()=>{if(allowed63())do63(join63)};
  $('clean63').onclick=()=>{if(allowed63())do63(openSilence63)};
  $('listen63').onclick=()=>{if(allowed63())listen63()};
  $('arrange').addEventListener('pointerdown',mouse63,true);
  $('arrange').addEventListener('dblclick',e=>{
    if(!allowed63()||!e.target.closest('[data-grip63="gain"]'))return;
    do63(()=>modify63('片段增益归零',picks63(),c=>({...c,gainDb:0})));
  },true);
  window.addEventListener('keydown',keys63,true);
}
bindDesk63();
