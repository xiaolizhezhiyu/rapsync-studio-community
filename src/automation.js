let auSession=null;
const auRound=n=>Math.round(n*1000)/1000;
const auGraphIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m3 17 6-9 6 5 6-9"/><g fill="currentColor"><circle cx="3" cy="17" r="1.7"/><circle cx="9" cy="8" r="1.7"/><circle cx="15" cy="13" r="1.7"/><circle cx="21" cy="4" r="1.7"/></g></svg>';
const auTemplates={
  gain:[['副歌抬升',[[0,0],[.14,2.5],[.86,2.5],[1,0]]],['压低一段',[[0,0],[.15,-5],[.85,-5],[1,0]]],['淡入',[[0,-36],[.6,0],[1,0]]],['淡出',[[0,0],[.4,0],[1,-36]]]],
  pan:[['左右游走',[[0,0],[.25,-65],[.75,65],[1,0]]],['左侧回应',[[0,0],[.18,-50],[.8,-50],[1,0]]],['右侧回应',[[0,0],[.18,50],[.8,50],[1,0]]]],
  mix:[['先干后湿',[[0,0],[.3,0],[.8,100],[1,100]]],['收近一句',[[0,100],[.15,25],[.85,25],[1,100]]]],
  reverb:[['尾字拉远',[[0,100],[.65,100],[.84,180],[1,100]]],['贴耳主歌',[[0,100],[.1,28],[.9,28],[1,100]]]],
  delay:[['尾字回声',[[0,100],[.06,0],[.72,0],[.8,185],[.96,185],[1,100]]],['断句留白',[[0,100],[.12,0],[.88,0],[1,100]]]]
};
function auButton(t,compact=false){
  if(!trackFrames(t))return '';
  const n=Object.keys(t.automation||{}).length,name='轨道自动化'+(n?' · 已写入 '+n+' 条曲线':'');
  return '<button type="button" class="auLaunch chip" data-au-track="'+t.id+'" data-set="'+!!n+'" title="'+name+'" aria-label="'+esc(t.name)+' · '+name+'">'+auGraphIcon+(compact?'':'<span>自动化'+(n?' · '+n:'')+'</span>')+'</button>';
}
function auTrace(c,points,lane,start,end,x,y,marks=false){
  if(!points?.length)return;
  c.save();c.lineJoin='round';c.lineCap='round';c.lineWidth=marks?2.4:1.6;
  c.strokeStyle=lane.color;c.beginPath();
  c.moveTo(x(start),y(auValue(points,start,lane.base)));
  for(let i=0;i<points.length;i++){
    const b=points[i],a=points[i-1];if(b.at<start)continue;
    if(!a){
      if(b.at>end)break;
      c.lineTo(x(b.at),y(lane.base));c.lineTo(x(b.at),y(b.value));continue;
    }
    const left=Math.max(a.at,start),right=Math.min(b.at,end);
    if(right<left)continue;
    const n=a.shape==='linear'?1:32;
    for(let j=1;j<=n;j++){
      const at=left+(right-left)*j/n;c.lineTo(x(at),y(auInterpolate(a,b,at)));
    }
    if(b.at>=end)break;
  }
  const last=points.at(-1);
  if(last.at>=start&&last.at<end)c.lineTo(x(last.at),y(lane.base));
  c.lineTo(x(end),y(auValue(points,end,lane.base)));c.stroke();c.restore();
}
function auTimeline(c,t,w,h){
  const key=Object.keys(t.automation||{})[0];if(!key)return;
  const lane=auLanes[key];if(!lane)return;
  c.save();c.shadowColor='#080b12';c.shadowBlur=3;
  auTrace(c,t.automation[key],lane,surfaceLeft(),surfaceLeft()+surfaceLength(),at=>surfaceRatio(at)*w,v=>6+(lane.hi-v)/(lane.hi-lane.lo)*(h-12));
  c.restore();
}
function auNotice(text=''){
  if($('auNotice'))$('auNotice').textContent=text;
}
function auFormat(key,v){
  if(key==='pan')return v===0?'居中':(v<0?'左 ':'右 ')+Math.abs(Math.round(v))+'%';
  if(key==='gain')return v<=-36?'静音':(v>0?'+':'')+v.toFixed(1)+' dB';
  return Math.round(v)+'%';
}
const auPoints=s=>s.lanes[s.key]||(s.lanes[s.key]=[]);
const auSelected=s=>auPoints(s)[s.index];
function auView(s,a,b,reset=true){
  const min=Math.min(.08,state.duration);
  if(!Number.isFinite(a)||!Number.isFinite(b)||b-a<min-.00001){auNotice('区间至少需要 0.08 秒。');return}
  auStop(s);
  const width=Math.min(b-a,state.duration);
  s.a=auRound(clamp(a,0,Math.max(0,state.duration-width)));s.b=auRound(Math.min(state.duration,s.a+width));
  s.cursor=reset?s.a:clamp(s.cursor,s.a,s.b);
  if(auSelected(s)?.at<s.a||auSelected(s)?.at>s.b)s.index=-1;
  auNotice();auPaint(s,true);
}
function auSnapshot(s){
  return {lanes:historyClone(s.lanes),index:s.index,key:s.key,a:s.a,b:s.b};
}
function auCommit(s,before){
  if(JSON.stringify(before.lanes)===JSON.stringify(s.lanes))return;
  s.past.push(before);if(s.past.length>60)s.past.shift();s.future=[];auNotice();
}
function auUndo(s,redo=false){
  const stack=redo?s.future:s.past;if(!stack.length||s.drag)return;
  auStop(s);(redo?s.past:s.future).push(auSnapshot(s));
  Object.assign(s,stack.pop());s.cursor=s.a;auNotice();auPaint(s,true);
}
function auEdit(s,fn){
  auStop(s);const snap=auSnapshot(s);
  try{fn();auCommit(s,snap)}catch(e){Object.assign(s,snap);auNotice(e.message)}
  auPaint(s,true);
}
function auNewPoint(at,value,shape='linear'){return {at:auRound(at),value,shape,locked:false}}
function auReplace(s,a,b,fresh){
  const list=auPoints(s);
  if(list.some(p=>p.locked&&p.at>=a&&p.at<=b))throw Error('范围中有锁定点，请先解锁或缩小区间。');
  const next=list.filter(p=>p.at<a||p.at>b).concat(fresh).sort((p,q)=>p.at-q.at);
  if(next.length>auPointLimit)throw Error('单条曲线最多 512 个点。');
  s.lanes[s.key]=next;s.index=next.indexOf(fresh[1]||fresh[0]);
}
function auTemplate(s,i){
  const row=auTemplates[s.key][i];if(!row)return;
  auEdit(s,()=>auReplace(s,s.a,s.b,row[1].map(([f,v])=>auNewPoint(s.a+(s.b-s.a)*f,v,'smooth'))));
}
function auCopyNext(s){
  const end=auRound(s.b*2-s.a);
  if(end>state.duration+.0005){auNotice('后面没有等长区间，请缩短当前范围。');return}
  const lane=auLanes[s.key],list=auPoints(s),range=list.filter(p=>p.at>=s.a&&p.at<=s.b);
  if(!range.length){auNotice('当前区间没有可复制的点。');return}
  const first=auValue(list,s.a,lane.base),last=auValue(list,s.b,lane.base);
  const same=Math.abs(first-last)<.0001;
  const next=range.filter(p=>p.at>s.a&&p.at<s.b).map(p=>({...p,at:auRound(p.at+s.b-s.a),locked:false}));
  const point=auNewPoint(s.b,first,list.findLast(p=>p.at<=s.a)?.shape||'linear');
  // Keep a previous boundary intact when copying a fade with different ends.
  if(!same){
    const gap=Math.min(.008,(s.b-s.a)/20,((next[0]?.at??end)-s.b)/2);
    if(gap<.001){auNotice('边界过密，无法保留原曲线。');return}
    point.at=auRound(s.b+gap);
  }
  next.unshift(point);next.push(auNewPoint(end,last));
  auEdit(s,()=>{
    const prev=s.b,existing=list.find(p=>p.at===prev);
    if(!same&&!existing)next.unshift(auNewPoint(prev,last));
    auReplace(s,!same&&existing?prev+.0005:prev,end,next);
    s.a=prev;s.b=end;s.cursor=prev;
  });
}
function auSnap(s,at,free=false){
  if(s.grid&&!free)at=beatTime(Math.round(beatIndex(at)*s.grid)/s.grid);
  return auRound(clamp(at,s.a,s.b));
}
function auSetPoint(s,at,value){
  const lane=auLanes[s.key],list=auPoints(s),point=auSelected(s);
  if(!point||point.locked)return;
  const lo=Math.max(s.a,(list[s.index-1]?.at??-1)+.001),hi=Math.min(s.b,(list[s.index+1]?.at??(s.b+1))-.001);
  point.at=auRound(clamp(at,lo,hi));
  point.value=+clamp(Math.round(value/lane.step)*lane.step,lane.lo,lane.hi).toFixed(1);
}
function auAdd(s,at,value){
  const list=auPoints(s),lane=auLanes[s.key];
  const i=list.findIndex(p=>Math.abs(p.at-at)<.0005);
  if(i>=0){s.index=i;return}
  if(list.length>=auPointLimit){auNotice('单条曲线最多 512 个点。');return}
  if(!list.length){
    if(at>s.a)list.push(auNewPoint(s.a,lane.base));
    if(at<s.b)list.push(auNewPoint(s.b,lane.base));
  }
  const p=auNewPoint(at,value);list.push(p);list.sort((a,b)=>a.at-b.at);s.index=list.indexOf(p);auSetPoint(s,at,value);
}
function auRemove(s){
  if(!auSelected(s)||auSelected(s).locked)return;
  auEdit(s,()=>{auPoints(s).splice(s.index,1);s.index=-1});
}
function auDimensions(s){
  const el=$('auPlot'),w=el.clientWidth,h=el.clientHeight,lane=auLanes[s.key],pad=14;
  return {w,h,pad,x:at=>pad+(w-pad*2)*(at-s.a)/(s.b-s.a),y:v=>pad+(h-pad*2)*(lane.hi-v)/(lane.hi-lane.lo)};
}
function auPointer(s,e){
  const r=$('auPlot').getBoundingClientRect(),{pad,w,h}=auDimensions(s),lane=auLanes[s.key];
  const x=clamp((e.clientX-r.left-pad)/(w-pad*2),0,1),y=clamp((e.clientY-r.top-pad)/(h-pad*2),0,1);
  return {at:auSnap(s,s.a+x*(s.b-s.a),e.altKey),value:lane.hi-y*(lane.hi-lane.lo)};
}
function auDrawBase(s){
  const bg=canvasContext($('auBase'));if(!bg)return;
  const {c,w,h}=bg,{x,y,pad}=auDimensions(s),lane=auLanes[s.key];
  const span=s.b-s.a;
  c.fillStyle='#11161d';c.fillRect(0,0,w,h);
  const left=beatIndex(s.a),right=beatIndex(s.b);
  let stride=s.grid?1/s.grid:1;
  while((right-left)/stride>w/14)stride*=2;
  for(let n=Math.ceil(left/stride)*stride;n<=right;n+=stride){
    c.fillStyle=n%4===0?'#c8d8f02b':'#c8d8f011';c.fillRect(Math.round(x(beatTime(n))),0,1,h);
  }
  for(let j=0;j<=4;j++){c.fillStyle='#d4e8fa12';c.fillRect(0,Math.round(pad+j*(h-2*pad)/4),w,1)}
  c.fillStyle='#99b8d149';
  for(const piece of trackPieces(s.t)){
    const source=pieceSource(s.t,piece),start=pieceStart(s.t,piece),end=pieceEnd(s.t,piece);
    if(end<=s.a||start>=s.b)continue;
    const env=envelope(source),sr=source.sampleRate,framesPerPx=sr*span/(w-2*pad);
    for(let px=Math.max(pad,Math.floor(x(start)));px<Math.min(w-pad,x(end));px++){
      const local=Math.max(0,Math.floor((s.a-start)*sr+(px-pad)*framesPerPx));
      const sourceAt=piece.from+(piece.reverse?Math.max(0,piece.frames-local-framesPerPx):local);
      const first=Math.floor(sourceAt/peakBlock),stop=Math.min(env.hi.length,Math.ceil((sourceAt+framesPerPx)/peakBlock));
      let hi=0,lo=0;
      for(let k=first;k<stop;k++){hi=Math.max(hi,env.hi[k]);lo=Math.min(lo,env.lo[k])}
      const v=env.scale*h*.36*Math.min(1.3,regionGain(piece,local,regionLevel(piece)));
      c.fillRect(px,h/2-hi*v,1,Math.max(1,(hi-lo)*v));
    }
  }
  c.save();c.setLineDash([4,5]);c.strokeStyle=lane.color+'88';c.beginPath();c.moveTo(0,y(lane.base));c.lineTo(w,y(lane.base));c.stroke();c.restore();
  const ruler=$('auRuler'),steps=Math.min(8,Math.max(2,Math.floor(w/108)));
  ruler.innerHTML=Array.from({length:steps+1},(_,i)=>'<span>'+timeText(s.a+span*i/steps)+'</span>').join('');
  const ticks=s.key==='gain'?[12,0,-12,-24,-36]:[lane.hi,(lane.hi+lane.lo)/2,lane.lo];
  $('auScale').innerHTML=ticks.map(v=>'<span>'+auFormat(s.key,v)+'</span>').join('');
}
function auCursor(s,at){
  const line=$('auCursor');if(!line)return;
  line.style.left=auDimensions(s).x(at)+'px';$('auPosition').textContent=timeText(at);
}
function auPaint(s,base=false){
  if(auSession!==s||!$('auPlot'))return;
  const lane=auLanes[s.key],points=auPoints(s),p=auSelected(s),{x,y}=auDimensions(s);
  $('automationStudio').style.setProperty('--au',lane.color);
  if(base){
    auDrawBase(s);
    $('auFrom').value=s.a.toFixed(3);$('auTo').value=s.b.toFixed(3);
    $('auScroll').max=Math.max(0,state.duration-s.b+s.a).toFixed(3);$('auScroll').value=s.a;
    $('auScroll').disabled=+$('auScroll').max<.0005;
    if(!$('auScroll').disabled)rangeFill($('auScroll'));
    $('auTemplates').innerHTML=auTemplates[s.key].map(([name],i)=>'<button class="chip" data-au-preset="'+i+'">'+name+'</button>').join('');
    const rack=rackForTrack(s.t),send=['delay','reverb'].includes(s.key);
    const off=send&&(rack?!rack.devices.some(d=>d.enabled!==false&&d.type===s.key):!fxChainFor(s.t).includes(s.key)||!profileFor(s.t,s.a)||state.fx[s.key==='reverb'?'space':'echo']<=-36);
    const inactive=(send||s.key==='mix')&&(off||!hasTrackFX(s.t)||s.t.fxBypass||state.fxBypass||send&&rack&&(!rack.mix||!rack.devices.some(d=>d.enabled!==false&&d.type===s.key&&d.params.mix>0)));
    $('auHint').textContent=inactive?'当前效果链未启用相应效果。可先编辑曲线，开启效果后生效。':lane.tips;
    $('auHint').classList.toggle('warn',inactive);
  }
  for(const b of all('[data-au-lane]')){
    b.setAttribute('aria-pressed',b.dataset.auLane===s.key);
    b.querySelector('small').textContent=s.lanes[b.dataset.auLane]?.length||'';
  }
  const canvas=canvasContext($('auLine'));
  if(canvas)auTrace(canvas.c,points,lane,s.a,s.b,x,y,true);
  const markers=$('auMarkers');
  markers.innerHTML=points.map((point,i)=>point.at<s.a||point.at>s.b?'':'<button type="button" class="auPoint" data-au-index="'+i+'" style="left:'+x(point.at)+'px;top:'+y(point.value)+'px" aria-label="关键点 '+(i+1)+' · '+timeText(point.at)+' · '+auFormat(s.key,point.value)+'" aria-pressed="'+(s.index===i)+'" data-locked="'+point.locked+'"></button>').join('');
  $('auPointName').textContent=p?'点 '+(s.index+1)+' / '+points.length:'点击波形添加点';
  $('auPointAt').value=p?p.at.toFixed(3):'';$('auPointValue').value=p?p.value:'';
  const v=$('auPointValue');v.min=lane.lo;v.max=lane.hi;v.step=lane.step;
  $('auUnit').textContent=lane.unit;$('auCurve').value=p?.shape||'linear';
  for(const id of ['auPointAt','auPointValue','auCurve','auDelete'])$(id).disabled=!p||p.locked;
  $('auLock').disabled=!p;$('auLock').innerHTML=icon(p?.locked?'locked':'unlocked')+(p?.locked?'解锁':'锁定');
  $('auUndo').disabled=!s.past.length;$('auRedo').disabled=!s.future.length;
  $('auClear').disabled=!points.length;$('auNext').disabled=!points.length;
  auCursor(s,s.cursor);
}

function auStop(s){
  s.ticket++;s.waiting=false;cancelAnimationFrame(s.raf);
  if(s.player){
    const {src,gain}=s.player;s.player=null;
    gain.gain.setTargetAtTime(0,ac.currentTime,.004);
    src.onended=()=>{src.disconnect();gain.disconnect()};
    try{src.stop(ac.currentTime+.024)}catch{}
  }
  if(auSession===s&&$('auPlay')){
    $('auPlay').innerHTML=icon('play')+'循环试听';
    $('auPlay').setAttribute('aria-pressed','false');auCursor(s,s.cursor);
  }
}
async function auListen(s){
  if(s.player||s.waiting){auStop(s);return}
  const ticket=++s.ticket,valid=()=>s===auSession&&ticket===s.ticket&&$('panel').open;
  const start=s.b-s.cursor>.075?s.cursor:s.a,end=Math.min(s.b,start+12),allTracks=$('auListenMode').value==='mix';
  const chosen=allTracks?state.tracks.filter(t=>mixValue(t)>0):[s.t];
  s.waiting=true;$('auPlay').innerHTML=icon('stop')+'准备试听…';auNotice();
  try{
    if(!chosen.includes(s.t))throw Error('本轨在工程中已静音或音量为零，请选择独听本轨。');
    if(!chosen.some(t=>trackIntersects(t,start,end)))throw Error('试听区间内没有声音，请在时间尺选择起点。');
    await Promise.all([ensureMonitorOutput(),...chosen.map(prepareTrackAudio)]);
    if(!valid())return;
    const tracks=chosen.map(t=>t===s.t?{...t,volume:allTracks?t.volume:1,automation:s.bypass?null:safeAutomation(s.lanes,state.duration)}:t);
    const buffer=await vfRenderSection(tracks,{start,end,duration:end-start},tracks,true);
    if(!valid())return;
    const src=ac.createBufferSource(),gain=ac.createGain(),when=ac.currentTime+.025;
    src.buffer=buffer;src.loop=true;src.connect(gain);gain.connect(bus);
    gain.gain.setValueAtTime(0,when);gain.gain.linearRampToValueAtTime(1,when+.009);
    src.start(when);s.player={src,gain};s.waiting=false;
    $('auPlay').innerHTML=icon('stop')+'停止试听';$('auPlay').setAttribute('aria-pressed','true');
    const draw=()=>{
      if(!valid())return;
      auCursor(s,start+Math.max(0,ac.currentTime-when)%buffer.duration);
      s.raf=requestAnimationFrame(draw);
    };
    draw();
  }catch(e){if(valid()){auStop(s);auNotice(e.message)}}
}
function auDetach(){
  const s=auSession;if(!s)return;
  s.observer?.disconnect();s.keys?.abort();cancelAnimationFrame(s.moveFrame);auStop(s);auSession=null;
}
function auDone(s,apply){
  if(auSession!==s)return;
  if(apply&&state.tracks.includes(s.t)){
    const next=safeAutomation(s.lanes,state.duration);
    if(JSON.stringify(next)!==JSON.stringify(s.t.automation||null)){
      historyAction('编辑轨道自动化',()=>{s.t.automation=next;room.trackDirty=true;room.liveDirty=true});
      if(room.active)renderLanes();
    }
  }
  auDetach();
  if(s.from==='mix')mixPanel();else if(s.from==='track')editRoomTrack(s.t);else closePanel();
}
function auBindCanvas(s){
  const pad=$('auPlot');
  pad.onpointerdown=e=>{
    if(e.button!==0||s.drag)return;
    e.preventDefault();auStop(s);pad.focus({preventScroll:true});
    const before=auSnapshot(s),hit=e.target.closest('[data-au-index]'),pt=auPointer(s,e);
    if(hit)s.index=+hit.dataset.auIndex;
    else auAdd(s,pt.at,pt.value);
    const p=auSelected(s);
    if(p){
      if(!p.locked){s.drag={id:e.pointerId,before,x:e.clientX,y:e.clientY};pad.setPointerCapture(e.pointerId)}
      else auNotice('此点已锁定，解锁后可拖动。');
    }
    auPaint(s);
  };
  pad.onpointermove=e=>{
    const d=s.drag;if(!d||d.id!==e.pointerId)return;
    if(!d.moved&&Math.hypot(d.x-e.clientX,d.y-e.clientY)<3)return;
    d.moved=true;
    const pt=auPointer(s,e);auSetPoint(s,pt.at,pt.value);
    // Keep the waveform and other markers intact during pointer capture.
    if(!s.moveFrame)s.moveFrame=requestAnimationFrame(()=>{
      s.moveFrame=0;if(!s.drag||s!==auSession)return;
      const point=auSelected(s),{x,y}=auDimensions(s),layer=canvasContext($('auLine'));
      if(layer)auTrace(layer.c,auPoints(s),auLanes[s.key],s.a,s.b,x,y,true);
      const marker=pad.querySelector('[data-au-index="'+s.index+'"]');
      if(marker){marker.style.left=x(point.at)+'px';marker.style.top=y(point.value)+'px'}
      $('auPointAt').value=point.at.toFixed(3);$('auPointValue').value=point.value;
    });
  };
  const finish=(e,cancel=false)=>{
    if(!s.drag||s.drag.id!==e.pointerId)return;
    const before=s.drag.before;s.drag=null;cancelAnimationFrame(s.moveFrame);s.moveFrame=0;
    if(cancel)Object.assign(s,before);else auCommit(s,before);
    auPaint(s);
  };
  pad.onpointerup=e=>finish(e);pad.onlostpointercapture=e=>finish(e);pad.onpointercancel=e=>finish(e,true);
  pad.oncontextmenu=e=>{
    e.preventDefault();const hit=e.target.closest('[data-au-index]');
    if(hit){s.index=+hit.dataset.auIndex;auRemove(s)}
  };
  pad.onclick=e=>{
    const b=e.target.closest('[data-au-index]');
    if(b&&e.detail===0){s.index=+b.dataset.auIndex;auPaint(s);pad.focus()}
  };
  $('auRuler').onpointerdown=e=>{
    const r=pad.getBoundingClientRect(),resume=!!s.player;
    auStop(s);s.cursor=auRound(s.a+clamp((e.clientX-r.left-14)/(r.width-28),0,1)*(s.b-s.a));
    auCursor(s,s.cursor);if(resume)auListen(s);
  };
  // Disabling the last undo/redo button can move keyboard focus to the
  // dialog. Keep shortcuts scoped to this open editor even in that case.
  s.keys=new AbortController();
  document.addEventListener('keydown',e=>{
    if(auSession!==s||!$('panel').open)return;
    const key=e.key.toLowerCase();
    if(e.isComposing||s.drag||e.target.matches('input[type=number],textarea'))return;
    if((e.ctrlKey||e.metaKey)&&(key==='z'||key==='y')){e.preventDefault();auUndo(s,key==='y'||e.shiftKey);return}
    if(e.target.matches('input,select'))return;
    if(key===' '&&!e.target.closest('button')){e.preventDefault();if(!e.repeat)auListen(s);return}
    if(!auSelected(s)||auSelected(s).locked)return;
    if(key==='delete'||key==='backspace'){e.preventDefault();auRemove(s);return}
    if(!key.startsWith('arrow')||!pad.contains(e.target))return;
    e.preventDefault();
    auEdit(s,()=>{
      const p=auSelected(s),step=e.shiftKey?10:1;
      auSetPoint(s,p.at+step*.01*((key==='arrowright')-(key==='arrowleft')),p.value+step*auLanes[s.key].step*((key==='arrowup')-(key==='arrowdown')));
    });
  },{signal:s.keys.signal});
}
function openAutomation(t,from='room'){
  if(!t||state.busy||state.recording||!state.tracks.includes(t)||!trackFrames(t))return;
  pause();stopVoiceAudition();auDetach();
  const start=Math.max(0,t.offset),end=Math.min(state.duration,t.offset+trackDuration(t));
  const initial=room.active&&room.range&&room.range[1]-room.range[0]>=.08?room.range:
    end-start>=.08?[start,end]:[0,state.duration];
  const s=auSession={t,from,lanes:safeAutomation(t.automation,state.duration)||{},key:Object.keys(t.automation||{})[0]||'gain',
    a:auRound(initial[0]),b:auRound(initial[1]),cursor:auRound(initial[0]),index:-1,grid:0,ticket:0,past:[],future:[],bypass:false};
  const tabs=Object.entries(auLanes).map(([key,lane])=>'<button data-au-lane="'+key+'" style="--c:'+lane.color+'"><i></i>'+lane.name+'<small></small></button>').join('');
  modal('轨道自动化','<section id="automationStudio">'+
    '<div class="auTop"><div class="auTitle">'+auGraphIcon+'<strong>'+esc(t.name)+'</strong></div><div class="auHistory"><button class="chip" id="auUndo" title="撤回 · Ctrl+Z" aria-label="撤回曲线编辑">'+icon('undo')+'</button><button class="chip" id="auRedo" title="重做 · Ctrl+Y" aria-label="重做曲线编辑">'+icon('redo')+'</button></div></div>'+
    '<div class="auTabs">'+tabs+'</div>'+
    '<div class="auView"><div class="auGroup"><label>区间 <input id="auFrom" type="number" min="0" step=".01" aria-label="区间起点秒"></label><span>—</span><label><input id="auTo" type="number" step=".01" aria-label="区间终点秒"> 秒</label></div>'+
    '<div class="auGroup"><button class="chip" id="auFull">整轨</button><button class="chip" id="auZoomOut" aria-label="缩小区间视图">'+icon('minus')+'</button><button class="chip" id="auZoomIn" aria-label="放大区间视图">'+icon('plus')+'</button>'+
    '<select id="auGrid" aria-label="吸附网格"><option value="0">自由拖动</option><option value="1">吸附 · 1 拍</option><option value="2">吸附 · 半拍</option><option value="4">吸附 · ¼ 拍</option></select></div></div>'+
    '<div class="auGraph"><div id="auScale"></div><div id="auRuler" title="点击时间尺选择试听起点"></div>'+
    '<div id="auPlot" tabindex="0" role="group" aria-label="在波形上添加或拖动关键点，方向键微调"><canvas id="auBase"></canvas><canvas id="auLine"></canvas><div id="auMarkers"></div><i id="auCursor"></i></div>'+
    '<input id="auScroll" aria-label="横向移动视图" type="range" min="0" step=".001"></div>'+
    '<div class="auEditRow"><strong id="auPointName"></strong><div class="auGroup"><label>时间 <input type="number" id="auPointAt" aria-label="关键点时间秒" step=".01"> 秒</label>'+
    '<label>值 <input type="number" id="auPointValue" aria-label="关键点数值"><span id="auUnit"></span></label></div>'+
    '<div class="auGroup"><select id="auCurve" aria-label="到下一点的曲线"><option value="linear">直线</option><option value="in">缓入</option><option value="out">缓出</option><option value="smooth">平滑</option></select>'+
    '<button class="chip" id="auLock"></button><button class="chip" id="auDelete" aria-label="删除关键点">'+icon('trash')+'</button></div></div>'+
    '<div class="auTools"><div id="auTemplates"></div><div class="auGroup"><button class="chip" id="auNext">'+icon('copy')+'复制到下一段</button><button id="auClear" class="chip">清除本段</button></div></div>'+
    '<div class="auTip"><span id="auHint"></span><span>点击加点 · 拖动调整 · 右键删除 · 点击时间尺定位</span></div>'+
    '<div id="auNotice" role="status"></div><div class="auFoot"><div class="auGroup"><button class="chip" id="auPlay" title="从指针起循环试听，最长 12 秒">'+icon('play')+'循环试听</button><output id="auPosition"></output>'+
    '<select id="auListenMode" aria-label="试听范围"><option value="solo">独听本轨</option><option value="mix">工程混音</option></select>'+
    '<button class="chip" id="auBypass" aria-pressed="false" title="试听时临时关闭本轨的所有曲线">旁通曲线</button></div>'+
    '<div class="auGroup"><button class="secondary" id="auCancel">取消</button><button class="primary" id="auApply">应用曲线</button></div></div></section>',true);
  for(const b of all('[data-au-lane]'))b.onclick=()=>{s.key=b.dataset.auLane;s.index=-1;auNotice();auPaint(s,true)};
  $('auTemplates').onclick=e=>{const b=e.target.closest('[data-au-preset]');if(b)auTemplate(s,+b.dataset.auPreset)};
  $('auGrid').onchange=e=>{s.grid=+e.target.value;auPaint(s,true)};
  $('auUndo').onclick=()=>auUndo(s);$('auRedo').onclick=()=>auUndo(s,true);
  $('auFrom').onchange=$('auTo').onchange=()=>{
    const a=$('auFrom').valueAsNumber,b=$('auTo').valueAsNumber;
    if(!Number.isFinite(a+b)||a<0||b>state.duration+.00051||b-a<Math.min(.08,state.duration)-.00001){auNotice('请在工程时长内填写有效区间，至少 0.08 秒。');auPaint(s,true);return}
    auView(s,a,b);
  };
  $('auFull').onclick=()=>auView(s,0,state.duration);
  for(const [id,factor] of [['auZoomOut',2],['auZoomIn',.5]])$(id).onclick=()=>{
    const mid=auSelected(s)?.at??(s.a+s.b)/2,span=clamp((s.b-s.a)*factor,.08,state.duration);
    auView(s,mid-span/2,mid+span/2);
  };
  $('auScroll').oninput=e=>auView(s,+e.target.value,+e.target.value+s.b-s.a);
  $('auPointAt').onchange=$('auPointValue').onchange=()=>{
    const a=$('auPointAt').valueAsNumber,v=$('auPointValue').valueAsNumber;
    if(Number.isFinite(a+v))auEdit(s,()=>auSetPoint(s,a,v));else auPaint(s);
  };
  $('auCurve').onchange=e=>auEdit(s,()=>auSelected(s).shape=e.target.value);
  $('auLock').onclick=()=>auEdit(s,()=>auSelected(s).locked=!auSelected(s).locked);
  $('auDelete').onclick=()=>auRemove(s);
  $('auNext').onclick=()=>auCopyNext(s);
  $('auClear').onclick=()=>auEdit(s,()=>auReplace(s,s.a,s.b,[]));
  $('auPlay').onclick=()=>auListen(s);
  $('auListenMode').onchange=()=>{if(s.player||s.waiting){auStop(s);auListen(s)}};
  $('auBypass').onclick=()=>{
    s.bypass=!s.bypass;$('auBypass').setAttribute('aria-pressed',s.bypass);
    if(s.player||s.waiting){auStop(s);auListen(s)}
  };
  $('auApply').onclick=()=>auDone(s,true);$('auCancel').onclick=()=>auDone(s,false);
  auBindCanvas(s);auPaint(s,true);
  s.observer=new ResizeObserver(()=>auPaint(s,true));s.observer.observe($('auPlot'));
}
