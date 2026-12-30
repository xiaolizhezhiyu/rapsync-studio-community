// Only borrow handles from the *visible* parent clips. Never reveal audio
// trimmed off a clip, even for a reversed take. Selection times stay unchanged.
function smoothComp62(s,parts,sr){
  const width=Math.round((s.spliceMs??10)*sr/1000);
  const origins=[];
  for(const seg of s.segments){
    const t=s.candidates.find(t=>t.id===seg.trackId);
    if(!t)continue;
    const v=compSourceAt(t,seg.start,seg.end);
    if(v)origins.push({...v,trackId:t.id});
  }
  for(let i=0;i<parts.length;i++){
    const p=parts[i],x=origins[i];
    p.fadeIn=p.fadeOut=Math.min(Math.round(width/2),Math.floor(x.frames/3));
    if(Number.isFinite(x.piece.gainDb))p.gainDb=x.piece.gainDb;
    if(!i)continue;
    const a=parts[i-1],y=origins[i-1];
    if(a.at+a.frames!==p.at)continue;
    // Never dip at a scoring boundary within the very same recording.
    if(x.trackId===y.trackId&&x.piece.id===y.piece.id&&x.pre===y.pre+y.frames){
      a.fadeOut=p.fadeIn=0;continue;
    }
    const limit=Math.min(width,Math.floor(x.frames/3),Math.floor(y.frames/3));
    let left=Math.min(x.pre,p.at,Math.ceil(limit/2));
    const right=Math.min(y.post,limit-left);
    left=Math.min(x.pre,p.at,limit-right);
    if(!left&&!right)continue;
    if(a.reverse)a.from-=right;
    if(!p.reverse)p.from-=left;
    a.frames+=right;p.at-=left;p.frames+=left;
    a.fadeOut=p.fadeIn=left+right;
  }
}
function compState62(s){
  return {segments:s.segments.map(q=>({...q})),spliceMs:s.spliceMs,listen62:s.listen62};
}
function rememberComp62(s){
  (s.undo62??=[]).push(compState62(s));if(s.undo62.length>40)s.undo62.shift();s.redo62=[];
}
function rewindComp62(s,redo){
  const a=redo?s.redo62:s.undo62,b=redo?'undo62':'redo62';
  if(!a?.length||s.scoring)return;
  stopComp39();(s[b]??=[]).push(compState62(s));Object.assign(s,a.pop());drawComp39(s);
}
function paintSlice62(s,t,l,r,point=false){
  if(s.scoring)return false;
  let changed=false;const next=[],rate=t.buffer.sampleRate;
  const min=.012;
  for(const q of s.segments){
    if(!q.available.includes(t)||q.trackId===t.id||(point?l<q.start||l>=q.end:r<=q.start||l>=q.end)){next.push(q);continue}
    let a=point?q.start:Math.max(q.start,Math.round(l*rate)/rate);
    let b=point?q.end:Math.min(q.end,Math.round(r*rate)/rate);
    if(a-q.start<min)a=q.start;if(q.end-b<min)b=q.end;
    if(b<=a||(!point&&b-a<.003)){next.push(q);continue}
    if(a>q.start)next.push({...q,end:a});
    next.push({...q,start:a,end:b,trackId:t.id});
    if(b<q.end)next.push({...q,start:b});
    changed=true;
  }
  if(!changed)return false;
  if(next.length>2000){$('compError').textContent='分段过多，请先撤回部分切分。';return false}
  rememberComp62(s);stopComp39();s.segments=next;s.listen62=l;
  $('compError').textContent='';drawComp39(s);return true;
}
const colors62=['#bafa70','#75c3ff','#c4a6ff','#ffb86c','#60e2cf','#ff90ba'];
function compView62(s){
  const min=s.segments[0]?.start??0,max=s.segments.at(-1)?.end??state.duration;
  const length=Math.max(.001,max-min),span=clamp(s.draw62?.span||length,Math.min(.25,length),length);
  const start=clamp(s.draw62?.start??min,min,max-span);
  return s.draw62={min,max,start,span};
}
function compWave62(canvas,t,v,color){
  const w=Math.max(240,Math.min(2200,Math.round(canvas.getBoundingClientRect().width*Math.min(2,window.devicePixelRatio||1))));
  canvas.width=w;canvas.height=100;
  const ctx=canvas.getContext('2d'),sr=t.buffer.sampleRate,per=v.span*sr/w;
  ctx.fillStyle='#ffffff15';ctx.fillRect(0,49,w,2);
  for(const c of trackPieces(t)){
    const left=(pieceStart(t,c)-v.start)*w/v.span,right=left+c.frames/per;
    if(right<=0||left>w)continue;
    ctx.fillStyle=color+'12';ctx.fillRect(left,0,right-left,100);ctx.fillStyle=color;
    const pcm=pieceSource(t,c).getChannelData(0),step=Math.max(1,Math.floor(per/96));
    for(let x=Math.max(0,Math.floor(left));x<Math.min(w,right);x++){
      let peak=0,first=Math.max(0,Math.floor((x-left)*per)),last=Math.min(c.frames,Math.ceil((x+1-left)*per));
      for(let f=first;f<last;f+=step)peak=Math.max(peak,Math.abs(pcm[c.from+(c.reverse?c.frames-1-f:f)]||0));
      const h=peak<.00005?1:Math.min(47,2+Math.sqrt(peak)*50);
      ctx.fillRect(x,50-h,1,h*2);
    }
  }
}
function drawComp62(s){
  const host=$('compLanes62');if(!host||!s.candidates.length)return;
  const v=compView62(s),left=sec=>(sec-v.start)*100/v.span;
  const end=v.start+v.span,whole=v.span>=v.max-v.min-.00001;
  const disabled=b=>b?' disabled':'';
  const pos=(q,style='')=>'left:'+clamp(left(q.start),0,100)+'%;width:'+(clamp(left(q.end),0,100)-clamp(left(q.start),0,100))+'%;'+style;
  const visible=s.segments.filter(q=>q.start<end&&q.end>v.start);
  const color=id=>colors62[s.candidates.findIndex(t=>t.id===id)%colors62.length]||colors62[0];
  const oldTop=$('compScroll62')?.scrollTop||0;
  host.innerHTML='<div class="c62-top"><strong>分层选句</strong><div class="c62-buttons">'+
    '<button class="chip" id="compUndo62"'+disabled(!s.undo62?.length)+'>撤回</button><button class="chip" id="compRedo62"'+disabled(!s.redo62?.length)+'>重做</button>'+
    '<button class="chip" id="compZoom62"'+disabled(v.span<=.25)+'>放大</button><button class="chip" id="compAll62"'+disabled(whole)+'>全段</button>'+
    '<label>交叉淡化 <select aria-label="选句交叉淡化" id="compFade62">'+[0,5,10,20,40].map(n=>'<option value="'+n+'"'+(n===s.spliceMs?' selected':'')+'>'+n+' ms</option>').join('')+'</select></label></div></div>'+
    '<div class="c62-row c62-ruler"><b>合成轨</b><div><span>'+timeText(v.start)+'</span><span>'+timeText(end)+'</span></div></div>'+
    '<div class="c62-row c62-sum"><b>'+s.segments.length+' 段</b><div>'+visible.map(q=>'<i style="'+pos(q,'background:'+color(q.trackId))+'" title="'+esc(s.candidates.find(t=>t.id===q.trackId)?.name||'')+'"></i>').join('')+'</div></div>'+
    '<div id="compScroll62">'+s.candidates.map((t,i)=>{
      const c=color(t.id);
      return '<div class="c62-row" style="--take:'+c+'"><b title="'+esc(t.name)+'">'+esc(t.name)+'</b><div class="c62-wave" data-layer62="'+i+'" role="group" aria-label="'+esc(t.name)+' 分层波形">'+
        visible.filter(q=>q.trackId===t.id).map(q=>'<i style="'+pos(q)+'"></i>').join('')+
        '<canvas></canvas><em hidden></em></div></div>';
    }).join('')+'</div><input type="range" id="compScrollTime62" aria-label="移动分层时间窗口" min="0" max="1000" value="'+Math.round(1000*(v.start-v.min)/Math.max(.00001,v.max-v.min-v.span))+'"'+(whole?' hidden':'')+'>'+
    '<small id="compTip62">点波形切换整段，拖过一小段只替换选区。上方色条显示最终拼接。'+(s.listen62!=null?' 试听从 '+timeText(Math.max(v.min,s.listen62-.35))+' 开始。':'')+'</small>';
  $('compScroll62').scrollTop=oldTop;
  $('compUndo62').onclick=()=>rewindComp62(s,false);$('compRedo62').onclick=()=>rewindComp62(s,true);
  $('compFade62').onchange=e=>{
    stopComp39();rememberComp62(s);s.spliceMs=+e.target.value;drawComp62(s);
  };
  $('compZoom62').onclick=()=>{
    const focus=s.listen62??state.time,center=focus>=v.start&&focus<end?focus:v.start+v.span/2;
    v.span=Math.max(.25,v.span/2);v.start=center-v.span/2;drawComp62(s);
  };
  $('compAll62').onclick=()=>{s.draw62=null;drawComp62(s)};
  $('compScrollTime62').onchange=e=>{v.start=v.min+(v.max-v.min-v.span)*+e.target.value/1000;drawComp62(s)};
  for(const lane of host.querySelectorAll('[data-layer62]')){
    const t=s.candidates[+lane.dataset.layer62],c=color(t.id),mask=lane.querySelector('em');
    compWave62(lane.querySelector('canvas'),t,v,c);
    let drag=null;
    const time=e=>{
      const rect=lane.getBoundingClientRect();
      return v.start+clamp((e.clientX-rect.left)/Math.max(1,rect.width),0,1)*v.span;
    };
    lane.onpointerdown=e=>{
      if(s.scoring||e.button!==0||drag)return;
      e.preventDefault();lane.setPointerCapture(e.pointerId);
      drag={at:time(e),id:e.pointerId,x:e.clientX};mask.hidden=false;lane.onpointermove(e);
    };
    lane.onpointermove=e=>{
      if(!drag||e.pointerId!==drag.id)return;
      const at=time(e),start=Math.min(at,drag.at),end=Math.max(at,drag.at);
      mask.style.cssText=pos({start,end});
      $('compTip62').textContent=t.name+'　'+timeText(start)+' → '+timeText(end)+'　'+(end-start).toFixed(2)+' 秒';
    };
    lane.onpointercancel=lane.onlostpointercapture=e=>{
      if(drag&&e.pointerId===drag.id){drag=null;mask.hidden=true;$('compTip62').textContent='已取消选区。'}
    };
    lane.onpointerup=e=>{
      if(!drag||e.pointerId!==drag.id)return;
      const at=time(e),start=Math.min(at,drag.at),end=Math.max(at,drag.at),point=Math.abs(e.clientX-drag.x)<4;
      drag=null;mask.hidden=true;
      if(!paintSlice62(s,t,start,end,point))$('compTip62').textContent='选区没有可替换的片段，或已在使用这一遍。';
    };
  }
}
