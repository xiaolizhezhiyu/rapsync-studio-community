let compSession=null;
function safeComp(raw){
  if(!raw||typeof raw!=='object')return null;
  const role=String(raw.role||'主唱').slice(0,20),name=String(raw.name||'Comp · '+role).slice(0,80);
  const segments=Array.isArray(raw.segments)?raw.segments.slice(0,2000).map(x=>({start:Number(x.start)||0,end:Number(x.end)||0,trackId:Number.isSafeInteger(x.trackId)?x.trackId:null})).filter(x=>x.end>x.start):[];
  return {version:1,name,role,segments,spliceMs:[0,5,10,20,40].includes(raw.spliceMs)?raw.spliceMs:10};
}
function compCandidates(role){
  return state.tracks.filter(t=>t.role===role&&trackFrames(t)>0&&state.takes.some(x=>x.track===t)&&!t.comp);
}
function compRoles(){return [...new Set(state.tracks.filter(t=>compCandidates(t.role).length).map(t=>t.role))];}
function compBoundaries(candidates){
  const points=new Set([0,state.duration]);
  for(const t of candidates){for(const c of trackPieces(t)){points.add(clamp(pieceStart(t,c),0,state.duration));points.add(clamp(pieceEnd(t,c),0,state.duration))}}
  return [...points].filter(Number.isFinite).sort((a,b)=>a-b).filter((x,i,a)=>i===0||x-a[i-1]>.001);
}
function compSourceAt(t,start,end){
  const c=pieceAt(t,start);if(!c)return null;
  const ps=pieceStart(t,c),pe=pieceEnd(t,c),a=Math.max(start,ps),b=Math.min(end,pe);if(b-a<.001)return null;
  const rate=t.buffer.sampleRate,local=Math.max(0,Math.round((a-ps)*rate)),source=pieceSource(t,c);
  const frames=Math.min(c.frames-local,Math.round(b*rate)-Math.round(a*rate));
  if(frames<1)return null;
  return {source,piece:c,pre:local,post:c.frames-local-frames,from:c.reverse?c.from+c.frames-local-frames:c.from+local,frames,reverse:!!c.reverse,at:Math.round(a*rate),fadeIn:Math.min(Math.round(rate*.008),Math.floor(frames/3)),fadeOut:Math.min(Math.round(rate*.008),Math.floor(frames/3))};
}
function compTone46(s){
  const first=s.candidates[0],tone=historyClone(first.autoTone);
  if(!tone)return autoToneDefaults();
  tone.midiOrigin=0;tone.events=[];
  // MIDI timestamps are on the project clock. Carry held notes into a
  // selected phrase, then release them before the next take starts.
  if(tone.mode==='midi')for(const seg of s.segments){
    const events=s.candidates.find(t=>t.id===seg.trackId)?.autoTone?.events||[];
    if(!events.length)continue;
    const held=new Map();
    const apply=e=>{held.delete(e.note);if(e.velocity!==0)held.set(e.note,e)};
    for(const e of events)if(e.time<seg.start)apply(e);
    for(const e of held.values())tone.events.push({...e,time:seg.start});
    for(const e of events)if(e.time>=seg.start&&e.time<seg.end){apply(e);tone.events.push({...e})}
    for(const e of held.values())tone.events.push({...e,time:seg.end,velocity:0});
  }
  return tone;
}
function buildCompTrack(s,preview=false){
  const role=s.role,parts=[];let sr=48000;
  for(const seg of s.segments){const t=s.candidates.find(x=>x.id===seg.trackId);if(!t)continue;sr=t.buffer.sampleRate;const p=compSourceAt(t,seg.start,seg.end);if(!p)continue;parts.push({id:parts.length+1,at:p.at,from:p.from,frames:p.frames,source:p.source,reverse:p.reverse,fadeIn:p.fadeIn,fadeOut:p.fadeOut})}
  if(!parts.length)throw Error('当前没有可用的人声片段。');
  if(parts.some(p=>p.source.sampleRate!==sr))throw Error('这些 Take 的采样率不同，无法拼接。');
  if(s.segments.length>2000)throw Error('时间片过多，请先减少分割。');
  if(typeof smoothComp62==='function')smoothComp62(s,parts,sr);
  if(preview)return {regions:parts,buffer:ac.createBuffer(1,1,sr),offset:0};
  if(s.existing&&editLocked(s.existing))throw Error('当前合成轨已锁定，请先解锁。');
  let comp=s.existing;if(!comp){comp=track('Comp · '+role,role,ac.createBuffer(1,sr,sr),1,false,0);comp.blank=false;comp.locked=false;comp.comp={version:1,name:comp.name,role,segments:[]};const anchor=s.candidates[0];insertLane(comp,anchor)}
  if(s.groups&&!s.existing){
    const t=s.candidates[0];
    for(const key of ['pan','volume','fxBypass','macro','polish','rack','voiceFit','voiceColor','pluginChain'])comp[key]=historyClone(t[key]);
    comp.autoTone=compTone46(s);
  }
  const firstFrame=parts[0].at;
  for(const p of parts)p.at-=firstFrame;
  comp.regions=parts;comp.offset=firstFrame/sr;comp.clipOrigin=comp.offset;comp.comp=safeComp({name:comp.name,role,segments:s.segments,spliceMs:s.spliceMs});comp._arrangement=null;comp.mute=false;comp.solo=false;comp.profile=s.candidates[0].profile||'';comp.singer=s.candidates[0].singer||'';return comp;
}
function compPanel(loopGroups=null){
  if(state.recording||state.busy)return;
  const groups=Array.isArray(loopGroups)&&loopGroups.length?loopGroups:null;
  const roles=groups?groups.map(g=>g.label):compRoles(),role=groups?.[0].role||roles[0]||'主唱';
  const existing=groups?null:state.tracks.find(t=>t.comp&&t.role===role);
  compSession={role,roles,candidates:groups?.[0].candidates||compCandidates(role),existing,segments:[],groups};
  if(!compSession.candidates.length){
    if(typeof loopPanel46==='function'&&room.active){loopPanel46();return}
    toast('请先录制两次同一声部，再打开合成台。');return
  }
  modal('多次录音合成台','<section id="compPanel" class="stack"><div class="between"><div><p class="hint">'+(groups?'只比较本轮完整录音。按句推荐，可手选，不覆盖之前的合成轨。':'按时间片选择最佳 Take，原始录音保持不变。')+'</p></div><button id="compBack" class="secondary">返回录音台</button></div><div class="row wrapRow"><label class="field" style="flex:1;min-width:180px">声部<select id="compRole">'+roles.map(r=>'<option>'+esc(r)+'</option>').join('')+'</select></label><button id="compLoop46" class="chip">循环多遍</button><button id="compRefresh" class="chip">按片段重置</button><button id="compBest39" class="chip">智能挑选</button></div><div id="compLanes62"></div><details id="compDetails62"><summary>逐句选择与推荐</summary><div id="compSegments" class="stack"></div></details><label id="compMuted39"><input type="checkbox" id="compSilence39" checked> 生成时静音候选原轨，保留全部录音</label><div class="between compActions39"><span id="compSummary" class="hint"></span><div class="row"><button id="compPreview" class="chip">试听合成</button><button id="compApply" class="primary">生成 Comp 轨</button></div></div><p id="compError" class="error" role="alert"></p></section>',true);
  compSession.spliceMs=existing?.comp?.spliceMs??10;
  $('compRole').value=roles[0];$('compRole').onchange=()=>{
    const g=groups?.[$('compRole').selectedIndex];
    compSession.role=g?.role||$('compRole').value;
    compSession.candidates=g?.candidates||compCandidates(compSession.role);
    compSession.existing=g?null:state.tracks.find(t=>t.comp&&t.role===compSession.role);
    compSession.draw62=null;compSession.listen62=null;compSession.undo62=[];compSession.redo62=[];compSession.spliceMs=compSession.existing?.comp?.spliceMs??10;
    renderCompSegments();if(g)chooseComp39(compSession);
  };
  $('compLoop46').onclick=()=>{stopComp39();compSession=null;loopPanel46()};
  $('compRefresh').onclick=()=>{rememberComp62(compSession);renderCompSegments()};
  $('compBest39').onclick=()=>{if(!compSession.scoring)chooseComp39(compSession)};
  $('compBack').onclick=()=>{stopComp39();compSession=null;closePanel();recordPanel(state.time)};
  $('panel').addEventListener('close',()=>{stopComp39();compSession=null},{once:true});
  $('compApply').onclick=()=>{try{
    stopComp39();const s=compSession;let comp;
    if(!s||s.candidates.some(t=>!state.tracks.includes(t)))throw Error('候选录音已改变，请重新打开合成台。');
    historyAction('生成合成轨',()=>{
      comp=buildCompTrack(s);
      if($('compSilence39').checked)for(const t of s.candidates){t.mute=true;t.solo=false}
      renderLanes();selectPiece(comp,trackPieces(comp)[0]);room.trackDirty=true;room.liveDirty=true;updateGains();
    });if(s.groups)autoToneChanged(comp);
    compSession=null;closePanel();toast('已生成 '+comp.name+' · 原始 Take 仍保留');
  }catch(e){$('compError').textContent=e.message}};
  $('compPreview').onclick=()=>previewComp39(compSession);renderCompSegments();
  if(groups)chooseComp39(compSession);
}
function renderCompSegments(){
  const s=compSession;if(!s||!$('compSegments'))return;
  stopComp39();s.scoring=null;$('compApply').disabled=$('compPreview').disabled=false;$('compBest39').disabled=s.candidates.length<2;$('compBest39').textContent='智能挑选';
  const bounds=compBoundaries(s.candidates);s.segments=[];
  for(const seg of s.existing?.comp?.segments||[])for(const v of [seg.start,seg.end])if(v>0&&v<state.duration&&!bounds.some(t=>Math.abs(t-v)<.001))bounds.push(v);
  bounds.sort((a,b)=>a-b);
  for(let i=0;i<bounds.length-1;i++){const start=bounds[i],end=bounds[i+1],available=s.candidates.filter(t=>compSourceAt(t,start,end));if(!available.length)continue;const preferred=s.existing?.comp?.segments?.find(x=>x.start<=start+.0001&&x.end>=end-.0001)?.trackId;const selected=available.find(t=>t.id===preferred)||available.at(-1);s.segments.push({start,end,trackId:selected.id,available});}
  drawComp39(s);
}
function drawComp39(s){
  if(typeof drawComp62==='function')drawComp62(s);
  $('compSegments').innerHTML=s.segments.map((seg,i)=>'<div class="between compSegment"><span><b>'+timeText(seg.start)+' – '+timeText(seg.end)+'</b><small class="'+(seg.rank?'success39':'')+'">'+(seg.rank?'建议 '+esc(seg.rank.name)+' · '+seg.rank.score+' 分':seg.available.length+' 个 Take 可用')+'</small></span><select data-comp-segment="'+i+'">'+seg.available.map(t=>'<option value="'+t.id+'" '+(t.id===seg.trackId?'selected':'')+'>'+esc(t.name)+'</option>').join('')+'</select></div>').join('')||'<p class="hint">没有重叠的人声片段，请先在同一时间段录制多个 Take。</p>';
  for(const el of all('[data-comp-segment]'))el.onchange=()=>{if(s.scoring)return;stopComp39();rememberComp62(s);s.segments[+el.dataset.compSegment].trackId=+el.value;drawComp62(s)};
  $('compSummary').textContent=s.segments.length+' 个时间片 · '+s.candidates.length+' 条 Take'+(s.segments.some(x=>x.rank)?' · 按电平、削波、起音与调内稳定度推荐，仍可手选':'');
}

// Bound the pitch work to a small, evenly distributed set of voiced frames.
// Silence and unreliable pitch never earn an accuracy bonus.
function scoreComp39(t,start,end,referenceTime){
  const p=compSourceAt(t,start,end);if(!p)return 0;
  const x=p.source.getChannelData(0),sr=p.source.sampleRate;
  const hop=Math.max(1,Math.round(sr*.02)),dbs=[];
  let top=0,clipped=0,total=0,voice=0,first=null;
  for(let i=0;i<p.frames;i+=hop){
    const stop=Math.min(p.frames,i+hop);let power=0,count=0;
    for(let k=i;k<stop;k+=3){
      const a=x[p.from+(p.reverse?p.frames-1-k:k)];
      top=Math.max(top,Math.abs(a));power+=a*a;clipped+=Math.abs(a)>=.995?1:0;total++;count++;
    }
    const db=10*Math.log10(1e-12+power/Math.max(count,1));
    if(db>-42){voice++;first??=i/sr}
    dbs.push(db);
  }
  if(!voice||top<.004)return 0;
  const sorted=dbs.slice().sort((a,b)=>a-b),high=sorted[Math.floor(.86*sorted.length)];
  const level=Math.max(0,1-Math.abs(high+18)/28),headroom=clipped?Math.max(0,.6-clipped/total*65):1;
  const clarity=Math.min(1,Math.max(.12,(high-sorted[Math.floor(.1*sorted.length)])/26));
  const time=referenceTime==null?.75:Math.max(0,1-Math.abs(first-referenceTime)/.32);
  let fit=0,num=0;
  if(state.key&&p.frames>sr*.06){
    const {root,scale}=autoToneKey(start),intervals=autoToneIntervals[scale]||autoToneIntervals.major;
    const pitch=new CuePitch39(sr),width=Math.round(sr*.035);
    for(let i=0;i<6;i++){
      const offset=Math.floor((p.frames-width)*(i+.5)/6);
      if(dbs[Math.floor(offset/hop)]<-40)continue;
      pitch.pos=width;pitch.ring.set(x.subarray(p.from+offset,p.from+offset+width));
      pitch.estimate({mask:4095,flex:0,strength:100});
      if(!pitch.note)continue;
      const note=69+12*Math.log2(sr/(440*pitch.period));
      fit+=Math.max(0,1-Math.abs(note-autoToneScaleTarget(note,root,intervals)));num++;
    }
  }
  const score=25*level+20*headroom+15*clarity+20*time+10*Math.min(1,voice/dbs.length*2.5)+10*(num?fit/num:.5);
  return Math.round(Math.max(0,score-(clipped?Math.min(25,clipped/total*90):0)));
}
async function chooseComp39(s){
  if(!s||s.scoring)return;
  stopComp39();const token=s.scoring={},button=$('compBest39'),error=$('compError');
  button.disabled=true;$('compApply').disabled=$('compPreview').disabled=true;error.textContent='';
  try{
    const bounds=compBoundaries(s.candidates),ref=state.tracks.find(t=>t.guide&&/主唱|原唱|参考人声/.test(t.name+' '+t.role));
    const rb=ref?arrangedBuffer(ref):null;
    const clips=s.candidates.flatMap(t=>trackPieces(t).map(c=>[pieceStart(t,c),pieceEnd(t,c)]));
    const from=Math.max(0,clips.reduce((n,p)=>Math.min(n,p[0]),state.duration)),to=Math.min(state.duration,clips.reduce((n,p)=>Math.max(n,p[1]),0));
    const extra=state.groups.filter(g=>g.time>from+.25&&g.time<to-.2).map(g=>Math.max(from,g.time-.065));
    if(!extra.length){
      // The first pass may be a false start. Prefer the take covering the
      // largest number of voiced intervals within this actual recording range.
      let spans=[];
      for(const t of s.candidates.slice(0,12)){
        const test=islands39(arrangedBuffer(t),t.offset,from,to);
        if(test.length>spans.length)spans=test;
      }
      for(let i=1;i<spans.length;i++)if(spans[i].start-spans[i-1].end>.11)extra.push((spans[i].start+spans[i-1].end)/2);
    }
    for(const v of extra){
      if(bounds.length>=1900)break;
      if(!bounds.some(x=>Math.abs(x-v)<.65))bounds.push(v);
    }
    bounds.sort((a,b)=>a-b);
    const next=[];let last=performance.now();
    for(let i=0;i<bounds.length-1;i++){
      if(s.scoring!==token||!button.isConnected||!$('panel').open)return;
      const start=bounds[i],end=bounds[i+1],available=s.candidates.filter(t=>compSourceAt(t,start,end));
      if(!available.length)continue;
      let rank=null;
      if(available.length>1){
        const onset=rb?alignmentOnsetWindow(rb,start-ref.offset,Math.min(start+1.1,end)-ref.offset):null;
        const relative=onset==null?null:onset+ref.offset-start;
        for(const t of available){
          const score=scoreComp39(t,start,end,relative);
          if(score>0&&(!rank||score>rank.score))rank={id:t.id,name:t.name,score};
        }
      }
      next.push({start,end,available,trackId:rank?.id??available[0].id,rank});
      if(performance.now()-last>20){
        button.textContent='分析 '+Math.round(100*i/bounds.length)+'%';await new Promise(r=>setTimeout(r,0));last=performance.now();
      }
    }
    if(s.scoring!==token||!button.isConnected||!$('panel').open)return;
    if(!next.some(seg=>seg.rank))throw Error(next.some(seg=>seg.available.length>1)?'本段没有检测到足够的人声，保留原选项。':'没有重叠的录音，请先在同一段补录一遍。');
    if(typeof rememberComp62==='function')rememberComp62(s);s.segments=next;drawComp39(s);
  }catch(e){error.textContent=e.message}
  finally{if(s.scoring===token){s.scoring=null;button.disabled=false;button.textContent='智能挑选';if(button.isConnected)$('compApply').disabled=$('compPreview').disabled=false}}
}
function stopComp39(){
  const s=compSession;if(s)s.audition=null;
  if(voiceAudition?.comp39)stopVoiceAudition();
  if($('compPreview'))$('compPreview').textContent='试听合成';
}
async function previewComp39(s){
  if(!s)return;
  if(s.audition){stopComp39();return}
  const token=s.audition={};
  try{
    stopVoiceAudition();pause();await ensureMonitorOutput();
    if(s.audition!==token||s!==compSession||!$('panel').open||!$('compPreview'))return;
    const track=buildCompTrack(s,true),source=ac.createBufferSource(),output=ac.createGain();
    source.buffer=arrangedBuffer(track);
    const first=s.segments[0].start,at=s.listen62!=null?Math.max(first,s.listen62-.35):s.segments.find(p=>p.start<=state.time&&state.time<p.end)?state.time:first;
    const when=ac.currentTime+.04,span=Math.min(source.buffer.duration-at,20);
    if(span<.01)throw Error('请将播放头移回录音片段。');
    output.gain.setValueAtTime(0,when);output.gain.linearRampToValueAtTime(.84,when+.004);
    output.gain.setTargetAtTime(0,when+Math.max(.005,span-.06),.012);source.connect(output);output.connect(bus);
    voiceAudition={source,output,comp39:true};
    source.onended=()=>{if(s.audition===token)stopComp39()};
    source.start(when,at,span);$('compPreview').textContent='停止试听';
  }catch(e){stopComp39();if($('compError'))$('compError').textContent=e.message}
}
