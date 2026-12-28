// Advanced tuning is opt-in. The project stores controls, never a copy of the
// song's chord map. Blend the two target contours before the single PSOLA pass.
function tuneFlags44(raw={}){
  const v={};
  if(Number.isFinite(raw.blend44))v.blend44=clamp(raw.blend44,0,100);
  if(raw.guard44>0&&Number.isFinite(raw.guard44))v.guard44=clamp(raw.guard44,0,100);
  if(raw.chord44>0&&Number.isFinite(raw.chord44))v.chord44=clamp(raw.chord44,0,100);
  return v;
}
function tuneChord44(name){
  const match=String(name||'').trim().replace(/♭/g,'b').replace(/♯/g,'#')
    .match(/^([A-G][#b]?)(maj|min|m|M|dim|aug|sus2|sus4|sus|ø|°|\+)?(maj7|add9|6|7|9|11|13)?(b5|#5)?(?:\/[A-G][#b]?)?$/);
  if(!match)return null;
  const [,base,quality,extension,fifth]=match,root=autoToneRoot(base);
  const tones=[0,({m:3,min:3,dim:3,'ø':3,'°':3,sus:5,sus4:5,sus2:2})[quality]??4,
    fifth==='b5'?6:fifth==='#5'?8:({dim:6,'ø':6,'°':6,aug:8,'+':8})[quality]??7];
  if(extension==='6')tones.push(9);
  if(['7','9','11','13','maj7'].includes(extension))tones.push(quality==='maj'||quality==='M'||extension==='maj7'?11:quality==='dim'||quality==='°'?9:10);
  if(['add9','9','11','13'].includes(extension))tones.push(2);
  if(['11','13'].includes(extension))tones.push(5);
  if(extension==='13')tones.push(9);
  return {root,tones:tones.sort((a,b)=>a-b),name:String(name)};
}
const tuneMaps44=new WeakMap();
function tunePlan44(song=typeof activeVocalSong==='function'?activeVocalSong():null,refresh=false){
  const score=song?.score;
  if(!Array.isArray(score?.chords)||!score.chords.length)return null;
  const start=Number(song.offset)||0,step=60*(Number(score.step)||4)/Number(song.bpm);
  const old=tuneMaps44.get(score),starts=score.starts,repeat=!!score.repeat;
  if(!refresh&&old&&old.names===score.chords&&old.starts===starts&&old.step===step&&old.start===start&&old.repeat===repeat)return old;
  const chords=score.chords.map(tuneChord44);
  if(!chords.some(Boolean))return null;
  const marked=Array.isArray(starts)&&starts.length&&starts.every((n,i)=>Number.isFinite(n)&&(!i||n>=starts[i-1]));
  if(!marked&&!(step>0&&Number.isFinite(step)))return null;
  const plan={names:score.chords,starts,step,start,repeat,chords,
    id:JSON.stringify([start,step,repeat,starts,score.chords]),
    at(time){
      let i;
      if(marked){
        let a=0,b=starts.length;
        while(a<b){const k=(a+b)>>1;if(starts[k]<=time)a=k+1;else b=k}
        i=a-1;
      }else i=Math.floor((time-start)/step);
      return i<0?null:chords[repeat?i%chords.length:i]||null;
    }};
  tuneMaps44.set(score,plan);return plan;
}
function tuneKey44(cfg,t){
  if(!cfg.chord44&&!cfg.guard44&&!Number.isFinite(cfg.blend44))return '';
  return [cfg.blend44??'-',cfg.guard44||0,cfg.chord44||0,cfg.chord44?t.offset:0,cfg.chord44?tunePlan44()?.id||'':null].join('/');
}
function tuneGoal44(note,root,intervals,chord,weight,custom){
  const nearest=autoToneScaleTarget(note,root,intervals);
  if(!chord||!weight)return nearest;
  // Hard exclusions in a user-drawn scale also apply to the chord mode.
  const tones=custom?chord.tones.filter(n=>intervals.includes((chord.root+n-root+12)%12)):chord.tones;
  if(!tones.length)return nearest;
  const close=autoToneScaleTarget(note,chord.root,tones);
  // Chord priority is a selection bias in semitones, not a microtonal
  // interpolation. Explicit MIDI goals and intentional passing tones survive.
  return Math.abs(close-note)<=Math.abs(nearest-note)+weight*.016?close:nearest;
}
function tuneBlend44(analysis,sr,cfg){
  const mix=clamp(cfg.blend44,0,100)/100;
  const make=id=>{
    const {speed,transition,stability,flex,humanize,vibrato,strength}=tonePresetSettings(id);
    return toneTargetPass44(analysis,sr,{...cfg,speed,transition,stability,flex,humanize,vibrato,
      strength:toneSettings(cfg).strength*strength/100});
  };
  if(!mix)return make('natural');
  if(mix===1)return make('strong');
  const soft=make('natural'),hard=make('strong');
  for(let i=0;i<soft.length;i++)if(soft[i]&&hard[i])soft[i]*=(hard[i]/soft[i])**mix;
  return soft;
}
function tuneMeter44(data){
  if(room.latencyRun||!room.active||room.hideMeter44)return '';
  const sr=ac.sampleRate,now=performance.now();
  let d=room.meter44;
  if(!d||d.sr!==sr)d=room.meter44={sr,meters:[],at:0,label:''};
  const measure=now>=d.at,labels=[];
  for(const [i,x] of [data.a,data.b].entries()){
    if(!x?.length)continue;
    const pitch=d.meters[i]??=new CuePitch39(sr);
    for(let j=0;j<x.length;j++){
      pitch.filtered+=.34*(x[j]-pitch.filtered);pitch.ring[pitch.pos++&8191]=pitch.filtered;
    }
    if(!measure||pitch.pos<sr*.033)continue;
    const k=autoToneKey(),id=state.recording?.armTone?.[i]??recordingTone(i);
    let mask=0;
    if(id==='midi'&&midiState.note?.velocity)mask=1<<(midiState.note.note%12);
    else if(id==='off')mask=4095;
    else for(const n of toneIntervals(tonePresetSettings(id),k.scale))mask|=1<<((k.root+n)%12);
    pitch.estimate({mask,strength:100,flex:0});
    if(!pitch.note)continue;
    const difference=npMidi(sr/pitch.period)-pitch.note;
    labels.push((data.b?(i+1)+'·':'')+npName(pitch.note)+' '+npCents(difference));
  }
  if(measure){
    d.at=now+75;d.label=labels.length?labels.join(' / ')+(labels.length===1?' 音分':''):'';
    const el=$('pitchRead44');if(el)el.textContent=d.label||'等待稳定音高';
  }
  return d.label;
}

function openTune44(t){
  if(state.busy||state.recording)return;
  pause();stopVoiceAudition();
  const takes=state.tracks.filter(vfIsTake);
  if(!takes.length){openNoteEditor();return}
  if(!takes.includes(t))t=takes.find(v=>v.id===room.selectedClip?.track)||room.last.find(v=>takes.includes(v))||takes[0];
  const cfg=autoToneConfig(t),plan=tunePlan44(undefined,true),chord=plan?.at(state.time);
  const slider=(k,text,initial,help)=>'<label class="tuneRange44"><span>'+text+'<output id="'+k+'Read"></output></span><input type="range" min="0" max="100" value="'+initial+'" id="'+k+'"><small>'+help+'</small></label>';
  modal('专业修音','<section id="tune44" class="stack"><div class="tuneHead44"><label class="field">人声轨<select id="tuneTrack44">'+takes.map((tr,i)=>'<option value="'+i+'">'+esc(tr.name)+'</option>').join('')+'</select></label>'+
    '<label class="field">处理范围<select id="tuneScope44"><option value="auto">整轨 + 逐音</option>'+(hasPitchEdits(t)?'<option value="manual">仅逐音</option>':'')+'<option value="off">旁通</option></select></label></div>'+
    '<div class="autoToneBox"><div id="toneScope" hidden><div><span>干声</span><b>修音目标</b><small id="toneMeter">正在分析当前片段…</small></div>'+
    '<svg id="toneTrace" viewBox="0 0 400 64" preserveAspectRatio="none" role="img" aria-label="当前片段音高变化"><path class="toneDry"/><path class="toneWet"/></svg></div></div>'+
    '<div class="tuneBank44"><label><input type="checkbox" id="blendOn44" '+(Number.isFinite(cfg.blend44)?'checked':'')+'> 混合自然与强力修音</label>'+
    slider('blend44','自然 ↔ 强力',cfg.blend44??50,'开启后按音分混合两条目标曲线，再统一合成。关闭后沿用本轨响应速度与颤音设置。')+
    slider('strength44','整体力度',cfg.strength,'保留逐音编辑。设置为 0 时只修正手动选择的音符。')+'</div>'+
    '<div class="tuneBank44">'+slider('guard44','辅音保护',cfg.guard44??0,'降低齿音、气流声和短促字头的移调量，让清辅音保留原声。')+
    slider('chord44','和弦优先级',cfg.chord44??0,plan?'当前位置 · '+esc(chord?.name||'暂无和弦')+'。按歌曲进度跟随和弦，键盘指令和自定义音阶优先。':'这首歌暂无可用和弦，按音阶修音。')+'</div>'+
    '<div class="tuneLinks44"><button class="chip" id="tuneEdit44">应用并逐音编辑</button>'+(typeof openLab45==='function'?'<button class="chip" id="tuneFormant44">应用并调共振峰</button>':'')+'<button class="chip" id="tuneReset44">还原本页</button></div>'+
    '<div class="between"><span class="hint" id="tuneHint44"></span><button class="primary" id="tuneApply44">应用修音</button></div></section>');
  $('tuneTrack44').value=takes.indexOf(t);$('tuneTrack44').onchange=e=>openTune44(takes[+e.target.value]);
  const mode=$('tuneScope44'),blend=$('blendOn44');
  mode.value=cfg.enabled?(cfg.localOnly&&hasPitchEdits(t)?'manual':'auto'):'off';
  const read=()=>{
    const next={...autoToneDefaults(),...t.autoTone,enabled:mode.value!=='off',localOnly:mode.value==='manual',
      strength:+$('strength44').value,guard44:+$('guard44').value,chord44:+$('chord44').value};
    if(blend.checked)next.blend44=+$('blend44').value;else delete next.blend44;
    return next;
  };
  const preview=tonePreview(t,read);
  function paint(){
    const auto=mode.value==='auto',off=mode.value==='off';
    for(const name of ['blend44','strength44','guard44','chord44']){
      const el=$(name);rangeFill(el);
      el.disabled=name==='guard44'?off:!auto||name==='blend44'&&!blend.checked||name==='chord44'&&!plan;
      $(name+'Read').textContent=name==='blend44'?(blend.checked?100-el.value+' / '+el.value:'本轨预设'):el.value+'%';
    }
    $('tuneHint44').textContent=editLocked(t)?'音轨已锁定，请先解锁。':off?'当前旁通 · 保留设置':mode.value==='manual'?'仅逐音与辅音保护生效':(cfg.mode==='midi'?'键盘引导':'按调修音')+' · '+cfg.key+(cfg.scale==='minor'?' 小调':' 大调');
    for(const id of ['tuneEdit44','tuneApply44','tuneFormant44'])if($(id))$(id).disabled=editLocked(t);
    preview();
  }
  for(const id of ['blendOn44','strength44','guard44','chord44','blend44','tuneScope44'])$(id).oninput=e=>{
    if(id!=='tuneScope44'&&id!=='guard44')mode.value='auto';
    if(id==='blendOn44'&&blend.checked&&!+$('strength44').value)$('strength44').value=92;
    paint();
  };
  $('tuneReset44').onclick=()=>openTune44(t);
  function apply(next){
    if(!state.tracks.includes(t)||editLocked(t)||state.recording||state.busy)return;
    const tone=read();
    if(JSON.stringify(tone)!==JSON.stringify(t.autoTone)){
      historyAction('专业修音',()=>{
        t.autoTone=tone;clearAutoTone(t);room.liveDirty=room.trackDirty=true;
        if(state.takes.some(x=>x.track===t))state.unsavedTakes=true;
      });
      autoToneChanged(t);
    }
    if(next==='edit')openNoteEditor(t);
    else if(next==='formant')openLab45(t,'formant');
    else{closePanel();toast('已应用到 '+t.name+' · 可撤回')}
  }
  $('tuneApply44').onclick=()=>apply();
  $('tuneEdit44').onclick=()=>apply('edit');
  if($('tuneFormant44'))$('tuneFormant44').onclick=()=>apply('formant');
  paint();
}

// A loop is scoped to the active project and to a finite number of passes.
// It never survives a project change, a lost device, or a manual stop.
function loopBounds46(a,b,n,duration){
  if(![a,b,n,duration].every(Number.isFinite)||a<0||b>duration+.0005||b-a<.5||!Number.isInteger(n)||n<2||n>12)return null;
  return {start:a,end:Math.min(duration,b),rounds:n};
}
function loopCan46(t,end,note){
  const s=t.loop46;
  return !!(s&&!s.stop&&!note&&t.started&&end>=t.end-.00001&&s.passes.length+1<s.rounds&&
    room.active&&s.session===projects.session&&room.mic===t.mic&&t.mic?.ready&&t.mic.track?.readyState==='live'&&
    room.range?.[0]===s.start&&room.range?.[1]===s.end&&!$('panel').open);
}
function loopGroups46(s){
  return s.roles.map((role,ch)=>({role,channel:ch,label:role+(s.roles.length>1?' · 输入 '+(ch+1):''),
    candidates:s.passes.map(pair=>pair[ch]).filter(t=>t&&state.tracks.includes(t)&&trackFrames(t)>0)}))
    .filter(group=>group.candidates.length>=2);
}
function loopBanner46(s){
  const el=s.banner;
  el.querySelector('span').textContent='循环录制 · '+(s.passes.length+1)+' / '+s.rounds;
  const done=el.querySelector('button');
  done.textContent=s.stop||s.passes.length+1>=s.rounds?'本遍后结束':'录完本遍就停';
  done.disabled=s.stop||s.passes.length+1>=s.rounds;
}
function loopClose46(s){
  s.events.abort();s.banner.remove();
  if(room.loop46===s)room.loop46=null;
}
function loopQueue46(s){
  loopBanner46(s);
  const previous=s.passes.at(-1)||[];
  const abort=err=>{
    if(room.loop46!==s)return;
    loopClose46(s);
    if(!state.recording&&s.session===projects.session){
      releaseInput();releaseCamera();roomTransport();
      roomError(err?.message||'循环已结束，已录音轨保留。');
    }
  };
  beginTake(previous,false,null,s).then(()=>{
    if(room.loop46===s&&state.recording?.loop46!==s)abort();
  }).catch(abort);
}
function loopNext46(t,added,end,note,keep){
  const s=t.loop46;
  if(!s||room.loop46!==s)return;
  const full=t.started&&end>=t.end-.00001&&added.length===s.roles.length;
  const again=keep&&full&&loopCan46(t,end,note)&&armedRoles().join('|')===s.roles.join('|');
  if(full)s.passes.push(added.slice());
  if(again){loopQueue46(s);return}
  loopClose46(s);
  if(keep&&!state.recording){releaseInput();releaseCamera();roomTransport()}
  if(s.session!==projects.session||!room.active||note)return;
  const groups=loopGroups46(s);
  if(s.recommend&&groups.length&&!s.manual&&!$('panel').open)compPanel(groups);
  else if(s.passes.length)toast('已保留 '+s.passes.length+' 遍完整录音'+(added.length&&!full?'，本次残段已单独静音':'')+' · 可在合成台手选');
}
function loopPanel46(){
  if(state.busy||state.recording||room.loop46||room.pendingMic||room.pendingCam)return;
  if(!room.active)recordPanel(state.time);
  if(!room.active||!state.tracks.length){toast('先打开有伴奏的工程。');return}
  pause();stopVoiceAudition();
  const roles=armedRoles(),at=state.time>=state.duration-.5?0:state.time;
  const start=room.range?.[0]??at,end=room.range?.[1]??Math.min(recordEnd(start),start+16*60/bpmAt(start));
  modal('循环录制','<section class="stack" id="loopPanel46"><div class="tuneBank44"><div class="between"><strong>'+esc(roles.join(' + '))+'</strong><small>每遍独立保留干声</small></div>'+
    '<div class="loopTimes46"><label class="field">开始 / 秒<input id="loopFrom46" type="number" min="0" step=".001" value="'+start.toFixed(3)+'"></label>'+
    '<label class="field">结束 / 秒<input id="loopTo46" type="number" min="0" step=".001" value="'+end.toFixed(3)+'"></label>'+
    '<label class="field">遍数<select id="loopCount46">'+Array.from({length:11},(_,i)=>'<option '+(i===1?'selected':'')+'>'+(i+2)+'</option>').join('')+'</select></label></div>'+
    '<div class="tuneLinks44">'+[4,8,16].map(n=>'<button class="chip" data-beats46="'+n+'">'+n+' 拍</button>').join('')+'<button class="chip" id="loopLine46">当前歌词句</button></div>'+
    '<p class="hint" id="loopRead46"></p></div><div class="tuneBank44"><label class="field">每遍准备<select id="loopLead46">'+$('countMode').innerHTML+'</select></label>'+
    '<label><input id="loopAuto46" type="checkbox" checked> 结束后按句推荐最佳 Take</label>'+
    '<small>每遍自动回到起点，上一遍静音。点击「停止录音」或按 Esc 可随时结束。每遍都会单独保存，生成合成轨前仍可修改选择。</small></div>'+
    '<div class="between"><button class="chip" id="loopBack46">取消</button><button class="primary" id="loopStart46">开始循环录制</button></div></section>');
  const from=$('loopFrom46'),to=$('loopTo46'),count=$('loopCount46'),lead=$('loopLead46');
  lead.value=$('countMode').value;
  const read=()=>loopBounds46(from.valueAsNumber,to.valueAsNumber,+count.value,state.duration);
  const show=()=>{
    const x=read();
    $('loopStart46').disabled=!x;
    $('loopRead46').textContent=x?timeText(x.start)+' – '+timeText(x.end)+' · 共 '+(x.rounds*roles.length)+' 条录音 · '+Math.ceil((x.end-x.start)*x.rounds)+' 秒干声':'请选择歌曲内至少 0.5 秒的区间。';
  };
  for(const el of [from,to,count])el.oninput=show;
  for(const el of all('[data-beats46]'))el.onclick=()=>{
    const at=from.valueAsNumber;if(!Number.isFinite(at))return;
    to.value=Math.min(state.duration,beatTime(beatIndex(at)+Number(el.dataset.beats46))).toFixed(3);show();
  };
  const rows=state.groups.filter(g=>Number.isFinite(g.time)&&g.time>=0&&g.time<state.duration);
  $('loopLine46').disabled=!rows.length;
  $('loopLine46').onclick=()=>{
    const i=Math.max(0,rows.findLastIndex(g=>g.time<=at));
    from.value=Math.max(0,rows[i].time-.15).toFixed(3);to.value=(rows[i+1]?.time??Math.min(state.duration,rows[i].time+8)).toFixed(3);show();
  };
  $('loopBack46').onclick=closePanel;
  $('loopStart46').onclick=()=>{
    const range=read();
    if(!range||state.recording||state.busy||room.loop46||!room.active)return;
    const s=room.loop46={...range,roles,lead:lead.value,session:projects.session,recommend:$('loopAuto46').checked,
      events:new AbortController(),passes:[],banner:document.createElement('div')};
    closePanel();useRange([s.start,s.end]);room.repeat=false;
    s.banner.id='loopBanner46';s.banner.innerHTML='<span role="status"></span><button type="button"></button>';
    $('recordRoom').appendChild(s.banner);
    s.banner.querySelector('button').onclick=()=>{s.stop=true;loopBanner46(s)};
    const stop=()=>{s.manual=true;s.stop=true};
    $('goTake').addEventListener('click',stop,{capture:true,signal:s.events.signal});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.repeat)stop()},{capture:true,signal:s.events.signal});
    loopQueue46(s);
  };
  show();
}
