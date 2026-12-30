// Only the visible window is drawn, even when zoomed into a long session.
// A weak cache keeps signed waveform envelopes independent of mix gain.
const waveEnvelopes=new WeakMap();
const peakBlock=128;
function envelope(buffer){
  if(waveEnvelopes.has(buffer))return waveEnvelopes.get(buffer);
  const n=Math.ceil(buffer.length/peakBlock),hi=new Float32Array(n),lo=new Float32Array(n);
  let peak=0;
  for(let c=0;c<Math.min(2,buffer.numberOfChannels);c++){
    const a=buffer.getChannelData(c);
    for(let k=0;k<n;k++){
      let top=hi[k],bottom=lo[k],end=Math.min(a.length,(k+1)*peakBlock);
      for(let i=k*peakBlock;i<end;i++){
        const s=a[i];if(s>top)top=s;if(s<bottom)bottom=s;
      }
      hi[k]=top;lo[k]=bottom;peak=Math.max(peak,top,-bottom);
    }
  }
  const data={hi,lo,scale:1/Math.max(.001,peak),rate:buffer.sampleRate/peakBlock};
  waveEnvelopes.set(buffer,data);return data;
}
// At song zoom a single physical pixel may cover thousands of envelope
// bins. Build the coarser levels only when needed. Store exact min/max and
// double-precision sums so moving the window never changes peak weighting.
function waveSummary67(env){
  if(env.coarse)return env.coarse;
  let prev=env,span=1;
  const levels=[];
  while(prev.hi.length>=16){
    const n=Math.floor(prev.hi.length/16);
    const hi=new Float32Array(n),lo=new Float32Array(n);
    const up=new Float64Array(n),down=new Float64Array(n);
    for(let k=0;k<n;k++){
      let high=0,low=0,a=0,b=0;
      for(let j=k*16;j<(k+1)*16;j++){
        high=Math.max(high,prev.hi[j]);low=Math.min(low,prev.lo[j]);
        a+=prev.up?prev.up[j]:prev.hi[j];b+=prev.down?prev.down[j]:prev.lo[j];
      }
      hi[k]=high;lo[k]=low;up[k]=a;down[k]=b;
    }
    span*=16;prev={hi,lo,up,down,span};levels.push(prev);
  }
  return env.coarse=levels;
}
function waveRange67(env,start,end,levels,out){
  let top=0,bottom=0,sumHi=0,sumLo=0;
  // Collapse complete groups only. Each edge keeps its exact source bins.
  for(let level=-1;start<end;level++){
    const group=level<0?env:levels[level],up=group.up||group.hi,down=group.down||group.lo;
    const last=level+1===levels.length||end-start<16;
    while(start<end&&(last||start%16!==0||end%16!==0)){
      const j=last||start%16!==0?start++:--end;
      top=Math.max(top,group.hi[j]);bottom=Math.min(bottom,group.lo[j]);sumHi+=up[j];sumLo+=down[j];
    }
    if(last)break;
    start/=16;end/=16;
  }
  out.top=top;out.bottom=bottom;out.up=sumHi;out.down=sumLo;
}
function canvasContext(canvas,size,clear=true){
  const w=size?.w??canvas.clientWidth,h=size?.h??canvas.clientHeight,r=Math.min(2,devicePixelRatio||1);
  if(!w||!h)return null;
  const width=Math.round(w*r),height=Math.round(h*r);
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
  const c=canvas.getContext('2d');c.setTransform(r,0,0,r,0,0);
  if(clear)c.clearRect(0,0,w,h);
  return {c,w,h,r};
}
function viewLength(){return state.duration/room.zoom}
function ratioAt(t){return (t-room.left)/viewLength()}
// During follow, the drawing surface extends one viewport beyond the screen.
// Pointer hit testing and project times always use the actual visible window.
function surfaceLeft(){return room.surface?.left??room.left}
function surfaceLength(){return room.surface?.span??viewLength()}
function surfaceRatio(t){return (t-surfaceLeft())/surfaceLength()}
function viewTime(x){
  const rect=$('rulerArea').getBoundingClientRect();
  return room.left+clamp((x-rect.left)/rect.width,0,1)*viewLength();
}
function clipColor(t){
  if(t.master)return '#aebad0';
  if(t.role==='伴奏')return '#71c7f4';
  if(t.role==='主唱'&&t.guide)return '#b29bfa';
  return color(t.role);
}
function timeText(s){return stamp(s).slice(1,-1)}
// A second layout, selection update, or snap to the same sample need not
// repaint the canvas. Snapshot scalar values: live trim gestures mutate pieces.
function waveUnchanged(row,t,parts,size){
  const old=row.waveView,span=surfaceLength(),left=surfaceLeft(),color=clipColor(t);
  if(!size||t.automation){row.waveView=null;return false}
  if(old&&old.left===left&&old.span===span&&old.offset===t.offset&&old.color===color&&
    old.w===size.w&&old.h===size.h&&old.dpr===devicePixelRatio&&old.source===t.buffer&&
    old.parts.length===parts.length&&old.parts.every((p,i)=>{
      const c=parts[i];
      return p.at===c.at&&p.from===c.from&&p.frames===c.frames&&p.source===c.source&&
        p.gainDb===c.gainDb&&p.color===c.color&&p.reverse===c.reverse&&p.fadeIn===c.fadeIn&&
        p.fadeOut===c.fadeOut&&p.fadeInSkip===c.fadeInSkip&&p.fadeOutSkip===c.fadeOutSkip&&
        p.fadeInCurve===c.fadeInCurve&&p.fadeOutCurve===c.fadeOutCurve;
    }))return true;
  // Reuse the snapshots during pans instead of cloning every off-screen clip.
  const snapshot=old?.parts||[];
  snapshot.length=parts.length;
  for(let i=0;i<parts.length;i++){
    const c=parts[i],p=snapshot[i]??={};
    p.at=c.at;p.from=c.from;p.frames=c.frames;p.source=c.source;p.gainDb=c.gainDb;
    p.color=c.color;p.reverse=c.reverse;p.fadeIn=c.fadeIn;p.fadeOut=c.fadeOut;
    p.fadeInSkip=c.fadeInSkip;p.fadeOutSkip=c.fadeOutSkip;
    p.fadeInCurve=c.fadeInCurve;p.fadeOutCurve=c.fadeOutCurve;
  }
  row.waveView={left,span,color,w:size.w,h:size.h,dpr:devicePixelRatio,offset:t.offset,source:t.buffer,parts:snapshot};
  return false;
}
function drawClip(row,visible=true,boxes=true){
  const t=row.track,size=room.geometry?.lane;
  if(!t)return;
  const pieces=trackPieces(t);
  // Keep keyboard and drag targets for all lanes. Only rasterize waveforms
  // in the scroll window plus a spare lane at either edge.
  if(boxes)drawPieceBoxes(row,size?.w,pieces,visible||row.el.contains(document.activeElement));
  row.wavePending=true;
  if(!visible)return;
  if(waveUnchanged(row,t,pieces,size)){row.wavePending=false;return}
  const p=canvasContext(row.canvas,size);if(!p){row.waveView=null;return}
  row.wavePending=false;
  const {c,w,h,r}=p,d=surfaceLength();
  for(const piece of pieces){
  const begin=pieceStart(t,piece);
  const a=Math.max(0,surfaceRatio(begin)*w),b=Math.min(w,surfaceRatio(pieceEnd(t,piece))*w);
  if(b<=a)continue;
  const source=pieceSource(t,piece),fill=piece.color||clipColor(t),mid=h/2;
  c.save();c.beginPath();c.roundRect(a,3,Math.max(1.2,b-a),h-6,4);c.clip();
  c.fillStyle=fill+'20';c.fillRect(a,3,b-a,h-6);
  c.fillStyle=fill+'6b';c.fillRect(a,3,b-a,1);
  c.fillStyle=fill+'36';c.fillRect(a,mid,b-a,.7);
  const env=envelope(source),scale=(mid-6)*env.scale;
  const level=regionLevel(piece),fades=piece.fadeIn||piece.fadeOut;
  const step=1/r,samples=d*env.rate/w*step;
  let local=(surfaceLeft()-begin+a/w*d)*env.rate;
  const raw=samples<1?Array.from({length:Math.min(2,source.numberOfChannels)},(_,i)=>source.getChannelData(i)):null;
  const coarse=samples>=80?waveSummary67(env):null,range=coarse?{}:null;
  c.fillStyle=fill;
  for(let x=a;x<b;x+=step,local+=samples){
    const at=Math.max(0,piece.from/peakBlock+(piece.reverse?piece.frames/peakBlock-local-samples:local));
    const gain=fades?regionGain(piece,clamp(Math.round(local*peakBlock),0,piece.frames-1),level):level;
    let top=0,bottom=0;
    if(raw){
      const first=Math.max(piece.from,Math.floor(at*peakBlock)),end=Math.min(piece.from+piece.frames,Math.ceil((at+samples)*peakBlock));
      for(const channel of raw)for(let j=first;j<end;j++){
        const z=channel[j];if(z>top)top=z;if(z<bottom)bottom=z;
      }
    }else{
      const first=Math.max(0,Math.floor(at)),end=Math.min(env.hi.length,Math.max(first+1,Math.floor(at+samples)));
      let sumHi=0,sumLo=0;
      if(coarse){
        waveRange67(env,first,end,coarse,range);
        top=range.top;bottom=range.bottom;sumHi=range.up;sumLo=range.down;
      }else for(let j=first;j<end;j++){
        const u=env.hi[j],l=env.lo[j];sumHi+=u;sumLo+=l;
        if(u>top)top=u;if(l<bottom)bottom=l;
      }
      const weight=samples>4?.52:.14;
      top=top*(1-weight)+sumHi*weight/Math.max(1,end-first);
      bottom=bottom*(1-weight)+sumLo*weight/Math.max(1,end-first);
    }
    if(top-bottom>0&&gain>0)c.fillRect(x,mid-top*scale*1.12*gain,step+.06,Math.max(.5,(top-bottom)*scale*1.12*gain));
  }
  c.restore();
  c.strokeStyle=fill+'50';c.lineWidth=.8;c.beginPath();c.roundRect(a+.4,3.4,Math.max(.4,b-a-.8),h-6.8,3.6);c.stroke();
  }
  if(t.automation)auTimeline(c,t,w,h);
}
// The incoming block may trail the on-screen cursor by the calibrated latency.
// Remember the earliest changed bin, including partial and out-of-order blocks.
const livePeakChanges=new WeakMap();
function appendLivePeaks(t,data){
  for(let ch=0;ch<t.roles.length;ch++){
    const array=ch?data.b:data.a;if(!array)continue;
    const peaks=t.peaks[ch],offset=data.frame-t.startFrame-(t.captureShift||0);
    let i=Math.max(0,-offset);if(i>=array.length)continue;
    const first=Math.floor((i+offset)/peakBlock);
    livePeakChanges.set(peaks,Math.min(first,livePeakChanges.get(peaks)??Infinity));
    while(i<array.length){
      const index=Math.floor((i+offset)/peakBlock),end=Math.min(array.length,(index+1)*peakBlock-offset);
      let v=peaks[index]||0;
      for(;i<end;i++)v=Math.max(v,Math.abs(array[i]));
      peaks[index]=v;
    }
  }
  room.liveDirty=true;
}
function drawLive(row){
  const p=canvasContext(row.canvas,room.geometry?.lane,false);if(!p)return;
  const {c,w,h,r}=p,t=state.recording;
  const start=t?t.start+(t.placement||0):room.range?.[0]??state.time,end=t?.end??recordEnd(start);
  const x=clamp(surfaceRatio(start),0,1)*w,limit=clamp(surfaceRatio(end),0,1)*w;
  const right=clamp(surfaceRatio(state.time),0,1)*w,span=surfaceLength(),left=surfaceLeft(),bins=ac.sampleRate/peakBlock;
  const step=span*bins/w,origin=(left-start+x*span/w)*bins;
  const peaks=t?.started?t.peaks[row.ch]:null,prev=row.livePaint;
  let column=0,partial=false;
  if(peaks){
    const dirty=livePeakChanges.get(peaks)??Infinity;
    livePeakChanges.delete(peaks);
    if(prev&&prev.peaks===peaks&&prev.left===left&&prev.span===span&&prev.start===start&&prev.end===end&&
       prev.w===w&&prev.h===h&&prev.r===r&&prev.right<=right&&right>x){
      const changed=Math.min(prev.right-x,(dirty-origin)/step);
      column=Math.max(0,Math.floor(changed)-3);
      if(column>0){
        // Clip at a physical pixel boundary and include a guard column so a
        // fractional start or a late mic block never leaves an overdraw seam.
        const cut=Math.floor((x+column+1)*r)/r;
        c.save();c.beginPath();c.rect(cut,0,Math.ceil(right+2)-cut,h);c.clip();partial=true;
      }
    }
    row.livePaint={peaks,left,span,start,end,w,h,r,right};
  }else row.livePaint=null;
  c.clearRect(0,0,w,h);
  if(limit>x){
    c.fillStyle='#ff63670b';c.fillRect(x,3,limit-x,h-6);
    c.strokeStyle='#fc656966';c.setLineDash([4,4]);c.lineWidth=1;
    c.beginPath();c.roundRect(x+.5,3.5,Math.max(.1,limit-x-1),h-7,4);c.stroke();c.setLineDash([]);
  }
  if(!t?.started){
    if(row.hint.hidden)row.hint.hidden=false;
    const label=t?.counting?'准备进入':room.range?timeText(start)+' – '+timeText(end):'从 '+timeText(start)+' 录入'+($('endSection').checked?' · 至 '+timeText(end):'');
    if(row.hint.textContent!==label)row.hint.textContent=label;
    return;
  }
  if(!row.hint.hidden)row.hint.hidden=true;
  if(right<=x)return;
  c.fillStyle='#ff626641';c.fillRect(x,3,right-x,h-6);
  c.fillStyle='#ff8385';
  for(let j=column;j<right-x;j++){
    const at=origin+j*step;
    let v=0;
    for(let k=Math.max(0,Math.floor(at));k<Math.min(peaks.length,Math.ceil(at+step));k++)v=Math.max(v,peaks[k]||0);
    const dy=Math.max(.4,Math.min(1,v*1.55)*(h*.5-5));
    c.fillRect(x+j,h/2-dy,1,2*dy);
  }
  if(partial)c.restore();
}
function setLaneMix(){
  const solo=activeSolo();
  for(const row of room.rows){
    const t=row.track;if(!t)continue;
    row.el.classList.toggle('rs-silent',!audibleWithSolo(t,solo));
    for(const f of ['mute','solo'])row.el.querySelector('[data-rs="'+f+'"]').setAttribute('aria-pressed',!!t[f]);
    const range=row.el.querySelector('input');
    range.value=Math.round(t.volume*100);rangeFill(range);
    row.el.querySelector('output').textContent=volumeDb(t.volume);
  }
  const guide=$('roomGuide'),has=state.tracks.some(t=>t.guide);
  guide.hidden=!has;
  const active=state.tracks.some(t=>t.guide&&!t.mute);
  const label=active?'静音提示轨':'开启和声导音';
  guide.querySelector('span').textContent=label;guide.title=label;guide.setAttribute('aria-label',label);
  if(typeof workspace68!=='undefined')workspace68.mix();
}
const volumeDb=v=>v>0?(v>1?'+':'')+(20*Math.log10(v)).toFixed(1):'−∞';
function renderLanes(resetScroll=false){
  if(!room.active)return;
  const host=$('roomLanes'),top=resetScroll?0:host.scrollTop;
  const arms=armedRoles(),rows=room.reviewing?[]:arms.map((role,ch)=>({role,ch}));
  for(const [index,track] of state.tracks.entries())rows.push({track,index});
  room.rows=rows;
  $('recordRoom').dataset.review=String(!!room.reviewing);
  $('laneHeading').textContent=room.reviewing?'本次录入 '+room.last.length+' 轨':'轨道控制';
  $('trackCount').textContent=state.tracks.length;
  $('roomInfo').textContent=(ac.sampleRate/1000)+' kHz';
  host.innerHTML=rows.map(row=>{
    const t=row.track;
    if(!t)return '<div class="rs-lane rs-armed" style="--t:#ff7378"><div class="rs-trackhead"><div class="rs-tracktitle"><b class="rs-arm-dot"></b><strong>'+esc(row.role)+'</strong>'+armSwitches(row.ch)+'<span class="rs-recflag">REC</span></div><div class="rs-inputname">'+icon('mic')+'<span>'+(arms.length>1?'输入 '+(row.ch+1):$('micRoute').selectedOptions[0].text)+' · <b class="rs-arm-state">待录</b></span>'+harmonyLane(row.role,row.ch)+'</div></div><div class="rs-strip"><canvas></canvas><span class="rs-wait"></span></div></div>';
    const singer=voiceEligible(t)&&safeSinger(t.singer);
    const title=esc((singer?singer+' · ':'')+t.name);
    return '<div class="rs-lane" style="--t:'+clipColor(t)+'" data-track="'+t.id+'"><div class="rs-trackhead"><div class="rs-tracktitle"><span class="rs-num">'+pad(row.index+1)+'</span><button class="rs-trackname" title="'+title+' · 编辑轨道" aria-label="编辑 '+title+'">'+title+'</button>'+((t===state.tracks[0]||t.master||t.role==='伴奏'||t.locked)?'<button class="rs-lock" aria-label="锁定或解锁音轨" aria-pressed="'+editLocked(t)+'" title="'+(editLocked(t)?'解锁以剪辑与拖动':'锁定音轨')+'">'+icon(editLocked(t)?'locked':'unlocked')+'</button>':'')+trackSwitches(t)+'<button class="rs-options" aria-label="'+title+' 轨道设置" title="轨道设置">'+icon('dots')+'</button></div>'+
      '<div class="rs-fader"><button data-rs="mute" title="静音 '+title+'" aria-label="静音 '+title+'">M</button><button data-rs="solo" title="独听 '+title+'" aria-label="独听 '+title+'">S</button>'+
      '<input type="range" min="0" max="150" aria-label="'+title+' 音量"><output title="音量增益（dB）"></output>'+auButton(t,true)+'</div></div><div class="rs-strip"><canvas></canvas><div class="rs-pieces"></div><button class="rs-empty" hidden>还原整轨</button></div></div>';
  }).join('');
  const add=document.createElement('button');
  add.className='rs-new-lane-zone'+(state.freeTimeline?'':' rs-drag-only');add.type='button';add.title='新建空白音轨 (Shift+T)';
  add.innerHTML='<span>＋  新建音轨   ·   可拖入片段或本地音频</span><span class="rs-extra-strip"></span>';
  add.onclick=addBlankLane;host.append(add);
  for(const [i,row] of rows.entries()){
    const el=row.el=host.children[i],t=row.track;
    row.canvas=el.querySelector('canvas');row.hint=el.querySelector('.rs-wait');
    const layer=row.layer=document.createElement('div');layer.className='rs-roll';
    row.canvas.before(layer);layer.append(row.canvas);
    const pieces=el.querySelector('.rs-pieces');if(pieces)layer.append(pieces);
    if(!t)continue;
    el.classList.toggle('rs-recent',room.last.includes(t));
    if(state.freeTimeline?state.tracks.length>1:row.index&&state.tracks.length>2){
      const label=el.querySelector('.rs-trackname');label.classList.add('rs-sortable');
      label.title=t.name+' · 点击编辑 · 上下拖动排序 (Alt+↑/↓)';
      label.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown');
    }
    const auto=el.querySelector('[data-au-track]');
    if(auto)auto.onclick=()=>openFromRoom(()=>openAutomation(t));
    const lock=el.querySelector('.rs-lock');
    if(lock)lock.onclick=()=>{
      if(state.recording||state.busy)return;
      historyAction(editLocked(t)?'解锁音轨':'锁定音轨',()=>{t.locked=!editLocked(t);room.trackDirty=true});
      renderLanes();
    };
    el.querySelector('.rs-empty').onclick=()=>{selectPiece(t,null);if(t.blank)toggleCaptureLane(t);else clipAction('restore')};
    const range=el.querySelector('input');range.oninput=()=>{
      if(!editHistory.pending&&!state.recording)historyBegin('调整轨道音量');
      t.volume=Number(range.value)/100;rangeFill(range);
      el.querySelector('output').textContent=volumeDb(t.volume);updateGains();
      if(typeof workspace68!=='undefined')workspace68.gain(t);
    };
    range.onchange=()=>{if(!state.recording){historyCommit();room.trackDirty=true;roomTransport()}};
    all('[data-rs]',el).forEach(b=>b.onclick=()=>{
      const f=b.dataset.rs;
      const change=()=>{t[f]=!t[f];if(t[f])t[f==='mute'?'solo':'mute']=false;room.trackDirty=true};
      if(state.recording)change();else historyAction(f==='mute'?'切换静音':'切换独听',change);
      setLaneMix();updateGains();roomTransport();
    });
    el.querySelector('.rs-trackname').onclick=el.querySelector('.rs-options').onclick=()=>editRoomTrack(t);
  }
  bindTrackSwitches(host);bindArmSwitches(host);setLaneMix();roomTransport();sizeLanes();host.scrollTop=top;
}
function sizeLanes(){
  if(!room.active||!room.rows?.length)return;
  const host=$('roomLanes'),area=$('rulerArea'),g=room.geometry;
  const min=innerWidth<=600?57:63,max=innerWidth<=600?82:115;
  const height=clamp(host.clientHeight/room.rows.length,min,max),gutter=host.offsetWidth-host.clientWidth;
  // Opening the studio can deliver a resize, a view change and an explicit
  // layout on successive frames. Only the first distinct size needs painting.
  if(g?.rows===room.rows&&g.dpr===devicePixelRatio&&g.width===area.clientWidth&&g.left===area.offsetLeft&&
     g.viewHeight===host.clientHeight&&g.tickHeight===$('timeTicks').clientHeight&&
     host.style.getPropertyValue('--lane-h')===height+'px'&&
     $('arrange').style.getPropertyValue('--gutter-scroll')===gutter+'px')return;
  host.style.setProperty('--lane-h',height+'px');
  $('arrange').style.setProperty('--gutter-scroll',gutter+'px');
  drawViewport();
}
function drawRuler(){
  const p=canvasContext($('timeTicks'));if(!p)return;
  const {w,h,c}=p,span=surfaceLength(),left=surfaceLeft(),step=span/Math.max(2,w/84);
  const interval=[.001,.002,.005,.01,.02,.025,.05,.1,.2,.25,.5,1,2,3,5,10,15,20,30,45,60,90,120,180,300,600,1200,1800,3600].find(x=>x>=step)||Math.ceil(step);
  const n=interval===15||interval===3?3:5;
  c.font='11px Consolas, monospace';c.textAlign='left';c.textBaseline='top';
  for(let j=Math.ceil(left*n/interval-1e-6);j<=(left+span)*n/interval+.001;j++){
    const t=j*interval/n,x=Math.round(surfaceRatio(t)*w);
    c.fillStyle=j%n===0?'#797f8d':'#41444c';c.fillRect(x,h-(j%n===0?8:4),1,8);
    if(j%n===0&&x<w-37){
      c.fillStyle='#afb4bf';c.fillText(interval<.05?editClock63(t):interval<1?timeText(t):mmss(t+.0001),x+5,4);
    }
  }
  const bar=$('sectionBar'),sections=room.sections;
  bar.hidden=!sections.length;
  const buttons=new Map(Array.from(bar.children,b=>[+b.dataset.section,b]));
  let next=bar.firstElementChild;
  for(const [i,sec] of sections.entries()){
    const l=clamp(surfaceRatio(sec.start),0,1),r=clamp(surfaceRatio(sections[i+1]?.start??state.duration),0,1);
    if(r<=l)continue;
    const btn=buttons.get(i)||document.createElement('button'),pixels=(r-l)*w;
    const label=pixels<14?'':pixels<43?String(i+1):sec.name,title=sec.name+' · '+timeText(sec.start);
    if(btn.textContent!==label)btn.textContent=label;
    btn.style.textAlign=pixels<43?'center':'';btn.style.padding=pixels<43?'0':'';
    if(btn.title!==title){btn.title=title;btn.setAttribute('aria-label',title)}
    btn.style.left=l*100+'%';btn.style.width=(r-l)*100+'%';
    if(!buttons.has(i)){btn.dataset.section=i;btn.onclick=()=>roomSeek(room.sections[i].start)}
    btn.disabled=!!state.recording;
    if(btn!==next)bar.insertBefore(btn,next);
    next=btn.nextElementSibling;
  }
  while(next){const old=next;next=old.nextElementSibling;old.remove()}
  const beat=60/state.bpm*w/span;
  const ticks63=typeof editing63==='function'&&editing63()?Number($('grid63').value):0;
  let stride=beat*(ticks63?1/ticks63:4);
  while(stride<28)stride*=2;
  const align=(state.beatOffset-left)/span*w;
  $('arrange').style.setProperty('--grid-w',stride+'px');
  $('arrange').style.setProperty('--grid-x',(align%stride)+'px');
  const grid=$('arrange').style;
  if(state.tempoMap){
    const stops=['transparent 0px'];
    for(const [i,row] of state.tempoMap.entries()){
      let step=ticks63?1/ticks63:4;while(step*60/row.bpm*w/span<28)step*=2;
      const n0=Math.max(0,Math.ceil((left-row.anchor)*row.bpm/60/step))*step;
      const end=Math.min(left+span,state.tempoMap[i+1]?.start??state.duration);
      for(let n=n0;row.anchor+n*60/row.bpm<end;n+=step){
        const x=Math.round((row.anchor+n*60/row.bpm-left)/span*w);
        stops.push('transparent '+x+'px','#ffffff10 '+x+'px '+(x+1)+'px','transparent '+(x+1)+'px');
      }
    }
    stops.push('transparent 100%');grid.setProperty('--clock-grid','linear-gradient(90deg,'+stops.join(',')+')');
    grid.setProperty('--grid-x','0px');grid.setProperty('--grid-w','100%');
  }else grid.removeProperty('--clock-grid');
  room.sectionIndex=-2;activeSection();
}
function activeSection(){
  const index=room.sections.findLastIndex(s=>s.start<=state.time+.00001);
  if(index===room.sectionIndex)return;
  room.sectionIndex=index;
  for(const b of $('sectionBar').children)b.classList.toggle('current',+b.dataset.section===index);
}
function measureTimeline(){
  const area=$('rulerArea'),host=$('roomLanes'),row=room.rows[0];
  room.geometry={
    rows:room.rows,dpr:devicePixelRatio,tickHeight:$('timeTicks').clientHeight,
    left:area.offsetLeft,width:area.clientWidth,
    lane:row?{w:row.canvas.clientWidth,h:row.canvas.clientHeight}:null,
    stride:row?.el.getBoundingClientRect().height||1,viewHeight:host.clientHeight
  };
}
function visibleLanes(){
  const {stride,viewHeight}=room.geometry,top=$('roomLanes').scrollTop;
  return [Math.max(0,Math.floor(top/stride)-1),Math.min(room.rows.length,Math.ceil((top+viewHeight)/stride)+1)];
}
function revealWaveforms(){
  if(!room.active||!room.geometry)return;
  const [first,end]=visibleLanes();
  for(let i=first;i<end;i++){
    const row=room.rows[i];
    if(row.wavePending)drawClip(row,true,!!row.boxesPending);
  }
  if(room.surface)attachMovingLanes(first,end);
}
const reducedTimelineMotion=matchMedia('(prefers-reduced-motion: reduce)');
function attachMovingLanes(first,end){
  const s=room.surface;
  s.layers=[$('rulerRun'),...room.rows.slice(first,end).map(row=>row.layer)];
  if(!$('punchShade').hidden)s.layers.push($('punchShade'));
  slideTimeline();
}
function slideTimeline(){
  const s=room.surface;
  const pixels=(s.left-room.left)/viewLength()*room.geometry.width;
  const move='translate3d('+pixels.toFixed(4)+'px,0,0)';
  for(const layer of s.layers)layer.style.transform=move;
}
function resetTimelineSurface(){
  if(!room.surface)return;
  for(const layer of all('.rs-roll,#rulerRun,#punchShade',$('arrange')))layer.style.removeProperty('transform');
  room.surface=null;$('arrange').classList.remove('rs-scrolling');
}
function paintViewStart(){
  const start=$('viewStart');start.value=room.left;
  start.setAttribute('aria-valuetext',timeText(room.left)+' 至 '+timeText(room.left+viewLength()));
}
let viewportFrame=0;
function queueViewport(){
  if(!viewportFrame)viewportFrame=requestAnimationFrame(()=>{viewportFrame=0;drawViewport()});
}
function drawViewport(position=state.time,rolling=false){
  if(viewportFrame){cancelAnimationFrame(viewportFrame);viewportFrame=0}
  if(!room.active)return;
  room.left=clamp(room.left,0,Math.max(0,state.duration-viewLength()));
  if(rolling){
    room.surface={left:room.left,span:2*viewLength(),layers:[]};
    $('arrange').classList.add('rs-scrolling');
  }else resetTimelineSurface();
  $('roomScroll').hidden=room.zoom===1;$('zoomValue').textContent=room.zoom>=1024?(room.zoom/1024)+'k×':room.zoom+'×';
  $('zoomLess').disabled=room.zoom===1;$('zoomMore').disabled=room.zoom>=maxZoom();
  $('viewStart').max=state.duration-viewLength();paintViewStart();
  $('followTime').setAttribute('aria-pressed',room.follow);
  drawRuler();syncRange();measureTimeline();
  const [first,end]=visibleLanes();
  for(const [i,row] of room.rows.entries())row.track?drawClip(row,i>=first&&i<end):drawLive(row);
  if(rolling)attachMovingLanes(first,end);
  room.lastArmPixel=Math.floor(surfaceRatio(state.time)*(room.geometry.lane?.w||room.geometry.width));room.liveDirty=false;
  playheadPosition(position);
}
function playheadPosition(position=state.time){
  const geometry=room.geometry;if(!geometry)return;
  const head=$('playhead'),ratio=ratioAt(position),out=ratio<-.0001||ratio>1.0001;
  if(head.hidden!==out)head.hidden=out;
  if(out){clearCursorGuide();return}
  const x=geometry.left+clamp(ratio,0,1)*(geometry.width-1);
  const span=viewLength(),follow=room.follow&&room.zoom>1&&room.left<state.duration-span;
  guideCursor(head,x,position,(geometry.width-1)/span,room.left+span*(follow ? .62 : 1));
}
function movePlayhead(position=state.time,detail=true){
  const x=ratioAt(position),span=viewLength(),maxLeft=state.duration-span;
  const follow=!room.editDrag&&!room.selectingRange&&room.follow&&room.zoom>1;
  const continuous=follow&&state.playing&&!reducedTimelineMotion.matches;
  if(follow&&(x<0||x>1||!continuous&&x>.93)){
    const left=clamp(state.time-span*.16,0,maxLeft);
    if(Math.abs(left-room.left)>.0001){room.left=left;drawViewport(position);return}
  }
  if(room.surface&&(!continuous||x<0||x>1)){drawViewport(position);return}
  if(continuous&&x>=.62&&room.left<maxLeft){
    room.left=clamp(position-span*.62,0,maxLeft);
    // Refill only after the extra screen has been consumed. Between refills
    // the ruler, selection and visible lanes move in the compositor together.
    if(!room.surface||room.left>=room.surface.left+span){
      drawViewport(position,true);return;
    }
    slideTimeline();
    if(detail||room.left===maxLeft)paintViewStart();
  }
  playheadPosition(position);
  if(!detail||!room.geometry)return;
  activeSection();
  const pixel=Math.floor(surfaceRatio(state.time)*(room.geometry.lane?.w||room.geometry.width));
  if(room.liveDirty||room.lastArmPixel!==pixel){
    for(const row of room.rows)if(!row.track)drawLive(row);
    room.lastArmPixel=pixel;room.liveDirty=false;
  }
}
function maxZoom(){
  if(typeof editing63==='function'&&editing63())return Math.min(262144,2**Math.max(0,Math.floor(Math.log2(state.duration/.012))));
  return Math.min(512,2**Math.max(0,Math.floor(Math.log2(state.duration/1.5))))}
function setZoom(zoom,at=state.time,position,defer=false){
  const pos=position??(ratioAt(at)<0||ratioAt(at)>1?.24:ratioAt(at));
  room.zoom=clamp(zoom,1,maxZoom());
  room.left=clamp(at-viewLength()*pos,0,state.duration-viewLength());
  room.follow=!room.followOff;if(defer)queueViewport();else drawViewport();
}
function syncRange(){
  paintClipTools();
  const range=room.range;
  $('regionControls').hidden=!range;
  $('laneHeading').hidden=$('roomInfo').hidden=!!range;
  $('pickRange').setAttribute('aria-pressed',!!range);
  $('rangeLoop').setAttribute('aria-pressed',!!room.repeat);
  $('endSection').parentElement.hidden=!!range||!room.sections.length;
  if(range){
    const label=typeof editing63==='function'&&editing63()&&range[1]-range[0]<1?editClock63(range[0])+' – '+editClock63(range[1]):timeText(range[0])+' – '+timeText(range[1]);
    $('rangeText').title=label+' · 点击编辑';
    $('rangeText').textContent=range[1]-range[0]<1?Math.round(1000*(range[1]-range[0]))+' ms':innerWidth<805?(range[1]-range[0]).toFixed(2)+' s':label;
    $('rangeText').setAttribute('aria-label','编辑录音区间 '+label);
  }
  shadeRange();
}
function shadeRange(range=room.range){
  const box=$('punchShade'),area=$('rulerArea');
  if(!range){box.hidden=true;return}
  const x=clamp(surfaceRatio(range[0]),0,1),y=clamp(surfaceRatio(range[1]),0,1);
  const width=area.clientWidth*(room.surface?2:1);
  box.hidden=y<=x;
  box.style.left=x*width+'px';
  box.style.width=Math.max(1,(y-x)*width)+'px';
  box.style.top=$('timeTicks').offsetTop+'px';
}
function useRange(range,jump=true){
  if(state.recording||state.busy)return;
  if(room.rangePlaying||state.playing&&range)pause();
  const changed=range?.[0]!==room.range?.[0]||range?.[1]!==room.range?.[1];
  room.range=range;room.liveDirty=true;
  if(changed&&projects.session.meta)projectChanged();
  if(!range)room.repeat=false;
  else{
    $('endSection').checked=false;
    if(jump)roomSeek(range[0]);
  }
  syncRange();roomTime();
}
function rangeWithinSong(a,b){
  const start=clamp(roundTime(Math.min(a,b)),0,state.duration);
  const end=clamp(roundTime(Math.max(a,b)),0,state.duration);
  return end-start>=.199999?[start,end]:null;
}
function pickRoomRange(){
  if(state.recording||state.busy)return;
  const at=clamp(state.time,0,Math.max(0,state.duration-.2));
  const lines=room.cues[0],idx=lineAt(at,lines);
  const phrase=rangeWithinSong(lines[idx]?.time??at,lines[idx+1]?.time??state.duration);
  const previous=state.lastRegion&&rangeWithinSong(...state.lastRegion);
  const initial=room.range||rangeWithinSong(at,beatTime(beatIndex(at)+8))||[0,state.duration];
  const fine=typeof editing63==='function'&&editing63();
  openFromRoom(()=>modal(fine?'剪辑区间':'录音区间','<div class="stack"><p class="hint">'+(fine?'剪辑区间最短 1 ms。正式录音至少需要 0.2 秒。':'从选区起点开始录音，到终点自动停止。也可以在时间尺上直接拖选。')+'</p>'+
    '<div class="row"><label class="field flex">起点（秒）<input id="punchIn" type="number" min="0" step=".001"></label><label class="field flex">终点（秒）<input id="punchOut" type="number" min="0" step=".001"></label></div>'+
    '<div class="between"><output id="punchLength"></output><label class="inline"><input id="repeatPick" type="checkbox" '+(room.repeat?'checked':'')+'>循环试听</label></div>'+
    '<div class="row wrapRow"><button id="rangeBars" class="chip">光标起 8 拍</button>'+(phrase&&lines.length?'<button id="rangeLine" class="chip">当前句</button>':'')+(previous?'<button id="rangePrevious" class="chip">上次录音</button>':'')+'</div>'+errBox+
    '<div class="foot">'+(room.range?'<button class="link" style="margin-right:auto" id="rangeDisable">清除选区</button>':'')+'<button class="secondary" id="rangeCancel">取消</button><button class="primary" id="rangeApply">应用区间</button></div></div>'));
  const a=$('punchIn'),b=$('punchOut');
  const duration=()=>{const n=+b.value- +a.value;$('punchLength').textContent=n>0?n.toFixed(3)+' 秒':'请检查时间'};
  a.oninput=b.oninput=duration;
  const fill=([s,e])=>{a.value=roundTime(s);b.value=roundTime(e);duration()};
  fill(initial);
  $('rangeBars').onclick=()=>fill([at,Math.min(state.duration,beatTime(beatIndex(at)+8))]);
  if($('rangeLine'))$('rangeLine').onclick=()=>fill(phrase);
  if($('rangePrevious'))$('rangePrevious').onclick=()=>fill(previous);
  if($('rangeDisable'))$('rangeDisable').onclick=()=>{useRange(null);closePanel()};
  $('rangeCancel').onclick=closePanel;
  $('rangeApply').onclick=()=>{
    if(!a.value||!b.value||+a.value<0||+b.value>state.duration+.00051||+b.value- +a.value<(fine?.000999:.199999))return fail(fine?'请在歌曲内选择至少 1 ms 的区间。':'请在歌曲内选择至少 0.2 秒的区间，起点要早于终点。');
    const chosen=fine?editSelection63(getClipSelection()?.t,+a.value,+b.value):rangeWithinSong(+a.value,+b.value);
    if(!chosen)return fail('区间过短，请将终点向后移动。');
    room.repeat=$('repeatPick').checked;useRange(chosen);closePanel();
  };
}
function playRoom(){
  if(state.recording||state.busy)return;
  if(state.playing||playPending){pause();return}
  room.follow=!room.followOff;$('followTime').setAttribute('aria-pressed',room.follow);
  if(room.range){
    const [a,b]=room.range;
    if(state.time<a||state.time>=b-.005)seek(a);
    room.rangePlaying=true;
  }
  play();
}
function movableTrackAt(event){
  const lane=event.target.closest?.('.rs-lane[data-track]');
  if(!lane)return null;
  const t=state.tracks.find(x=>String(x.id)===lane.dataset.track);
  if(!t)return null;
  const el=event.target.closest?.('[data-piece]');
  const piece=el?trackPieces(t).find(c=>c.id===+el.dataset.piece):pieceAt(t,viewTime(event.clientX));
  return piece?{track:t,piece,lane,locked:editLocked(t)}:null;
}
function snapCandidates(source){
  const candidates=[],group=room.editDrag?.operation==='group'?room.selectedClip?.multi63:null;
  for(const line of state.groups||[])if(Number.isFinite(line.time))candidates.push(line.time);
  for(const section of room.sections||[])if(Number.isFinite(section.start))candidates.push(section.start);
  for(const t of state.tracks||[]){
    if(t===source)continue;
    for(const p of trackPieces(t))if(!group?.get(t.id)?.has(p.id))candidates.push(pieceStart(t,p),pieceEnd(t,p));
    if(!group?.has(t.id)&&Number.isFinite(t.offset))candidates.push(t.offset);
  }
  for(const take of state.takes||[])if(take.track!==source&&!group?.has(take.track?.id)&&Number.isFinite(take.track?.offset))candidates.push(take.track.offset);
  return candidates;
}
function dragSnapCandidates(offset,source){
  const drag=room.editDrag;
  if(drag?.kind!=='track'&&drag?.kind!=='desk63')return snapCandidates(source);
  // A drag changes one track. All other edges are fixed until the pointer
  // changes its target lane. Preserve the original priority for tied edges.
  if(drag.snapIndex?.source!==source){
    const points=Array.from(new Set(snapCandidates(source)),(at,order)=>({at,order}))
      .filter(p=>Number.isFinite(p.at)&&p.at>=-.001&&p.at<=state.duration+.001)
      .sort((a,b)=>a.at-b.at);
    drag.snapIndex={source,points};
  }
  const list=drag.snapIndex.points;
  let a=-1,b=list.length;
  while(b-a>1){const m=(a+b)>>1;if(list[m].at<offset)a=m;else b=m}
  if(a<0)return list.length?[list[0].at]:[];
  if(b===list.length)return [list[a].at];
  return list[a].order<list[b].order?[list[a].at,list[b].at]:[list[b].at,list[a].at];
}
function snapTrackOffset(offset,source=null){
  const step=typeof editing63==='function'&&editing63()?Number($('grid63').value):4;
  const candidates=step?[beatTime(Math.round(beatIndex(offset)*step)/step),...dragSnapCandidates(offset,source)]:dragSnapCandidates(offset,source);
  const tolerance=Math.max(typeof editing63==='function'&&editing63()?1/ac.sampleRate:.018,viewLength()/Math.max(1,room.geometry?.width||$('rulerArea')?.clientWidth||900)*9);
  let best=offset,dist=tolerance;
  for(const at of candidates){
    if(!Number.isFinite(at)||at<-.001||at>state.duration+.001)continue;
    const d=Math.abs(at-offset);if(d<dist){dist=d;best=at}
  }
  return best;
}
function moveTrackOffset(t,offset){
  const old=t.offset;
  const min=trackFrames(t)?-trackDuration(t)+.001:0,max=state.duration-.001;
  const at=clamp(offset,min,max);
  if(Math.abs(at-old)<.000001)return false;
  setTrackPosition(t,at);
  if(room.last.includes(t))state.lastRegion=lastBounds().map(roundTime);
  if(state.takes.some(take=>take.track===t))state.unsavedTakes=true;
  room.trackDirty=true;room.liveDirty=true;
  return true;
}
function bindTimeline(){
  const host=$('arrange');
  new ResizeObserver(sizeLanes).observe($('roomLanes'));
  $('roomLanes').addEventListener('scroll',revealWaveforms,{passive:true});
  $('roomLanes').addEventListener('focusin',event=>{
    if(!room.active||!event.target.closest('.rs-piece'))return;
    const lane=event.target.closest('.rs-lane'),row=room.rows.find(r=>r.el===lane);
    if(row?.boxesPending)drawClip(row);
  });
  let drag=null;
  bindClipTools();
  const interactive=e=>!e.target.closest('.rs-empty')&&e.target.closest('.rs-strip,#timeTicks,#playhead b');
  $('playhead').onkeydown=e=>{
    if(state.recording||state.busy||drag||e.ctrlKey||e.altKey||e.metaKey)return;
    const step=e.shiftKey?1:.05;
    const t={ArrowRight:state.time+step,ArrowLeft:state.time-step,Home:0,End:state.duration}[e.key];
    if(t==null)return;
    e.preventDefault();e.stopPropagation();roomSeek(clamp(t,0,state.duration));
  };
  room.cancelClipDrag=()=>{
    if(room.editDrag?.kind==='desk63'){room.editDrag.cancel();return}
    if(drag?.kind==='track'){const d=drag;drag=null;endPieceDrag(d,true)}
  };
  host.addEventListener('pointerdown',e=>{
    if(drag||room.editDrag||!interactive(e)||state.recording||e.button!==0||state.busy)return;
    const grip=!!e.target.closest('#playhead b'),t=grip?current():viewTime(e.clientX);
    const clip=grip||e.target===$('timeTicks')?null:movableTrackAt(e);
    const select=!grip&&(e.target===$('timeTicks')||(e.shiftKey&&(!clip||clip.locked)));
    if(clip&&(!clip.locked||e.ctrlKey||e.metaKey||e.altKey||room.copyDrag)){drag=beginPieceDrag(clip,e,host);return}
    if(clip?.locked)selectPiece(clip.track,clip.piece);
    if(!clip&&e.target!==$('timeTicks')){
      const lane=e.target.closest('.rs-lane[data-track]'),track=lane&&state.tracks.find(x=>x.id===+lane.dataset.track);
      if(track)selectPiece(track,null);
    }
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,t,touch:!grip&&e.pointerType==='touch',select,grip};
    if(select){room.selectingRange=true;if(room.surface)drawViewport()}
    if(select||!drag.touch)host.setPointerCapture(e.pointerId);
    if(!drag.touch&&!select){drag.scrub=beginTransportScrub();roomSeek(t,false)}
  });
  host.addEventListener('pointermove',e=>{
    if(state.recording){$('roomHover').hidden=true;return}
    if(drag&&drag.id===e.pointerId){
      if(drag.kind==='track'){previewPieceDrag(drag,e,host);return}
      if(drag.select){
        const other=viewTime(e.clientX);shadeRange([Math.min(drag.t,other),Math.max(drag.t,other)]);
      }else{
        if(drag.touch&&Math.abs(e.clientY-drag.y)>Math.abs(e.clientX-drag.x)+5){drag=null;return}
        if(!drag.touch||Math.abs(e.clientX-drag.x)>4){
          drag.scrub??=beginTransportScrub();
          const at=drag.grip?drag.t+(e.clientX-drag.x)/Math.max(1,room.geometry.width-1)*viewLength():viewTime(e.clientX);
          roomSeek(clamp(at,room.left,room.left+viewLength()),false);
        }
      }
    }
    const show=e.pointerType==='mouse'&&(drag||interactive(e));$('roomHover').hidden=!show;
    if(show){
      const rect=host.getBoundingClientRect();
      $('roomHover').textContent=editing63()?editClock63(viewTime(e.clientX)):timeText(viewTime(e.clientX));
      $('roomHover').style.left=clamp(e.clientX-rect.left,38,rect.width-39)+'px';
    }
  });
  host.addEventListener('pointerup',e=>{
    if(drag&&drag.id===e.pointerId){
      room.selectingRange=false;
      if(drag.kind==='track'){
        const d=drag;drag=null;
        if(d.moved&&(d.lastX!==e.clientX||d.lastY!==e.clientY))previewPieceDrag(d,e,host);
        endPieceDrag(d);
      }else if(drag.select&&!state.recording){
        const range=typeof editSelection63==='function'?editSelection63(getClipSelection()?.t,drag.t,viewTime(e.clientX)):rangeWithinSong(drag.t,viewTime(e.clientX));
        if(Math.abs(e.clientX-drag.x)<4){
          useRange(null);roomSeek(drag.t,false);
          const sel=getClipSelection(),at=sel&&pieceAt(sel.t,drag.t);
          if(at)selectPiece(sel.t,at);
        }
        else if(range)useRange(range);
        else{shadeRange();toast(editing63()?'请拖选至少 1 ms 的区间。':'请拖选至少 0.2 秒的区间。')}
      }else{
        if(drag.touch)roomSeek(viewTime(e.clientX),false);
        if(drag.grip)roomSeek(clamp(drag.t+(e.clientX-drag.x)/Math.max(1,room.geometry.width-1)*viewLength(),room.left,room.left+viewLength()),false);
        endTransportScrub(drag.scrub);
      }
      drag=null;
    }
  });
  host.onpointercancel=()=>{room.selectingRange=false;endTransportScrub(drag?.scrub,true);room.cancelClipDrag();drag=null;shadeRange()};
  host.onlostpointercapture=e=>{if(e.target===host&&drag?.id===e.pointerId)host.onpointercancel()};
  window.addEventListener('blur',()=>{if(drag)host.onpointercancel()});
  host.onpointerleave=()=>$('roomHover').hidden=true;
  host.onwheel=e=>{
    if(room.editDrag){e.preventDefault();return}
    if(!interactive(e)||(!e.ctrlKey&&!e.shiftKey))return;
    e.preventDefault();
    if(e.ctrlKey)setZoom(room.zoom*(e.deltaY<0?2:.5),viewTime(e.clientX),undefined,true);
    else if(room.zoom!==1){room.follow=false;room.left=clamp(room.left+Math.sign(e.deltaX||e.deltaY)*viewLength()*.12,0,state.duration-viewLength());queueViewport()}
  };
  $('pickRange').onclick=$('rangeText').onclick=pickRoomRange;
  $('rangeClear').onclick=()=>useRange(null);
  $('rangeLoop').onclick=()=>{room.repeat=!room.repeat;syncRange();roomTransport()};
  $('zoomLess').onclick=()=>setZoom(room.zoom/2);$('zoomMore').onclick=()=>setZoom(room.zoom*2);
  $('snapMode').onclick=()=>{
    room.snap=!room.snap;studioPreference('room.snap.v1',room.snap);storeStudioPreference('room.snap.v1',room.snap);
    $('snapMode').setAttribute('aria-pressed',String(room.snap));$('snapMode').title=room.snap?'关闭时间线吸附':'开启时间线吸附';
    toast(room.snap?'时间线吸附已开启 · 拖动会对齐拍点、歌词和片段边缘':'时间线吸附已关闭 · 按住 Shift 可临时吸附');
  };
  $('snapMode').setAttribute('aria-pressed',String(room.snap));$('snapMode').title=room.snap?'关闭时间线吸附':'开启时间线吸附';
  $('zoomFit').onclick=()=>setZoom(1);
  $('viewStart').oninput=e=>{room.left=+e.target.value;room.follow=false;queueViewport()};
  $('viewStart').onchange=()=>{if(viewportFrame)drawViewport()};
  $('followTime').onclick=()=>{
    room.follow=!room.follow;
    room.followOff=!room.follow;
    if(room.follow)room.left=state.time-viewLength()*.24;
    drawViewport();
  };
}
