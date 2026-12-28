// New recordings store their own full rack. The input remembers only a
// factory ID and bypass flag per part and input, never a shared rack.
const harmonyVoices=[
  {id:'air',name:'轻空灵',hint:'轻唱、长音。留住气息，尾音轻轻散开。',output:-2.5,items:[
    ['filter',{hp:138,lp:18400}],
    ['eq',{low:-1.5,mid:-2,freq:2950,q:.9,high:2}],
    ['compressor',{threshold:-23,ratio:2.2,attack:22,release:150,makeup:2}],
    ['deesser',{hz:7450,amount:5,sensitivity:51}],
    ['chorus',{rate:.3,depth:2.2,width:84,mix:15}],
    ['reverb',{type:2,seconds:2.15,preMs:43,lp:9300,mix:19}]
  ]},
  {id:'breath',name:'贴耳气声',hint:'近距离耳语。保留气口，短混响收住字尾。',output:-3.5,items:[
    ['filter',{hp:116,lp:17300}],
    ['plosive',{freq:125,depth:4,q:.8,sensitivity:40}],
    ['compressor',{threshold:-27,ratio:2.8,attack:13,release:100,makeup:4}],
    ['eq',{low:-1,mid:-1.5,freq:480,q:1,high:1.5}],
    ['deesser',{hz:6950,amount:6.5,sensitivity:57}],
    ['doubler',{time:11,width:63,mix:12}],
    ['reverb',{type:0,seconds:.55,preMs:20,lp:7600,mix:9}]
  ]},
  {id:'glint',name:'星光高叠',hint:'高和声。薄薄叠一层高八度，适合副歌尾字。',output:-2,items:[
    ['filter',{hp:180,lp:15900}],
    ['eq',{low:-2.5,mid:-2.5,freq:3480,q:1.1,high:.5}],
    ['compressor',{threshold:-23,ratio:2.5,attack:16,release:145,makeup:2.5}],
    ['pitch',{semitones:12,cents:0,grain:48,mix:14}],
    ['deesser',{hz:7900,amount:6,sensitivity:55}],
    ['chorus',{rate:.45,depth:3.2,width:94,mix:18}],
    ['reverb',{type:1,seconds:2.45,preMs:48,lp:8850,mix:23}]
  ]},
  {id:'velvet',name:'丝绒低和声',hint:'低声部铺底。保留胸声，压住低中频的浑浊。',output:-3,items:[
    ['filter',{hp:77,lp:12200}],
    ['eq',{low:-1,mid:-3,freq:280,q:1.05,high:-.5}],
    ['compressor',{threshold:-22,ratio:3.1,attack:24,release:175,makeup:3}],
    ['drive',{drive:4,tone:6950,mix:18}],
    ['doubler',{time:19,width:65,mix:20}],
    ['reverb',{type:1,seconds:1.25,preMs:29,lp:5450,mix:14}]
  ]},
  {id:'spread',name:'宽幅齐唱',hint:'副歌叠唱。分开左右声部，给中间的主唱让位。',output:-1.5,items:[
    ['filter',{hp:132,lp:16500}],
    ['eq',{low:-1.5,mid:-2.5,freq:2420,q:.85,high:1}],
    ['compressor',{threshold:-24,ratio:3,attack:13,release:110,makeup:3}],
    ['deesser',{hz:7100,amount:5,sensitivity:48}],
    ['doubler',{time:24,width:98,mix:38}],
    ['chorus',{rate:.55,depth:2.8,width:90,mix:13}],
    ['reverb',{type:1,seconds:1.35,preMs:32,lp:7950,mix:15}]
  ]},
  {id:'mist',name:'云雾长尾',hint:'远景空灵和声。附点回声接大厅混响，适合句间留白。',output:-1.5,items:[
    ['filter',{hp:172,lp:14500}],
    ['eq',{low:-2,mid:-3,freq:2730,q:.85,high:1.5}],
    ['compressor',{threshold:-24,ratio:2.4,attack:26,release:195,makeup:3}],
    ['deesser',{hz:6850,amount:6,sensitivity:52}],
    ['chorus',{rate:.2,depth:4.4,width:96,mix:23}],
    ['delay',{time:3,feedback:27,lp:5350,width:95,mix:14}],
    ['reverb',{type:2,seconds:3.8,preMs:60,lp:7100,mix:32}]
  ]}
];
const harmonyRole=role=>/和声|和聲|和音|叠唱|疊唱|harmon(?:y|ies)|backing vocal/i.test(role||'');
const harmonyVoice=id=>harmonyVoices.find(x=>x.id===id);
function harmonyRack(id){
  const recipe=harmonyVoice(id);
  if(!recipe)return null;
  return {name:recipe.name,mix:100,output:recipe.output,devices:recipe.items.map(([type,params],i)=>({
    id:'harmony_'+id+'_'+i,type,enabled:true,...rackDepthSpec(type),params:rackDeviceParams(type,params)
  }))};
}
function harmonyOptionRack(value){
  return value?.startsWith('harmony:')?harmonyRack(value.slice(8)):null;
}
function harmonyTrackOptions(){
  return '<optgroup label="和声预设">'+harmonyVoices.map(v=>'<option value="harmony:'+v.id+'">'+v.name+'</option>').join('')+'</optgroup>';
}
function safeHarmonySettings(raw){
  const result={};
  if(!raw||typeof raw!=='object')return result;
  for(const [role,channels] of Object.entries(raw)){
    if(!harmonyRole(role)||role.length>80||!Array.isArray(channels))continue;
    const slots=channels.slice(0,2).map(v=>harmonyVoice(v?.id)?{id:v.id,bypass:v.bypass===true}:null);
    if(slots.some(Boolean))result[role]=slots;
    if(Object.keys(result).length>=32)break;
  }
  return result;
}
function harmonyArm(ch,role=armedRoles()[ch]){
  return harmonyRole(role)?room.harmony?.[role]?.[ch]:null;
}
function harmonyInput(ch,role){
  return harmonyVoice(harmonyArm(ch,role)?.id);
}
function armFxOff(ch,role){
  return harmonyArm(ch,role)?.bypass??!!room.armBypass?.[ch];
}
function harmonyLane(role,ch){
  if(!harmonyRole(role))return '<em data-arm-singer="'+ch+'"></em>';
  return '<select data-harmony-arm="'+ch+'" aria-label="输入 '+(ch+1)+' · '+esc(role)+'预设"><option value="">和声预设</option>'+
    harmonyVoices.map(v=>'<option value="'+v.id+'">'+v.name+'</option>').join('')+'</select>';
}
function paintHarmonyInputs(){
  const button=$('roomHarmony'),armed=armedRoles();
  const slots=armed.map((role,ch)=>({ch,role})).filter(s=>harmonyRole(s.role));
  button.hidden=!slots.length;
  button.disabled=!!state.recording||state.busy;
  if(!slots.length)return;
  const choices=slots.map(({ch,role})=>harmonyInput(ch,role));
  button.dataset.active=String(choices.some(Boolean));
  const summary=choices.length===1?choices[0]?.name:choices.some(Boolean)?'分路':'';
  button.querySelector('span').textContent=summary?' · '+summary:'';
  button.title=slots.map(({role},i)=>role+' · '+(choices[i]?.name||'跟随原方案')).join(' / ')+'。仅用于新录和声，干声保留。';
  for(const el of all('[data-harmony-arm]',$('roomLanes'))){
    const voice=harmonyInput(+el.dataset.harmonyArm);
    el.value=voice?.id||'';el.disabled=button.disabled;
    el.title=(voice?voice.name+' · '+voice.hint:'跟随原方案，点击选择和声预设')+' 仅用于新录音。';
  }
}
function setHarmonyInput(ch,id){
  const role=armedRoles()[ch];
  if(!harmonyRole(role)||state.busy||state.recording||(id&&!harmonyVoice(id)))return;
  room.harmony??={};
  const choices=room.harmony[role]??=[null,null];
  choices[ch]=id?{id,bypass:false}:null;
  if(!choices.some(Boolean))delete room.harmony[role];
  paintHarmonyInputs();paintArmSwitches();
  projectSettingsChanged('和声预设');
}
function harmonyPanel(){
  const slots=armedRoles().map((role,ch)=>({role,ch})).filter(s=>harmonyRole(s.role));
  if(!slots.length||state.busy||state.recording)return;
  const draft=slots.map(({role,ch})=>harmonyInput(ch,role)?.id||'');
  let current=0;
  const options=[...harmonyVoices,{id:'',name:'跟随原方案',hint:'使用项目里的歌手、分段或全曲设置。'}];
  modal('和声预设','<div class="harmonyPanel"><div class="harmonyChannels">'+slots.map(({role,ch},i)=>
    '<button type="button" data-harmony-slot="'+i+'">输入 '+(ch+1)+' · '+esc(role)+'<b></b></button>').join('')+'</div>'+
    '<div class="harmonyGrid">'+options.map(v=>'<button type="button" data-harmony-pick="'+v.id+'"><b>'+v.name+'</b><span>'+v.hint+'</span></button>').join('')+'</div>'+
    '<p class="hint">'+(state.fxBypass?'全曲效果已关闭，恢复效果后可听到和声处理。':'用于新录音的回听和导出，保留麦克风干声。重录沿用原轨设置。')+'</p>'+
    '<div class="foot"><button id="harmonyCancel" class="secondary">取消</button><button id="harmonyApply" class="primary">应用到新录音</button></div></div>');
  const tabs=all('[data-harmony-slot]'),cards=all('[data-harmony-pick]');
  function paint(){
    tabs.forEach((tab,i)=>{
      tab.setAttribute('aria-pressed',String(i===current));
      tab.querySelector('b').textContent=harmonyVoice(draft[i])?.name||'跟随原方案';
    });
    cards.forEach(card=>card.setAttribute('aria-pressed',String(card.dataset.harmonyPick===draft[current])));
  }
  tabs.forEach((tab,i)=>tab.onclick=()=>{current=i;paint()});
  cards.forEach(card=>card.onclick=()=>{draft[current]=card.dataset.harmonyPick;paint()});
  $('harmonyCancel').onclick=closePanel;
  $('harmonyApply').onclick=()=>{
    slots.forEach(({ch,role},i)=>{if(draft[i]!==(harmonyInput(ch,role)?.id||''))setHarmonyInput(ch,draft[i])});
    closePanel();
  };
  paint();
}
