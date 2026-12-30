// This class is serialized into both audio worklets. Its history belongs only
// to the monitor, never the dry capture buffer or the rendered project.
class CuePitch39 {
  constructor(sr){
    this.sr=sr;this.ring=new Float32Array(8192);this.pcm=new Float32Array(8192);this.stride=Math.max(1,Math.round(sr/9600));
    this.reset();
  }
  reset(){
    this.pos=0;this.phase=0;this.ratio=1;this.target=1;this.note=0;
    this.width=this.sr/180;this.period=this.width;this.filtered=0;
    this.until=Math.round(this.sr*.030);this.ring.fill(0);this.pcm.fill(0);
  }
  correlation(lag){
    const x=this.ring,s=this.stride,n=Math.round(this.sr*.018);
    let xy=0,xx=0,yy=0;
    for(let i=this.pos-1,end=i-n;i>end;i-=s){
      const a=x[i&8191],b=x[(i-lag)&8191];
      xy+=a*b;xx+=a*a;yy+=b*b;
    }
    return xx<.0006||yy<.0006?0:xy/Math.sqrt(xx*yy);
  }
  estimate(cfg){
    const step=this.stride,min=Math.floor(this.sr/650),max=Math.ceil(this.sr/74);
    let best=.73,lag=0,prev=0,mid=this.correlation(min-step);
    for(let i=min;i<max+step;i+=step){
      const corr=this.correlation(i);
      // Prefer the first strong peak over equally periodic subharmonics.
      if(mid>prev&&mid>=corr&&mid>best){lag=i-step;best=mid+.045;if(mid>.965)break}
      prev=mid;mid=corr;
    }
    if(!lag){this.target=1;this.note=0;return}
    const x=this.correlation(lag-step),y=this.correlation(lag),z=this.correlation(lag+step);
    const p=lag+step*Math.max(-.5,Math.min(.5,.5*(z-x)/Math.max(1e-8,2*y-x-z)));
    const pitch=69+12*Math.log2(this.sr/(440*p));
    let goal=0,dist=Infinity;
    for(let n=Math.floor(pitch)-6;n<=Math.ceil(pitch)+6;n++){
      if(!(cfg.mask&(1<<((n+120)%12))))continue;
      const d=Math.abs(n-pitch)-(n===this.note?.09:0);
      if(d<dist){dist=d;goal=n}
    }
    if(!goal){this.target=1;return}
    this.note=goal;this.period=p;
    const delta=Math.max(-3,Math.min(3,goal-pitch));
    this.target=Math.abs(delta)*100<=cfg.flex?1:Math.pow(2,delta*cfg.strength/1200);
  }
  at(delay){
    const i=this.pos-1-delay,n=Math.floor(i);
    return this.pcm[n&8191]+(i-n)*(this.pcm[(n+1)&8191]-this.pcm[n&8191]);
  }
  tick(input,cfg){
    if(!cfg?.mask)return input;
    this.filtered+=.34*(input-this.filtered);
    this.ring[this.pos++&8191]=this.filtered;
    // Pitch decisions use a filtered ring, audio synthesis uses full bandwidth.
    this.pcm[(this.pos-1)&8191]=input;
    if(--this.until<=0){this.estimate(cfg);this.until=Math.round(this.sr*.007)}
    this.ratio+=(this.target-this.ratio)*cfg.slew;
    this.width+=(this.period-this.width)*.0012;
    const w=this.width;
    this.phase+=(1-this.ratio)/(2*w);
    this.phase-=Math.floor(this.phase);
    const a=this.phase,b=a<.5?a+.5:a-.5;
    const f=.5-.5*Math.cos(2*Math.PI*a);
    const sample=f*this.at(2+a*w*2)+(1-f)*this.at(2+b*w*2);
    return sample;
  }
}
function cueSettings39(ch){
  const id=state.recording?.armTone?.[ch]??recordingTone(ch);
  if(!room.liveTuning||!room.micMonitor||room.latencyRun||id==='off')return null;
  const cfg=toneSettings(tonePresetSettings(id)),key=autoToneKey();
  let mask=0;
  if(id==='midi'){
    if(!midiState.note?.velocity)return null;
    mask=1<<(midiState.note.note%12);
  }else for(const n of toneIntervals(cfg,key.scale))mask|=1<<((key.root+n)%12);
  return {mask,strength:cfg.strength,flex:cfg.flex,slew:1-Math.exp(-1/(ac.sampleRate*(.003+.042*(1-cfg.speed/100))))};
}
function cueDispatch39(){
  const mic=room.mic;if(!mic?.ready)return;
  const settings=[cueSettings39(0),mic.route==='pair'?cueSettings39(1):null];
  const key=JSON.stringify(settings);if(key===mic.cueKey)return;
  mic.cueKey=key;mic.cueActive=settings.some(Boolean);
  const node=mic.native?windowsSound.node:mic.cueNode;
  node?.port.postMessage({op:'tune',settings});
  if(mic.native)windowsSound.monitor();
}
function cueReset39(){
  if(room.guideDuck39)for(const t of room.guideDuck39)if(t.gain)t.gain.gain.setTargetAtTime(mixValue(t)*(typeof cueFactor62==='function'?cueFactor62(t):1),ac.currentTime,.050);
  room.guideDuck39=null;room.cueNoise39=null;room.meter44=null;
}
function cueInput39(data){
  cueDispatch39();
  const pitchLabel=typeof tuneMeter44==='function'?tuneMeter44(data):'';
  const now=performance.now(),stats=room.cueNoise39??={history:[],voiceUntil:0,peakUntil:0,rumbleUntil:0};
  let energy=0,bass=0,peak=0;
  for(const x of [data.a,data.b]){
    if(!x)continue;
    let sum=0,low=0,smooth=0;
    const coeff=1-Math.exp(-2*Math.PI*105/ac.sampleRate);
    for(let i=0;i<x.length;i++){
      const a=x[i];smooth+=coeff*(a-smooth);sum+=a*a;low+=smooth*smooth;peak=Math.max(peak,Math.abs(a));
    }
    if(sum/x.length>energy){energy=sum/x.length;bass=low/Math.max(sum,1e-10)}
  }
  const db=10*Math.log10(energy+1e-12);
  stats.history.push(db);if(stats.history.length>90)stats.history.shift();
  if(!stats.next||now>stats.next){
    const values=stats.history.slice().sort((a,b)=>a-b);
    stats.floor=values[Math.floor(values.length*.12)];stats.span=values[Math.floor(values.length*.9)]-stats.floor;stats.next=now+240;
  }
  if(peak>.996)stats.peakUntil=now+1800;
  if(bass>.73&&db>-22)stats.rumbleUntil=now+900;
  if(db>Math.min(-29,Math.max(-43,stats.floor+9)))stats.voiceUntil=now+160;
  const active=room.guideFollow39&&state.recording?.started&&!state.recording.finishing&&state.playing;
  // Restore the current fader value on release. Never unmute a guide,
  // override a solo, or change the mix stored in the project.
  if(active){
    const quiet=stats.voiceUntil>now;
    room.guideDuck39??=new Set();
    for(const t of state.tracks){
      if(!t.guide||!t.gain||!/主唱|原唱|领唱|参考人声|lead/i.test(t.name+' '+t.role))continue;
      t.gain.gain.setTargetAtTime(mixValue(t)*(typeof cueFactor62==='function'?cueFactor62(t):1)*(quiet?.21:1),ac.currentTime,quiet?.018:.14);
      room.guideDuck39.add(t);
    }
  }else if(room.guideDuck39)cueReset39();
  return stats.peakUntil>now?'过载 · 降低输入增益':stats.rumbleUntil>now?'低频冲击 · 麦克风稍偏离嘴部':
    stats.history.length>50&&stats.floor>-41&&stats.span<4?'持续电平偏高 · 检查底噪或串音':pitchLabel;
}
function paintCueQueue39(){
  const label=$('cueQueue39');if(!label)return;
  const m=windowsSound?.monitorStats();
  label.hidden=!m;
  if(!m)return;
  label.textContent=m.mode+' · 输入队列 '+(m.frames/48).toFixed(1)+' ms · 重同步 '+m.skips+' 次。仅统计软件输入队列，无需加到延迟补偿。';
}
function liveSetup39(){
  if(state.busy||state.recording)return;
  const mode=recordingTone(0),id=mode==='off'?'scale':mode;
  modal('录音监听','<div id="liveSetup39" class="stack"><div class="listen39"><b>耳返音色</b>'+
    '<p class="hint">戴好耳机后打开耳返。修音只进入监听，录制始终保留干声。蓝牙会增加听到自己声音的延迟。</p>'+
    '<div class="listenModes39">'+[['off','关闭'],['dry','干声'],['wet','实时修音']].map(([k,v])=>'<button class="chip" data-live39="'+k+'">'+v+'</button>').join('')+'</div>'+
    '<label class="field">跟随录音修音预设<select id="livePreset39"><option value="midi">Auto Tone · 键盘引导</option>'+toneOptions(tonePresets,true)+'</select></label>'+
    '<small id="liveRead39"></small><small id="cueQueue39" hidden></small></div><label class="listen39 follow39"><input type="checkbox" id="follow39" '+(room.guideFollow39?'checked':'')+
    '><span><b>原唱跟随</b><small>录制时开口压低参考原唱，停顿后自动回升。请先取消原唱轨的静音。伴奏与导音音量保持不变。</small></span></label>'+
    '<div class="listen39 tuneAccess44"><label><input type="checkbox" id="showPitch44" '+(!room.hideMeter44?'checked':'')+'> 实时音准</label><output id="pitchRead44">'+esc(room.meter44?.label||'试音或录制时显示')+'</output><button class="chip" id="openTune44">专业修音</button><button class="chip" id="loopTake46">循环多遍</button></div>'+
    '<div class="between"><button class="chip" id="punchSetup39">局部重录</button><button class="chip" id="localAlign39">起音与漂移</button><button class="primary" id="liveDone39">完成</button></div></div>');
  const preset=$('livePreset39');
  preset.value=id;
  function paint(){
    paintCueQueue39();
    const mode=!room.micMonitor?'off':room.liveTuning?'wet':'dry';
    for(const el of all('[data-live39]'))el.setAttribute('aria-pressed',String(el.dataset.live39===mode));
    const tone=recordingTone(0);
    $('liveRead39').textContent=(mode==='wet'?tone==='off'?'主路 Auto Tone 已关闭':tone==='midi'?'按下 MIDI 琴键引导修音':'当前修音 · '+toneRecordName(tone):mode==='dry'?'监听原始输入':'耳返已关闭')+' · '+($('micRoute').value==='pair'?'双路独立跟随录音设置':'单路监听');
    const b=$('liveMonitor39');if(b)b.classList.toggle('on',mode==='wet'||!!room.guideFollow39);
  }
  const setTone=()=>{
    if(!preset.value||preset.value==='off')preset.value='scale';
    $('recordTone').value=preset.value;$('recordTone').dispatchEvent(new Event('change'));cueDispatch39();
  };
  preset.onchange=()=>{setTone();paint()};
  for(const el of all('[data-live39]'))el.onclick=()=>{
    room.liveTuning=el.dataset.live39==='wet';
    if(room.liveTuning&&recordingTone(0)==='off')setTone();
    setMicMonitor(el.dataset.live39!=='off');paint();
  };
  $('follow39').onchange=e=>{if(e.target.checked!==room.guideFollow39)$('guideFollow39').click();paint()};
  $('showPitch44').onchange=e=>{room.hideMeter44=!e.target.checked;room.meter44=null;$('pitchRead44').textContent=room.hideMeter44?'已关闭':'等待稳定音高'};
  $('openTune44').onclick=()=>openTune44();
  $('loopTake46').onclick=()=>loopPanel46();
  $('punchSetup39').onclick=punchPanel39;
  $('localAlign39').onclick=()=>alignPanel39(false);
  $('liveDone39').onclick=closePanel;
  paint();
}

// Analyze gaps in the edited audio. Never guess word boundaries in sustained
// singing. A segment may only move through the silence on its own two sides.
function islands39(buffer,offset,begin,end){
  if(!buffer)return [];
  const sr=buffer.sampleRate,hop=Math.max(1,Math.round(sr*.005));
  const x=buffer.getChannelData(0),z=buffer.numberOfChannels>1?buffer.getChannelData(1):x;
  const lo=Math.max(0,Math.ceil((begin-offset)*sr)),hi=Math.min(buffer.length,Math.floor((end-offset)*sr));
  if(hi-lo<hop*8)return [];
  const env=[];
  for(let p=lo;p<hi;p+=hop){
    let energy=0;const until=Math.min(p+hop,hi);
    for(let k=p;k<until;k+=3)energy+=x[k]*x[k]+z[k]*z[k];
    env.push(Math.sqrt(energy*1.5/(until-p)));
  }
  const sorted=env.slice().sort((a,b)=>a-b),floor=sorted[Math.floor(env.length*.14)],high=sorted[Math.floor(env.length*.93)];
  const gate=Math.max(.0015,high*.095,Math.min(high*.38,floor*2.8));
  const spans=[];
  for(let i=1;i<env.length-1;i++){
    if(env[i]<gate||Math.max(env[i-1],env[i+1])<gate*.8)continue;
    const last=spans.at(-1);
    if(last&&i-last.b<=9)last.b=i;
    else spans.push({a:i,b:i});
  }
  return spans.filter(s=>s.b-s.a>=5).map(s=>({
    start:offset+(lo+s.a*hop)/sr,end:offset+(lo+(s.b+1)*hop)/sr,
    valid:s.a>=3&&Math.min(...env.slice(Math.max(0,s.a-5),s.a))<gate*.7
  }));
}
function alignPlan39(t,ref,start,end){
  if(!t||!ref||t===ref||editLocked(t)||!trackFrames(t)||!trackFrames(ref))throw Error('请选择一条可编辑人声和另一条参考人声。');
  const a=islands39(arrangedBuffer(t),t.offset,start,end),b=islands39(arrangedBuffer(ref),ref.offset,start,end).filter(x=>x.valid);
  const picks=[];let last=-1;
  for(let i=0;i<a.length;i++){
    const s=a[i];if(!s.valid)continue;
    let nearest=-1,best=.235;
    for(let j=last+1;j<b.length;j++){
      const d=b[j].start-s.start;if(d>best)break;
      if(Math.abs(d)<best){nearest=j;best=Math.abs(d)}
    }
    if(nearest<0)continue;
    last=nearest;
    if(best<.007)continue;
    const c=pieceAt(t,s.start);if(!c||pieceEnd(t,c)<s.end-.006)continue;
    const left=Math.max(start,pieceStart(t,c),i?(a[i-1].end+s.start)/2:start);
    const right=Math.min(end,pieceEnd(t,c),i+1<a.length?(s.end+a[i+1].start)/2:end);
    const from=Math.max(left,s.start-.012),to=Math.min(right,s.end+.015);
    if(to<=from+.025)continue;
    const shift=clamp(b[nearest].start-s.start,left-from,right-to);
    if(Math.abs(shift)<.006)continue;
    picks.push({c,time:s.start,from,to,shift,ref:b[nearest].start});
  }
  return picks;
}
function alignedParts39(t,chosen,strength){
  const src=trackPieces(t),sr=t.buffer.sampleRate,result=[];
  let id=nextPieceNumber(src);
  for(const c of src){
    const hits=chosen.filter(p=>p.c.id===c.id),base=pieceStart(t,c);
    if(!hits.length){result.push({...c});continue}
    let cursor=0;
    for(const p of hits){
      const a=clamp(Math.round((p.from-base)*sr),cursor,c.frames),b=clamp(Math.round((p.to-base)*sr),a,c.frames);
      if(b-a<2)continue;
      const move=Math.round(p.shift*strength*sr),dst=clamp(a+move,cursor,c.frames-(b-a));
      // Cut only in measured silence. For earlier onsets, shorten preceding
      // silence. For later ones, trim the corresponding trailing silence.
      const before=Math.min(a,dst);
      if(before>cursor)result.push({...regionSlice(c,cursor,before),id:id++});
      result.push({...regionSlice(c,a,b),at:c.at+dst,id:id++});
      cursor=Math.min(c.frames,Math.max(b,dst+b-a));
    }
    if(cursor<c.frames)result.push({...regionSlice(c,cursor,c.frames),id:id++});
  }
  if(result.length>10000)throw Error('本次片段过多，请缩小选区。');
  return result;
}
// Commands with an explicit track must never silently fall back to another singer.
function alignmentTarget39(t){
  if(!t||!state.tracks.includes(t)||!vfIsTake(t)){
    toast('请先选择一条有音频的正式人声轨。');return false;
  }
  if(editLocked(t)){toast('「'+t.name+'」已锁定，请先解锁再对齐。');return false}
  return true;
}
function alignPanel39(driftMode=false,requested=null){
  if(state.recording||state.busy||room.editDrag)return;
  const selected=requested||getClipSelection()?.t;
  if(selected&&!alignmentTarget39(selected))return;
  const targets=state.tracks.filter(t=>vfIsTake(t)&&!editLocked(t));
  const refs=state.tracks.filter(t=>!t.master&&t.role!=='伴奏'&&trackFrames(t));
  if(!targets.length||refs.length<2){toast('需要一条已录人声和独立的参考人声。');return}
  pause();
  const target=selected||room.last.find(t=>targets.includes(t))||targets.at(-1);
  const reference=timingReference61([target])||refs.find(t=>t!==target);
  const options=list=>list.map(t=>'<option value="'+t.id+'">'+esc(t.name)+'</option>').join('');
  const span=room.range?.[1]>room.range?.[0]?room.range.slice():[0,state.duration];
  modal('局部起音对齐','<div class="stack" id="align39"><div class="row wrapRow"><label class="field flex">移动人声<select id="alignVoice39">'+options(targets)+'</select></label><label class="field flex">参考人声<select id="alignRef39">'+options(refs)+'</select></label></div>'+
    '<p class="hint">'+(room.range?'时间线选区':'当前歌曲')+' · '+timeText(span[0])+' – '+timeText(span[1])+'。匹配相距 235 ms 内的起音，只在两侧停顿内移动。连唱、音轨以外和未勾选的部分保持原位。</p>'+
    '<div class="listen39"><b id="driftResult39"></b><label class="inline"><input id="driftMode39" type="checkbox" '+(driftMode===true?'checked':'')+'> 只校正累计漂移，保留开头的节奏偏差</label><small>根据起音偏移趋势估计，演唱节奏也会影响读数。证据不足时保留原位。</small></div>'+
    '<label class="between">贴合程度 <input type="range" id="alignMix39" min="10" max="100" value="75"><output id="alignAmount39">75%</output></label>'+
    '<div class="between"><b id="alignCount39"></b><button class="chip" id="alignAll39">全选 / 清空</button></div><div id="alignItems39"></div>'+
    '<div class="foot"><button class="link" id="alignCancel39">取消</button><button id="alignApply39" class="primary">应用对齐</button></div></div>',true);
  const owner=$('align39'),voice=$('alignVoice39'),ref=$('alignRef39'),strength=$('alignMix39'),items=$('alignItems39'),apply=$('alignApply39');
  voice.value=target.id;ref.value=reference.id;
  let choices=[],track,parts,referenceTrack,review;
  const paint=()=>{
    const factor=+strength.value/100;$('alignAmount39').textContent=strength.value+'%';
    for(const el of all('[data-shift39]',items)){
      const p=choices[+el.dataset.shift39],ms=Math.round(p.shift*factor*1000);
      el.textContent=(ms<0?'提前 ':'延后 ')+Math.abs(ms)+' ms';
    }
    const count=choices.filter(p=>p.selected).length;
    apply.disabled=!count;$('alignCount39').textContent=count+' / '+choices.length+' 个起音';
  };
  const refresh=()=>{
    track=targets.find(t=>t.id===+voice.value);parts=track?.regions;
    if(ref.value===voice.value)ref.value=(timingReference61([track])||refs.find(t=>t!==track))?.id||'';
    for(const entry of ref.options)entry.disabled=entry.value===voice.value;
    referenceTrack=refs.find(t=>t.id===+ref.value);
    review={session:projects.session,rev:projects.session.rev,offset:track?.offset,referenceOffset:referenceTrack?.offset,referenceParts:referenceTrack?.regions};
    choices=[];
    try{
      const reference=referenceTrack,trend=driftScan39(track,reference,...span);
      $('driftResult39').textContent=driftLabel39(trend);
      choices=alignPlan39(track,reference,...span);
      if($('driftMode39').checked){
        choices=!trend.ok?[]:choices.filter(p=>{
          const drift=(p.time-trend.x0)*trend.slope;
          if(Math.abs((p.ref-p.time)-trend.initial-drift)>.035||Math.abs(drift)<.006||drift*p.shift<=0)return false;
          p.shift=Math.sign(drift)*Math.min(Math.abs(drift),Math.abs(p.shift));
          return true;
        });
      }
      items.innerHTML=choices.map((p,i)=>{
        p.selected=true;
        return '<label><input type="checkbox" checked data-hit39="'+i+'"><time>'+timeText(p.time)+'</time><small>参考 '+timeText(p.ref)+'</small><b data-shift39="'+i+'"></b></label>';
      }).join('')||'<p class="hint">没有可安全移动的起音。可先对齐整轨，或选入每句开头前的一小段空白。</p>';
    }catch(e){items.textContent=e.message}
    paint();
  };
  voice.onchange=ref.onchange=$('driftMode39').onchange=refresh;strength.oninput=paint;
  items.onchange=e=>{choices[+e.target.dataset.hit39].selected=e.target.checked;paint()};
  $('alignCancel39').onclick=closePanel;
  $('alignAll39').onclick=()=>{
    const flag=!choices.every(p=>p.selected);
    for(const p of choices)p.selected=flag;
    for(const box of all('input',items))box.checked=flag;
    paint();
  };
  apply.onclick=()=>{
    if(!owner.isConnected||projects.session!==review.session||projects.session.rev!==review.rev||
       !state.tracks.includes(track)||track.regions!==parts||track.offset!==review.offset||editLocked(track)||
       !state.tracks.includes(referenceTrack)||referenceTrack===track||referenceTrack.offset!==review.referenceOffset||
       referenceTrack.regions!==review.referenceParts||state.recording||state.busy){toast('音轨已变化，请重新分析。');return}
    const selection=choices.filter(p=>p.selected);if(!selection.length)return;
    try{
      const next=alignedParts39(track,selection,+strength.value/100);
      historyAction('局部起音对齐',()=>{
        replacePieces(track,next);room.selectedClip=null;renderLanes();finishRegionChange(track);
      });
      closePanel();toast('已调整 '+selection.length+' 个起音 · 可撤回');
    }catch(e){toast(e.message)}
  };
  refresh();
}

// Robust trend on isolated onsets, not a hardware clock measurement. A few
// rushed words must not pull an entire take. Retain the first phrase's feel.
function driftTrend39(pairs){
  const reject=reason=>({ok:false,reason});
  if(pairs.length<6)return reject('可比起音不足 6 个');
  const span=pairs.at(-1).time-pairs[0].time;
  if(span<10)return reject('参考跨度不足 10 秒');
  const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
  const step=Math.max(1,Math.floor(pairs.length/75)),slopes=[];
  for(let i=0;i<pairs.length;i+=step)for(let j=i+step;j<pairs.length;j+=step){
    const dt=pairs[j].time-pairs[i].time;
    if(dt>=span*.28)slopes.push((pairs[j].delta-pairs[i].delta)/dt);
  }
  if(!slopes.length)return reject('分布过于集中');
  const slope=median(slopes),x0=pairs[0].time;
  const initial=median(pairs.map(p=>p.delta-slope*(p.time-x0)));
  const scatter=median(pairs.map(p=>Math.abs(p.delta-initial-slope*(p.time-x0))));
  const change=slope*span;
  if(Math.abs(change)<.014&&scatter<.018)return reject('没有明显累计偏移');
  const score=pairs.filter(p=>Math.abs(p.delta-initial-slope*(p.time-x0))<.022).length/pairs.length;
  if(Math.abs(slope)>.014||scatter>Math.min(.020,Math.abs(change)*.45)||score<.7)return reject('节奏变化不够一致');
  return {ok:true,slope,initial,change,x0,score,count:pairs.length};
}
function driftScan39(t,ref,start,end){
  if(!t||!ref)return {ok:false,reason:'缺少独立参考人声'};
  const a=islands39(arrangedBuffer(t),t.offset,start,end),b=islands39(arrangedBuffer(ref),ref.offset,start,end);
  const pairs=[];let j=0;
  for(const x of a){
    if(!x.valid)continue;
    while(j<b.length&&b[j].start<x.start-.245)j++;
    const near=[];
    for(let k=j;k<b.length&&b[k].start<=x.start+.245;k++)if(b[k].valid)near.push(b[k]);
    near.sort((u,v)=>Math.abs(u.start-x.start)-Math.abs(v.start-x.start));
    if(!near.length||near.length>1&&Math.abs(near[1].start-x.start)-Math.abs(near[0].start-x.start)<.035)continue;
    if(near[0].start<=(pairs.at(-1)?.reference??-1))continue;
    pairs.push({time:x.start,reference:near[0].start,delta:near[0].start-x.start});
  }
  return driftTrend39(pairs);
}
function driftLabel39(d){
  return d.ok?'疑似累计'+(d.change<0?'滞后 ':'抢先 ')+Math.round(Math.abs(d.change)*1000)+' ms · '+d.count+' 个起音 · 趋势一致 '+Math.round(d.score*100)+'%':d.reason+'，不建议批量调整';
}
function detectAfter39(t){
  const button=$('drift39');if(!button)return;
  button.classList.remove('on');button.title='检查累计偏移和局部起音';
  if(!t||!trackFrames(t))return;
  const ref=state.tracks.find(s=>s!==t&&s.guide&&/主唱|原唱|领唱|参考人声|lead/i.test(s.role+' '+s.name)&&trackFrames(s));
  if(!ref)return;
  const stamp=room.driftTicket39={};
  const scan=()=>{
    if(stamp!==room.driftTicket39||state.recording||state.busy||!room.active||!state.tracks.includes(t)||!state.tracks.includes(ref))return;
    try{
      const d=driftScan39(t,ref,Math.max(0,t.offset),Math.min(state.duration,t.offset+trackDuration(t)));
      button.title=driftLabel39(d);button.classList.toggle('on',d.ok);
      if(d.ok)toast('本次录音'+driftLabel39(d)+'。点「漂移」复核。');
    }catch{button.title='请手动选择参考人声检查偏移'}
  };
  if(typeof requestIdleCallback==='function')requestIdleCallback(scan,{timeout:3000});else setTimeout(scan,180);
}
function retakeZones39(t){
  const begin=Math.max(0,t.offset),end=Math.min(state.duration,t.offset+trackDuration(t));
  const audio=arrangedBuffer(t),sr=audio.sampleRate,channel=audio.getChannelData(0);
  const sections=state.groups.map(g=>g.time).filter(v=>v>begin+.35&&v<end-.35);
  let cuts=[begin];
  for(const v of sections)if(v-cuts.at(-1)>.7)cuts.push(v);
  if(cuts.length<2){
    const islands=islands39(audio,t.offset,begin,end);
    for(let i=1;i<islands.length;i++){
      const at=(islands[i-1].end+islands[i].start)/2;
      if(at-cuts.at(-1)>.8&&end-at>.3)cuts.push(at);
    }
    if(cuts.length<2)for(let at=begin+4;at<end-.8;at+=4)cuts.push(at);
  }
  cuts.push(end);
  const zones=[];
  for(let i=1;i<cuts.length;i++){
    const a=cuts[i-1],b=cuts[i];if(b-a<.2||!trackIntersects(t,a,b))continue;
    let power=0,clipped=0,n=0;
    for(let j=Math.max(0,Math.round((a-t.offset)*sr)),until=Math.min(channel.length,Math.round((b-t.offset)*sr));j<until;j+=2){
      const y=channel[j];power+=y*y;clipped+=Math.abs(y)>.996?1:0;n++;
    }
    const db=10*Math.log10(power/Math.max(n,1)+1e-12);
    const reason=clipped>3?'有削波':db<-55?'近乎无声':db<-36?'声音偏轻':'可选段落';
    zones.push({a,b,db,reason,priority:clipped>3?3:db<-55?2:db<-36?1:0});
  }
  return zones;
}
function punchRemaining39(t,start,end){
  const out=[],src=trackPieces(t),sr=t.buffer.sampleRate;
  let next=nextPieceNumber(src);
  for(const c of src){
    const a=clamp(Math.round((start-pieceStart(t,c))*sr),0,c.frames);
    const b=clamp(Math.round((end-pieceStart(t,c))*sr),0,c.frames);
    if(a===b){out.push({...c});continue}
    if(a){
      const part=regionSlice(c,0,a);
      if(!part.fadeOut){part.fadeOut=Math.min(a,Math.round(sr*.009));delete part.fadeOutSkip}
      out.push(part);
    }
    if(b<c.frames){
      const part=regionSlice(c,b,c.frames);if(a)part.id=next++;
      if(!part.fadeIn){part.fadeIn=Math.min(part.frames,Math.round(sr*.009));delete part.fadeInSkip}
      out.push(part);
    }
  }
  return out;
}
function punchPanel39(){
  if(state.recording||state.busy||room.editDrag)return;
  const lanes=state.tracks.filter(t=>voiceEligible(t)&&!editLocked(t)&&trackFrames(t)&&!t.comp&&state.takes.some(x=>x.track===t));
  if(!lanes.length){toast('先录一轨人声，再选一句补录。');return}
  pause();
  const preferred=[getClipSelection()?.t,...room.last].find(t=>lanes.includes(t))||lanes.at(-1);
  modal('局部重录助手','<div id="punchPanel39" class="stack"><label class="field">录音轨<select id="punchTrack39">'+lanes.map(t=>'<option value="'+t.id+'">'+esc(t.name)+'</option>').join('')+'</select></label>'+
    '<p class="hint">按歌词时间或停顿寻找可补录段，先检查削波和过轻的句子。可在时间线上框选更精确的起止点。</p>'+
    '<div id="punchZones39"></div><label class="inline"><input id="punchJoin39" type="checkbox" checked> 成功后只让出重录区间，保留原轨其余部分</label>'+
    '<p class="hint">提前四拍听伴奏，选择段落后点「开始补录」才会开麦。新录音独立成轨，可一次撤回。取消或意外中断会保留旧录音。</p>'+
    '<div class="foot"><button class="link" id="punchBack39">取消</button><button class="chip" id="punchRange39">定位选段</button><button class="primary" id="punchRec39">开始补录</button></div></div>',true);
  const select=$('punchTrack39'),list=$('punchZones39'),rec=$('punchRec39'),locate=$('punchRange39');select.value=preferred.id;
  let track,zones;
  const paint=()=>{
    track=lanes.find(t=>t.id===+select.value);zones=retakeZones39(track);
    const r=room.range;
    if(r&&trackIntersects(track,...r))zones.unshift({a:r[0],b:r[1],priority:4,reason:'时间线选区'});
    const first=r&&zones[0]?.priority===4?0:zones.findIndex(p=>p.a<=state.time&&state.time<p.b);
    const pick=first>=0?first:Math.max(0,zones.findIndex(p=>p.priority>0));
    list.innerHTML=zones.map((z,i)=>'<label><input type="radio" name="punchChoice39" value="'+i+'" '+(i===pick?'checked':'')+'><time>'+timeText(z.a)+' – '+timeText(z.b)+'</time><small class="'+(z.priority&&z.priority<4?'warn39':'')+'">'+z.reason+(Number.isFinite(z.db)?' · '+Math.round(z.db)+' dBFS':'')+'</small></label>').join('')||'<small>没有可用的录音段。</small>';
    rec.disabled=locate.disabled=!zones.length;
    list.querySelector('input:checked')?.closest('label')?.scrollIntoView({block:'nearest'});
  };
  const selectRange=()=>{
    const z=zones[+list.querySelector('input:checked')?.value];
    if(!z||!state.tracks.includes(track)||editLocked(track)||state.recording||state.busy)return false;
    closePanel();useRange([z.a,z.b]);return true;
  };
  select.onchange=paint;$('punchBack39').onclick=closePanel;locate.onclick=selectRange;
  rec.onclick=async()=>{
    const join=$('punchJoin39').checked;
    if(!selectRange())return;
    await releaseInput();
    if(!room.active||!state.tracks.includes(track)||state.recording||state.busy)return;
    if($('micRoute').value==='pair')$('micRoute').value='mono';
    $('takeRole').value=track.role;updateRoomRoles();
    beginTake([track],false,{join});
  };
  paint();
}
