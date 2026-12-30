// Numerical parameter definitions shared by the preset library, the controls
// and the actual signal path. Enum values are stored as zero-based indices.
const rackTypes=(()=>{
  const dial=(key,label,min,max,step,value,unit='',log=false)=>({key,label,min,max,step,default:value,unit,...(log?{log:true}:{})});
  const pick=(key,label,options,value=0)=>({...dial(key,label,0,options.length-1,1,value),options});
  const freq=(key,label,min,max,value,step=10)=>dial(key,label,min,max,step,value,'Hz',true);
  const db=(key,label,min,max,value)=>dial(key,label,min,max,.5,value,'dB');
  const percent=(key,label,value,max=100)=>dial(key,label,0,max,1,value,'%');
  const mix=value=>percent('mix','湿声',value);
  const device=(name,en,category,color,hint,params)=>({name,en,category,color,hint,params});
  return {
    filter:device('清音滤波','Filter','清理','#66DBCA','切掉低频轰鸣，收一收刺耳的高频。',[
      freq('hp','低切',20,1000,85,1),freq('lp','高切',1500,20000,18000,50),
      dial('resonance','共振',.4,4,.05,.7),db('trim','输入',-12,12,0)]),
    eq:device('三段均衡','Equalizer','音色','#79C5FF','调节厚度、咬字和空气感，突出人声的细节。',[
      db('low','低频',-15,15,0),db('mid','中频',-15,15,2),db('high','高频',-15,15,1.5),
      freq('freq','中频位置',180,10000,2800),dial('q','中频 Q',.3,5,.05,1)]),
    compressor:device('压缩器','Compressor','动态','#D1EF72','收住唱得太响的字，让轻重句更靠近。',[
      db('threshold','阈值',-60,0,-22),dial('ratio','压缩比',1,20,.1,3,'∶1'),
      dial('attack','起音',.1,100,.1,12,'ms',true),dial('release','释放',20,1000,5,120,'ms',true),
      db('makeup','补偿',-6,18,3)]),
    deesser:device('去齿音','De-Esser','清理','#61DDDF','只在嘶声冒出来时，压低刺耳的频段。',[
      freq('hz','齿音位置',3200,11000,6800,50),db('amount','减弱',0,18,5),percent('sensitivity','灵敏度',45)]),
    plosive:device('爆破音控制','Plosive Control','清理','#F3B36B','只在 p、b、t 的低频爆发时收住冲击，保持持续人声的厚度。',[
      freq('freq','检测中心',60,250,125,1),db('depth','最大衰减',0,18,7),dial('q','范围 Q',.35,2.5,.05,.8,'',true),
      percent('sensitivity','灵敏度',52)]),
    drive:device('饱和驱动','Drive','音色','#FFA06B','轻推增加厚度，重推带出颗粒和毛边。',[
      db('drive','驱动',0,30,8),freq('tone','亮度',800,20000,7200,50),mix(35)]),
    doubler:device('双轨加宽','Doubler','空间','#BAA4FF','把两个稍晚的副本分到左右，营造叠唱感。',[
      dial('time','错开',5,45,.5,17,'ms'),percent('width','宽度',85),mix(32)]),
    reverb:device('空间混响','Reverb','空间','#A895FF','从贴耳小房间到开阔大厅，调整人声的远近。',[
      pick('type','空间',['房间','板式','大厅'],1),dial('seconds','尾音',.2,5,.05,1.6,'s'),
      dial('preMs','预延迟',0,150,1,24,'ms'),freq('lp','明暗',1000,18000,8000,50),mix(20)]),
    delay:device('节拍延迟','Delay','空间','#FB93C9','让句尾跟拍重复，在左右两边交替回应。',[
      pick('time','间隔',['1/32','1/16','1/8','1/8D','1/4','1/2'],2),percent('feedback','反馈',33,85),
      freq('lp','明暗',800,16000,5500,50),percent('width','宽度',80),mix(18)]),
    chorus:device('合唱','Chorus','空间','#7ED2F9','轻微摇动左右声部，让长音变得宽而柔和。',[
      dial('rate','速率',.1,6,.05,.85,'Hz',true),dial('depth','深度',0,12,.1,4.5,'ms'),
      percent('width','宽度',80),mix(28)]),
    lofi:device('复古颗粒','Lo-Fi','创意','#EFAF5B','降低采样精度、收窄频段，做出老收音机的质感。',[
      dial('bits','位深',3,16,1,8,'bit'),freq('hp','低切',20,1500,220,5),
      freq('lp','高切',1500,16000,3900,50),mix(65)]),
    tremolo:device('颤音','Tremolo','创意','#EF92FF','让音量随波形起伏，从轻轻呼吸到节奏切片。',[
      dial('rate','速率',.25,16,.05,4,'Hz',true),percent('depth','深度',48),
      pick('shape','波形',['正弦','三角','方波'])]),
    gate:device('噪声门','Noise Gate','清理','#71E4B9','压低句间的底噪，延长释放可保留更多尾音。',[
      db('threshold','开门阈值',-70,-10,-42),dial('release','释放',20,600,5,100,'ms',true),
      db('range','衰减',0,72,45)]),
    limiter:device('限幅器','Limiter','动态','#F8DA78','拦住突出的峰值，用柔和度调整边缘的圆润程度。',[
      db('drive','推力',0,24,4),dial('ceiling','上限',-18,0,.1,-1,'dB'),percent('softness','柔和度',40)]),
    pitch:device('双窗移调','Pitch Shift','人声','#9FADFF','把原声整体抬高或压低，混入干声就能叠出第二层。',[
      dial('semitones','移调',-12,12,1,5,'半音'),dial('cents','微调',-100,100,1,0,'音分'),
      dial('grain','窗口',25,100,1,50,'ms'),mix(100)]),
    formant:device('元音塑形','Formant','人声','#F2A5D8','强调不同元音的共振位置，改变口型和明暗。',[
      pick('vowel','口型',['啊','诶','衣','哦','乌']),dial('shift','共振偏移',-12,12,.5,0,'半音'),
      percent('focus','聚焦',60),mix(65)]),
    vibrato:device('音高颤动','Vibrato','人声','#A2DEFF','让音高轻轻上下摆动，长音会有自然的颤动感。',[
      dial('rate','速率',.5,12,.1,5.5,'Hz',true),dial('depth','摇摆',0,120,1,35,'音分'),mix(100)]),
    flanger:device('镶边','Flanger','调制','#53D7F3','让梳状凹口缓缓扫过人声，带出喷气般的掠过感。',[
      dial('rate','速率',.05,5,.05,.3,'Hz',true),dial('time','延时',.5,8,.1,2,'ms'),
      percent('depth','扫动',75),pick('polarity','极性',['正向','反向']),mix(50)]),
    phaser:device('移相器','Phaser','调制','#C89BFF','让多个频段交替浮出，级数越高，扫动的纹理越密。',[
      dial('rate','速率',.05,6,.05,.45,'Hz',true),freq('freq','中心',160,4000,850,5),
      percent('depth','扫动',75),pick('stages','级数',['2 级','4 级','6 级','8 级'],1),mix(50)]),
    autopan:device('自动声像','Auto Pan','立体声','#61D8CD','让声音按波形在左右耳之间来回移动。',[
      dial('rate','速率',.05,10,.05,.8,'Hz',true),percent('depth','幅度',90),
      pick('shape','波形',['正弦','三角','方波']),dial('center','中心',-100,100,1,0,'%')]),
    ringmod:device('环形调制','Ring Mod','调制','#FF94B9','用快速调制为原声加上金属质感，推高频率会更怪诞。',[
      freq('freq','载波',10,1500,85,1),pick('shape','波形',['正弦','三角','方波']),mix(60)]),
    autowah:device('自动哇音','Auto Wah','调制','#B8EF7C','跟随咬字力度扫动频段，唱得越响，开口越大。',[
      freq('freq','起点',140,3500,600,5),dial('q','共振',.5,12,.1,4),percent('sensitivity','灵敏度',55),
      percent('depth','开合',70),mix(70)]),
    parametric:device('精细均衡','Parametric EQ','清理','#81C5FC','锁定一个刺耳的频点窄削，也可以抬高一小段细节。',[
      freq('freq','中心',40,17500,2750,1),db('gain','增益',-24,18,-6),dial('q','带宽 Q',.2,25,.1,4,'',true)]),
    resonance:device('动态共振抑制','Dynamic Resonance','清理','#B8D77A','只在刺耳共振冒出来时自动下压，保持普通字句的亮度。',[
      freq('freq','共振中心',120,12000,3200,1),db('depth','最大衰减',0,12,5),dial('q','窄度 Q',.5,24,.1,6,'',true),
      percent('sensitivity','灵敏度',52)]),
    tilt:device('倾斜均衡','Tilt EQ','音色','#F5C464','以中心频率为支点，一次调整明亮度和厚度。',[
      freq('freq','支点',120,5000,950,5),db('tilt','明暗',-12,12,3),db('trim','补偿',-12,12,0)]),
    exciter:device('高频激励','Exciter','音色','#FFD27A','给高频加一点谐波光泽，让气声和咬字更清楚。',[
      freq('freq','起点',900,10000,3800,10),db('drive','驱动',0,24,10),percent('amount','亮度',35)]),
    tape:device('磁带染色','Tape','音色','#FFAA73','柔化尖峰、温暖低中频，再添一点磁带转速的起伏。',[
      db('drive','推力',0,24,7),percent('warmth','暖度',55),percent('wow','晃动',28),mix(85)]),
    wavefold:device('波形折叠','Wavefolder','创意','#FF839D','把波峰向内折返，推高倍数会带来锐利的电子颗粒。',[
      dial('fold','折叠',1,10,.1,3,'×'),dial('bias','偏置',-100,100,1,0,'%'),
      freq('tone','亮度',800,18000,7500,50),mix(40)]),
    cabinet:device('箱体模拟','Cabinet','音色','#EBB389','用不同扬声器与箱体的共鸣，模拟隔着音箱传来的声音。',[
      pick('model','箱体',['小音箱','开放箱','封闭箱','扩音器'],1),percent('body','厚度',55),
      percent('air','通透',50),mix(85)]),
    width:device('中侧宽度','Stereo Width','立体声','#83DCCE','收紧低频并调节左右宽度。单声道可先加哈斯加宽。',[
      percent('width','宽度',145,200),freq('bass','低频居中',20,500,140,5),dial('balance','平衡',-100,100,1,0,'%')]),
    haas:device('哈斯加宽','Haas','立体声','#7EDFFF','让一只耳朵稍晚听到声音，拉宽原本居中的声像。',[
      dial('time','延时',1,40,.5,16,'ms'),pick('side','延后侧',['左侧','右侧'],1),db('level','延后音量',-18,0,-2)]),
    slap:device('短拍回声','Slapback','空间','#FF9CCC','让一句话后面紧跟一次短促回弹，仿佛站在近墙边。',[
      dial('time','间隔',45,220,1,92,'ms'),freq('lp','明暗',800,15000,4200,50),
      dial('pan','声像',-100,100,1,20,'%'),mix(28)]),
    multitap:device('多点回声','Multi-Tap','空间','#C79AFF','让四次回声按不同节奏和方向接力，填充句尾的留白。',[
      pick('pattern','节奏',['弹跳','三连','切分','渐密']),pick('time','间隔',['1/16','1/8','1/4'],1),
      dial('decay','延续',10,95,1,65,'%'),percent('width','宽度',85),mix(26)]),
    resonator:device('双峰共振','Resonator','创意','#FFA577','放大原声里的两个窄频段，拉开两峰获得空灵的共鸣。',[
      freq('freq','基频',80,7000,820,5),dial('q','聚焦',1,30,.5,12),dial('spread','间距',0,24,.5,7,'半音'),mix(45)]),
    slicer:device('节奏切门','Slicer','创意','#E2EE6C','按照工程节拍切出长短和停顿，摆动可以让后半拍靠后。',[
      pick('time','间隔',['1/4','1/8','1/16','1/32'],1),pick('pattern','律动',['直拍','反拍','切分','三连']),
      dial('length','门长',10,95,1,55,'%'),percent('depth','深度',85),percent('swing','摆动',0,65)])
  };
})();

// Tables are shared with the frequency/time diagrams. Each tap is measured
// in subdivisions of a beat; each gate cycle spans two subdivisions.
const rackVowels=[[800,1150,2900],[530,1840,2480],[270,2290,3010],[570,840,2410],[300,870,2240]];
const rackCabinets=[[160,5100,450,2400],[85,6800,180,1850],[70,5200,130,1400],[320,3650,720,2100]];
const rackTapPatterns=[[1,2,3,4],[2/3,4/3,2,8/3],[.75,1.5,2.75,4],[1.5,2.5,3,3.25]];
const rackTapPan=[-1,.85,-.55,1];
function rackSliceWindows(p){
  const starts=[[0,1],[.5,1.5],[0,.75,1.5],[0,2/3,4/3]][p.pattern];
  const points=starts.map((x,i)=>i%2?x+p.swing*.005:x);
  return points.map((x,i)=>{
    const next=points[i+1]??(points[0]+2);
    return [x,x+(next-x)*p.length/100];
  });
}
function rackTapStep(p,bpm,rate=1){return 60/bpm*[.25,.5,1][p.time]/rate}
// A small set of periodic control tables drives AudioParams only. Their phase
// is addressed in song seconds, including when the transport starts mid-take.
const rackControlTables=new Map();
function rackControlTable(ctx,id,fn){
  const key=ctx.sampleRate+'/'+id;
  if(rackControlTables.has(key))return rackControlTables.get(key);
  const b=ctx.createBuffer(1,16384,ctx.sampleRate),a=b.getChannelData(0);
  for(let i=0;i<a.length;i++)a[i]=fn(i/a.length);
  if(rackControlTables.size>=36)rackControlTables.delete(rackControlTables.keys().next().value);
  rackControlTables.set(key,b);return b;
}
const rackDelayBeats=[.125,.25,.5,.75,1,2];
function rackDelayLimit(bpm,rate){
  return Math.min(8,Math.max(1.25,120/clamp(bpm||96,30,300)/clamp(rate||1,.25,4)));
}
function rackDelayTime(time,bpm,rate){
  return Math.min(8,60/clamp(bpm||96,30,300)*rackDelayBeats[time]/clamp(rate||1,.25,4));
}
function rackEchoTail(seconds,feedback,limit){
  // Match the finite tap tree and stop counting once a reflection is below -100 dB.
  let count=2;
  while(count<=32&&count*limit<=48)count*=2;
  return seconds*(feedback>0?Math.min(count,1+Math.floor(Math.log(.00001)/Math.log(feedback))):1);
}
function rackRenderLead(rack,bpm){
  let seconds=0,modulated=false;
  if(rack.mix>0)for(const {enabled,type,params:p} of rack.devices){
    if(!enabled||p.mix===0)continue;
    if(type==='delay')seconds+=rackEchoTail(rackDelayTime(p.time,bpm,1),p.feedback/100,rackDelayLimit(bpm,1));
    if(type==='reverb')seconds+=p.seconds+p.preMs/1000;
    if(['chorus','tremolo','pitch','vibrato','flanger','phaser','autopan','ringmod','tape','slicer'].includes(type))modulated=true;
    if(type==='pitch')seconds+=p.grain/1000+.01;
    if(type==='vibrato'||type==='flanger'||type==='tape'||type==='haas')seconds+=.06;
    if(type==='slap')seconds+=p.time/1000;
    if(type==='multitap')seconds+=rackTapStep(p,bpm)*rackTapPatterns[p.pattern].at(-1);
    if(type==='resonator')seconds+=Math.min(2,4*p.q/p.freq);
    if(type==='parametric')seconds+=Math.min(3,4*p.q/p.freq);
    if(type==='gate')seconds+=p.release/1000;
    if(type==='compressor')seconds+=p.release/1000;
    if(type==='doubler'||type==='chorus')seconds+=.06;
  }
  return {seconds,modulated};
}

// Measure the host's oversampling filter delay once, off the device clock.
// Chromium at 48 kHz currently returns 192 samples. Other engines can differ.
let rackLatency66=192/48000;
async function calibrateRack66(){
  try{
    const ctx=new OfflineAudioContext(1,2048,48000),src=ctx.createBufferSource(),sh=ctx.createWaveShaper();
    src.buffer=ctx.createBuffer(1,2048,48000);src.buffer.getChannelData(0)[256]=.5;
    sh.curve=new Float32Array([-1,0,1]);sh.oversample='4x';src.connect(sh);sh.connect(ctx.destination);src.start();
    const x=(await ctx.startRendering()).getChannelData(0);
    let at=0;for(let i=1;i<x.length;i++)if(Math.abs(x[i])>Math.abs(x[at]))at=i;
    if(at>=256&&at<1216&&Math.abs(x[at])>.2)rackLatency66=(at-256)/48000;
  }catch{/* A failed offline probe must not prevent starting the studio. */}
}
// The same graph runs on the transport, the audition bus and offline exports.
// Each slot owns its wet path, so changing the order changes the signal reaching
// downstream effects. No worklet, third-party plugin or audio file is required.
function rackBuildGraph(ctx,src,dest,rack,bpm=96,rate=1,timing={}){
  const owned=[],modulators=new Set(),processors=[],compressors=new Map(),last=new WeakMap();
  const anchor=Number.isFinite(timing?.when)?timing.when:ctx.currentTime;
  const songTime=Number.isFinite(timing?.songStart)?timing.songStart:0;
  const beatZero=Number.isFinite(timing?.beatOffset)?timing.beatOffset:0;
  let disposed=false,ready=false,cleanupTimer=0,tempo=bpm,speed=rate;
  const live=typeof ctx.startRendering!=='function';
  const active=r=>(Array.isArray(r?.devices)?r.devices:[]).slice(0,16).filter(d=>
    d&&d.enabled!==false&&Object.hasOwn(rackTypes,d.type));
  const topology=devices=>devices.map(d=>[d.id,d.type]);
  const signature=topology(active(rack));
  const shaperLag=rackLatency66;
  const parallelLag=new Map();
  const fitTrack=timing.fitTrack;
  const fitEnd=fitTrack?songTime+Math.max(.001,Math.min(src.buffer.duration,
    live?Infinity:(ctx.length/ctx.sampleRate-anchor)*rate)):0;
  const cues=fitTrack?vfCues(fitTrack.voiceFit,songTime,fitEnd):[];
  let point=null;
  function set(param,value,tau=.009){
    if(last.get(param)===value)return;
    const old=last.get(param);last.set(param,value);
    if(point&&Number.isFinite(old)){
      param.setValueAtTime(old,point.start);
      param.linearRampToValueAtTime(value,point.end);
      return;
    }
    if(!ready||!live||ctx.state!=='running'){param.value=value;return}
    const now=ctx.currentTime;
    if(param.cancelAndHoldAtTime)param.cancelAndHoldAtTime(now);else param.cancelScheduledValues(now);
    param.setTargetAtTime(value,now,tau);
  }
  const num=(x,min,max,def)=>Number.isFinite(x)?clamp(x,min,max):def;
  function read(d){
    const p={};
    for(const desc of rackTypes[d.type].params){
      const val=num(d.params?.[desc.key],desc.min,desc.max,desc.default);
      p[desc.key]=desc.options||desc.key==='bits'?Math.round(val):val;
    }
    // BiquadFilter.gain expects dB. Pre-3.3 racks stored a knob position
    // whose response was 10^(position/20) dB; keep it until explicitly edited.
    if(d.type==='plosive'||d.type==='resonance')p.cutDb=d.depthDb?p.depth:dbGain(p.depth);
    return p;
  }
  function add(n,from){
    owned.push(n);if(from)from.connect(n);return n;
  }
  function amp(from,value=1){
    const n=add(ctx.createGain(),from);n.gain.value=value;return n;
  }
  function mono(from){
    const n=amp(from);n.channelCountMode='explicit';n.channelCount=1;return n;
  }
  function sum(a,b){
    const n=amp(a);b.connect(n);return n;
  }
  function filter(from,type,hz=1000,q=-3.0103){
    const n=add(ctx.createBiquadFilter(),from);n.type=type;n.frequency.value=hz;n.Q.value=q;return n;
  }
  const frequency=(n,hz)=>set(n.frequency,Math.min(hz,ctx.sampleRate*.48));
  function delay(from,max){
    // A short offline render never reads samples older than its entire length.
    return add(ctx.createDelay(live?max:Math.min(max,ctx.length/ctx.sampleRate+.02)),from);
  }
  function pan(from){
    return add(ctx.createStereoPanner(),from);
  }
  function modulation(){
    const out=amp(null);
    let source=null,shapeId,previousHz;
    function configure(id,fn,hz,sync=false){
      if(source&&shapeId===id&&previousHz===hz)return;
      if(source&&shapeId===id&&live&&ctx.state==='running'&&!sync){
        set(source.playbackRate,hz*source.buffer.duration);
        previousHz=hz;return;
      }
      if(source){
        try{source.stop();source.disconnect()}catch{}
        modulators.delete(source);
      }
      source=ctx.createBufferSource();modulators.add(source);
      const buffer=rackControlTable(ctx,id,fn);
      source.buffer=buffer;source.loop=true;source.playbackRate.value=hz*buffer.duration;
      shapeId=id;previousHz=hz;
      const start=Math.max(anchor,ctx.currentTime);
      // Use the same quantized frequency as the actual k-rate AudioParam to
      // prevent slow phase drift on long projects and partial bounces.
      const preciseHz=source.playbackRate.value/buffer.duration;
      const phase=((songTime-(sync?beatZero:0))/speed+start-anchor)*preciseHz;
      source.connect(out);source.start(start,(phase-Math.floor(phase))*buffer.duration);
    }
    return {out,configure,wave(hz,mode=0){
      configure('wave/'+mode,x=>mode===1?2/Math.PI*Math.asin(Math.sin(2*Math.PI*x)):mode===2?(x<.5?1:-1):Math.sin(2*Math.PI*x),hz);
    }};
  }
  function stereoPair(from){
    // Explicit speaker upmix makes a mono source feed both sides. A bare
    // splitter would instead leave its second output silent on mono takes.
    const both=amp(from);both.channelCount=2;both.channelCountMode='explicit';
    const split=add(ctx.createChannelSplitter(2),both),l=amp(null),r=amp(null);
    split.connect(l,0);split.connect(r,1);return [l,r];
  }
  function stereoJoin(l,r){
    const out=add(ctx.createChannelMerger(2));l.connect(out,0,0);r.connect(out,0,1);return out;
  }
  function curve(node,fn,n=4097){
    const table=new Float32Array(n);
    for(let i=0;i<n;i++)table[i]=fn(i*2/(n-1)-1);
    node.curve=table;
  }
  function shape(from,fn){
    const sh=add(ctx.createWaveShaper(),from);
    // Keep drive, limiter, tape and wavefolding usable at bright rap levels
    // without adding avoidable high-frequency aliasing.
    sh.oversample='4x';
    if(fn)curve(sh,fn);return sh;
  }
  function spaceReturn(wet){
    if(!timing.polish)return wet;
    const node=timing.polish.wet(wet);
    if(node!==wet)owned.push(node);
    return node;
  }
  function blend(dry,wet){
    const a=amp(dry),b=amp(wet);
    return {out:sum(a,b),set(m){set(a.gain,1-m/100);set(b.gain,m/100)}};
  }
  function aligned66(dry,id){
    const line=delay(dry,.021);
    return {out:line,apply(amount){
      const lag=amount>0?shaperLag:0;
      parallelLag.set(id,lag);set(line.delayTime,lag);
    }};
  }
  // Rectify before downmixing, so opposite-polarity stereo channels do not
  // cancel in the detector. Smooth to an envelope, then open across a soft knee.
  function detector(from,cutoff){
    const boost=amp(from),rect=shape(boost,Math.abs);rect.oversample='none';
    const rectified=mono(rect);
    const env=filter(rectified,'lowpass',cutoff,-6.02);
    const control=shape(env,x=>{
      const v=clamp((x-.24)/.38,0,1);
      return v*v*(3-2*v);
    });
    control.oversample='none';
    return {control,setThreshold(db){set(boost.gain,.5*dbGain(-db))}};
  }
  function build(from,d){
    const type=d.type;
    if(type==='filter'){
      const trim=amp(from),hp=filter(trim,'highpass'),lp=filter(hp,'lowpass');
      return {out:lp,apply(p){
        const q=20*Math.log10(p.resonance);
        set(trim.gain,dbGain(p.trim));frequency(hp,p.hp);frequency(lp,p.lp);set(hp.Q,q);set(lp.Q,q);
      }};
    }
    if(type==='eq'){
      const low=filter(from,'lowshelf',160),mid=filter(low,'peaking',2800,1),high=filter(mid,'highshelf',Math.min(8000,ctx.sampleRate*.45));
      return {out:high,apply(p){
        set(low.gain,p.low);set(mid.gain,p.mid);set(high.gain,p.high);frequency(mid,p.freq);set(mid.Q,p.q);
      }};
    }
    if(type==='compressor'){
      const c=add(ctx.createDynamicsCompressor(),from),out=amp(c);
      c.knee.value=4;compressors.set(d.id,c);
      return {out,apply(p){
        set(c.threshold,p.threshold);set(c.ratio,p.ratio);
        set(c.attack,p.attack/1000);set(c.release,p.release/1000);
        // Cancel the compressor's intrinsic makeup before applying the dial.
        set(out.gain,compressorTrim(p));
      }};
    }
    if(type==='gate'){
      const detectorIn=detector(from,150),fast=detectorIn.control,slow=filter(fast,'lowpass',10,-6.02);
      const hold=shape(sum(fast,slow),x=>clamp(x,0,1)),amount=amp(hold),out=amp(from,0);
      amount.connect(out.gain);
      return {out,apply(p){
        const floor=dbGain(-p.range);
        detectorIn.setThreshold(p.threshold);frequency(slow,970/p.release);
        set(amount.gain,1-floor);set(out.gain,floor);
      }};
    }
    if(type==='deesser'){
      const band=filter(from,'bandpass',6800,1.45),det=detector(band,72);
      const amount=amp(det.control),reduction=amp(band,0);
      amount.connect(reduction.gain);
      return {out:sum(from,reduction),apply(p){
        frequency(band,p.hz);det.setThreshold(-14-p.sensitivity*.45);set(amount.gain,dbGain(-p.amount)-1);
      }};
    }
    if(type==='plosive'){
      const band=filter(from,'bandpass',125,.8),det=detector(band,28);
      const low=filter(from,'lowshelf',165,.707,0),control=shape(det.control,x=>-x);
      control.connect(low.gain);
      return {out:low,apply(p){
        frequency(band,p.freq);frequency(low,Math.min(ctx.sampleRate*.42,p.freq*1.35));set(band.Q,p.q);
        det.setThreshold(-23-p.sensitivity*.24);
        curve(control,x=>-p.cutDb*Math.max(0,x),4097);
      }};
    }
    if(type==='drive'){
      // Pre-attenuation preserves headroom at the waveshaper input.
      const dry=aligned66(from,d.id),sh=shape(amp(from,.25)),tone=filter(sh,'lowpass'),mix=blend(dry.out,tone);
      let drive;
      return {out:mix.out,apply(p){
        if(drive!==p.drive){
          drive=p.drive;
          const boost=4*dbGain(drive),trim=dbGain(-.6*drive);
          curve(sh,x=>Math.tanh(boost*x)*trim,8193);
        }
        frequency(tone,p.tone);dry.apply(p.mix);mix.set(p.mix);
      }};
    }
    if(type==='doubler'||type==='chorus'){
      const chorus=type==='chorus',source=mono(from),l=delay(source,.06),r=delay(source,.06);
      const left=pan(l),right=pan(r),mix=blend(from,amp(sum(left,right),Math.SQRT1_2));
      let osc,ml,mr;
      if(chorus){
        osc=modulation();ml=amp(osc.out,0);mr=amp(osc.out,0);
        ml.connect(l.delayTime);mr.connect(r.delayTime);l.delayTime.value=r.delayTime.value=.016;
      }
      return {out:mix.out,apply(p){
        if(chorus){
          osc.wave(p.rate);set(ml.gain,p.depth/1000);set(mr.gain,-p.depth/1000);
        }else{
          set(l.delayTime,p.time*.00082);set(r.delayTime,p.time*.00118);
        }
        set(left.pan,-p.width/100);set(right.pan,p.width/100);mix.set(p.mix);
      }};
    }
    if(type==='tremolo'){
      const osc=modulation(),depth=amp(osc.out,0),out=amp(from);
      depth.connect(out.gain);
      return {out,apply(p){
        osc.wave(p.rate,p.shape);set(depth.gain,p.depth/200);set(out.gain,1-p.depth/200);
      }};
    }
    if(type==='lofi'){
      const hp=filter(from,'highpass'),lp=filter(hp,'lowpass'),sh=shape(lp),mix=blend(from,sh);
      // Quantisation is intentionally a sample-rate effect, so oversampling
      // would erase the stepped character this device is meant to create.
      sh.oversample='none';
      let bits;
      return {out:mix.out,apply(p){
        if(bits!==p.bits){
          bits=p.bits;
          const steps=2**(bits-1);
          curve(sh,x=>Math.round(x*steps)/steps,Math.min(65537,Math.max(4097,steps*32+1)));
        }
        frequency(hp,p.hp);frequency(lp,p.lp);mix.set(p.mix);
      }};
    }
    if(type==='limiter'){
      const sh=shape(amp(from,.25));let key;
      // Preserve the exact ceiling guarantee. The monitor safety compressor
      // handles inter-sample peaks after the rack.
      sh.oversample='none';
      return {out:sh,apply(p){
        const k=[p.drive,p.ceiling,p.softness].join('/');
        if(k===key)return;
        key=k;
        const gain=4*dbGain(p.drive),peak=dbGain(p.ceiling),head=peak*p.softness*.0085,start=peak-head;
        curve(sh,x=>{
          const v=Math.abs(x)*gain;
          return Math.sign(x)*(v<=start?v:head?start+head*Math.tanh((v-start)/head):peak);
        },16385);
      }};
    }
    if(type==='reverb'){
      const feed=timing.automation?.reverb?auSend(ctx,from,timing.automation,'reverb',anchor,songTime,rate):from;
      const hp=filter(feed,'highpass',160),tone=filter(hp,'lowpass'),pre=delay(tone,.16);
      const wet=amp(null),mix=blend(from,spaceReturn(wet)),slots=[];
      let key,slot=0,tail=0;
      return {out:mix.out,tail:()=>tail,apply(p){
        const kind=['room','plate','hall'][p.type],k=kind+'/'+p.seconds;
        if(k!==key){
          // Swap between two bounded convolver slots so changes of room type
          // or decay never rebuild the rest of the running rack.
          const next=key&&live&&ctx.state==='running'?1-slot:slot;
          if(!slots[next]){
            const conv=add(ctx.createConvolver(),pre),gain=amp(conv,0);
            conv.normalize=false;gain.connect(wet);
            slots[next]={conv,gain};
          }
          slots[next].conv.buffer=voiceImpulse(ctx,{type:kind,seconds:p.seconds});
          if(slot!==next)set(slots[slot].gain.gain,0,.014);
          set(slots[next].gain.gain,1,.014);slot=next;key=k;
        }
        frequency(tone,p.lp);set(pre.delayTime,p.preMs/1000);mix.set(p.mix);
        tail=p.seconds+p.preMs/1000;
      }};
    }
    if(type==='delay'){
      // A feed-forward geometric series gives ping-pong echoes without a
      // feedback cycle that browsers may break on different render blocks.
      // Up to five stages cover 64 reflections. Very slow tempos use fewer
      // stages to keep the combined delay memory bounded.
      const feed=timing.automation?.delay?auSend(ctx,from,timing.automation,'delay',anchor,songTime,rate):from;
      const input=mono(feed),tone=filter(input,'lowpass'),times=[],damping=[];
      const limit=rackDelayLimit(tempo,speed);
      function tap(node,factor){
        const line=delay(node,limit*factor+.02),ret=amp(line,0);
        times.push({factor,line,ret});return ret;
      }
      let l=tap(tone,1);
      for(const n of [2,4,8,16,32]){
        if(n*limit>48)break;
        const low=filter(l,'lowpass');damping.push([low,n]);
        l=sum(l,tap(low,n));
      }
      const rightTone=filter(l,'lowpass'),r=tap(rightTone,1);
      const left=pan(l),right=pan(r),mix=blend(from,spaceReturn(sum(left,right)));
      let tail=0;
      return {out:mix.out,tail:()=>tail,
        accepts:(p,bpm,rate)=>rackDelayTime(p.time,bpm,rate)<=limit+.001,
        apply(p){
          const seconds=rackDelayTime(p.time,tempo,speed);
          const feedback=p.feedback/100;
          frequency(tone,p.lp);frequency(rightTone,p.lp);
          for(const [node,n] of damping)frequency(node,p.lp/Math.pow(n,.24));
          for(const {factor,line,ret} of times){
            set(line.delayTime,Math.min(line.delayTime.maxValue,seconds*factor));
            set(ret.gain,ret===times[0].ret?1:feedback**factor);
          }
          set(left.pan,-p.width/100);set(right.pan,p.width/100);mix.set(p.mix);
          tail=rackEchoTail(seconds,feedback,limit);
      }};
    }
    if(type==='pitch'){
      // Two moving read heads, half a window apart. Delay slope = 1-ratio;
      // a raised cosine silences each read head as its delay wraps around.
      // Only the input signal enters the audio path. The modulation tables
      // feed the delay and gain parameters and cannot sound on their own.
      const heads=[0,1].map(i=>{
        const shift=modulation(),window=modulation(),delayDepth=amp(shift.out,0);
        const line=delay(from,.11),out=amp(line,0);
        delayDepth.connect(line.delayTime);window.out.connect(out.gain);
        return {out,apply(hz,seconds,slope){
          shift.configure('read-head/'+i,x=>2*((x+i*.5)%1)-1,hz);
          window.configure('read-window/'+i,x=>.5-.5*Math.cos(2*Math.PI*(x+i*.5)),hz);
          set(line.delayTime,seconds*.5);set(delayDepth.gain,slope*seconds*.5);
        }};
      });
      const mix=blend(from,sum(heads[0].out,heads[1].out));
      let tail=0;
      return {out:mix.out,tail:()=>tail,apply(p){
        const ratio=2**((p.semitones+p.cents/100)/12),seconds=p.grain/1000;
        const hz=Math.abs(1-ratio)/seconds;
        for(const h of heads)h.apply(hz,seconds,Math.sign(1-ratio));
        mix.set(hz>1e-8?p.mix:0);tail=seconds;
      }};
    }
    if(type==='formant'){
      const sum=amp(null);
      const bands=[1.45,1.08,.75].map(level=>{
        const bp=filter(from,'bandpass',900,5);amp(bp,level).connect(sum);return bp;
      });
      const mix=blend(from,sum);
      return {out:mix.out,apply(p){
        const peaks=rackVowels[p.vowel],scale=2**(p.shift/12);
        bands.forEach((bp,i)=>{frequency(bp,peaks[i]*scale);set(bp.Q,2+p.focus*.09)});
        mix.set(p.mix);
      }};
    }
    if(type==='vibrato'||type==='flanger'){
      const lfo=modulation(),depth=amp(lfo.out,0),line=delay(from,.055),wet=amp(line),mix=blend(from,wet);
      depth.connect(line.delayTime);
      return {out:mix.out,tail:()=>.055,apply(p){
        const flanger=type==='flanger';
        const center=flanger?p.time/1000:(2**(p.depth/1200)-1)/(2*Math.PI*p.rate);
        const excursion=flanger?center*.98*p.depth/100:center;
        lfo.wave(p.rate);set(line.delayTime,center);set(depth.gain,excursion);
        set(wet.gain,flanger&&p.polarity?-1:1);mix.set(p.mix);
      }};
    }
    if(type==='phaser'){
      const lfo=modulation(),depth=amp(lfo.out,0),wet=amp(null);
      const stages=[],returns=[];
      let signal=from;
      for(let i=0;i<8;i++){
        const ap=filter(signal,'allpass',850,.7);depth.connect(ap.detune);
        stages.push(ap);signal=ap;
        if(i%2){const tap=amp(ap,0);tap.connect(wet);returns.push(tap)}
      }
      const mix=blend(from,wet);
      return {out:mix.out,apply(p){
        lfo.wave(p.rate);set(depth.gain,p.depth*15);
        stages.forEach((ap,i)=>frequency(ap,p.freq*2**((i-3.5)*.23)));
        returns.forEach((n,i)=>set(n.gain,i===p.stages?1:0));mix.set(p.mix);
      }};
    }
    if(type==='autopan'){
      const lfo=modulation(),depth=amp(lfo.out,0),out=pan(from);
      depth.connect(out.pan);
      return {out,apply(p){
        lfo.wave(p.rate,p.shape);set(out.pan,p.center/100);set(depth.gain,p.depth/100);
      }};
    }
    if(type==='ringmod'){
      const carrier=modulation(),wet=amp(from,0),mix=blend(from,wet);
      carrier.out.connect(wet.gain);
      return {out:mix.out,apply(p){carrier.wave(p.freq,p.shape);mix.set(p.mix)}};
    }
    if(type==='autowah'){
      const det=detector(from,24),sweep=amp(det.control,0),bp=filter(from,'bandpass',600,4);
      sweep.connect(bp.frequency);
      const mix=blend(from,amp(bp,1.65));
      return {out:mix.out,apply(p){
        det.setThreshold(-5-p.sensitivity*.47);
        frequency(bp,p.freq);set(bp.Q,p.q);
        set(sweep.gain,(Math.min(ctx.sampleRate*.43,p.freq*7)-p.freq)*p.depth/100);mix.set(p.mix);
      }};
    }
    if(type==='parametric'){
      const bell=filter(from,'peaking',2750,4);
      return {out:bell,apply(p){frequency(bell,p.freq);set(bell.gain,p.gain);set(bell.Q,p.q)}};
    }
    if(type==='resonance'){
      // The detector listens to the selected narrow band while the peaking
      // filter cuts that same band. A shaped control signal keeps the cut
      // gentle below the threshold and fast when a resonance jumps out.
      const band=filter(from,'bandpass',3200,6),det=detector(band,38);
      const bell=filter(from,'peaking',3200,6,0),control=shape(det.control,x=>-x);
      control.connect(bell.gain);
      return {out:bell,apply(p){
        frequency(band,p.freq);frequency(bell,p.freq);set(band.Q,p.q);set(bell.Q,p.q);
        det.setThreshold(-22-p.sensitivity*.25);
        // Audio-rate modulation is scaled by the user-selected maximum cut.
        curve(control,x=>-p.cutDb*Math.max(0,x),4097);
      }};
    }
    if(type==='tilt'){
      const lo=filter(from,'lowshelf'),hi=filter(lo,'highshelf'),out=amp(hi);
      return {out,apply(p){
        frequency(lo,p.freq);frequency(hi,p.freq);
        set(lo.gain,-p.tilt);set(hi.gain,p.tilt);set(out.gain,dbGain(p.trim));
      }};
    }
    if(type==='exciter'){
      const hp=filter(from,'highpass'),sh=shape(amp(hp,.25)),air=filter(sh,'highpass');
      const dry=aligned66(from,d.id),send=amp(air,0);let key;
      return {out:sum(dry.out,send),apply(p){
        dry.apply(p.amount);
        if(key!==p.drive){
          key=p.drive;
          const gain=4*dbGain(key),trim=dbGain(-.35*key),bias=.21;
          curve(sh,x=>(Math.tanh(x*gain+bias)-Math.tanh(bias))*trim,8193);
        }
        frequency(hp,p.freq);frequency(air,p.freq);set(send.gain,p.amount*.009);
      }};
    }
    if(type==='tape'){
      const sh=shape(amp(from,.25)),body=filter(sh,'lowshelf',210),high=filter(body,'highshelf',4300);
      const wobble=modulation(),flutter=modulation(),d1=amp(wobble.out,0),d2=amp(flutter.out,0);
      const dry=aligned66(from,d.id),line=delay(high,.012),mix=blend(dry.out,line);
      d1.connect(line.delayTime);d2.connect(line.delayTime);
      let key;
      return {out:mix.out,tail:()=>.012,apply(p){
        if(key!==p.drive){
          key=p.drive;
          const boost=4*dbGain(key),trim=dbGain(-.72*key),bias=.13;
          curve(sh,x=>(Math.tanh(boost*x+bias)-Math.tanh(bias))*trim,8193);
        }
        dry.apply(p.mix);set(body.gain,p.warmth*.052);set(high.gain,-p.warmth*.108);
        wobble.wave(.65);flutter.wave(4.55);
        set(line.delayTime,p.wow*.000012);set(d1.gain,p.wow*.000009);set(d2.gain,p.wow*.0000014);
        mix.set(p.mix);
      }};
    }
    if(type==='wavefold'){
      const dry=aligned66(from,d.id),sh=shape(amp(from,.25)),dc=filter(sh,'highpass',24),tone=filter(dc,'lowpass'),mix=blend(dry.out,tone);
      let key;
      return {out:mix.out,apply(p){
        dry.apply(p.mix);const id=p.fold+'/'+p.bias;
        if(key!==id){
          key=id;
          const fold=x=>2/Math.PI*Math.asin(Math.sin(x*Math.PI/2));
          const offset=p.bias*.009,zero=fold(offset),scale=1/Math.sqrt(p.fold);
          curve(sh,x=>(fold(x*4*p.fold+offset)-zero)*scale,16385);
        }
        frequency(tone,p.tone);mix.set(p.mix);
      }};
    }
    if(type==='cabinet'){
      const hp=filter(from,'highpass'),body=filter(hp,'peaking',180,.9),air=filter(body,'peaking',1850,1.2);
      const lp=filter(air,'lowpass'),mix=blend(from,lp);
      return {out:mix.out,apply(p){
        const [low,high,peak,presence]=rackCabinets[p.model];
        frequency(hp,low);frequency(lp,high*2**((p.air-50)/100));
        frequency(body,peak);frequency(air,presence);
        set(body.gain,(p.body-30)*.12);set(air.gain,(p.air-30)*.14);mix.set(p.mix);
      }};
    }
    if(type==='width'){
      const [l,r]=stereoPair(from);
      const mid=amp(sum(l,r),.5),side=filter(amp(sum(l,amp(r,-1)),.5),'highpass'),wide=amp(side);
      const left=amp(sum(mid,wide)),right=amp(sum(mid,amp(wide,-1)));
      return {out:stereoJoin(left,right),apply(p){
        frequency(side,p.bass);set(wide.gain,p.width/100);
        set(left.gain,1-Math.max(0,p.balance)/100);set(right.gain,1+Math.min(0,p.balance)/100);
      }};
    }
    if(type==='haas'){
      const lines=stereoPair(from).map(n=>delay(n,.05)),outputs=lines.map(n=>amp(n));
      return {out:stereoJoin(...outputs),tail:()=>.05,apply(p){
        for(let i=0;i<2;i++){
          set(lines[i].delayTime,p.side===i?p.time/1000:0);
          set(outputs[i].gain,p.side===i?dbGain(p.level):1);
        }
      }};
    }
    if(type==='slap'){
      const filtered=filter(mono(from),'lowpass'),line=delay(filtered,.23),wet=pan(line),mix=blend(from,wet);
      let tail=0;
      return {out:mix.out,tail:()=>tail,apply(p){
        tail=p.time/1000;frequency(filtered,p.lp);set(line.delayTime,tail);set(wet.pan,p.pan/100);mix.set(p.mix);
      }};
    }
    if(type==='multitap'){
      const filtered=filter(mono(from),'lowpass',Math.min(7800,ctx.sampleRate*.43)),wet=amp(null);
      const limit=Math.min(8,Math.max(1.25,60/num(tempo,30,300,96)/num(speed,.25,4,1)));
      const taps=[1.5,2.5,3,4].map(max=>{
        const line=delay(filtered,limit*max+.02),pos=pan(line),gain=amp(pos);
        gain.connect(wet);return {line,pos,gain};
      });
      const mix=blend(from,wet);
      let tail=0;
      return {out:mix.out,tail:()=>tail,accepts:(p,bpm,rate)=>rackTapStep(p,bpm,rate)<=limit+.001,apply(p){
        const step=rackTapStep(p,tempo,speed),pattern=rackTapPatterns[p.pattern];
        taps.forEach(({line,pos,gain},i)=>{
          set(line.delayTime,Math.min(line.delayTime.maxValue,step*pattern[i]));
          set(pos.pan,rackTapPan[i]*p.width/100);set(gain.gain,(p.decay/100)**i);
        });
        tail=step*pattern.at(-1);mix.set(p.mix);
      }};
    }
    if(type==='resonator'){
      const a=filter(from,'bandpass',820,12),b=filter(from,'bandpass',1229,12);
      const mix=blend(from,amp(sum(a,b),1.1));
      let tail=0;
      return {out:mix.out,tail:()=>tail,apply(p){
        frequency(a,p.freq);frequency(b,p.freq*2**(p.spread/12));set(a.Q,p.q);set(b.Q,p.q);
        tail=Math.min(2,4*p.q/p.freq);mix.set(p.mix);
      }};
    }
    if(type==='slicer'){
      const rhythm=modulation(),depth=amp(rhythm.out,0),out=amp(from);
      depth.connect(out.gain);
      return {out,apply(p){
        const hz=tempo*speed/[120,60,30,15][p.time],windows=rackSliceWindows(p);
        const id=['slice',p.pattern,p.length,p.swing,hz].join('/');
        const ramp=Math.min(.025,hz*.005);
        rhythm.configure(id,phase=>{
          for(const [a,b] of windows){
            const t=phase*2<a?2*phase+2:2*phase;
            if(t<a||t>b)continue;
            const x=clamp(Math.min(t-a,b-t)/Math.min(ramp,(b-a)*.32),0,1);
            return x*x*(3-2*x);
          }
          return 0;
        },hz,true);
        set(out.gain,1-p.depth/100);set(depth.gain,p.depth/100);
      }};
    }
    throw Error('不支持的效果器');
  }

  const feedNode=timing.polish?.input||src,input=amp(feedNode),output=amp(null);
  let mix,dryDelay;
  function update(next,nextBpm=tempo,nextRate=speed){
    if(disposed)return false;
    if(ready&&cues.length)return false;
    if(fitTrack)next=vfRackAt(next,fitTrack,songTime);
    const devices=active(next);
    if(devices.length!==signature.length||devices.some((d,i)=>d.id!==signature[i][0]||d.type!==signature[i][1]))return false;
    tempo=num(nextBpm,30,300,96);speed=num(nextRate,.25,4,1);
    if(processors.some((proc,i)=>proc.accepts&&!proc.accepts(read(devices[i]),tempo,speed)))return false;
    for(let i=0;i<processors.length;i++)processors[i].apply(read(devices[i]));
    const percent=num(next?.mix,0,100,100);
    // DynamicsCompressorNode has a 6 ms lookahead. Align the parallel dry
    // branch to avoid comb filtering. At 0% wet it is a true direct path.
    if(dryDelay){
      let lag=.006*compressors.size;
      for(const seconds of parallelLag.values())lag+=seconds;
      set(dryDelay.delayTime,percent>0?lag:0);
    }
    mix?.set(percent);set(output.gain,dbGain(num(next?.output,-18,6,0)));
    return true;
  }
  function dispose(){
    if(disposed)return;
    disposed=true;clearTimeout(cleanupTimer);
    src.removeEventListener?.('ended',drain);
    try{feedNode.disconnect(input)}catch{}
    for(const m of modulators)try{m.stop();m.disconnect()}catch{}
    modulators.clear();
    for(const n of owned)try{n.disconnect()}catch{}
    owned.length=processors.length=0;compressors.clear();
  }
  function drain(){
    if(!live||disposed)return;
    // An input may end while a downstream delay or reverb is still audible.
    // Let it decay before releasing the delay lines and their modulators.
    const duration=processors.reduce((s,n)=>s+(n.tail?.()||0),.3);
    const end=ctx.currentTime+Math.min(120,duration);
    const check=()=>{
      if(disposed)return;
      if(ctx.state==='closed'||ctx.currentTime>=end)dispose();
      else cleanupTimer=setTimeout(check,Math.max(300,(end-ctx.currentTime)*1000));
    };
    check();
  }
  try{
    let signal=input;
    for(const d of active(rack)){
      const processor=build(signal,d);processors.push(processor);signal=processor.out;
    }
    if(processors.length){
      if(compressors.size||signature.some(([,k])=>['drive','tape','wavefold','exciter'].includes(k)))dryDelay=delay(input,.34);
      mix=blend(dryDelay||input,signal);
      signal=mix.out;
    }
    signal.connect(output);
    update(rack,bpm,rate);
    // Schedule only controls with numeric AudioParams. Nonlinear waveshapers,
    // impulse choices and modulation sources are never replaced at a cue.
    if(cues.length){
      const allowed=['filter','eq','compressor','deesser','drive','doubler','reverb','delay'];
      for(let i=0;i<cues.length;i++){
        const at=cues[i],start=anchor+(at-songTime)/speed;
        point={start,end:start+Math.min(.012,((cues[i+1]??fitEnd)-at)*.48)/speed};
        const next=active(vfRackAt(rack,fitTrack,at));
        for(let j=0;j<next.length;j++)if(allowed.includes(next[j].type))processors[j].apply(read(next[j]));
      }
      point=null;
    }
    output.connect(dest);ready=true;
    if(live)src.addEventListener?.('ended',drain,{once:true});
  }catch(e){dispose();throw e}
  return {update,dispose,reduction:id=>compressors.get(id)?.reduction||0};
}
