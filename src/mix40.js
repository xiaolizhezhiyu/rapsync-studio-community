// Project bus processing. Inputs are post-fader and post-automation. Guides and
// the recording monitor remain independent of a project's export processing.
const mix40Names={lead:'主唱',harmony:'和声 / 叠唱',adlib:'Ad-lib',bed:'伴奏'};
const mix40Keys=Object.keys(mix40Names);
const mix40Graphs=new WeakMap();
let mix40Session=null;
function mix40Group(t,cfg=null){
  if(t.guide||t.master||t.role==='成品混音')return '';
  const picked=routeFor64(t,cfg)?.group;
  return mix40Keys.includes(picked)?picked:autoGroup64(t);
}
function autoGroup64(t){
  if(t.guide||t.master||t.role==='成品混音')return '';
  if(t.role==='伴奏')return 'bed';
  if(/ad.?lib|点缀|回应|应答/i.test(t.role))return 'adlib';
  if(/和声|叠唱|低八度|高八度|和音|重唱|double|back|harm/i.test(t.role))return 'harmony';
  return 'lead';
}
function mix40Safe(raw,withDraft=false){
  const n=(v,min,max,def=0)=>Number.isFinite(v)?Math.round(clamp(v,min,max)*100)/100:def;
  const groups={};
  for(const key of mix40Keys){
    const a=raw?.groups?.[key]||{};
    groups[key]={pan:n(a.pan,-100,100),body:n(a.body,-9,9),presence:n(a.presence,-9,9),air:n(a.air,-9,9),mute:a.mute===true,level:n(a.level,-24,12),comp:n(a.comp,0,100),drive:n(a.drive,0,100),verb:n(a.verb,0,100),echo:n(a.echo,0,100)};
  }
  return {on:raw?.on!==false,groups,aux:auxSafe64(raw?.aux),...(withDraft&&raw?.routes64 instanceof Map?{routes64:raw.routes64}:{}),target:n(raw?.target,-20,-9,-14),ceiling:n(raw?.ceiling,-6,-.5,-1),
    trim:n(raw?.trim,-24,12),glue:n(raw?.glue,0,100),width:n(raw?.width,50,145,100),post:n(raw?.post,-12,0)};
}
function mix40Lead(){
  if(state.fxBypass||!state.fx?.mix40?.on)return 0;
  return tail64(mix40Safe(state.fx.mix40));
}
// Fixed transfer curves are independent of the project and sample rate.
// Web Audio copies each curve on assignment. Keep a single immutable source.
const mix40Shapes=new Map();
function mix40Shape(name,make){
  if(!mix40Shapes.has(name))mix40Shapes.set(name,fxCurve(make));
  return mix40Shapes.get(name);
}
function mix40Build(ctx,output,settings,live=false,keys=mix40Keys,cleanDelivery=false){
  const nodes=[],controls=[],inputs={},meters={},taps={};
  function node(n,from){
    nodes.push(n);
    if(from)from.connect(n);
    return n;
  }
  function gain(from,value=1){
    const n=node(ctx.createGain(),from);n.gain.value=value;return n;
  }
  function stereo(from){
    const n=gain(from);n.channelCount=2;n.channelCountMode='explicit';return n;
  }
  function vary(target,fn){controls.push([target,fn,NaN])}
  function update(value,initial=false){
    for(const entry of controls){
      const [param,fn,last]=entry,v=fn(value);
      if(!initial&&last===v)continue;
      entry[2]=v;
      if(initial||!live)param.value=v;
      else param.setTargetAtTime(v,ctx.currentTime,.012);
    }
    matrix.update(value);
  }
  function filter(input,type,freq){
    const f=node(ctx.createBiquadFilter(),input);f.type=type;f.frequency.value=freq;f.Q.value=-3;return f;
  }
  function shape(input,curve){
    const n=node(ctx.createWaveShaper(),input);n.curve=curve;return n;
  }
  function meter(key,input){
    if(!live)return;
    const pair=node(ctx.createChannelSplitter(2),input);
    meters[key]=[0,1].map(i=>{const a=node(ctx.createAnalyser());a.fftSize=1024;pair.connect(a,i);return a});
  }
  function blend(input,effect,amount){
    const dry=gain(input),wet=gain(effect),sum=gain(dry);
    wet.connect(sum);vary(dry.gain,c=>1-amount(c));vary(wet.gain,amount);
    return sum;
  }
  // Rectify each channel before folding to mono so an out-of-phase pair still
  // drives the detector. A causal control filter keeps both audio legs aligned.
  function parallel(input,amount,master){
    const amplitude=shape(input,mix40Shape('rectifier',Math.abs)),mono=gain(amplitude);
    mono.channelCount=1;mono.channelCountMode='explicit';
    const env=filter(mono,'lowpass',master?7:13),threshold=dbGain(master?-16:-23);
    const detector=shape(env,mix40Shape(master?'glue':'parallel',x=>{
      const above=Math.max(1,Math.max(0,x)/threshold);
      return Math.pow(above,master?-.35:-.69)*(master?1.19:1.78);
    }));
    const wet=gain(input,0);detector.connect(wet.gain);
    return blend(input,wet,amount);
  }
  const master=stereo();
  const matrix=matrix64(ctx,settings,live,{node,gain,stereo,vary,filter,shape,master,meter,inputs,taps,keys,
    forget(...unused){for(const n of unused){const i=nodes.indexOf(n);if(i!==-1)nodes.splice(i,1)}}});
  for(const k of keys){
    const get=cfg=>cfg.groups[k],input=inputs[k]=stereo();
    const tone=matrix.color(input,k);
    let line=live||get(settings).comp?parallel(tone,c=>get(c).comp/100,false):tone;
    if(live||get(settings).drive){
      const drive=shape(line,mix40Shape('drive',x=>Math.tanh(3.2*x)/2.1));
      line=blend(line,drive,c=>get(c).drive/100);
    }
    const fader=gain(line);
    vary(fader.gain,c=>get(c).mute?0:dbGain(get(c).level));
    taps[k]=fader;meter(k,fader);
    matrix.channel(k,fader);
  }
  matrix.returns();
  // M/S width matrix. Identical channels stay identical across its full range.
  const split=node(ctx.createChannelSplitter(2),master),merge=node(ctx.createChannelMerger(2));
  for(let ch=0;ch<2;ch++)for(let dst=0;dst<2;dst++){
    const lane=gain();split.connect(lane,ch);lane.connect(merge,0,dst);
    vary(lane.gain,c=>(1+(ch===dst?1:-1)*c.width/100)*.5);
  }
  const glue=live||settings.glue?parallel(merge,c=>c.glue/100,true):merge;
  let final;
  if(cleanDelivery&&!live){
    // Only commissioned by a delivery renderer which will inspect and
    // limit this full floating-point result. Keep the artistic bus settings.
    final=gain(glue);vary(final.gain,c=>dbGain(c.trim+c.post));
  }else{
    const drive=gain(glue);
    vary(drive.gain,c=>.25*dbGain(c.trim-c.ceiling));
    const knee=shape(drive,mix40Shape('knee',x=>{
      const v=Math.abs(x)*4;
      return Math.sign(x)*(v<=.82?v:.82+.18*Math.tanh((v-.82)/.18));
    }));
    final=gain(knee);vary(final.gain,c=>dbGain(c.ceiling+c.post));
  }
  final.connect(output);meter('master',final);matrix.stereoMeters(final);update(settings,true);
  if(live)matrix.listen(mix40Session?.focus64||'');
  return {inputs,master,taps,meters,update,matrix,dispose(){matrix.dispose();for(const n of nodes)try{n.disconnect()}catch{}}};
}
function mix40ResetLive(){
  const active=mix40Graphs.get(ac);if(!active)return;
  active.dispose();mix40Graphs.delete(ac);
}
function mix40SideConfig(ctx){
  if(state.fxBypass)return null;
  return ctx===ac&&mix40Session?.preview?mix40Session.draft:state.fx?.mix40;
}
function mix40Destination(ctx,output,t,pre=null,cleanDelivery=false){
  if(t.guide||state.fxBypass)return output;
  const cfg=mix40SideConfig(ctx);
  if(!cfg?.on)return output;
  let graph=mix40Graphs.get(ctx);
  if(!graph){
    graph=mix40Build(ctx,output,mix40Safe(cfg,true),ctx===ac,mix40Keys,cleanDelivery);mix40Graphs.set(ctx,graph);
  }
  return graph.matrix.input(t,pre);
}
function mix40Sync(){
  monitorCompare64();
  const cfg=mix40Session?.preview?mix40Session.draft:state.fx?.mix40;
  const active=mix40Graphs.get(ac);
  if(state.playing){
    if(!!active!==!!(cfg?.on&&!state.fxBypass))refreshVoice();
    else if(active){
      active.update(mix40Safe(cfg,true));
      active.matrix.listen(mix40Session?.focus64||'');
      vfRefreshDucking();
    }
  }
}
function mix40Set(config){
  state.fx.mix40=mix40Safe(config);
  if(mix40Session){
    mix40Session.draft=draft64(config);mix40Session.preview=false;mix40Session.match64=null;mix40Session.focus64='';
    mix40Session.ticket++;mix40Session.busy=false;mix40Session.result=null;mix40Paint();
  }
  mix40Sync();
}
// Stream one 100 ms hop at a time. Keep K-filter histories and the relative
// loudness gate across render blocks without retaining an hour of stereo PCM.
function mix40Meter(){
  const la=[0,0,0,0],ra=[0,0,0,0],steps=[0,0,0,0],blocks=[];
  let count=0,peak=0,total=0,short=0,ll=0,rr=0,lr=0;
  return {
    push(l,r,offset,frames,full){
      const end=offset+frames;
      for(let i=offset;i<end;i+=4800){
        const j=Math.min(i+4800,end);
        const w=listeningMeter.weighted(l,i,j,la)+listeningMeter.weighted(r,i,j,ra);
        steps[count%4]=w;count++;
        if(total<19200)short+=w;
        total+=j-i;
        if(count>=4&&j-i===4800){
          const power=(steps[0]+steps[1]+steps[2]+steps[3])/19200;
          if(listeningMeter.kLevel(power)>-70)blocks.push(power);
        }
      }
      for(let i=offset;i<end;i++){
        const a=l[i],b=r[i];
        if(full){ll+=a*a;rr+=b*b;lr+=a*b}
        else peak=Math.max(peak,Math.abs(a),Math.abs(b));
      }
      if(full)peak=Math.max(peak,listeningMeter.peak4(l,offset,end),listeningMeter.peak4(r,offset,end));
    },
    read(){
      const gate=blocks.reduce((sum,x)=>sum+x,0)*.1/Math.max(1,blocks.length);
      let weight=0,n=0;
      for(const x of blocks)if(x>gate){weight+=x;n++}
      const loudness=listeningMeter.kLevel(total<19200?short/Math.max(1,total):weight/Math.max(1,n));
      return {loudness,peakDb:peak>0?20*Math.log10(peak):-Infinity,correlation:ll*rr>1e-14?clamp(lr/Math.sqrt(ll*rr),-1,1):null};
    }
  };
}
async function mix40Measure(cfg,tracks,progress,validate){
  const rate=48000,total=Math.max(1,Math.round(state.duration*rate)),block=rate*24;
  const warm=busWarm64(cfg,tracks);
  // Keep one stereo pair per occupied group and one for the master. A
  // missing group still reports silence and retains its editable settings.
  const occupied=new Set(tracks.map(t=>mix40Group(t,cfg)));
  const keys=mix40Keys.filter(k=>occupied.has(k));
  const byKey=Object.fromEntries(mix40Keys.map(k=>[k,mix40Meter()]));
  const meters=[mix40Meter(),...keys.map(k=>byKey[k])];
  for(let at=0;at<total;at+=block){
    validate();
    const frames=Math.min(block,total-at),skip=Math.min(at,Math.ceil(warm*rate/128)*128);
    const start=(at-skip)/rate;
    {
      const buffer=await busBlock64(cfg,tracks,keys,start,skip,frames,false,validate);
      // Half-second windows are exact multiples of the 100 ms loudness hop.
      // Keep original arrays for FIR lookaround and keep all filter histories.
      // Yield at short wall-time intervals without copying a second PCM buffer.
      let deadline=performance.now()+6;
      for(const [i,m] of meters.entries()){
        const l=buffer.getChannelData(i*2),r=buffer.getChannelData(i*2+1);
        for(let j=0;j<frames;j+=24000){
          m.push(l,r,skip+j,Math.min(24000,frames-j),!i);
          if(performance.now()>=deadline){
            // A fresh task lets input and repaint run first. Repeated high
            // priority continuations can starve normal timer-based controls.
            if(globalThis.scheduler?.postTask)await globalThis.scheduler.postTask(()=>{});
            else await analysisYield();
            validate();deadline=performance.now()+6;
          }
        }
        validate();
      }
    }
    await progress((at+frames)/total);
  }
  const result=meters[0].read();
  result.groups=Object.fromEntries(mix40Keys.map(k=>[k,byKey[k].read()]));
  if(!Number.isFinite(result.loudness)||!Number.isFinite(result.peakDb))throw Error('没有测到足够清晰的成品信号，请检查静音、独听和推杆。');
  return result;
}
async function mix40Analyze(config,progress=async()=>{},validate=()=>{}){
  if(state.fxBypass)throw Error('请先恢复全曲混音效果。');
  if(state.recording)throw Error('请先结束录音。');
  const session=state.tracks,owner=projects.session,revision=owner?.rev;
  const verify=()=>{
    validate();
    if(state.tracks!==session||owner!==projects.session||owner?.rev!==revision||state.recording)throw Error('工程已经改变，请重新测量。');
  };
  const available=session.filter(t=>!t.guide&&trackFrames(t)>0);
  const solo=available.some(t=>t.solo);
  const tracks=available.filter(t=>!t.mute&&(!solo||t.solo)&&(t.volume>0||hasPre64(t,config)));
  if(!tracks.length)throw Error('请打开至少一条有声音的正式轨道。参考原唱与导音不参与母带分析。');
  const source=mix40Safe(config,true);
  const draft=mix40Safe({...source,on:true,post:0},true);
  await progress(0,'准备修音与轨道效果');
  for(const t of tracks){await prepareTrackAudio(t);verify()}
  const before=await mix40Measure(source,tracks,f=>progress(.04+.44*f,'测量全曲与四组电平'),verify);
  const groups=before.groups,lead=groups.lead.loudness,bed=groups.bed.loudness;
  const finite=Number.isFinite;
  // Only trim measured voices. Never turn on an intentionally muted group.
  function shift(key,db){
    const g=draft.groups[key];
    if(!g.mute&&finite(groups[key].loudness))g.level=clamp(g.level+clamp(db,-4,4),-24,12);
  }
  if(finite(lead)&&finite(bed)){
    const gap=lead-bed;
    const move=clamp((-1.5-gap)*.48,-3,3);
    shift('lead',move);shift('bed',-move*.55);
  }
  if(finite(lead))for(const [key,difference] of [['harmony',-8],['adlib',-6]]){
    if(finite(groups[key].loudness))shift(key,(lead+difference-groups[key].loudness)*.55);
  }
  for(const k of mix40Keys){
    const m=groups[k],g=draft.groups[k];
    if(!finite(m.loudness)||g.mute||k==='bed')continue;
    const crest=m.peakDb-m.loudness;
    g.comp=clamp(g.comp+clamp((crest-9)*2.4,-5,19),0,100);
    if(k==='lead'&&crest>12)g.drive=clamp(g.drive+5,0,100);
  }
  if(before.correlation!=null&&before.correlation<.06)draft.width=Math.min(draft.width,84);
  const crest=before.peakDb-before.loudness;
  draft.glue=clamp(draft.glue+clamp((crest-8)*3,-6,28),0,100);
  // Bound the amount pushed into the soft knee to protect consonants and kicks.
  const maxBoost=Math.max(0,draft.ceiling-before.peakDb+3.5);
  draft.trim=clamp(draft.trim+clamp(draft.target-before.loudness,-12,Math.min(9,maxBoost)),-24,12);
  const next=mix40Safe(draft,true);
  const after=await mix40Measure(next,tracks,f=>progress(.5+.49*f,'复测母带与真峰值'),verify);
  verify();
  const pad=clamp(Math.ceil((after.peakDb-next.ceiling+.015)*100)/100,0,12);
  next.post=-pad;after.peakDb-=pad;after.loudness-=pad;
  await progress(1,'分析完成');verify();
  return {before,after,config:next};
}
function mix40Format(v,unit='',sign=false){
  return Number.isFinite(v)?(sign&&v>0?'+':'')+v.toFixed(1)+unit:'—';
}
const mix40GroupControls=[
  ['level','推杆',-24,12,.1,' dB'],['comp','并行压缩',0,100,1,'%'],['drive','并行饱和',0,100,1,'%'],
  ['verb','空间发送',0,100,1,'%'],['echo','拍点延迟',0,100,1,'%']
];
const mix40MasterControls=[
  ['target','目标响度',-20,-9,.5,' LUFS'],['trim','母带增益',-24,12,.1,' dB'],
  ['glue','总线压缩',0,100,1,'%'],['width','立体声宽度',50,145,1,'%'],['ceiling','限幅上限',-6,-.5,.1,' dB']
];
function mix40Slider(group,[k,name,min,max,step,unit]){
  return '<label class="b40Control"><span>'+name+'</span><output></output><input type="range" min="'+min+'" max="'+max+'" step="'+step+'" data-b40-group="'+group+'" data-b40-key="'+k+'" data-unit="'+unit+'" aria-label="'+(mix40Names[group]||'母带')+' '+name+'"></label>';
}
function mix40Strip(key){
  const group=state.tracks.filter(t=>mix40Group(t)===key&&trackFrames(t));
  return '<article class="b40Strip" data-strip="'+key+'"><div class="b40StripTop"><strong>'+mix40Names[key]+'</strong>'+
    '<div class="b64-actions">'+focusButton64(key)+'<button type="button" data-b40-mute="'+key+'" aria-label="静音'+mix40Names[key]+'">M</button></div></div>'+
    '<div class="b40Meta"><span data-b64-count="'+key+'">'+group.length+' 轨</span><span data-b40-read="'+key+'">—</span></div>'+
    '<div class="b40Bar"><i data-b40-meter="'+key+'"></i></div>'+
    mix40GroupControls.map(c=>mix40Slider(key,c)).join('')+'</article>';
}
function mix40PaintPlay(){
  const b=$('mix40Play');if(!b)return;
  b.innerHTML=icon(state.playing||playPending?'stop':'play')+(state.playing?'暂停试听':playPending?'取消准备':'试听工程');
}
function mix40Paint(){
  const s=mix40Session;if(!s||!$('mix40Studio'))return;
  const cfg=s.draft,result=s.result;
  for(const input of all('[data-b40-key]',$('mix40Studio'))){
    const {b40Group:g,b40Key:k,unit}=input.dataset,v=(cfg.groups[g]||cfg)[k];
    input.value=v;rangeFill(input);
    input.previousElementSibling.textContent=k==='pan'?label64(k,v,unit):mix40Format(v,unit,k==='level'||k==='trim'||eqSpec64.some(a=>a[0]===k));
    input.disabled=s.busy||(!cfg.on&&k!=='target');
  }
  for(const button of all('[data-b40-mute]',$('mix40Studio'))){
    const key=button.dataset.b40Mute,muted=cfg.groups[key].mute;
    button.setAttribute('aria-pressed',muted);button.disabled=s.busy||!cfg.on;
    button.closest('article').classList.toggle('muted',muted);
    const m=result?.after.groups[key];
    button.closest('article').querySelector('[data-b40-read]').textContent=Number.isFinite(m?.loudness)?mix40Format(m.loudness,' LUFS'):'—';
  }
  $('mix40On').textContent=cfg.on?'总线已开':'总线已关';
  $('mix40On').title='设置 B 草稿的总线处理，应用后写入工程';$('mix40On').setAttribute('aria-pressed',cfg.on);
  $('mix40A').setAttribute('aria-pressed',!s.preview);$('mix40B').setAttribute('aria-pressed',s.preview);
  $('mix40Auto').textContent=s.busy?'停止分析':'分析全曲并生成母带';
  $('mix40Auto').disabled=state.fxBypass;
  for(const id of ['mix40On','mix40Apply','mix40Reset','mix40Play','mix40A','mix40B'])$(id).disabled=s.busy;
  const rec=(m,k)=>mix40Format(m?.[k]);
  for(const [key,unit] of [['loudness','LUFS-I'],['peakDb','dBTP'],['correlation','相位相关']]){
    $('mix40_'+key).innerHTML='<small>'+unit+'</small><b>'+rec(result?.before,key)+' <i>→</i> '+rec(result?.after,key)+'</b>';
  }
  $('mix40Progress').hidden=!s.busy;
  $('mix40Status').textContent=state.fxBypass?'全曲效果已旁通，请回到声部混音恢复效果。':s.message||
    '控件显示 B 草稿。A 试听已保存的工程设置，B 试听调整。全曲分析排除参考人声与导音。';
  paintDesk64(s);mix40PaintPlay();
}
function mix40Monitor(s){
  const buf=new Float32Array(1024),bars=all('[data-b40-meter]',$('mix40Studio'));
  const tick=()=>{
    if(s!==mix40Session||!$('mix40Studio')||!$('panel').open)return;
    if(!state.playing&&s.idle64){s.timer=setTimeout(tick,150);return}
    s.idle64=!state.playing;
    const graph=mix40Graphs.get(ac),meters=graph?.meters;
    if(graph&&s.graph64!==graph)graph.matrix.trackMeters(s.page64==='routes');
    s.graph64=graph;
    meterDesk64(s,graph);
    for(const el of bars){
      const meter=meters?.[el.dataset.b40Meter];let max=0;
      if(state.playing&&meter){
        for(const side of meter){
          side.getFloatTimeDomainData(buf);
          for(const x of buf)max=Math.max(max,Math.abs(x));
        }
      }
      el.style.transform='scaleX('+clamp((20*Math.log10(Math.max(max,1e-6))+54)/54,0,1)+')';
    }
    s.timer=setTimeout(tick,70);
  };tick();
}
function mix40Detach(){
  const s=mix40Session;if(!s)return;
  mix40Graphs.get(ac)?.matrix.trackMeters(false);
  mix40Session=null;s.graph64=null;s.ticket++;clearTimeout(s.timer);
  if(s.preview||s.focus64||s.match64)mix40Sync();
}
async function mix40SuggestUI(s){
  if(s.busy){s.ticket++;s.busy=false;s.message='已停止分析，保留当前草稿。';mix40Paint();return}
  if(state.playing||playPending)pause();
  s.busy=true;s.focus64='';s.match64=null;monitorCompare64();s.message='正在准备全曲测量…';const n=++s.ticket;
  $('mix40Progress').value=0;mix40Paint();
  const verify=()=>{if(mix40Session!==s||s.ticket!==n)throw new DOMException('已取消','AbortError')};
  try{
    const result=await mix40Analyze(s.draft,async(fraction,stage)=>{
      verify();$('mix40Progress').value=fraction;
      $('mix40Status').textContent=stage+' · '+Math.round(fraction*100)+'%';await analysisYield();
    },verify);
    verify();s.result=result;s.draft=result.config;s.preview=true;
    const deficit=s.draft.target-result.after.loudness;
    s.message='显示分析前与建议值。'+(deficit>1?'为保留峰值余量，响度距目标还有 '+deficit.toFixed(1)+' LU。':'')+
      (s.draft.post<0?'真峰值保护已回退 '+(-s.draft.post).toFixed(2)+' dB。':'')+'试听后点「应用」写入工程。';
  }catch(e){if(e.name!=='AbortError')s.message=e.message}
  finally{if(s===mix40Session&&s.ticket===n){s.busy=false;mix40Paint();mix40Sync()}}
}
function openMix40(page='buses'){
  if(state.recording||state.busy)return toast('请结束录音或导出后再调整总线。');
  if(mix40Session)mix40Detach();
  const draft=draft64(state.fx.mix40);
  modal('总线与智能母带','<section id="mix40Studio"><div class="b40Toolbar">'+
    '<button class="chip" id="mix40On"></button><div class="b40Compare"><button id="mix40A" class="chip">A · 工程</button><button id="mix40B" class="chip">B · 草稿</button></div>'+
    '<button id="mix40Play" class="chip"></button><button id="match64" class="chip" title="分析 A 和 B 全曲响度，只在监听时降低较响的一版">等响对比</button><button id="mix40Reset" class="link">重置草稿</button></div>'+
    desk64Markup()+'<div class="b40Main" data-pane64="buses"><div class="b40Strips">'+mix40Keys.map(mix40Strip).join('')+'</div>'+
    '<aside class="b40Master"><div class="b40StripTop"><strong>立体声母带</strong><small>L / R</small></div><div class="b40Bar"><i data-b40-meter="master"></i></div>'+
    mix40MasterControls.map(c=>mix40Slider('',c)).join('')+'</aside></div>'+
    '<div class="b40Analysis"><div class="b40Grid"><div id="mix40_loudness"></div><div id="mix40_peakDb"></div><div id="mix40_correlation"></div></div>'+
    '<button class="secondary" id="mix40Auto"></button></div><progress id="mix40Progress" max="1" hidden></progress>'+
    '<div id="mix40Status" role="status"></div><div class="foot"><button class="link" id="mix40Back">返回声部混音</button>'+
    '<button class="primary" id="mix40Apply">应用到工程</button></div></section>',true);
  const s=mix40Session={draft,page64:page,focus64:'',preview:false,result:null,ticket:0,busy:false,message:''};
  $('panelHistory').hidden=false;historyUpdateUI();
  const change=()=>{
    s.result=null;s.match64=null;s.draft.post=0;s.preview=true;s.message='草稿已调整。可在 A 与 B 之间切换试听，或重新测量全曲。';
    mix40Paint();mix40Sync();
  };
  bindDesk64(s,change);
  for(const el of all('[data-b40-key]',$('mix40Studio')))el.oninput=()=>{
    const {b40Group:g,b40Key:k}=el.dataset;
    (s.draft.groups[g]||s.draft)[k]=+el.value;change();
  };
  for(const el of all('[data-b40-mute]',$('mix40Studio')))el.onclick=()=>{
    const g=s.draft.groups[el.dataset.b40Mute];g.mute=!g.mute;change();
  };
  $('mix40A').onclick=()=>{s.focus64='';s.preview=false;mix40Paint();mix40Sync()};
  $('mix40B').onclick=()=>{s.focus64='';s.preview=true;mix40Paint();mix40Sync()};
  $('mix40Play').onclick=toggle;
  $('mix40On').onclick=()=>{s.draft.on=!s.draft.on;s.focus64='';change()};
  $('mix40Reset').onclick=()=>{s.draft=draft64(null,true);s.focus64='';change()};
  $('mix40Auto').onclick=()=>mix40SuggestUI(s);
  $('mix40Back').onclick=mixPanel;
  $('mix40Apply').onclick=()=>{
    if(s.busy||state.recording||state.busy)return;
    s.focus64='';
    historyAction('应用路由、分组总线与母带',()=>{
      for(const t of state.tracks)if(s.draft.routes64?.has(t.id))t.route64=storedRoute64(s.draft.routes64.get(t.id));
      mix40Set(s.draft);
    });
    mixPanel();toast('已应用总线与母带，支持一次撤回。');
  };
  mix40Paint();mix40Monitor(s);
}
