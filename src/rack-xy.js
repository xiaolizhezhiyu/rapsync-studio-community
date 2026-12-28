// The pad writes directly to two real devices. No hidden bus or extra
// processing is introduced and the result travels with any ordinary preset.
const rackSpaces=[
  ['贴耳',3,5,'保留字头'],
  ['小房间',7,16,'自然尾音'],
  ['远景',14,37,'拉开距离'],
  ['回声巷',36,12,'突出句尾']
];
function rackSpaceMarkup(){
  return '<section id="rackSpace" hidden><div class="rxPadHead"><div><b>空间 XY</b><small id="rackPadHint"></small></div><button class="rxTextBtn" id="closeSpace">'+icon('rxLeft')+'设备视图</button></div>'+
    '<div class="rxSpaceBody"><div id="spaceField" tabindex="0" role="group" aria-label="空间控制板，左右调整回声，上下调整混响">'+
    '<div id="spacePoint"><i></i></div><span class="rxFieldY">混响 ↑</span><span class="rxFieldX">回声 →</span><span class="rxDryCorner">干声</span></div>'+
    '<div class="rxSpacePicks"><div class="rxSpaceReadout"><span>回声 <b id="spaceEcho"></b></span><span>混响 <b id="spaceVerb"></b></span></div>'+
    rackSpaces.map(([name,x,y,hint],i)=>'<button data-space="'+i+'"><b>'+name+'</b><small>'+hint+'</small></button>').join('')+'</div></div></section>';
}
function rackSpaceTargets(s){
  return ['delay','reverb'].map(type=>s.working.devices.findLast(d=>d.type===type&&d.enabled));
}
function rackSpacePaint(){
  const s=rackSession;if(!s||!s.xy)return;
  const [echo,verb]=rackSpaceTargets(s),x=echo?.params.mix||0,y=verb?.params.mix||0;
  const missing=Number(!echo)+Number(!verb),free=16-s.working.devices.length;
  const field=$('spaceField'),readX=$('spaceEcho'),readY=$('spaceVerb');
  // Spread the normal vocal range across the larger portion of the pad.
  field.style.setProperty('--x',(Math.sqrt(x*.01)*100)+'%');
  field.style.setProperty('--y',(100-Math.sqrt(y*.01)*100)+'%');
  readX.textContent=x+'%';readY.textContent=y+'%';
  field.setAttribute('aria-label','回声 '+x+'%，混响 '+y+'%。左右调回声，上下调混响，Shift 微调');
  $('rackPadHint').textContent=missing>free?'还需 '+(missing-free)+' 个空位，请先移除不用的设备。':
    missing?'首次调整会添加'+[!echo?'延迟':'',!verb?'混响':''].filter(Boolean).join('和')+'，原有设备保持原位。':
      '左右调回声，上下调混响，控制链中最后一台已开启的同类设备。';
  field.setAttribute('aria-disabled',missing>free);
  for(const b of all('[data-space]',$('rackSpace'))){
    const [,a,c]=rackSpaces[+b.dataset.space];b.disabled=missing>free;b.setAttribute('aria-pressed',x===a&&y===c);
  }
}
function showRackSpace(show){
  const s=rackSession;if(!s||s.gesture||s.drag)return;
  s.xy=show;$('rackXY').setAttribute('aria-pressed',show);
  $('rackSpace').hidden=!show;$('rackDevice').hidden=show||!s.selected;$('rackEmpty').hidden=show||!!s.selected;
  $('rackStudio').classList.toggle('spaceOpen',show);
  if(show)rackSpacePaint();else paintRackValues();
}
function rackSpaceStart(){
  const s=rackSession;if(!s||s.gesture||s.drag||state.busy)return false;
  if(rackSpaceTargets(s).filter(x=>!x).length>16-s.working.devices.length)return false;
  historyBegin('调整回声与混响');
  s.gesture={xy:true,before:safeRack(s.working),origin:s.origin,dirty:room.trackDirty,saved:s.track?s.track.rack:state.fx.rack};
  return true;
}
function rackSpaceSet(x,y){
  const s=rackSession;if(!s?.gesture?.xy)return;
  const list=s.working.devices,initial=list.length,[a,b]=rackSpaceTargets(s);
  const echo=a||makeRackDevice('delay',{mix:0}),verb=b||makeRackDevice('reverb',{mix:0});
  if(!a)list.push(echo);if(!b)list.push(verb);
  echo.params.mix=clamp(Math.round(x),0,100);verb.params.mix=clamp(Math.round(y),0,100);
  if(s.working.name==='空白效果链')s.working.name='我的空间';
  saveRackState(s);
  if(initial!==list.length){
    $('rackChain').innerHTML=list.map(rackPedal).join('');paintRackHeader();rackScrollState();
    $('rackChain').scrollLeft=$('rackChain').scrollWidth;
  }
  rackSpacePaint();
  if(!s.repaint)s.repaint=requestAnimationFrame(()=>{s.repaint=0;if(s===rackSession&&s.gesture?.xy)syncRackSound(s.track)});
}
function rackSpaceEnd(cancel){
  const s=rackSession,g=s?.gesture;if(!g?.xy)return;
  s.gesture=null;
  if(cancel||JSON.stringify(g.before)===JSON.stringify(s.working)){
    s.working=g.before;s.origin=g.origin;room.trackDirty=g.dirty;
    if(s.track)s.track.rack=g.saved;else state.fx.rack=g.saved;
    historyCancel();
  }else historyCommit();
  syncRackSound(s.track);paintRackSurface(s.index);showRackSpace(true);
}
function bindRackSpace(s){
  const field=$('spaceField');let pointer=null;
  $('rackXY').onclick=()=>showRackSpace(!s.xy);
  $('closeSpace').onclick=()=>showRackSpace(false);
  for(const b of all('[data-space]',$('rackSpace')))b.onclick=()=>{
    if(!rackSpaceStart())return;
    const [,x,y]=rackSpaces[+b.dataset.space];rackSpaceSet(x,y);rackSpaceEnd(false);
  };
  function move(e){
    if(!pointer||e.pointerId!==pointer.id)return;
    const r=field.getBoundingClientRect();
    let x=clamp((e.clientX-r.left)/r.width,0,1),y=clamp(1-(e.clientY-r.top)/r.height,0,1);
    if(e.shiftKey){x=pointer.startX+(x-pointer.x)*.18;y=pointer.startY+(y-pointer.y)*.18}
    rackSpaceSet(clamp(x,0,1)**2*100,clamp(y,0,1)**2*100);
  }
  function finish(cancel){
    if(!pointer)return;
    const id=pointer.id;pointer=null;
    if(field.hasPointerCapture(id))field.releasePointerCapture(id);
    field.classList.remove('held');rackSpaceEnd(cancel);
  }
  field.onpointerdown=e=>{
    if(e.button!==0||pointer||!rackSpaceStart())return;
    const [d,v]=rackSpaceTargets(s),r=field.getBoundingClientRect();
    pointer={id:e.pointerId,x:(e.clientX-r.left)/r.width,y:1-(e.clientY-r.top)/r.height,
      startX:Math.sqrt((d?.params.mix||0)/100),startY:Math.sqrt((v?.params.mix||0)/100)};
    e.preventDefault();field.focus({preventScroll:true});field.setPointerCapture(e.pointerId);field.classList.add('held');move(e);
  };
  field.onpointermove=move;field.onpointerup=e=>{if(e.pointerId===pointer?.id)finish(false)};
  field.onpointercancel=field.onlostpointercapture=()=>finish(true);
  field.onkeydown=e=>{
    if(e.key==='Escape'&&pointer){e.preventDefault();e.stopPropagation();finish(true);return}
    const offset={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
    if(!offset||!rackSpaceStart())return;
    e.preventDefault();const [echo,verb]=rackSpaceTargets(s),step=e.shiftKey?1:3;
    rackSpaceSet((echo?.params.mix||0)+step*offset[0],(verb?.params.mix||0)+step*offset[1]);rackSpaceEnd(false);
  };
  window.addEventListener('blur',()=>finish(true),{signal:s.events.signal});
}
