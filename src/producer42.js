// Local proposals contain parameters, never executable text. MCP and the
// interactive assistant share the same validation, revision check and undo.
const p42Pages={start:'制作工具',assist:'制作助手',midi:'MIDI 映射',vst:'VST3 插件'};
const p42Styles={forward:'主唱靠前',clear:'清晰通透',space:'副歌空间',warm:'温暖厚实',tight:'快嘴收紧',echo:'句尾回声',wide:'叠唱加宽',variants:'生成三个版本'};
let producer42=null,proposal42=null;
function producer42Detach(){producer42=null;vstStop42()}
function producer42Restore(){if(producer42)openProducer42(producer42.page,producer42.trackId)}
function producer42Tool(id,t){
  if(id==='compose')return scoreEditor68(t);
  if(['live','align','punch','comp','drift'].includes(id)){
    if((id==='align'||id==='drift')&&!alignmentTarget39(t))return;
    if(!room.active)recordPanel(state.time);
    return ({live:liveSetup39,align:()=>alignPanel39(false,t),drift:()=>alignPanel39(true,t),punch:punchPanel39,comp:compPanel})[id]();
  }
  if(['tail','reply','harmony','double','pads','morph'].includes(id)){
    if(!state.tracks.some(vfIsTake))return toast('录制或导入一条正式人声后即可编排。');
    return openCreative41(t,{mode:id});
  }
  if(id==='rack')return rackPanel(t);
  if(id==='mix')return openMix40();
  if(id==='scenes')return mixScenePanel();
  if(id==='mcp')return analysisPanel(()=>openProducer42('assist',t?.id));
  if(id==='voice')return openVoiceFit(t);
}
function p42Home(){
  const items=[
    ['录音与修整',[['live','headphones','实时修音','耳返与原唱跟随'],['align','magnet','逐句对齐','只调整勾选的乐句'],['drift','clock','延迟漂移','检查录音前后偏差'],['comp','layers','多遍选录','逐段比较 Take'],['punch','redoTake','局部重录','找出需要补录的句子']]],
    ['创意编排',[['compose','music','编曲工作台','MIDI、鼓机、采样器和虚拟乐器'],['tail','repeat','智能尾字','重复与渐降变调'],['reply','mic','Ad-lib 回应','在停顿处填入回应'],['harmony','music','旋律和声','按调式或和弦编排'],['double','copy','左右叠唱','错开时间和音高'],['pads','grid','人声切片','MIDI 打击垫与步进'],['morph','tuning','音色渐变','变声与周期调制']]],
    ['混音与交付',[['mix','mixer','总线与母带','分组处理和全曲复检'],['voice','fit','智能混音','按干声适配效果链'],['rack','fxBox','效果器工作台','编辑这条轨的效果链'],['scenes','albums','混音场景','保存和切换不同版本'],['mcp','settings','AI 接口','管理本机 MCP 授权']]]
  ];
  return '<button id="studioGo50" type="button">'+icon('grid')+'<span><b>合拍工作站</b><small>人声诊断、逐音修音、片段编辑、制作助手与音频引擎</small></span>'+icon('forward')+'</button>'+items.map(([heading,tools])=>'<section class="p42Section"><h3>'+heading+'</h3><div class="p42Tools">'+tools.map(([id,ico,name,detail])=>'<button data-p42-tool="'+id+'">'+icon(ico)+'<span><b>'+name+'</b><small>'+detail+'</small></span></button>').join('')+'</div></section>').join('');
}
function openProducer42(page='start',trackId=null){
  if(state.recording||state.busy||projects.loading)return toast('请在录音或处理结束后打开制作台。');
  const tracks=state.tracks.filter(t=>trackFrames(t)>0);
  if(!tracks.length)return scoreEditor68();
  const t=tracks.find(x=>x.id===trackId)||tracks.find(x=>x.id===room.selectedClip?.track)||tracks.find(x=>vfIsTake(x)&&!x.mute)||tracks.find(vfIsTake)||tracks[0];
  const select=tracks.map(x=>'<option value="'+x.id+'" '+(t===x?'selected':'')+'>'+esc((state.tracks.indexOf(x)+1)+' · '+x.name)+(x.guide?' · 参考':'')+'</option>').join('');
  const html=page==='start'?p42Home():page==='assist'?assistMarkup42():page==='midi'?ccMarkup42(t):vstMarkup42(t);
  modal('制作台','<div id="producer42"><header><div class="p42Tabs">'+Object.entries(p42Pages).map(([k,v])=>'<button data-p42-page="'+k+'" aria-pressed="'+(page===k)+'">'+v+'</button>').join('')+
    '</div><select id="p42Select" aria-label="目标音轨">'+select+'</select></header><div id="p42Body">'+html+'</div>'+
    '<footer><span>'+esc(state.title)+'　·　'+esc(state.bpm)+' BPM　·　'+esc(state.key||'调式待定')+(state.scale==='minor'?'m':'')+'</span>'+
    '<button class="primary" id="p42Close">完成</button></footer></div>',true);
  producer42={page,trackId:t.id};
  $('panelHistory').hidden=false;historyUpdateUI();
  $('p42Select').onchange=e=>openProducer42(page,+e.target.value);
  $('p42Close').onclick=()=>closePanel();
  if($('studioGo50'))$('studioGo50').onclick=()=>openStudio50('home',t.id);
  for(const b of all('[data-p42-page]'))b.onclick=()=>openProducer42(b.dataset.p42Page,t.id);
  for(const b of all('[data-p42-tool]'))b.onclick=()=>producer42Tool(b.dataset.p42Tool,t);
  if(page==='midi')bindCC42(t);
  if(page==='vst')bindVst42(t);
  if(page==='assist')bindAssist42(t);
}
$('producerBtn').onclick=()=>openProducer42();
if($('roomProduce'))$('roomProduce').onclick=()=>openProducer42();
function assistantIntent42(text){
  const v=String(text||'').trim();
  if(Object.hasOwn(p42Styles,v))return v;
  for(const [k,re] of [['variants',/三(个|种|套|版)|多个版本|对比/],['echo',/尾字|句尾|回声|延迟/],['space',/空间|空灵|氛围|混响/],['clear',/清晰|通透|明亮|发闷|太闷|浑浊|咬字|不闷/],['warm',/温暖|厚|薄|低频/],['tight',/快嘴|紧实|收紧|干脆/],['wide',/加宽|宽度|更宽|左右|立体声/],['forward',/靠前|贴耳|突出|向前|人声太小|压住人声/]])if(re.test(v))return k;
  throw Error('没有识别到目标。可选主唱靠前、清晰、温暖、空间、收紧、加宽、句尾回声或三个版本。');
}
function assistantRegion42(text,range){
  if(range!=null){
    if(!Array.isArray(range)||range.length!==2||!range.every(Number.isFinite)||range[0]<0||range[1]>state.duration+.001||range[1]-range[0]<.12)throw Error('请检查起止时间，范围至少 120 毫秒。');
    return range.map(roundTime);
  }
  const match=String(text).match(/(?:第([一二三四五六七八九\d]+)(?:段|个|次)?)?(副歌|主歌|桥段)/);
  if(!match)return null;
  const kind=({副歌:'chorus',主歌:'verse',桥段:'bridge'})[match[2]],rows=state.vocalPlan?.rows||[];
  const n=match[1]?Number(match[1])||'一二三四五六七八九'.indexOf(match[1])+1:1;
  const at=rows.map((r,i)=>r.kind===kind?i:-1).filter(i=>i>=0)[n-1];
  if(at==null)throw Error('找不到这段标记。请先在时间线上选择范围。');
  return [rows[at].start,rows[at+1]?.start??state.duration];
}
function assistCurve42(t,key,span,delta,old=t.automation){
  const [a,b]=span,lane=auLanes[key],points=old?.[key]||[],edge=Math.min(.16,(b-a)*.22);
  if(points.some(p=>p.locked&&p.at>=a&&p.at<=b))throw Error('选区含锁定的自动化点，请调整范围。');
  const times=[a,a+edge,b-edge,b,...points.filter(p=>p.at>a&&p.at<b).map(p=>p.at)];
  const next=points.filter(p=>p.at<a||p.at>b).concat(times.map(at=>{
    const weight=Math.min(1,(at-a)/edge,(b-at)/edge),base=auValue(points,at,lane.base);
    return {at,value:clamp(base+weight*delta,lane.lo,lane.hi),shape:'smooth'};
  }));
  if(next.length>auPointLimit)throw Error('自动化点已达上限。');
  return safeAutomation({...old,[key]:next},state.duration);
}
function assistantPlan42(t,request,span=null){
  if(!t||t.guide||t.master||!trackFrames(t)||t.locked)throw Error('请选择有录音且未锁定的正式轨道。');
  const goal=assistantIntent42(request),bounds=assistantRegion42(request,span);
  if(bounds&&(bounds[1]<=t.offset||bounds[0]>=t.offset+trackDuration(t)))throw Error('这条音轨在所选段落没有片段。');
  if(goal==='echo'&&!bounds)throw Error('请先在时间线上选中句尾，或指定起止秒数。');
  const settings={
    forward:[1.6,18,0,-14,12],clear:[.45,32,-22,-5,6],warm:[.2,-10,26,3,0],space:[0,3,0,32,-4],
    tight:[.25,13,-5,-26,27],wide:[0,0,0,10,0],echo:[0,0,0,18,0]
  };
  const rackNotes=[];
  const changes=k=>{
    const [gain,presence,body,space,tight]=settings[k],p={};
    if(bounds){
      let a=t.automation;
      const curves={forward:{gain:1.6,reverb:-18},clear:{gain:.5,reverb:-22,delay:-18},warm:{gain:.3,mix:-12},
        space:{reverb:44,delay:28},tight:{reverb:-35,delay:-40},wide:{pan:22,reverb:12},echo:{delay:82}};
      for(const [lane,value] of Object.entries(curves[k]))a=assistCurve42(t,lane,bounds,value,a);
      p.automation=a;
    }else{
      if(gain)p.volume=clamp(+((t.volume||0)*dbGain(gain)).toFixed(4),0,1.5);
      if(voiceEligible(t)&&!rackForTrack(t)&&profileFor(t)){
        const m=trackMacro(t);
        for(const [key,d] of Object.entries({presence,body,space,tight}))m[key]=clamp(m[key]+d,-100,100);
        p.macro=m;
      }
      if(k==='wide'||!p.macro&&['space','warm','clear','tight'].includes(k)){
        const rack=rackStartingPoint(t);
        if(!rack)throw Error('请先为音轨选一个可编辑的效果链。');
        const [types,key,delta,defaults]={
          wide:[['doubler','width'],'width',15,{width:70,mix:18}],
          space:[['reverb'],'mix',10,{mix:7}],
          warm:[['eq'],'low',1.5,{low:0,mid:0,high:0}],
          clear:[['eq'],'high',2,{low:0,mid:0,high:0}],
          tight:[['compressor'],'ratio',.8,{ratio:2.2,makeup:0}]
        }[k];
        // Work on rackStartingPoint's copy. A dry take needs only the requested
        // device. Leave existing bypassed processors and other tracks intact.
        let device=rack.devices.find(d=>d.enabled&&types.includes(d.type));
        const added=!device;
        if(added){
          if(rack.devices.length>=16)throw Error('效果链已满，请在工作台留出一个位置。');
          device=makeRackDevice(types[0],defaults);
          rack.devices.push(device);
          if(rack.devices.length===1)rack.name='制作助手 · '+p42Styles[k];
        }
        const type=rackTypes[device.type],param=type.params.find(x=>x.key===key);
        const before=device.params[key],after=rackRound(param,before+delta);
        if(after===before)throw Error(type.name+'的'+param.label+'已到上限。');
        device.params[key]=after;
        rackNotes.push((added?'新增':'调整')+type.name+' · '+param.label+' '+(added?'':rackFormatted(param,before)+' → ')+rackFormatted(param,after));
        p.rack=rack;
      }
    }
    if(!Object.keys(p).length)throw Error('这条轨道不支持该目标。');
    return p;
  };
  const patch=goal==='variants'?null:changes(goal);
  const descriptions={
    forward:'适度抬高轨道音量，减小空间感',clear:'增加清晰度，减少浑浊感',warm:'增加厚度，柔化高频',tight:'缩短空间感，增强动态控制',
    space:'增加混响空间',wide:'增强声像宽度',echo:'提高所选句尾的延迟发送',variants:'保存靠前、清晰、空间三个混音场景，当前声音保持不变'
  };
  const variants=goal==='variants'?['forward','clear','space'].map(k=>({name:p42Styles[k],patch:changes(k)})):null;
  const lanes=patch?.automation?Object.entries(patch.automation).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(t.automation?.[k])).map(([k])=>auLanes[k].name):[];
  const note=variants?descriptions.variants:bounds?'仅调整 '+mmss(bounds[0])+' – '+mmss(bounds[1])+' 的'+lanes.join('、')+'自动化，已有锁定点受保护。':rackNotes[0]||descriptions[goal];
  const warning=(t.fxBypass||state.fxBypass)?'效果已旁通，需恢复后才能听到效果。':bounds?'混响和延迟发送需要轨道上有对应效果器。':'';
  return {id:crypto.randomUUID(),owner:projects.session,rev:projects.session.rev,t,patch,variants,goal,bounds,note,warning};
}
function assistantApply42(plan,ai=false){
  if(!plan||plan.owner!==projects.session||plan.rev!==projects.session.rev||!state.tracks.includes(plan.t)||plan.t.locked||state.recording||state.busy||editHistory.pending)throw Error('工程已变化，请重新预览。');
  const t=plan.t;
  if(plan.variants&&state.mixScenes.length+plan.variants.length>MIX_SCENE_LIMIT)throw Error('场景已满，请先留出三个空位。');
  const scenes=plan.variants?.map(v=>{
    const scene=mixSceneCapture('制作助手 · '+v.name);
    Object.assign(scene.tracks.find(x=>x.id===t.id),historyClone(v.patch));return scene;
  });
  historyAction('制作助手 · '+p42Styles[plan.goal],()=>{
    if(scenes)state.mixScenes=[...state.mixScenes,...scenes];
    else Object.assign(t,historyClone(plan.patch));
  });
  proposal42=null;
  if(ai)mcpMarkEdit();
  if(!scenes&&state.playing)refreshTrackSound(t);
  mcpRepaint();
  return {applied:true,goal:plan.goal,trackId:t.id,scenes:scenes?.map(s=>s.name)||[]};
}
function assistMarkup42(){
  return '<div class="p42Cols"><section class="p42Block"><h3>本机指令</h3>'+
    '<label class="field">想怎么调整？<textarea id="p42Request" rows="3" maxlength="200" placeholder="例如，把第二段副歌的空间感拉大一点"></textarea></label>'+
    '<div class="p42Tags">'+Object.entries(p42Styles).map(([key,name])=>'<button class="chip" data-p42-goal="'+key+'">'+name+'</button>').join('')+'</div>'+
    '<label><input type="checkbox" id="p42Range" '+(room.range?'checked':'disabled')+'> 只调整时间线选区</label>'+
    '<button class="primary" id="p42Plan">预览调整</button><small>本机按上面的关键词生成可撤回的修改。需要多步处理或诊断时，可连接已授权的 AI 客户端。</small></section>'+
    '<section class="p42Block"><h3>待应用的调整</h3><div id="p42PlanInfo" role="status">选择一个目标或输入指令。预览只列出改动，不会写入工程。</div>'+
    '<div class="p42Line"><button id="p42Apply" class="primary" disabled>应用调整</button><button class="chip" id="p42Scenes">场景对比</button></div>'+
    '<button class="secondary" id="p42Mcp">本机 MCP 授权与分析</button></section></div>';
}
function bindAssist42(t){
  let plan=null;
  const info=$('p42PlanInfo'),apply=$('p42Apply'),input=$('p42Request');
  const invalidate=()=>{plan=null;apply.disabled=true;info.textContent='点预览查看改动。'};
  input.oninput=$('p42Range').onchange=invalidate;
  for(const b of all('[data-p42-goal]'))b.onclick=()=>{input.value=b.textContent;invalidate();$('p42Plan').click()};
  $('p42Plan').onclick=()=>{
    invalidate();
    try{
      plan=assistantPlan42(t,input.value,$('p42Range').checked?room.range:null);
      const p=plan.patch,extra=[];
      if(p?.volume!=null)extra.push('音量 '+Math.round(t.volume*100)+'% → '+Math.round(p.volume*100)+'%');
      if(p?.macro)for(const [key,v] of Object.entries(p.macro))if(trackMacro(t)[key]!==v)extra.push(ccTargets42[key]+' '+trackMacro(t)[key]+' → '+v);
      if(p?.rack)extra.push('仅修改这条轨道的独立效果链');
      info.innerHTML='<b>'+esc(t.name)+' · '+p42Styles[plan.goal]+'</b><p>'+esc(plan.note)+'</p>'+extra.map(v=>'<div>'+esc(v)+'</div>').join('')+'<small>'+esc(plan.warning)+'</small>';
      apply.disabled=false;
    }catch(e){info.textContent=e.message}
  };
  apply.onclick=()=>{
    try{const r=assistantApply42(plan);info.textContent=r.scenes.length?'已保存三个版本，可进入场景对比。':'已应用，可用撤回按钮恢复。';apply.disabled=true}
    catch(e){info.textContent=e.message}
  };
  $('p42Scenes').onclick=mixScenePanel;$('p42Mcp').onclick=()=>producer42Tool('mcp',t);
}
async function producerMcp42(tool,args,fields,verify){
  if(tool==='hepai_mix_overview'){
    fields('session');
    return {enabled:!!state.fx.mix40?.on,buses:mix40Safe(state.fx.mix40),scenes:state.mixScenes.map(x=>({id:x.id,name:x.name})),
      sections:(state.vocalPlan?.rows||[]).map(x=>({start:x.start,kind:x.kind,name:x.name})),
      tracks:state.tracks.map(t=>({trackId:t.id,group:mix40Group(t),route64:storedRoute64(t.route64),macro:trackMacro(t),devices:rackForTrack(t)?.devices.map(x=>x.type)||[]}))};
  }
  if(tool==='hepai_mix_propose'){
    fields('session','trackId','goal','start','end');
    if(!Object.hasOwn(p42Styles,args.goal))throw Error('请选择受支持的混音目标。');
    const t=state.tracks.find(x=>x.id===args.trackId),span=args.start===undefined&&args.end===undefined?null:[args.start,args.end];
    const p=assistantPlan42(t,args.goal,span);p.grant=mcpLocal.session;proposal42=p;
    return {proposalId:p.id,goal:p.goal,range:p.bounds,note:p.note,warning:p.warning,volume:p.patch?.volume,macros:p.patch?.macro};
  }
  if(tool==='hepai_mix_apply'){
    fields('session','proposalId');
    if(!proposal42||proposal42.id!==args.proposalId||proposal42.grant!==mcpLocal.session)throw Error('请先在当前授权下重新预览。');
    return assistantApply42(proposal42,true);
  }
  if(tool==='hepai_mix_bus'){
    fields('session','group','level','comp','drive','echo','verb','mute');
    if(!mix40Keys.includes(args.group))throw Error('请选择有效分组。');
    const cfg=mix40Safe(state.fx.mix40),g=cfg.groups[args.group];
    let changed=false;
    for(const k of ['level','comp','drive','echo','verb','mute'])if(Object.hasOwn(args,k)){
      const n=args[k];
      if(k==='mute'?typeof n!=='boolean':!Number.isFinite(n)||(k==='level'?n< -24||n>12:n<0||n>100))throw Error('总线参数超出范围。');
      g[k]=n;changed=true;
    }
    if(!changed)throw Error('请指定至少一项改动。');
    cfg.on=true;cfg.post=0;
    historyAction('AI · '+mix40Names[args.group]+'总线',()=>mix40Set(cfg));mcpMarkEdit();mcpRepaint();return {group:args.group,settings:g};
  }
  if(tool==='hepai_creative_draft'){
    fields('session','trackId','mode','start','end','repeats','division','shift');
    const t=state.tracks.find(x=>x.id===args.trackId);
    if(!t||!vfIsTake(t)||t.locked||!['tail','reply','harmony','double','pads','morph'].includes(args.mode))throw Error('请选择正式人声和编排类型。');
    const [a,b]=assistantRegion42('',[args.start,args.end]);
    if(b-a>32||a<t.offset-.001||b>t.offset+trackDuration(t)+.001)throw Error('选区应位于人声音轨内，最长 32 秒。');
    for(const [k,lo,hi] of [['repeats',1,6],['division',1,4],['shift',-5,5]])if(args[k]!==undefined&&(!Number.isInteger(args[k])||args[k]<lo||args[k]>hi))throw Error('创意参数超出范围。');
    verify();if(!openCreative41(t,args))throw Error('编排草稿无法打开。');
    return {opened:true,committed:false,detail:'请在合拍试听并确认，尚未改写音轨。'};
  }
  throw Error('未知制作工具。');
}
