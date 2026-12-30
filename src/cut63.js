// All plans are built against immutable source clips. Commit one history item
// only after every lane, source window and destination has been checked.
function editing63(){return !!(room.active&&$('recordRoom').dataset.view==='edit')}
function allowed63(){return editing63()&&!state.recording&&!state.busy&&!room.editDrag&&!$('panel').open}
function picks63(){
  const focus=getClipSelection(),refs=room.selectedClip?.multi63;
  if(!refs)return focus?.c?[focus]:[];
  const out=[];
  for(const t of state.tracks){
    const ids=refs.get(t.id);if(!ids)continue;
    for(const c of trackPieces(t))if(ids.has(c.id))out.push({t,c});
  }
  return out;
}
function mark63(list,primary=list[0]){
  if(!list.length){selectPiece(null,null);return}
  const refs=new Map();
  for(const {t,c} of list){
    if(!refs.has(t.id))refs.set(t.id,new Set());
    refs.get(t.id).add(c.id);
  }
  selectPiece(primary.t,primary.c,list.length>1?refs:null);
}
function togglePick63(t,c){
  if(editLocked(t))return toast('已锁轨道不参与多选。');
  const items=picks63().filter(p=>!editLocked(p.t)),i=items.findIndex(p=>p.t===t&&p.c.id===c.id);
  if(i>=0){items.splice(i,1);mark63(items)}else mark63([{t,c},...items],{t,c});
}
function touched63(list){
  const lanes=new Map();
  for(const {t,c} of list){
    if(!lanes.has(t))lanes.set(t,new Set());
    lanes.get(t).add(c.id);
  }
  return lanes;
}
function guardLane63(t){
  if(!t||!state.tracks.includes(t))throw Error('目标轨超出范围，请先新建轨道。');
  if(editLocked(t))throw Error('「'+t.name+'」已锁定，本次操作没有改动任何轨道。');
}
function possible63(map){
  if(!map.size)throw Error('当前位置没有可编辑片段。');
  for(const [t,parts] of map){
    guardLane63(t);
    if(parts.length>10000)throw Error('片段数量超出单轨上限。');
    const ids=new Set();
    for(const p of parts){
      const b=pieceSource(t,p);
      if(![p.id,p.at,p.from,p.frames].every(Number.isSafeInteger)||ids.has(p.id)||p.id<1||p.id>2147483647||
        !b||b.sampleRate!==t.buffer.sampleRate||p.frames<1||p.from<0||p.from+p.frames>b.length)throw Error('片段超出可用音源范围。');
      ids.add(p.id);
    }
  }
}
function apply63(label,map,selection=[],opts={}){
  possible63(map);
  const before=state.playing;
  if(before)pause();
  historyAction(label,()=>{
    for(const [t,parts] of map){
      if(!trackFrames(t)&&parts.some(p=>p.pitchEdits?.length)&&voiceEligible(t)&&!t.autoTone?.enabled)
        t.autoTone={...autoToneDefaults(),...t.autoTone,enabled:true,localOnly:true};
      if(opts.whole?.has(t))setTrackPosition(t,t.offset+opts.whole.get(t));
      else replacePieces(t,parts);
      if(!parts.length){t.solo=false;room.last=room.last.filter(v=>v!==t)}
      else if(room.captureTrack===t.id)room.captureTrack=null;
      if(t===state.tracks[0])lastPixel=-1;
      if(state.takes.some(x=>x.track===t))state.unsavedTakes=true;
    }
    if(!room.last.length)room.reviewing=false;
    if(room.last.some(t=>map.has(t)))state.lastRegion=lastBounds().map(roundTime);
    else if(!room.last.length)state.lastRegion=null;
    room.trackDirty=room.liveDirty=true;
    if(opts.clearRange)useRange(null,false);
    if(opts.seek!=null)roomSeek(opts.seek,false);
    const live=[];
    const byId=new Map();
    for(const {t,c} of selection){
      if(!byId.has(t))byId.set(t,new Map(trackPieces(t).map(p=>[p.id,p])));
      const found=byId.get(t).get(c.id);
      if(found)live.push({t,c:found});
    }
    if(live.length)mark63(live);else selectPiece(map.keys().next().value,null);
    for(const row of room.rows)if(map.has(row.track))drawClip(row);
    setLaneMix();syncClip();updateGains();roomTransport();paintClipTools();
  });
  if(before&&!opts.stop)play();
}
function do63(fn){
  try{return fn()}catch(e){toast(e.message||'本次剪辑未能完成。');return false}
}
function clipboard63(list){
  const base=list.reduce((n,p)=>Math.min(n,state.tracks.indexOf(p.t)),Infinity);
  const start=list.reduce((n,{t,c})=>Math.min(n,pieceStart(t,c)),Infinity);
  const rows=list.map(({t,c})=>({track:t.id,row:state.tracks.indexOf(t)-base,source:pieceSource(t,c),
    c:{...c},at:pieceStart(t,c),name:t.name}));
  return {...rows[0],rows63:rows,origin63:start};
}
function paste63(copy,target,at,original=false){
  const map=new Map(),selected=[],next=new Map();
  const base=state.tracks.indexOf(target);
  for(const row of copy.rows63){
    const t=original?state.tracks.find(t=>t.id===row.track):state.tracks[base+row.row];
    guardLane63(t);
    if(!map.has(t)){const list=trackPieces(t).slice();map.set(t,list);next.set(t,nextPieceNumber(list))}
    const start=at+(row.at-copy.origin63),end=start+row.c.frames/row.source.sampleRate;
    if(start<-.00001||end>state.duration+.00001)throw Error('粘贴会超出工程边界，请调整播放头。');
    const c=regionAtDestination({buffer:row.source},row.c,t,start,next.get(t));
    next.set(t,c.id+1);map.get(t).push(c);selected.push({t,c});
  }
  apply63('粘贴多轨片段',map,selected);
}
function shiftPlan63(list,delta,copy=false,vertical=0,strict=false){
  if(!list.length)throw Error('先选择片段。');
  const lanes=touched63(list),map=new Map(),selected=[],next=new Map(),whole=new Map();
  let min=-Infinity,max=Infinity;
  for(const {t,c} of list){
    guardLane63(t);
    min=Math.max(min,Math.min(0,-pieceStart(t,c)));
    max=Math.min(max,Math.max(0,state.duration-pieceEnd(t,c)));
  }
  if(strict&&(delta<min-.00001||delta>max+.00001))throw Error('工程边界外没有足够的空间。');
  delta=clamp(delta,min,max);
  for(const [t,ids] of lanes){
    const parts=trackPieces(t);
    if(!copy)map.set(t,parts.filter(p=>!ids.has(p.id)));
    if(!copy&&!vertical&&ids.size===parts.length)whole.set(t,Math.round(delta*t.buffer.sampleRate)/t.buffer.sampleRate);
  }
  for(const {t,c} of list){
    const to=state.tracks[state.tracks.indexOf(t)+vertical];guardLane63(to);
    if(!map.has(to))map.set(to,trackPieces(to).slice());
    if(!next.has(to))next.set(to,nextPieceNumber(trackPieces(to)));
    const id=copy||vertical?next.get(to):c.id;
    if(copy||vertical)next.set(to,id+1);
    const moved=regionAtDestination(t,c,to,pieceStart(t,c)+delta,id);
    map.get(to).push(moved);selected.push({t:to,c:moved});
  }
  return {map,selected,whole,delta};
}
function move63(list,delta,copy=false,vertical=0,strict=false){
  const p=shiftPlan63(list,delta,copy,vertical,strict);
  if(!vertical&&Math.abs(p.delta)<.5/list[0].t.buffer.sampleRate)return;
  apply63((copy?'复制':'移动')+'选中片段',p.map,p.selected,p);
}
function modify63(label,list,fn){
  const map=new Map(),next=[];
  for(const [t,ids] of touched63(list)){
    guardLane63(t);
    const result=[];
    for(const c of trackPieces(t)){
      if(!ids.has(c.id)){result.push(c);continue}
      const updated=fn({...c},t);
      if(updated){result.push(updated);next.push({t,c:updated})}
    }
    map.set(t,result);
  }
  apply63(label,map,next);
}
function nearestCut63(t,c,n){
  const b=pieceSource(t,c),sr=b.sampleRate,k=Math.round(sr*.004);
  const channels=Array.from({length:Math.min(2,b.numberOfChannels)},(_,i)=>b.getChannelData(i));
  let best=n,score=Infinity;
  for(let j=Math.max(1,n-k);j<=Math.min(c.frames-1,n+k);j++){
    const x=c.from+(c.reverse?c.frames-j:j);
    let peak=0;
    for(const pcm of channels){
      const a=pcm[x-1],v=pcm[x];
      peak=Math.max(peak,Math.abs(a)+Math.abs(v)+(a*v>0?.028:0));
    }
    const v=peak+.012*Math.abs(j-n)/k;
    if(v<score){score=v;best=j}
  }
  return best;
}
function razor63(list,time,zero=false){
  const map=new Map(),selected=[];
  for(const [t,ids] of touched63(list)){
    guardLane63(t);
    const parts=trackPieces(t),out=[];let next=nextPieceNumber(parts),changed=false;
    for(const c of parts){
      let n=Math.round((time-t.offset)*t.buffer.sampleRate)-c.at;
      if(!ids.has(c.id)||n<1||n>=c.frames){out.push(c);continue}
      if(zero&&list.length===1){n=nearestCut63(t,c,n);time=pieceStart(t,c)+n/t.buffer.sampleRate}
      const b={...regionSlice(c,n,c.frames),id:next++};
      out.push(regionSlice(c,0,n),b);selected.push({t,c:b});changed=true;
    }
    if(changed)map.set(t,out);
  }
  if(!map.size)throw Error('请在片段内部落刀。');
  apply63('刀片分割',map,selected,{seek:time});
}
// Range edits affect the chosen audio lanes only. Song tempo, lyrics,
// automation and the backing guide remain on the original project clock.
function rangeEdit63(kind,all=false){
  if(!room.range)throw Error('先在时间尺上拖选区间。');
  const [a,b]=room.range,items=picks63();
  const lanes=all?state.tracks.filter(t=>!editLocked(t)&&voiceEligible(t)):
    Array.from(new Set(items.length?items.map(p=>p.t):[getClipSelection()?.t].filter(Boolean)));
  const map=new Map(),next=[];
  for(const t of lanes){
    guardLane63(t);
    const sr=t.buffer.sampleRate,lo=Math.round((a-t.offset)*sr),hi=Math.round((b-t.offset)*sr),gap=hi-lo;
    if(gap<1)continue;
    const parts=trackPieces(t),out=[];let id=nextPieceNumber(parts),changed=false;
    for(const c of parts){
      const end=c.at+c.frames;
      if(end<=lo){out.push(c);continue}
      const put=q=>{out.push(q);if(!next.some(x=>x.t===t))next.push({t,c:q});changed=true};
      if(kind==='insert'){
        if(pieceEnd(t,c)+gap/sr>state.duration+1e-6)throw Error('「'+t.name+'」尾部空间不足，插入会使声音超出曲尾。');
        if(c.at<lo)out.push(regionSlice(c,0,lo-c.at));
        const r=c.at>=lo?{...c}:{...regionSlice(c,lo-c.at,c.frames),id:id++};
        put({...r,at:r.at+gap});continue;
      }
      if(c.at>=hi){
        if(kind==='ripple')put({...c,at:c.at-gap});else out.push(c);
        continue;
      }
      changed=true;
      if(c.at<lo)out.push(regionSlice(c,0,lo-c.at));
      if(end>hi){
        const right=regionSlice(c,hi-c.at,c.frames);
        put({...right,id:c.at<lo?id++:c.id,at:right.at-(kind==='ripple'?gap:0)});
      }
    }
    if(changed)map.set(t,out);
  }
  apply63(({insert:'插入等长空白',ripple:'波纹删除',lift:'挖空选区'})[kind],map,next,{clearRange:true,seek:a,stop:true});
  toast('已处理 '+map.size+' 条轨道 · 其他轨道与歌词时间不变');
}
function intercept63(action){
  if(!room.active)return false;
  const list=picks63(),copy=room.pieceClipboard;
  if((action==='paste'||action==='pasteHere')&&copy?.rows63){
    const t=room.selectedClip?.multi63?list[0]?.t:getClipSelection()?.t;
    do63(()=>paste63(copy,t,action==='pasteHere'?copy.origin63:current(),!t));return true;
  }
  if(action==='split'&&editing63()&&list.length===1){do63(()=>razor63(list,current(),$('zero63').getAttribute('aria-pressed')==='true'));return true}
  if(list.length<2)return false;
  const actions={
    copy:()=>{room.pieceClipboard=clipboard63(list);paintClipTools();toast('已复制 '+list.length+' 个片段，粘贴时保留轨道间距')},
    cut:()=>{const buf=clipboard63(list);modify63('剪切多个片段',list,()=>null);room.pieceClipboard=buf;paintClipTools()},
    delete:()=>modify63('删除多个片段',list,()=>null),
    split:()=>razor63(list,current()),cutRange:()=>rangeEdit63('lift'),
    reverse:()=>modify63('反向播放多个片段',list,c=>({...c,reverse:!c.reverse})),
    duplicate:()=>move63(list,Math.max(...list.map(({t,c})=>pieceEnd(t,c)))-Math.min(...list.map(({t,c})=>pieceStart(t,c))),true,0,true)
  };
  if(!actions[action])return false;
  do63(actions[action]);return true;
}
