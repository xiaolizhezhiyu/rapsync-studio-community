// Declarative tasks only. No prompt is evaluated as code and no plan stores
// audio outside this window. A revision-bound preview precedes every change.
const assistNames48={...p42Styles,diagnose:'人声诊断',personal:'个性混音',harmony:'和声草稿',reply:'Ad-lib 草稿'};
function assistMarkup48(t){
  return '<section class="a48Box" id="a48Studio"><label><strong>用一句话安排制作步骤</strong>'+
    '<textarea maxlength="360" rows="3" id="a48Request" placeholder="例如，主歌人声靠前，第二段副歌加空间，再生成三个版本"></textarea></label>'+
    '<div class="a48Row">'+Object.entries(assistNames48).map(([k,v])=>'<button type="button" class="chip" data-a48-goal="'+k+'">'+v+'</button>').join('')+'</div>'+
    '<div class="a48Row a48Menu"><label><input type="checkbox" id="a48Range" '+(vfSelection()?'':'disabled')+'> 仅用时间线选区</label>'+
    '<button class="chip" id="a48Reset">清空</button><button class="primary" id="a48Plan">预览步骤</button></div>'+
    '<p id="a48Status" role="status">预览不会改动工程。勾选需要的步骤，确认后可一次撤回。</p>'+
    '<div class="a48List" id="a48List"></div><div class="a48Row a48Commit"><small id="a48Count"></small>'+
    '<button class="chip" id="a48Scenes">场景对比</button><button class="chip" id="a48Mcp">MCP 授权</button>'+
    '<button class="primary" id="a48Apply" disabled>应用选中步骤</button></div></section>';
}

// Resolve explicit project seconds and section names before interpreting a
// goal. A missing named section must never degenerate to a whole-track edit.
const assistRules48=[
  ['variants',/(?:三|3)(?:个|种|套|份)?(?:不同)?(?:混音)?版(?:本)?|多个版本|三个场景|三套方案/ig],
  ['personal',/个性(?:化)?(?:人声)?混音|智能混音|按(?:我|干声|人声|音色).{0,5}(?:适配|混音)|适配干声|听感优化/g],
  ['diagnose',/听感诊断|人声诊断|诊断|检查人声|分析(?:一下)?(?:我的)?(?:人声|干声)/g],
  ['reply',/ad[\s-]?libs?|回应草稿|加(?:一点|点|上|个)?回应|插入回应/ig],
  ['harmony',/和声(?:草稿|轨道|轨)?|和音(?:草稿)?/g],
  ['dry',/(?:少(?:一点|点)?|减(?:少|弱|小)?|收(?:小|掉)?|降(?:低)?)(?:一点|点|一些)?(?:混响|空间)|(?:混响|空间)(?:少|小|收|减|降|弱)|干(?:一点|一些|点)/g],
  ['clear',/清晰(?:度)?|清亮|通透|明亮|提亮|发闷|太闷|浑浊|咬字|去闷|不闷|太厚|低频太多/g],
  ['warm',/温暖|暖(?:一点|点|些)?|厚实|加厚|更厚|太薄|偏薄|厚一点|厚一些/g],
  ['tight',/快嘴|紧实|收紧|干脆|紧凑/g],
  ['wide',/加宽|宽度|更宽|左右叠唱|立体声|宽一点/g],
  ['echo',/尾字|句尾|回声|延迟/g],
  ['space',/空间(?:感)?|空灵|氛围|混响/g],
  ['forward',/靠前|贴耳|突出|向前|人声太小|压住人声|往前|推前|更近|前置/g],
  ['gain',/(?:提高|抬高|提升|加大|增大|增益|调高|调低|降低|减小|压低|减|加|推高|下降|提高|[+\-])\s*(?:音量|电平)?\s*\d{1,2}(?:\.\d+)?\s*(?:dB|分贝)/ig]
];
Object.assign(assistNames48,{space:'增加空间',dry:'减少混响',gain:'音量调整'});
const a48ScopeRE=/(?:第([一二三四五六七八九十\d]+)(?:段|个|遍|次)?)?(副歌|主歌|桥段|过门|前奏|尾奏|间奏)/;
function assistBounds48(text,span){
  const positional=text.match(/(\d{1,3}(?::\d{1,2})?(?:\.\d+)?)\s*(?:秒|s)?\s*(?:至|到|~|～|–|—|-)\s*(\d{1,3}(?::\d{1,2})?(?:\.\d+)?)\s*(?:秒|s)?(?!\s*(?:db|分贝|\d))/i);
  const toSec=x=>x.includes(':')?Number(x.split(':')[0])*60+Number(x.split(':')[1]):Number(x);
  const part=text.match(a48ScopeRE);
  if(!positional&&!part)return span;
  let result;
  if(positional)result=assistantRegion42('',[toSec(positional[1]),toSec(positional[2])]);
  else{
    const kind=({副歌:'chorus',主歌:'verse',桥段:'bridge',过门:'bridge',前奏:'intro',尾奏:'outro',间奏:'interlude'})[part[2]];
    const rows=state.vocalPlan?.rows||[];
    const index=part[1]?(Number(part[1])||'一二三四五六七八九十'.indexOf(part[1])+1):1;
    const at=rows.flatMap((r,i)=>r.kind===kind?[i]:[])[index-1];
    if(at==null)throw Error('找不到“'+part[0]+'”的标记，请改用时间线选区。');
    result=assistantRegion42('',[rows[at].start,rows[at+1]?.start??state.duration]);
  }
  if(!span)return result;
  const overlap=[Math.max(span[0],result[0]),Math.min(span[1],result[1])];
  if(overlap[1]-overlap[0]<.12)throw Error('指定段落与选区不重叠，请核对范围。');
  return assistantRegion42('',overlap);
}
function assistParse48(request,span=null){
  if(typeof request!=='string'||!request.trim()||request.length>360)throw Error('请输入 1 到 360 个字的制作指令。');
  const base=assistantRegion42('',span),steps=[],skipped=[],protectedRanges=[];
  if(/(?:所有|全部|每一?个|每一?段)(?:的)?(?:副歌|主歌|桥段)/.test(request))throw Error('请逐个指定段落，如第一段副歌、第二段副歌。');
  let active=base;
  const scope='(?:第[一二三四五六七八九十\\d]+(?:段|个|遍|次)?)?(?:副歌|主歌|桥段|过门|前奏|尾奏|间奏)';
  const clauses=request.replace(/(?:然后|接着|同时|但是|不过|而且|再把|接下来|但|并且|另外|只要)/g,'，')
    .replace(new RegExp('('+scope+')','g'),(m,_,i,text)=>{
      const before=text.slice(0,i).split(/[，,、;；。！\n]/).pop();
      return before&&a48ScopeRE.test(before)?'，'+m:m;
    }).split(/[，,、;；。！\n]+/);
  for(const raw of clauses){
    const text=raw.trim();if(!text)continue;
    const negative=/(?:不要|不用|别|无需|不需要|不想|不加|不做|不改|不动|不调|不碰|不必|禁止|取消|去掉|保持原样|保持不变|维持原样|不增加|不打开|暂不|不生成|关闭|略过|跳过|不变|不处理|不再|不希望|不提升|不提高|不降低|不减|不推|不适配|不靠前)/;
    const neg=text.search(negative);
    const entire=/全曲|整轨|全轨|全程|整首|全部/.test(text);
    const own=a48ScopeRE.test(text)||/\d\s*(?:秒|s)?\s*(?:至|到|~|～|–|—|-)\s*\d/i.test(text);
    if(!own&&/(?:第[一二三四五六七八九十\d]+段|[0-9]\s*秒(?:后|前|开始)|(?:前|后)\s*\d+\s*秒|选区|这段|这一句)/.test(text)&&!base)
      throw Error('没有明确的时间范围，请指定起止秒数或勾选时间线选区。');
    if(entire)active=base;
    if(own)active=assistBounds48(text,base);
    if(neg>=0&&/(?:不要|别|不|保持|跳过|略过)(?:再|去|给|动|改|调整|修改|处理|变更)*(?:第[一二三四五六七八九十\d]+(?:段|个|遍|次)?)?(?:主歌|副歌|桥段)(?:不变|原样)?$|(?:主歌|副歌|桥段)(?:不要动|别改|不改|不动|保持原样|保持不变)/.test(text)){
      if(active)protectedRanges.push(active);
      skipped.push(text);active=base;continue;
    }
    const allMatches=[];
    for(const [goal,re] of assistRules48){
      for(const hit of text.matchAll(re)){
        if(allMatches.some(m=>m.start<hit.index+hit[0].length&&m.end>hit.index))continue;
        allMatches.push({goal,start:hit.index,end:hit.index+hit[0].length,word:hit[0]});
      }
    }
    if(!allMatches.length){if(neg>=0||!own)skipped.push(text);continue}
    const used=new Set();
    for(const hit of allMatches.sort((a,b)=>a.start-b.start)){
      const {goal,start,word}=hit;
      if(used.has(goal))continue;
      const after=text.slice(hit.end).trim();
      if(neg>=0&&(neg<=start||/^(?:也|都|先|暂时)?(?:不要(?:动|改)?|不改|别动|别改|不动|不需要|不用|保持不变|不变|别加|不加|不要加|不做|保持原样|关闭|去掉|取消)/.test(after))){
        skipped.push(word);continue;
      }
      if(goal==='harmony'&&/(?:和声|和音)(?:轨)?(?:要|再|更|也|变得|稍微|稍)?(?:加宽|更宽|靠前|清晰|收紧|明亮|提亮|降低|提高|太小|不要|不改|别动)/.test(text))continue;
      used.add(goal);
      const range=goal==='variants'&&!own?base:active;
      const step={id:steps.length+1,goal,bounds:range?.slice()||null};
      if(goal==='gain'){
        const delta=Number(word.match(/\d+(?:\.\d+)?/)[0])*(/低|减|下降|-/.test(word)?-1:1);
        if(!delta||Math.abs(delta)>12)throw Error('单步音量变化需大于 0 且不超过 12 dB。');
        step.delta=delta;
      }
      if(!steps.some(s=>s.goal===goal&&s.delta===step.delta&&String(s.bounds)===String(step.bounds)))steps.push(step);
      if(steps.length>12)throw Error('一次最多预览 12 步，请拆成两次执行。');
    }
  }
  if(!steps.length)throw Error(skipped.length?'没有可执行的正向指令，未做任何修改。':'请先选择制作目标。');
  if(steps.some(s=>!['variants','diagnose'].includes(s.goal)&&protectedRanges.some(r=>!s.bounds||s.bounds[0]<r[1]&&s.bounds[1]>r[0])))
    throw Error('操作与要求保留的段落重叠，请明确指定要修改的段落。');
  return {steps,skipped};
}

const assistSpan48=r=>r?{start:r[0],end:r[1]}:null;
const assistTime48=r=>r?timeText(r[0])+' – '+timeText(r[1]):'整轨';
function assistSignature48(t){
  return JSON.stringify([t.offset,t.volume,t.pan,t.mute,t.solo,t.locked,t.role,t.guide,t.fxBypass,t.profile,t.singer,t.macro,
    t.voiceFit,t.polish,t.voiceColor,t.autoTone,t.automation,t.rack,t.pluginChain,t.regions,state.duration,state.mixProfile,state.fxBypass,
    state.vocalPlan?.rows?.map(r=>[r.start,r.kind]),state.mixScenes.length]);
}
function assistCurrent48(p){
  return !!(p&&!p.used&&Date.now()-p.created<300000&&projects.session===p.owner&&p.rev===projects.session.rev&&
    state.tracks.includes(p.t)&&p.t.buffer===p.buffer&&assistSignature48(p.t)===p.signature);
}
function assistGuard48(p){
  if(!assistCurrent48(p))throw Error('计划已过期或工程发生变化，请重新预览。');
  if(state.recording||state.busy||projects.loading||editHistory.pending||editHistory.restoring||room.editDrag)throw Error('录音或编辑中，请稍后重试。');
}
function assistStage48(t,row){
  const bounds=row.bounds,goal=row.goal;
  if(!vfIsTake(t)&&['personal','diagnose','reply','harmony'].includes(goal))throw Error('此步骤需要独立人声。');
  if(!trackIntersects(t,bounds?.[0]??0,bounds?.[1]??state.duration))throw Error('所选范围内没有音轨片段。');
  if(goal==='diagnose')return {note:row.summary||'只读分析干声，不改变工程。'};
  if(t.locked)throw Error('该轨已锁定，未修改。');
  if(goal==='personal'){
    if(!row.fit)throw Error('请重新分析干声。');
    const f=bounds?vfInsertRange(t.voiceFit,vfAtTime(row.fit,bounds[0]),assistSpan48(bounds)):
      vfSafeFit({...row.fit,ranges:t.voiceFit?.ranges});
    return {patch:{voiceFit:f},note:row.summary+' 已生成适合本轨的动态处理链。'};
  }
  if(goal==='reply'||goal==='harmony'){
    if(!row.layers?.length)throw Error('请重新生成编排草稿。');
    return {layers:row.layers,note:'新增 '+row.layers.length+' 条静音草稿轨，共 '+row.layers.reduce((s,l)=>s+l.regions.length,0)+' 个可移动片段。取消静音即可试听。'};
  }
  if(goal==='gain'||goal==='dry'){
    const delta=goal==='gain'?row.delta:-32;
    if(goal==='gain'&&!bounds){
      const volume=Number(clamp(t.volume*vfAmp(delta),0,1.5).toFixed(4));
      if(volume===t.volume)throw Error('音量已达边界或推子为零。');
      return {patch:{volume},note:'电平 '+Math.round(t.volume*100)+'% → '+Math.round(volume*100)+'%。'};
    }
    const selected=bounds||[Math.max(0,t.offset),Math.min(state.duration,t.offset+trackDuration(t))];
    const lane=goal==='gain'?'gain':'reverb';
    return {patch:{automation:assistCurve42(t,lane,assistantRegion42('',selected),delta)},note:auLanes[lane].name+'自动化 '+(delta>0?'+':'')+delta+auLanes[lane].unit+'，两端平滑衔接。'};
  }
  const p=assistantPlan42(t,goal,bounds);
  return {patch:p.patch,variants:p.variants,note:p.note,warning:p.warning};
}
function assistProtect48(t,patch){
  if(!patch?.automation)return;
  for(const [lane,points] of Object.entries(t.automation||{})){
    for(const point of points)if(point.locked){
      const x=patch.automation[lane]?.find(p=>p.at===point.at);
      if(!x?.locked||x.value!==point.value||x.shape!==point.shape)throw Error('变更会影响锁定的自动化点，请更换范围。');
    }
  }
}
async function assistLayers48(t,row,valid){
  if(!row.bounds){
    const w=vfWindow(t);
    row.bounds=[w.start,Math.min(state.duration,w.end+(row.goal==='reply'?.8:0))];
  }
  const [start,end]=row.bounds;
  if(end-start>32)throw Error('单次草稿最多 32 秒，请缩小范围。');
  if(!trackIntersects(t,start,end))throw Error('这段时间没有人声。');
  const raw=vfCopyInterval(arrangedBuffer(t),start-t.offset,end-start),key=autoToneKey(start);
  const song=activeVocalSong(),score=song?.score;
  const chords=score?.chords?.map((name,i)=>({name,start:score.starts?.[i]??(song.offset||0)+i*(score.step||4)*60/song.bpm}))||[];
  const draft={t,raw,scan:crScan(raw),mode:row.goal,start,end,chords,volume:.45,
    options:{root:key.root,scale:key.scale,follow:true,chords:!!chords.length,interval:2,replyShift:-3,division:2}};
  return crRender(draft,{get aborted(){return !valid()}});
}
async function assistantPlan48(t,request,span=null,validate=()=>true,source=null){
  if(!t||!state.tracks.includes(t)||t.guide||t.master||!trackFrames(t))throw Error('请指定一条含片段的正式轨道。');
  const parsed=source||assistParse48(request,span);
  if(!parsed.steps?.length||parsed.steps.length>12)throw Error('一次请选择 1 到 12 个步骤。');
  const plan={id:crypto.randomUUID(),owner:projects.session,rev:projects.session.rev,t,signature:assistSignature48(t),buffer:t.buffer,
    created:Date.now(),steps:[],skipped:parsed.skipped||[]};
  const valid=()=>validate()!==false&&assistCurrent48(plan);
  const verify=()=>{if(!valid())throw Error('分析已取消或计划失效，请重新预览。');assistGuard48(plan)};
  verify();
  const shadow={...t};
  let variants=0,layers=0;
  for(const step of parsed.steps){
    verify();
    const row={id:step.id,goal:step.goal,bounds:step.bounds?assistantRegion42('',step.bounds):null,delta:step.delta};
    if(!Object.hasOwn(assistNames48,row.goal))throw Error('该目标暂不支持。');
    try{
      if(t.locked&&row.goal!=='diagnose')throw Error('该轨已锁定。');
      if(['personal','diagnose'].includes(row.goal)){
        const result=await vocal49Analyze(t,{diagnoseOnly:row.goal==='diagnose',bounds:assistSpan48(row.bounds),validate:valid});
        verify();row.fit=result.fit;row.summary=result.summary;
      }
      if(['harmony','reply'].includes(row.goal)){
        if(++layers>3)throw Error('单次最多预览三条草稿。');
        if(!vfIsTake(t))throw Error('草稿需要独立的人声。');
        row.layers=await assistLayers48(t,row,valid);verify();
      }
      const entry=assistStage48(shadow,row);assistProtect48(shadow,entry.patch);
      if(entry.variants){
        if(state.mixScenes.length+variants+entry.variants.length>MIX_SCENE_LIMIT)throw Error('混音场景已满，请先留出三个位置。');
        variants+=entry.variants.length;
      }
      Object.assign(shadow,entry.patch||{});
      row.note=entry.note;row.warning=entry.warning||'';
    }catch(err){
      verify();row.error=String(err.message||'此步骤无法执行。').slice(0,185);row.layers=null;row.fit=null;
    }
    plan.steps.push(row);
  }
  verify();return plan;
}
function assistPublic48(plan){
  return {planId:plan.id,trackId:plan.t.id,expiresInSec:Math.max(0,Math.floor(300-(Date.now()-plan.created)/1000)),
    ignored:plan.skipped.length,steps:plan.steps.map(row=>({id:row.id,goal:row.goal,name:assistNames48[row.goal],range:row.bounds,
      actionable:!row.error&&row.goal!=='diagnose',note:row.note||'',warning:row.warning||'',error:row.error||''}))};
}
function assistantApply48(plan,ids,ai=false){
  assistGuard48(plan);
  if(!Array.isArray(ids)||!ids.length||ids.length>12||!ids.every(Number.isInteger)||new Set(ids).size!==ids.length)
    throw Error('请勾选已确认的有效步骤。');
  const rows=plan.steps.filter(x=>ids.includes(x.id));
  if(rows.length!==ids.length||rows.some(x=>x.error||x.goal==='diagnose'))throw Error('存在无效步骤，请重新预览。');
  const t=plan.t,shadow={...t},patch={},scenes=[],layers=[];
  if(t.locked)throw Error('请先解锁音轨。');
  // Recompose from the unedited track. An unchecked earlier step cannot
  // accidentally leak into a later macro, automation lane or scene.
  for(const row of rows){
    const entry=assistStage48(shadow,row);assistProtect48(shadow,entry.patch);
    if(entry.patch){Object.assign(shadow,entry.patch);Object.assign(patch,entry.patch)}
    if(entry.layers)layers.push(...entry.layers);
    for(const v of entry.variants||[]){
      const scene=mixSceneCapture('制作助手 · '+v.name),target=scene.tracks.find(x=>x.id===t.id);
      if(!target)throw Error('场景里找不到当前轨道。');
      assistProtect48(shadow,v.patch);
      Object.assign(target,historyClone(patch),historyClone(v.patch));
      scenes.push(scene);
    }
  }
  if(scenes.length+state.mixScenes.length>MIX_SCENE_LIMIT)throw Error('请先为新版本留出场景位置。');
  if(layers.length+state.tracks.length>256)throw Error('工程轨道数已达上限。');
  const made=layers.map(l=>Object.assign(track('草稿 · '+l.name,l.role,l.buffer,l.volume,true,l.offset),{
    regions:l.regions.map(c=>({...c})),color:l.color,pan:l.pan,solo:false,singer:t.singer||'',profile:'dry'}));
  const prepared=historyClone(patch);
  historyAction((ai?'AI · ':'')+'制作助手 · '+rows.length+' 步',()=>{
    Object.assign(t,prepared);
    if(scenes.length)state.mixScenes=[...state.mixScenes,...scenes];
    let after=t;
    for(const lane of made){insertLane(lane,after);after=lane}
    if(made.length)room.liveDirty=true;
    room.trackDirty=true;
    if(state.takes.some(k=>k.track===t))state.unsavedTakes=true;
  });
  plan.used=true;
  if(ai)mcpMarkEdit();
  if(state.playing&&Object.keys(patch).length)refreshVoice();
  mcpRepaint();
  return {applied:true,trackId:t.id,steps:rows.map(x=>x.id),scenes:scenes.map(x=>x.name),draftTrackIds:made.map(x=>x.id)};
}

function bindAssist48(t,status=()=>{}){
  const root=$('a48Studio'),input=$('a48Request'),range=$('a48Range'),list=$('a48List'),apply=$('a48Apply'),button=$('a48Plan');
  let plan=null,ticket=0,editing=null;
  const alive=()=>root.isConnected&&$('a48Studio')===root&&state.tracks.includes(t);
  const message=(text,error=false)=>{
    if(!alive())return;
    $('a48Status').textContent=text;$('a48Status').classList.toggle('a48Error',error);
    if(typeof status==='function')status(text);
  };
  const clear=()=>{
    ticket++;plan=null;editing=null;list.replaceChildren();apply.disabled=true;$('a48Count').textContent='';
    button.disabled=false;button.textContent='预览步骤';message('预览不会改动工程。勾选步骤后可一次应用。');
  };
  const selected=()=>Array.from(list.querySelectorAll('[data-a48-step]:checked'),el=>+el.dataset.a48Step);
  const update=()=>{
    const ids=selected();
    apply.disabled=!ids.length||!plan||!assistCurrent48(plan);
    $('a48Count').textContent='已选 '+ids.length+' 步';
  };
  const edit=()=>{
    ticket++;plan=null;apply.disabled=true;button.disabled=false;button.textContent='更新预览';
    editing=true;message('操作或范围已修改，请更新预览。');
  };
  const readRows=()=>Array.from(list.querySelectorAll('.a48Item'),row=>{
    const goal=row.querySelector('select').value,fields=row.querySelectorAll('input[type=number]');
    const start=fields[0].value,end=fields[1].value;
    if((start==='')!==(end===''))throw Error('起止时间请同时填写，留空表示整轨。');
    let bounds=start===''?null:assistantRegion42('',[Number(start),Number(end)]);
    if(range.checked){
      const s=vfSelection();if(!s)throw Error('选区已失效。');
      if(!bounds)bounds=[s.start,s.end];
      if(bounds[0]<s.start-.001||bounds[1]>s.end+.001)throw Error('步骤超出了时间线选区。');
    }
    const delta=+fields[2].value;
    if(fields[0].validity.badInput||fields[1].validity.badInput)throw Error('请输入有效起止秒数。');
    if(goal==='gain'&&(!delta||!Number.isFinite(delta)||Math.abs(delta)>12))throw Error('音量调整需在 ±12 dB 内，不能为零。');
    return {id:+row.dataset.id,goal,bounds,delta:goal==='gain'?delta:undefined};
  });
  const render=(p,chosen)=>{
    list.innerHTML=p.steps.map(row=>{
      const checked=!row.error&&row.goal!=='diagnose'&&(!chosen||chosen.includes(row.id));
      const options=Object.entries(assistNames48).map(([k,label])=>'<option value="'+k+'" '+(k===row.goal?'selected':'')+'>'+label+'</option>').join('');
      const time=(i,label)=>'<input aria-label="步骤 '+row.id+' '+label+'秒" type="number" min="0" max="'+state.duration+'" step=".01" placeholder="'+label+'" value="'+(row.bounds?.[i]??'')+'">';
      return '<div class="a48Item" data-id="'+row.id+'"><input type="checkbox" aria-label="选择步骤 '+row.id+'" data-a48-step="'+row.id+'" '+
        (checked?'checked ':'')+(row.error||row.goal==='diagnose'?'disabled':'')+'><div class="a48Text">'+
        '<select aria-label="步骤 '+row.id+' 制作目标">'+options+'</select><div class="a48Row">'+time(0,'起点')+' 至 '+time(1,'终点')+
        ' 秒<label '+(row.goal==='gain'?'':'hidden')+'><input type="number" aria-label="步骤 '+row.id+' 音量变化" min="-12" max="12" step=".1" value="'+(row.delta??1.5)+'"> dB</label></div>'+
        '<p class="'+(row.error?'a48Error':'')+'">'+esc(row.error||row.note||'')+'</p>'+(row.warning?'<small class="a48Warning">'+esc(row.warning)+'</small>':'')+
        '</div><em>'+String(row.id).padStart(2,'0')+' · '+esc(assistTime48(row.bounds))+'</em></div>';
    }).join('');
    for(const el of list.querySelectorAll('[data-a48-step]'))el.onchange=update;
    for(const el of list.querySelectorAll('input[type=number],select'))el.oninput=()=>{
      if(el.tagName==='SELECT')el.closest('.a48Item').querySelector('label').hidden=el.value!=='gain';
      edit();
    };
    update();
  };
  input.oninput=range.onchange=clear;
  for(const b of root.querySelectorAll('[data-a48-goal]'))b.onclick=()=>{
    let name=b.textContent;
    if(b.dataset.a48Goal==='gain')name='提高 1.5 dB';
    input.value=(input.value.trim()?input.value.trim()+'，':'')+name;clear();input.focus();
  };
  $('a48Reset').onclick=()=>{input.value='';clear();input.focus()};
  button.onclick=async()=>{
    const n=++ticket;plan=null;apply.disabled=true;button.disabled=true;
    const valid=()=>alive()&&n===ticket;
    try{
      const sel=range.checked?vfSelection():null;
      if(range.checked&&!sel)throw Error('时间线选区已失效。');
      const patch=editing?{steps:readRows(),skipped:[]}:null,chosen=editing?selected():null;
      message('正在本机准备制作步骤…');
      const next=await assistantPlan48(t,input.value,sel?[sel.start,sel.end]:null,valid,patch);if(!valid())return;
      plan=next;editing=false;render(plan,chosen);button.textContent='重新预览';
      const bad=plan.steps.filter(r=>r.error).length;
      message('已预览 '+plan.steps.length+' 步。'+(bad?'有 '+bad+' 步不可执行。':'')+(plan.skipped.length?'已略过否定或未识别的内容。':'')+'可编辑目标与秒数，留空表示整轨。',!!bad);
    }catch(err){if(valid())message(err.message,true)}
    finally{if(valid())button.disabled=false}
  };
  apply.onclick=()=>{
    try{
      const r=assistantApply48(plan,selected());
      clear();message('已应用 '+r.steps.length+' 步'+(r.scenes.length?'，保存 '+r.scenes.length+' 个场景':'')+(r.draftTrackIds.length?'，新增 '+r.draftTrackIds.length+' 条静音草稿轨':'')+'。可一次撤回。');
    }catch(err){message(err.message,true);apply.disabled=true}
  };
  $('a48Scenes').onclick=()=>mixScenePanel();$('a48Mcp').onclick=()=>producer42Tool('mcp',t);
}
async function assistantMcp48(tool,args,fields,verify){
  if(tool==='hepai_assistant_apply'){
    fields('session','planId','confirm','steps','all');verify();mcpCanEdit();
    if(args.confirm!==true||('all' in args&&(args.all!==true||'steps' in args)))
      throw Error('确认后请选择步骤编号或 all=true，两者只能选一项。');
    const plan=mcpLocal.plan48;
    if(!plan||plan.id!==args.planId||plan.grant!==mcpLocal.session)throw Error('请用本次授权重新预览制作计划。');
    if(args.all&&plan.steps.some(s=>s.error))throw Error('部分步骤存在错误，请单独选择可执行的步骤。');
    const ids=args.all?plan.steps.filter(s=>s.goal!=='diagnose').map(s=>s.id):args.steps;
    const result=assistantApply48(plan,ids,true);mcpLocal.plan48=null;return result;
  }
  const diagnose=tool==='hepai_vocal_diagnose';
  if(diagnose)fields('session','trackId','start','end');else fields('session','trackId','start','end','request');
  const t=state.tracks.find(x=>x.id===args.trackId);
  if(!t)throw Error('找不到音轨，请重新查询状态。');
  const span=assistantRegion42('',args.start===undefined&&args.end===undefined?null:[args.start,args.end]);
  const owner=projects.session,rev=owner.rev;
  if(diagnose){
    const valid=()=>{verify();return owner===projects.session&&owner.rev===rev&&state.tracks.includes(t)};
    const result=await vocal49Analyze(t,{diagnoseOnly:true,validate:valid,bounds:assistSpan48(span)});
    verify();return {trackId:t.id,summary:result.summary,start:result.window.start,end:result.window.end};
  }
  mcpLocal.plan48=null;
  const sequence=++mcpLocal.scan48;
  const valid=()=>{verify();return sequence===mcpLocal.scan48};
  const plan=await assistantPlan48(t,args.request,span,valid);
  if(!valid())throw Error('已有新的预览请求，请使用最新计划。');
  assistGuard48(plan);plan.grant=mcpLocal.session;mcpLocal.plan48=plan;
  clearTimeout(mcpLocal.expire48);
  const id=plan.id;
  mcpLocal.expire48=setTimeout(()=>{if(mcpLocal.plan48?.id===id)mcpLocal.plan48=null},Math.max(1,300000-(Date.now()-plan.created)));
  return assistPublic48(plan);
}
