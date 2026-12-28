// Project bus processing. Inputs are post-fader and post-automation. Guides and
// the recording monitor remain independent of a project's export processing.
const mix40Names={lead:'主唱',harmony:'和声 / 叠唱',adlib:'Ad-lib',bed:'伴奏'};
const mix40Keys=Object.keys(mix40Names);
const mix40Graphs=new WeakMap();
let mix40Session=null;
function mix40Group(t){
  if(t.guide||t.master||t.role==='成品混音')return '';
  if(t.role==='伴奏')return 'bed';
  if(/ad.?lib|点缀|回应|应答/i.test(t.role))return 'adlib';
  if(/和声|叠唱|低八度|高八度|和音|重唱|double|back|harm/i.test(t.role))return 'harmony';
  return 'lead';
}
function mix40Safe(raw){
  const n=(v,min,max,def=0)=>Number.isFinite(v)?Math.round(clamp(v,min,max)*100)/100:def;
  const groups={};
  for(const key of mix40Keys){
    const a=raw?.groups?.[key]||{};
    groups[key]={mute:a.mute===true,level:n(a.level,-24,12),comp:n(a.comp,0,100),drive:n(a.drive,0,100),verb:n(a.verb,0,100),echo:n(a.echo,0,100)};
  }
  return {on:raw?.on!==false,groups,target:n(raw?.target,-20,-9,-14),ceiling:n(raw?.ceiling,-6,-.5,-1),
    trim:n(raw?.trim,-24,12),glue:n(raw?.glue,0,100),width:n(raw?.width,50,145,100),post:n(raw?.post,-12,0)};
}
function mix40Lead(){
  if(state.fxBypass||!state.fx?.mix40?.on)return 0;
  return Math.max(2.5,120/Math.max(30,state.bpm)+.5);
}
// Fixed transfer curves are independent of the project and sample rate.
// Web Audio copies each curve on assignment. Keep a single immutable source.
const mix40Shapes=new Map();
function mix40Shape(name,make){
  if(!mix40Shapes.has(name))mix40Shapes.set(name,fxCurve(make));
  return mix40Shapes.get(name);
}
function mix40Build(ctx,output,settings,live=false,keys=mix40Keys){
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
  function vary(target,fn){controls.push([target,fn])}
  function update(value,initial=false){
    for(const [param,fn] of controls){
      const v=fn(value);
      if(initial||!live)param.value=v;
      else param.setTargetAtTime(v,ctx.currentTime,.012);
    }
  }
  function filter(input,type,freq){
    const f=node(ctx.createBiquadFilter(),input);f.type=type;f.frequency.value=freq;f.Q.value=-3;return f;
  }
  function shape(input,curve){
    const n=node(ctx.createWaveShaper(),input);n.curve=curve;return n;
  }
  function meter(key,input){
    if(!live)return;
    const a=node(ctx.createAnalyser(),input);a.fftSize=1024;meters[key]=a;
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
  // Live controls can be opened mid-playback. Only immutable offline passes
  // may omit a zero send or a blend that is known to stay completely dry.
  const need=param=>live||keys.some(k=>settings.groups[k][param]>0);
  const verb=need('verb')?stereo():null,echo=need('echo')?stereo():null;
  if(verb){
    const reverb=node(ctx.createConvolver(),filter(filter(verb,'highpass',220),'lowpass',7300));
    reverb.normalize=false;
    reverb.buffer=voiceImpulse(ctx,{type:'plate',seconds:1.38});
    gain(reverb,.56).connect(master);
  }
  if(echo){
    const repeats=filter(filter(echo,'highpass',210),'lowpass',5100);
    const beat=60/clamp(state.bpm||96,30,300)/(live?state.rate:1);
    for(const [i,scale] of [.5,1,1.5,2].entries()){
      const delay=node(ctx.createDelay(12),repeats);delay.delayTime.value=Math.min(11.9,beat*scale);
      const pan=node(ctx.createStereoPanner(),delay);pan.pan.value=i%2?-.5:.5;
      gain(pan,.55*Math.pow(.41,i)).connect(master);
    }
  }
  for(const k of keys){
    const get=cfg=>cfg.groups[k],input=inputs[k]=stereo();
    let line=live||get(settings).comp?parallel(input,c=>get(c).comp/100,false):input;
    if(live||get(settings).drive){
      const drive=shape(line,mix40Shape('drive',x=>Math.tanh(3.2*x)/2.1));
      line=blend(line,drive,c=>get(c).drive/100);
    }
    const fader=gain(line);
    vary(fader.gain,c=>get(c).mute?0:dbGain(get(c).level));
    taps[k]=fader;meter(k,fader);
    fader.connect(master);
    if(verb){const v=gain(fader);vary(v.gain,c=>get(c).verb/100);v.connect(verb)}
    if(echo){const d=gain(fader);vary(d.gain,c=>get(c).echo/100);d.connect(echo)}
  }
  // M/S width matrix. Identical channels stay identical across its full range.
  const split=node(ctx.createChannelSplitter(2),master),merge=node(ctx.createChannelMerger(2));
  for(let ch=0;ch<2;ch++)for(let dst=0;dst<2;dst++){
    const lane=gain();split.connect(lane,ch);lane.connect(merge,0,dst);
    vary(lane.gain,c=>(1+(ch===dst?1:-1)*c.width/100)*.5);
  }
  const glue=live||settings.glue?parallel(merge,c=>c.glue/100,true):merge;
  // Normalize around the chosen ceiling, retaining 12 dB of shaper headroom.
  // The final pass measures inter-sample overshoot and backs off the output.
  const drive=gain(glue);
  vary(drive.gain,c=>.25*dbGain(c.trim-c.ceiling));
  const knee=shape(drive,mix40Shape('knee',x=>{
    const v=Math.abs(x)*4;
    return Math.sign(x)*(v<=.82?v:.82+.18*Math.tanh((v-.82)/.18));
  }));
  const final=gain(knee);
  vary(final.gain,c=>dbGain(c.ceiling+c.post));
  final.connect(output);meter('master',final);update(settings,true);
  return {inputs,master,taps,meters,update,dispose(){for(const n of nodes)try{n.disconnect()}catch{}}};
}
function mix40ResetLive(){
  const active=mix40Graphs.get(ac);if(!active)return;
  active.dispose();mix40Graphs.delete(ac);
}
function mix40SideConfig(ctx){
  if(state.fxBypass)return null;
  return ctx===ac&&mix40Session?.preview?mix40Session.draft:state.fx?.mix40;
}
function mix40Destination(ctx,output,t){
  if(t.guide||state.fxBypass)return output;
  const cfg=mix40SideConfig(ctx);
  if(!cfg?.on)return output;
  let graph=mix40Graphs.get(ctx);
  if(!graph){
    graph=mix40Build(ctx,output,mix40Safe(cfg),ctx===ac);mix40Graphs.set(ctx,graph);
  }
  return graph.inputs[mix40Group(t)]||graph.master;
}
function mix40Sync(){
  const cfg=mix40Session?.preview?mix40Session.draft:state.fx?.mix40;
  const active=mix40Graphs.get(ac);
  if(state.playing){
    if(!!active!==!!(cfg?.on&&!state.fxBypass))refreshVoice();
    else if(active){
      active.update(mix40Safe(cfg));
      vfRefreshDucking();
    }
  }
}
function mix40Set(config){
  state.fx.mix40=mix40Safe(config);
  if(mix40Session){
    mix40Session.draft=mix40Safe(config);mix40Session.preview=false;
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
  let warm=Math.max(3,240/state.bpm+.5);
  for(const t of tracks){
    const rack=rackForTrack(t);
    if(rack)warm=Math.max(warm,Math.min(20,rackRenderLead(rack,state.bpm).seconds+.25));
  }
  // Keep one stereo pair per occupied group and one for the master. A
  // missing group still reports silence and retains its editable settings.
  const occupied=new Set(tracks.map(mix40Group));
  const keys=mix40Keys.filter(k=>occupied.has(k)),channels=2*(1+keys.length);
  const byKey=Object.fromEntries(mix40Keys.map(k=>[k,mix40Meter()]));
  const meters=[mix40Meter(),...keys.map(k=>byKey[k])];
  for(let at=0;at<total;at+=block){
    validate();
    const frames=Math.min(block,total-at),skip=Math.min(at,Math.ceil(warm*rate/128)*128);
    const start=(at-skip)/rate,end=(at+frames)/rate;
    const ctx=new OfflineAudioContext(channels,skip+frames,rate);
    const merge=ctx.createChannelMerger(channels),master=ctx.createGain(),graphs=[];
    master.channelCount=2;master.channelCountMode='explicit';
    merge.connect(ctx.destination);
    const tap=(input,index)=>{
      const split=ctx.createChannelSplitter(2);input.connect(split);
      split.connect(merge,0,index*2);split.connect(merge,1,index*2+1);
    };
    const graph=cfg.on?mix40Build(ctx,master,cfg,false,keys):null;
    const groups=graph?.inputs||{};
    tap(master,0);
    keys.forEach((k,i)=>{
      if(!graph){
        groups[k]=ctx.createGain();groups[k].channelCount=2;groups[k].channelCountMode='explicit';
        groups[k].connect(master);
      }
      tap(graph?graph.taps[k]:groups[k],i+1);
    });
    try{
      for(const t of tracks){
        if(!trackIntersects(t,start,end))continue;
        const src=ctx.createBufferSource(),gain=ctx.createGain(),when=Math.max(0,t.offset-start),songAt=Math.max(t.offset,start);
        src.buffer=bufferForTrack(t);gain.gain.value=t.volume;
        const v=voiceChain(ctx,src,gain,t,when,songAt,1,tracks,cfg);
        if(v)graphs.push(v);
        connectTrack(ctx,gain,groups[mix40Group(t)]||graph?.master||master,t,when,songAt);
        src.start(when,Math.max(0,start-t.offset));
      }
      const buffer=await ctx.startRendering();validate();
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
    }finally{graph?.dispose();for(const g of graphs)g.dispose()}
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
  const tracks=available.filter(t=>!t.mute&&(!solo||t.solo)&&t.volume>0);
  if(!tracks.length)throw Error('请打开至少一条有声音的正式轨道。参考原唱与导音不参与母带分析。');
  const source=mix40Safe(config);
  const draft=mix40Safe({...source,on:true,post:0});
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
  const next=mix40Safe(draft);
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
  ['verb','板式混响',0,100,1,'%'],['echo','拍点延迟',0,100,1,'%']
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
    '<button type="button" data-b40-mute="'+key+'" aria-label="静音'+mix40Names[key]+'">M</button></div>'+
    '<div class="b40Meta"><span>'+group.length+' 轨</span><span data-b40-read="'+key+'">—</span></div>'+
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
    input.previousElementSibling.textContent=mix40Format(v,unit,k==='level'||k==='trim');
    input.disabled=s.busy||(!cfg.on&&k!=='target');
  }
  for(const button of all('[data-b40-mute]',$('mix40Studio'))){
    const key=button.dataset.b40Mute,muted=cfg.groups[key].mute;
    button.setAttribute('aria-pressed',muted);button.disabled=s.busy||!cfg.on;
    button.closest('article').classList.toggle('muted',muted);
    const m=result?.after.groups[key];
    button.closest('article').querySelector('[data-b40-read]').textContent=Number.isFinite(m?.loudness)?mix40Format(m.loudness,' LUFS'):'—';
  }
  $('mix40On').textContent=cfg.on?'总线已开':'总线已关';$('mix40On').setAttribute('aria-pressed',cfg.on);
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
    '仅分析可听的正式音轨，不计参考人声和导音。推杆与发送调整会先在 B 试听。';
  mix40PaintPlay();
}
function mix40Monitor(s){
  const buf=new Float32Array(1024);
  const tick=()=>{
    if(s!==mix40Session||!$('mix40Studio')||!$('panel').open)return;
    const meters=mix40Graphs.get(ac)?.meters;
    for(const el of all('[data-b40-meter]',$('mix40Studio'))){
      const meter=meters?.[el.dataset.b40Meter];let max=0;
      if(state.playing&&meter){
        meter.getFloatTimeDomainData(buf);
        for(const x of buf)max=Math.max(max,Math.abs(x));
      }
      el.style.transform='scaleX('+clamp((20*Math.log10(Math.max(max,1e-6))+54)/54,0,1)+')';
    }
    s.timer=setTimeout(tick,70);
  };tick();
}
function mix40Detach(){
  const s=mix40Session;if(!s)return;
  mix40Session=null;s.ticket++;clearTimeout(s.timer);
  if(s.preview)mix40Sync();
}
async function mix40SuggestUI(s){
  if(s.busy){s.ticket++;s.busy=false;s.message='已停止分析，保留当前草稿。';mix40Paint();return}
  if(state.playing||playPending)pause();
  s.busy=true;s.message='正在准备全曲测量…';const n=++s.ticket;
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
function openMix40(){
  if(state.recording||state.busy)return toast('请结束录音或导出后再调整总线。');
  if(mix40Session)mix40Detach();
  const draft=mix40Safe(state.fx.mix40);
  modal('总线与智能母带','<section id="mix40Studio"><div class="b40Toolbar">'+
    '<button class="chip" id="mix40On"></button><div class="b40Compare"><button id="mix40A" class="chip">A · 工程</button><button id="mix40B" class="chip">B · 草稿</button></div>'+
    '<button id="mix40Play" class="chip"></button><button id="mix40Reset" class="link">重置草稿</button></div>'+
    '<div class="b40Main"><div class="b40Strips">'+mix40Keys.map(mix40Strip).join('')+'</div>'+
    '<aside class="b40Master"><div class="b40StripTop"><strong>立体声母带</strong><small>L / R</small></div><div class="b40Bar"><i data-b40-meter="master"></i></div>'+
    mix40MasterControls.map(c=>mix40Slider('',c)).join('')+'</aside></div>'+
    '<div class="b40Analysis"><div class="b40Grid"><div id="mix40_loudness"></div><div id="mix40_peakDb"></div><div id="mix40_correlation"></div></div>'+
    '<button class="secondary" id="mix40Auto"></button></div><progress id="mix40Progress" max="1" hidden></progress>'+
    '<div id="mix40Status" role="status"></div><div class="foot"><button class="link" id="mix40Back">返回声部混音</button>'+
    '<button class="primary" id="mix40Apply">应用到工程</button></div></section>',true);
  const s=mix40Session={draft,preview:false,result:null,ticket:0,busy:false,message:''};
  $('panelHistory').hidden=false;historyUpdateUI();
  const change=()=>{
    s.result=null;s.draft.post=0;s.preview=true;s.message='草稿已调整。可在 A 与 B 之间切换试听，或重新测量全曲。';
    mix40Paint();mix40Sync();
  };
  for(const el of all('[data-b40-key]',$('mix40Studio')))el.oninput=()=>{
    const {b40Group:g,b40Key:k}=el.dataset;
    (s.draft.groups[g]||s.draft)[k]=+el.value;change();
  };
  for(const el of all('[data-b40-mute]',$('mix40Studio')))el.onclick=()=>{
    const g=s.draft.groups[el.dataset.b40Mute];g.mute=!g.mute;change();
  };
  $('mix40A').onclick=()=>{s.preview=false;mix40Paint();mix40Sync()};
  $('mix40B').onclick=()=>{s.preview=true;mix40Paint();mix40Sync()};
  $('mix40Play').onclick=toggle;
  $('mix40On').onclick=()=>{s.draft.on=!s.draft.on;change()};
  $('mix40Reset').onclick=()=>{s.draft=mix40Safe(null);change()};
  $('mix40Auto').onclick=()=>mix40SuggestUI(s);
  $('mix40Back').onclick=mixPanel;
  $('mix40Apply').onclick=()=>{
    if(s.busy||state.recording||state.busy)return;
    historyAction('应用分组总线和母带',()=>mix40Set(s.draft));
    mixPanel();toast('已应用总线与母带，支持一次撤回。');
  };
  mix40Paint();mix40Monitor(s);
}
