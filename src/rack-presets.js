// A rack is plain data. The project, clipboard and personal library never share
// mutable device or parameter objects, nor do they store audio or graph nodes.
const rackPresetStoreKey='rapsync.rack.presets.v1';
// Local starting points change one slot only. The three choices are explicit
// settings, so revisiting one is repeatable and never stacks extra gain.
const rackQuickChoices={
  filter:[
    ['轻去轰鸣',{hp:64,lp:19000,resonance:.7,trim:0}],
    ['清理近讲',{hp:128,lp:17200,resonance:.8,trim:0}],
    ['电话窄频',{hp:415,lp:3450,resonance:1.1,trim:0}]
  ],
  eq:[
    ['温暖厚声',{low:2.5,mid:-1.5,high:-1,freq:3400,q:.9}],
    ['突出咬字',{low:-1.5,mid:3,high:.5,freq:2650,q:1.15}],
    ['清亮高音',{low:-1,mid:-2,high:3.5,freq:390,q:.8}]
  ],
  compressor:[
    ['保留起音',{threshold:-19,ratio:2.1,attack:32,release:155,makeup:1.5}],
    ['稳住主唱',{threshold:-23,ratio:3.2,attack:13,release:115,makeup:3}],
    ['紧凑快嘴',{threshold:-26,ratio:5.4,attack:3.5,release:65,makeup:4.5}]
  ],
  deesser:[
    ['轻收齿音',{hz:7200,amount:3.5,sensitivity:39}],
    ['压住嘶声',{hz:6350,amount:8,sensitivity:65}],
    ['柔化高频',{hz:8900,amount:6.5,sensitivity:55}]
  ],
  plosive:[
    ['轻收爆破',{freq:120,depth:4,q:.7,sensitivity:46}],
    ['近讲修复',{freq:105,depth:8,q:.85,sensitivity:58}],
    ['强力防喷',{freq:145,depth:12,q:1.1,sensitivity:70}]
  ],
  drive:[
    ['微暖',{drive:4,tone:12800,mix:22}],
    ['磁带染色',{drive:12,tone:6850,mix:51}],
    ['毛边失真',{drive:24,tone:4600,mix:75}]
  ],
  doubler:[
    ['贴近中间',{time:7,width:38,mix:21}],
    ['左右展开',{time:19,width:94,mix:43}],
    ['错落叠唱',{time:39.5,width:86,mix:56}]
  ],
  reverb:[
    ['近场小屋',{type:0,seconds:.5,preMs:16,lp:6400,mix:13}],
    ['明亮板式',{type:1,seconds:1.75,preMs:42,lp:11200,mix:24}],
    ['空旷大厅',{type:2,seconds:3.85,preMs:67,lp:7300,mix:37}]
  ],
  delay:[
    ['短促回弹',{time:0,feedback:9,lp:6800,width:24,mix:18}],
    ['左右对答',{time:2,feedback:47,lp:7200,width:100,mix:29}],
    ['远处回声',{time:4,feedback:59,lp:3550,width:80,mix:32}]
  ],
  chorus:[
    ['轻柔铺底',{rate:.45,depth:2,width:58,mix:19}],
    ['宽阔副歌',{rate:.8,depth:5.5,width:98,mix:36}],
    ['水波晃动',{rate:2.1,depth:8.2,width:88,mix:49}]
  ],
  lofi:[
    ['旧唱片',{bits:11,hp:100,lp:8000,mix:60}],
    ['收音机',{bits:8,hp:380,lp:3300,mix:87}],
    ['像素颗粒',{bits:5,hp:140,lp:5600,mix:80}]
  ],
  tremolo:[
    ['缓慢呼吸',{rate:.55,depth:34,shape:0}],
    ['摇摆起伏',{rate:2.5,depth:60,shape:1}],
    ['断续切片',{rate:6,depth:90,shape:2}]
  ],
  gate:[
    ['保留气息',{threshold:-57,release:270,range:16}],
    ['清理句间',{threshold:-43,release:125,range:38}],
    ['利落收尾',{threshold:-31,release:50,range:60}]
  ],
  limiter:[
    ['轻拦峰值',{drive:.5,ceiling:-1,softness:22}],
    ['圆润靠前',{drive:3.5,ceiling:-1.5,softness:71}],
    ['硬朗有力',{drive:6,ceiling:-2,softness:16}]
  ],
  pitch:[
    ['低八度',{semitones:-12,cents:0,grain:76,mix:100}],
    ['微偏叠声',{semitones:0,cents:12,grain:55,mix:38}],
    ['高八度',{semitones:12,cents:0,grain:42,mix:100}]
  ],
  formant:[
    ['低沉厚嗓',{vowel:3,shift:-5,focus:65,mix:54}],
    ['开口明亮',{vowel:0,shift:2,focus:47,mix:42}],
    ['卡通尖嗓',{vowel:2,shift:7,focus:82,mix:73}]
  ],
  vibrato:[
    ['轻轻颤尾',{rate:5,depth:14,mix:100}],
    ['放慢摇晃',{rate:1.5,depth:54,mix:95}],
    ['快速抖动',{rate:8,depth:86,mix:100}]
  ],
  flanger:[
    ['细微扫动',{rate:.15,time:1.5,depth:42,polarity:0,mix:21}],
    ['喷气滑过',{rate:.35,time:4,depth:95,polarity:0,mix:49}],
    ['空心旋涡',{rate:1.2,time:2.5,depth:78,polarity:1,mix:44}]
  ],
  phaser:[
    ['缓慢起伏',{rate:.2,freq:580,depth:47,stages:0,mix:32}],
    ['旋转水波',{rate:.65,freq:1150,depth:83,stages:1,mix:50}],
    ['深度扫频',{rate:1.4,freq:1650,depth:92,stages:3,mix:48}]
  ],
  autopan:[
    ['来回漂移',{rate:.15,depth:56,shape:0,center:0}],
    ['左右追逐',{rate:1.5,depth:93,shape:1,center:0}],
    ['交替跳切',{rate:4,depth:100,shape:2,center:0}]
  ],
  ringmod:[
    ['轻微沙哑',{freq:28,shape:0,mix:23}],
    ['机械嗓音',{freq:92,shape:1,mix:73}],
    ['金属铃声',{freq:485,shape:0,mix:90}]
  ],
  autowah:[
    ['轻推元音',{freq:480,q:2.5,sensitivity:45,depth:50,mix:33}],
    ['弹跳哇音',{freq:670,q:5,sensitivity:63,depth:86,mix:72}],
    ['尖亮扫动',{freq:1270,q:8,sensitivity:73,depth:92,mix:61}]
  ],
  parametric:[
    ['减轻闷声',{freq:310,gain:-3.5,q:1.2}],
    ['提亮咬字',{freq:2850,gain:3,q:1}],
    ['收住刺耳',{freq:4250,gain:-5,q:4.5}]
  ],
  resonance:[
    ['人声齿刺',{freq:5200,depth:4.5,q:7,sensitivity:55}],
    ['房间共鸣',{freq:820,depth:6,q:5,sensitivity:48}],
    ['尖峰保护',{freq:3650,depth:8,q:10,sensitivity:63}]
  ],
  tilt:[
    ['温暖偏暗',{freq:740,tilt:-4,trim:-1}],
    ['清晰通透',{freq:1150,tilt:3,trim:0}],
    ['轻薄明亮',{freq:1700,tilt:7,trim:-2}]
  ],
  exciter:[
    ['一点光泽',{freq:4900,drive:5,amount:23}],
    ['突出字头',{freq:2850,drive:9,amount:45}],
    ['高频闪烁',{freq:6200,drive:16,amount:59}]
  ],
  tape:[
    ['轻微染色',{drive:3,warmth:34,wow:7,mix:48}],
    ['温暖老歌',{drive:8,warmth:68,wow:32,mix:78}],
    ['走带不稳',{drive:12,warmth:82,wow:87,mix:96}]
  ],
  wavefold:[
    ['轻咬边缘',{fold:2,bias:0,tone:9400,mix:19}],
    ['砂砾质感',{fold:4,bias:-18,tone:5700,mix:41}],
    ['撕裂电流',{fold:8,bias:37,tone:3550,mix:68}]
  ],
  cabinet:[
    ['桌面音箱',{model:0,body:44,air:36,mix:75}],
    ['排练室',{model:2,body:74,air:52,mix:89}],
    ['街头喊话',{model:3,body:29,air:69,mix:100}]
  ],
  width:[
    ['合到中央',{width:0,bass:180,balance:0}],
    ['收紧低频',{width:105,bass:350,balance:0}],
    ['铺满左右',{width:176,bass:130,balance:0}]
  ],
  haas:[
    ['轻微展开',{time:6,side:1,level:-1}],
    ['左侧靠后',{time:19,side:0,level:-3}],
    ['右侧靠后',{time:26,side:1,level:-4}]
  ],
  slap:[
    ['贴脸反射',{time:57,lp:8400,pan:0,mix:16}],
    ['复古回弹',{time:112,lp:3900,pan:-26,mix:29}],
    ['右侧应答',{time:201,lp:5900,pan:78,mix:38}]
  ],
  multitap:[
    ['三连回声',{pattern:1,time:1,decay:63,width:74,mix:26}],
    ['切分对答',{pattern:2,time:2,decay:76,width:97,mix:31}],
    ['渐密尾音',{pattern:3,time:1,decay:85,width:82,mix:39}]
  ],
  resonator:[
    ['低沉共鸣',{freq:245,q:6,spread:12,mix:28}],
    ['空瓶回响',{freq:740,q:18,spread:7,mix:56}],
    ['玻璃质感',{freq:1890,q:25,spread:5,mix:45}]
  ],
  slicer:[
    ['柔和反拍',{time:0,pattern:1,length:72,depth:61,swing:0}],
    ['弹跳切分',{time:1,pattern:2,length:54,depth:87,swing:28}],
    ['三连碎切',{time:2,pattern:3,length:36,depth:98,swing:0}]
  ]
};
const rackPresetKeys=['name','devices','mix','output'];
const rackPresetObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const rackPresetOwn=(o,key)=>Object.prototype.hasOwnProperty.call(o,key);
const rackPresetIdOK=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,72}$/.test(id);
const rackPresetHasType=type=>typeof type==='string'&&rackPresetOwn(rackTypes,type);
let rackPresetSequence=0;
function newRackPresetId(prefix){
  const unique=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'_'+(++rackPresetSequence).toString(36)+'_'+Math.random().toString(36).slice(2,10);
  return prefix+'_'+unique;
}
function rackPresetName(name){
  if(typeof name!=='string')return '';
  const s=name.trim().normalize('NFC');
  return s.length<=48&&!/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/.test(s)?s:'';
}
function rackPresetComparable(name){return name.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')}
function rackDeviceParams(type,values){
  const out={};
  for(const spec of rackTypes[type].params){
    const value=values?.[spec.key];
    const v=Number.isFinite(value)?clamp(value,spec.min,spec.max):spec.default;
    const stepped=spec.step>0?spec.min+spec.step*Math.round((v-spec.min)/spec.step):v;
    out[spec.key]=clamp(Number(stepped.toFixed(6)),spec.min,spec.max);
  }
  return out;
}
const rackCutType=type=>type==='plosive'||type==='resonance';
const rackDepthSpec=type=>rackCutType(type)?{depthDb:true}:{};
function makeRackDevice(type,params={}){
  if(!rackPresetHasType(type))throw Error('此版本无法使用该效果器。');
  return {id:newRackPresetId('fx'),type,enabled:true,...rackDepthSpec(type),params:rackDeviceParams(type,params)};
}
function readRackShape(raw,strict){
  if(!rackPresetObject(raw)||!Array.isArray(raw.devices)||raw.devices.length>16)return null;
  if(strict&&Object.keys(raw).some(k=>!rackPresetKeys.includes(k)))return null;
  const name=(!strict&&(raw.name===undefined||raw.name===''))?'自定义':rackPresetName(raw.name);
  const mix=!strict&&raw.mix===undefined?100:raw.mix,output=!strict&&raw.output===undefined?0:raw.output;
  if(!name||!Number.isFinite(mix)||mix<0||mix>100||!Number.isFinite(output)||output< -18||output>6)return null;
  const devices=[],ids=new Set();
  for(const d of raw.devices){
    if(!rackPresetObject(d)||!rackPresetHasType(d.type))return null;
    if(rackPresetOwn(d,'depthDb')&&(!rackCutType(d.type)||d.depthDb!==true))return null;
    if(strict&&Object.keys(d).some(k=>!['id','type','enabled','params','depthDb'].includes(k)))return null;
    const id=!strict&&d.id===undefined?newRackPresetId('fx'):d.id;
    const enabled=!strict&&d.enabled===undefined?true:d.enabled;
    const params=!strict&&d.params===undefined?{}:d.params;
    if(!rackPresetIdOK(id)||ids.has(id)||typeof enabled!=='boolean'||!rackPresetObject(params))return null;
    const specs=rackTypes[d.type].params;
    if(Object.keys(params).some(k=>!specs.some(spec=>spec.key===k)))return null;
    for(const spec of specs){
      if(!strict&&!rackPresetOwn(params,spec.key))continue;
      const value=params[spec.key];
      if(!Number.isFinite(value)||value<spec.min-1e-8||value>spec.max+1e-8||(spec.options&&!Number.isInteger(value)))return null;
    }
    ids.add(id);
    devices.push({id,type:d.type,enabled,...(d.depthDb?rackDepthSpec(d.type):{}),params:rackDeviceParams(d.type,params)});
  }
  return {name,devices,mix,output};
}
function safeRack(raw){return readRackShape(raw,false)}

// The legacy profile uses parallel sends. Convert their gain to a wet/dry
// ratio and restore the lost dry gain when rendering through a serial rack.
// The original profile stays intact while the rack remains fully editable.
function rackFromProfile(p,fx,t){
  if(!p||t?.profile==='dry')return {name:'空白效果链',devices:[],mix:100,output:0};
  const f=safeFX(fx);
  const order=Array.isArray(t?.pluginChain)?safeFX({chain:t.pluginChain}).chain:f.chain;
  const [level,,hp,roomLift,delayLift]=profileLayer(t||{role:'主唱'},p);
  const devices=[],key=String(p.id||'voice').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,40);
  const add=(type,params,enabled=true)=>{
    const d={id:'profile_'+key+'_'+devices.length,type,enabled,params:rackDeviceParams(type,params)};
    devices.push(d);return d;
  };
  let output=level;
  const send=(type,params,db,enabled)=>{
    const gain=Math.pow(10,db/20);
    const d=add(type,{...params,mix:100*gain/(1+gain)},enabled);
    if(enabled)output-=20*Math.log10(Math.max(.01,1-d.params.mix/100));
  };
  for(const token of order){
    if(token==='input')add('filter',{hp:Math.max(p.hp,hp),lp:20000,resonance:.707,trim:f.trim});
    if(token==='eq'){
      // Two independent bells keep both the body and presence controls editable.
      const [[body,a,q1],[focus,b,q2],[,air]]=p.eq;
      if(body>=180&&(a||p.id==='vf_neutral'))add('eq',{low:0,mid:a,freq:body,q:q1,high:0});
      add('eq',{low:body<180?a:0,mid:b,freq:focus,q:q2,high:air+f.tone});
    }
    if(token==='deesser')add('deesser',{hz:p.ess.hz,amount:p.ess.maxDb,sensitivity:45});
    if(token==='compressor'){
      // The original compressor applies adaptive phrase gain after the chain.
      // Bake it into the editable makeup dial so a converted preset keeps
      // its level even after exporting to a different project.
      const level=typeof t?.buffer?.getChannelData==='function'?phraseLevel(t.buffer):-18;
      const compensation=clamp((level+3-p.comp.threshold)*(1-1/p.comp.ratio)*.61,0,5);
      add('compressor',{...p.comp,threshold:p.comp.threshold-f.control,makeup:p.comp.makeup+compensation});
    }
    if(token==='saturation'){
      // The original is entirely waveshaped. Blending the undelayed dry input
      // with the oversampled path causes frequency-dependent cancellation.
      // Remove the rack drive's extra 0.4 dB of gain per dB of drive.
      const d=add('drive',{drive:p.drive,tone:20000,mix:100});
      output-=.4*d.params.drive;
    }
    if(token==='tone'&&hp)add('filter',{hp:20,lp:hp>=160?6400:9300,resonance:.707,trim:0});
    if(token==='doubler')send('doubler',{time:16,width:f.width*.32},(p.id==='vf_neutral'?-24:-13)+(t?.vocalRow?.double||0),true);
    if(token==='reverb'){
      const r=p.reverb,enabled=f.space> -36;
      send('reverb',{type:({room:0,plate:1,hall:2})[r.type],seconds:r.seconds,preMs:r.preMs,lp:r.lp},
        r.sendDb+roomLift+(enabled?f.space:0),enabled);
    }
    if(token==='delay'){
      const e=p.delay,enabled=f.echo> -36;
      const times=['1/32','1/16','1/8','1/8D','1/4','1/2'];
      let time=times.indexOf(e.time);
      if(time<0){
        const ms=parseFloat(e.time),beat=60000/(Number.isFinite(t?.bpm)&&t.bpm>0?t.bpm:96);
        const distance=[.125,.25,.5,.75,1,2].map(v=>Math.abs(beat*v-ms));
        time=distance.indexOf(Math.min(...distance));
      }
      send('delay',{time,feedback:e.feedback,lp:Math.min(5100,p.reverb.lp*.71),width:f.width*.49},
        e.sendDb+delayLift+(enabled?f.echo:0),enabled);
    }
  }
  return {name:rackPresetName(p.artist+' · '+p.style)||'自定义',devices,mix:100,
    output:devices.some(d=>d.enabled)?clamp(Math.round((output+(t?.vocalRow?.level||0))*10)/10,-18,6):0};
}

// Keep the stock recipes distinct and editable. Fixed recipe IDs make it
// possible to revisit an audition without changing the device selection.
function rackStarters(){
  function preset(key,name,hint,output,items){
    return {id:'starter_'+key,name,hint,mix:100,output,devices:items.map(([type,params],i)=>({
      id:'s_'+key+'_'+i,type,enabled:true,...rackDepthSpec(type),params:rackDeviceParams(type,params)
    }))};
  }
  return [
    preset('close','贴耳主唱','收住低频，让每个字更靠前。',.5,[
      ['filter',{hp:82,lp:19000}],['eq',{low:-1.5,mid:2.2,freq:3200,q:.95,high:1.7}],
      ['deesser',{hz:7100,amount:4.5,sensitivity:53}],['compressor',{threshold:-21,ratio:2.7,attack:18,release:115,makeup:2.5}],
      ['reverb',{type:0,seconds:.42,preMs:25,lp:7300,mix:7}]
    ]),
    preset('tape','旧磁带','暖一点，暗一点，音尾轻轻晃动。',1,[
      ['filter',{hp:58,lp:13400}],['eq',{low:1.5,mid:-1.2,freq:440,q:.85,high:-1.8}],
      ['drive',{drive:7,tone:6900,mix:43}],['chorus',{rate:.28,depth:2.1,width:46,mix:14}],
      ['delay',{time:1,feedback:12,lp:3250,width:26,mix:8}]
    ]),
    preset('phone','电话留言','窄频、颗粒感，适合开场和插句。',-1,[
      ['filter',{hp:425,lp:3290,resonance:1.1}],['eq',{low:0,mid:4,freq:1620,q:1.4,high:0}],
      ['drive',{drive:13,tone:3600,mix:51}],['lofi',{bits:8,hp:350,lp:3400,mix:62}],
      ['reverb',{type:0,seconds:.33,preMs:8,lp:4000,mix:9}]
    ]),
    preset('dream','云端副歌','让长音铺开，尾音留在身后。',2.5,[
      ['filter',{hp:96,lp:19000}],['eq',{low:-2,mid:1.6,freq:3500,q:.7,high:3}],
      ['deesser',{hz:7600,amount:4}],['chorus',{rate:.47,depth:5.9,width:94,mix:23}],
      ['delay',{time:3,feedback:29,lp:5700,width:90,mix:15}],['reverb',{type:2,seconds:3.2,preMs:62,lp:9700,mix:29}]
    ]),
    preset('udg','短冲 UDG','鼓点间留出空隙，咬字短而硬。',-.5,[
      ['filter',{hp:106,lp:17500}],['gate',{threshold:-47,release:78,range:25}],
      ['compressor',{threshold:-24,ratio:4.8,attack:6,release:74,makeup:4}],
      ['drive',{drive:11.5,tone:10400,mix:41}],['eq',{low:-2,mid:2.7,freq:2750,q:1,high:2}],
      ['deesser',{hz:7150,amount:5.5}],['delay',{time:1,feedback:13,lp:5100,width:61,mix:10}],
      ['limiter',{drive:1.5,ceiling:-1.5,softness:48}]
    ]),
    preset('echo','午夜回廊','两台延迟交错，远处还有一道回声。',3,[
      ['filter',{hp:165,lp:12200}],['delay',{time:2,feedback:21,lp:6100,width:28,mix:17}],
      ['delay',{time:4,feedback:46,lp:3600,width:97,mix:24}],['reverb',{type:2,seconds:2.55,preMs:39,lp:5700,mix:24}]
    ]),
    preset('wide','左右叠唱','轻柔的双声部，给正中的主唱留位置。',3.5,[
      ['filter',{hp:145,lp:13200}],['compressor',{threshold:-23,ratio:3.3,attack:22,release:154,makeup:3.5}],
      ['doubler',{time:21,width:100,mix:49}],['chorus',{rate:.78,depth:3.3,width:89,mix:21}],
      ['reverb',{type:1,seconds:1.75,preMs:32,lp:7500,mix:16}]
    ]),
    preset('chop','断续电波','用方波切出节奏，给尾字加跳动感。',2,[
      ['lofi',{bits:7,hp:240,lp:5800,mix:47}],['tremolo',{rate:4,depth:72,shape:2}],
      ['drive',{drive:6,tone:8800,mix:19}],['delay',{time:3,feedback:25,lp:4500,width:90,mix:19}]
    ]),
    preset('glass','清透主歌','削去胸腔闷声，保留气息和字头的亮度。',-.5,[
      ['filter',{hp:81,lp:19400}],['parametric',{freq:325,gain:-3.5,q:1.1}],['resonance',{freq:4200,depth:4,q:7,sensitivity:52}],
      ['compressor',{threshold:-20,ratio:2.3,attack:23,release:110,makeup:2.5}],
      ['tilt',{freq:1250,tilt:2,trim:0}],['exciter',{freq:4050,drive:7,amount:34}],
      ['deesser',{hz:7350,amount:5.5,sensitivity:49}]
    ]),
    preset('reel','旧录像带','让长音轻轻走调，句尾带着一声短回弹。',1,[
      ['tape',{drive:6,warmth:68,wow:56,mix:72}],['vibrato',{rate:1.4,depth:26,mix:92}],
      ['slap',{time:108,lp:4450,pan:-31,mix:23}],['filter',{hp:92,lp:9400,resonance:.85}]
    ]),
    preset('shadow','低八度影子','把一层低沉的声音藏在主唱下面，适合重读字。',0,[
      ['pitch',{semitones:-12,cents:0,grain:75,mix:39}],['formant',{vowel:3,shift:-4,focus:50,mix:24}],
      ['filter',{hp:53,lp:11600}],['drive',{drive:5,tone:7100,mix:30}],
      ['limiter',{drive:2.5,ceiling:-1.5,softness:64}]
    ]),
    preset('halo','高音幻影','叠入高八度，让轻唱像从远处飘回来。',0,[
      ['filter',{hp:145,lp:14100}],['pitch',{semitones:12,cents:-5,grain:45,mix:34}],
      ['formant',{vowel:2,shift:3,focus:46,mix:23}],['chorus',{rate:.55,depth:4,width:93,mix:19}],
      ['reverb',{type:2,seconds:2.75,preMs:58,lp:9400,mix:22}],
      ['limiter',{drive:4,ceiling:-1.5,softness:62}]
    ]),
    preset('shout','街头扩音器','把喊声推到前面，边缘带一点破音。',-1,[
      ['filter',{hp:235,lp:6800}],['wavefold',{fold:3,bias:11,tone:5100,mix:23}],
      ['cabinet',{model:3,body:38,air:66,mix:83}],['slap',{time:79,lp:3650,pan:28,mix:13}],
      ['limiter',{drive:1,ceiling:-1.5,softness:37}]
    ]),
    preset('robot','机械耳语','把低语变成带金属共鸣的机器人声。',0,[
      ['ringmod',{freq:93,shape:0,mix:57}],['resonator',{freq:785,q:9,spread:7,mix:32}],
      ['lofi',{bits:9,hp:175,lp:6700,mix:40}],['reverb',{type:1,seconds:.8,preMs:12,lp:5100,mix:13}],
      ['limiter',{drive:5,ceiling:-1.5,softness:41}]
    ]),
    preset('orbit','环绕飞行','扫频慢慢掠过，整句人声在左右耳之间游走。',0,[
      ['flanger',{rate:.2,time:3.5,depth:86,polarity:0,mix:39}],
      ['phaser',{rate:.35,freq:960,depth:75,stages:2,mix:37}],
      ['autopan',{rate:.25,depth:88,shape:0,center:0}],
      ['delay',{time:3,feedback:26,lp:5300,width:96,mix:13}],
      ['limiter',{drive:5,ceiling:-1.5,softness:49}]
    ]),
    preset('funk','弹跳哇音','重音一来滤波就打开，适合有轻重变化的快嘴。',.5,[
      ['filter',{hp:87,lp:15300}],['autowah',{freq:510,q:4.2,sensitivity:62,depth:76,mix:53}],
      ['tape',{drive:5,warmth:38,wow:7,mix:47}],['cabinet',{model:1,body:61,air:59,mix:30}],
      ['limiter',{drive:1.5,ceiling:-1,softness:53}]
    ]),
    preset('skip','切分回话','把长尾切成短句，再让左右声道轮流回应。',1.5,[
      ['gate',{threshold:-52,release:110,range:16}],
      ['slicer',{time:1,pattern:2,length:56,depth:82,swing:22}],
      ['multitap',{pattern:1,time:1,decay:68,width:97,mix:31}],
      ['tilt',{freq:980,tilt:2.5,trim:0}]
    ]),
    preset('close_flow','近讲快嘴','轻收喷麦，留住字头和胸声，用短房间把人声放在前排。',.5,[
      ['plosive',{freq:108,depth:5,q:.85,sensitivity:38}],['filter',{hp:69,lp:19500}],
      ['eq',{low:0,mid:-1.5,freq:345,q:1.1,high:1}],['compressor',{threshold:-20,ratio:2.6,attack:19,release:85,makeup:2}],
      ['resonance',{freq:3580,depth:3,q:4,sensitivity:45}],['deesser',{hz:7150,amount:4,sensitivity:49}],
      ['reverb',{type:0,seconds:.35,preMs:30,lp:7200,mix:6}]
    ]),
    preset('panorama','超宽和声','让副歌的和声向两侧展开，把低频留在中央。',.5,[
      ['filter',{hp:121,lp:15800}],['haas',{time:14,side:1,level:-1.5}],
      ['width',{width:154,bass:225,balance:3}],['reverb',{type:1,seconds:1.5,preMs:38,lp:8400,mix:16}],
      ['limiter',{drive:0,ceiling:-1,softness:35}]
    ])
  ];
}

// A damaged library is never silently replaced. Reads can still recover valid
// entries. Writes fail with a useful message rather than losing other presets.
function readPersonalRacks(forWrite){
  let data;
  try{data=localStorage.getItem(rackPresetStoreKey)}
  catch{if(forWrite)throw Error('无法访问本机预设库，请先导出预设文件。');return []}
  if(data===null)return [];
  let records;
  try{records=JSON.parse(data)}catch{}
  const invalid=()=>{if(forWrite)throw Error('本机预设库中有无法读取的内容，原数据已保留。请先导出预设文件。')};
  if(!Array.isArray(records)){invalid();return []}
  const result=[],ids=new Set(),names=new Set();
  for(const record of records){
    if(!rackPresetObject(record)){invalid();continue}
    const {id,...data}=record,rack=readRackShape(data,true),key=rack&&rackPresetComparable(rack.name);
    if(!rack||!rackPresetIdOK(id)||ids.has(id)||names.has(key)){invalid();continue}
    ids.add(id);names.add(key);result.push({id,...rack});
  }
  return result;
}
function rackLibrary(){return readPersonalRacks(false)}
function writePersonalRacks(records){
  try{localStorage.setItem(rackPresetStoreKey,JSON.stringify(records))}
  catch{throw Error('无法保存到本机，存储空间可能不足。请先导出预设文件。')}
}
function storeRackPreset(rack,replaceId=null){
  if(!rackPresetName(rack?.name))throw Error('请输入 1 至 48 个字符的预设名称。');
  const value=safeRack(rack);
  if(!value)throw Error('效果链无法保存，请检查设备与旋钮设置。');
  const list=readPersonalRacks(true);
  if(replaceId!==null&&!list.some(x=>x.id===replaceId))throw Error('原预设已移除，请改用另存为。');
  if(list.some(x=>x.id!==replaceId&&rackPresetComparable(x.name)===rackPresetComparable(value.name))){
    throw Error('已有同名预设，请换个名称或选择更新原预设。');
  }
  const record={id:replaceId??newRackPresetId('preset'),...value};
  writePersonalRacks([record,...list.filter(x=>x.id!==record.id)]);
  return record;
}
function removeRackPreset(id){
  const list=readPersonalRacks(true),rest=list.filter(r=>r.id!==id);
  if(list.length===rest.length)return false;
  writePersonalRacks(rest);return true;
}
function encodeRackPreset(rack){
  const value=safeRack(rack);
  if(!value)throw Error('效果链无法导出，请检查设备与旋钮设置。');
  return JSON.stringify({format:'RapSync-Rack',version:1,rack:value},null,2)+'\n';
}
function decodeRackPreset(text){
  if(typeof text!=='string'||text.length>65536||new TextEncoder().encode(text).length>65536)throw Error('请选择 64 KB 以内的合拍预设文件。');
  let data;
  try{data=JSON.parse(text.replace(/^\uFEFF/,''))}catch{}
  if(!rackPresetObject(data)||data.format!=='RapSync-Rack'||Object.keys(data).some(k=>!['format','version','rack'].includes(k))){
    throw Error('无法识别文件，请选择合拍导出的效果器预设。');
  }
  if(data.version!==1)throw Error('此版本无法读取该预设，请更新合拍后再试。');
  const value=readRackShape(data.rack,true);
  if(!value)throw Error('预设内容不完整或包含不支持的设备和参数，当前效果链已保留。');
  return value;
}
