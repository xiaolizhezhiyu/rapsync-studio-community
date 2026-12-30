// The same signal path is used by playback, bounce and film. The source PCM
// stays untouched. A linked envelope controls the undelayed sibilant band.
const profiles=demo.voices||[];
const voiceById=id=>profiles.find(p=>p.id===id)||null;
const dbGain=db=>Math.pow(10,db/20);
const voiceEligible=t=>!t.master&&!t.guide&&t.role!=='伴奏'&&t.role!=='成品混音';
const pluginDefaults=['input','eq','deesser','compressor','saturation','tone','doubler','reverb','delay'];
const pluginNames={input:'输入滤波',eq:'EQ',deesser:'齿音',compressor:'压缩',saturation:'饱和',tone:'音色',doubler:'叠唱',reverb:'混响',delay:'延迟'};
const fxDefaults={trim:0,tone:0,control:0,space:0,echo:0,width:100,chain:[...pluginDefaults]};
const fxLimits={trim:[-12,12],tone:[-5,5],control:[-9,9],space:[-36,9],echo:[-36,9],width:[0,150]};
const trackMacroDefaults={presence:0,body:0,space:0,tight:0};
const safeTrackMacro=raw=>Object.fromEntries(Object.entries(trackMacroDefaults).map(([k,v])=>[k,clamp(Number.isFinite(raw?.[k])?raw[k]:v,-100,100)]));
const trackMacro=t=>safeTrackMacro(t?.macro);
function safeFX(raw){
  const o={...fxDefaults};
  for(const [k,range] of Object.entries(fxLimits))if(Number.isFinite(raw?.[k]))o[k]=clamp(raw[k],...range);
  if(raw?.rack)o.rack=safeRack(raw.rack);
  if(raw?.mix40&&typeof mix40Safe==='function')o.mix40=mix40Safe(raw.mix40);
  o.chain=[...(Array.isArray(raw?.chain)?raw.chain:pluginDefaults)].filter((id,i,a)=>pluginDefaults.includes(id)&&a.indexOf(id)===i);
  return o;
}
function fxChainFor(t){
  const chain=Array.isArray(t?.pluginChain)?t.pluginChain:state.fx.chain;
  return chain.filter((id,i,a)=>pluginDefaults.includes(id)&&a.indexOf(id)===i);
}
const fxHas=(chain,id)=>chain.includes(id);
function profileFor(t,at=state.time){
  return !rackForTrack(t)&&voiceEligible(t)&&!state.fxBypass&&!t.fxBypass&&t.profile!=='dry'&&fxChainFor(t).length?selectedVoice(t,at):null;
}
function profileLayer(t,p){
  const l=p.layers,r=t.role;
  if(/ad.?lib|点缀|回应|应答/i.test(r))return [l.adlibDb,l.adlibPan,168,3,4];
  if(/低|low|octave/i.test(r))return [l.lowDb,Math.round(l.highPan*.74),96,1,-4];
  if(/和声|高|harm|back/i.test(r))return [l.highDb,-l.highPan,150,2,-2];
  if(/叠|double/i.test(r))return [l.doubleDb,/右|R$/i.test(r)?l.doublePan:-l.doublePan,120,-2,-5];
  return [0,0,0,0,0];
}
function echoSeconds(token,bpm){
  if(token.endsWith('ms'))return parseFloat(token)/1000;
  return 60/bpm*({'1/4':1,'1/8D':.75,'1/8':.5,'1/16':.25}[token]||.5);
}
const impulseCache=new Map();
function voiceImpulse(ctx,r){
  const key=[ctx.sampleRate,r.type,r.seconds].join('/');
  if(impulseCache.has(key))return impulseCache.get(key);
  const sr=ctx.sampleRate,len=Math.ceil(sr*r.seconds),b=ctx.createBuffer(2,len,sr);
  let seed=3410989;
  for(let ch=0;ch<2;ch++){
    const a=b.getChannelData(ch);
    let prev=0,power=0;
    for(let i=0;i<len;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const x=seed/2147483648-1,f=r.type==='plate'?.81:r.type==='room'?.62:.43;
      prev+=f*(x-prev);
      a[i]=prev*Math.min(1,i/(sr*(r.type==='hall'?.035:.006)))*Math.exp(-6.91*i/len);
      power+=a[i]*a[i];
    }
    const norm=.84/Math.sqrt(power||1);
    for(let i=0;i<len;i++)a[i]*=norm;
    const taps=r.type==='room'?[.008,.013,.021,.033]:r.type==='plate'?[.012,.018,.025]:[.022,.031,.052,.077];
    taps.forEach((time,i)=>a[Math.floor(sr*(time+ch*(i%2?.002:.0035)))]+=.31/(1+i*.45));
  }
  if(impulseCache.size>=12)impulseCache.delete(impulseCache.keys().next().value);
  impulseCache.set(key,b);return b;
}
function fxCurve(fn){
  const a=new Float32Array(4097);
  for(let i=0;i<a.length;i++)a[i]=fn(i/2048-1);
  return a;
}
// Web Audio compressor applies a fixed makeup gain. Measure that gain from
// its static transfer curve, then add just the recipe's own makeup value.
function compressorTrim(c){
  const threshold=dbGain(c.threshold),ratio=c.ratio;
  return Math.pow(threshold, .6*(1-1/ratio))*dbGain(c.makeup);
}
function hookAt(s){return s.kind?s.kind==='chorus':!/回到副歌|副歌前|pre.?chorus/i.test(s.name)&&/副歌|主句|合唱|Hook|Chorus|最后一遍/i.test(s.name)}
// Estimate the level of active phrases, ignoring gaps and the quietest 18 dB.
// Compensate part of the expected reduction without normalizing quiet takes.
const voiceLevels=new WeakMap();
const essDetector66={
  rect:fxCurve(Math.abs),
  knee:fxCurve(v=>{
    const x=Math.max(0,v);
    return x*x/(x*x+.00052);
  })
};
function phraseLevel(buffer){
  if(voiceLevels.has(buffer))return voiceLevels.get(buffer);
  const a=buffer.getChannelData(0),b=buffer.numberOfChannels>1?buffer.getChannelData(1):null;
  const n=Math.round(buffer.sampleRate*.1),levels=[];
  for(let i=0;i<a.length;i+=n){
    // A stride of eight misses a 6 kHz sine at a zero crossing. Average
    // channel powers so anti-phase and right-only vocals stay detectable.
    let ss=0;
    const end=Math.min(i+n,a.length),ns=end-i;
    for(let j=i;j<end;j++)ss+=b?(a[j]*a[j]+b[j]*b[j])*.5:a[j]*a[j];
    if(ss>0)levels.push(10*Math.log10(ss/ns));
  }
  levels.sort((a,b)=>a-b);
  const floor=Math.max(-48,(levels[Math.floor(levels.length*.95)]??-80)-18);
  const active=levels.filter(v=>v>=floor);
  const db=active[Math.floor(active.length*.7)]??-80;
  voiceLevels.set(buffer,db);return db;
}
function voiceBaseChain(ctx,src,destination,t,when,songStart,rate=1){
  const rack=rackForTrack(t),polish=t.polish?.on?vpBuild(ctx,src,t,when,songStart,rate):null;
  if(rack){
    if(t.fxBypass||state.fxBypass){src.connect(destination);return}
    return rackBuildGraph(ctx,src,destination,rack,bpmAt(songStart),rate,{when,songStart,polish,fitTrack:vfEnabled(t)&&vfHasFront(t.voiceFit)?t:null,automation:t.automation,beatOffset:clockAt(songStart)?.anchor??state.beatOffset});
  }
  const p=profileFor(t,songStart);
  if(!p){
    if(vfEnabled(t)&&vfHasFront(t.voiceFit))vfCleanInput(ctx,src,destination,t,when,songStart,rate,t.offset+src.buffer.duration,polish);
    else (polish?.input||src).connect(destination);
    return;
  }
  const duration=Math.min(Math.max(0,(t.offset||0)+src.buffer.duration-songStart),src.buffer.duration);
  const renderEnd=ctx.length?Math.max(0,ctx.length/ctx.sampleRate-when)*rate:Infinity;
  const end=songStart+Math.min(duration||src.buffer.duration,renderEnd);
  const schedule=vfVoiceSchedule(t,p,vocalSegments(t,songStart,end),songStart,end);
  if(!schedule)return buildVoiceProfile(ctx,src,destination,t,when,songStart,rate,p,null,polish);
  const choices=new Set(schedule.filter((s,i)=>!schedule[i+1]||schedule[i+1].start+schedule[i+1].blend>songStart).map(s=>s.profile));
  for(const choice of choices)buildVoiceProfile(ctx,src,destination,t,when,songStart,rate,choice,schedule,polish);
}
function buildVoiceProfile(ctx,src,destination,t,when,songStart,rate,p,segments,polish){
  const macro=ctx===ac&&t._macroPreview?t._macroPreview:trackMacro(t),baseFx=safeFX(state.fx),fx={...baseFx,
    tone:clamp(baseFx.tone+macro.presence*.012,-5,5),
    control:clamp(baseFx.control+macro.tight*.04,-9,9),
    space:clamp(baseFx.space+macro.space*.12,-36,9),
    echo:clamp(baseFx.echo+macro.space*.08,-36,9)
  },[level,pos,hp,roomLift,delayLift]=profileLayer(t,p);
  const node=(from,to)=>{from.connect(to);return to};
  const gain=(from,value)=>{const g=ctx.createGain();g.gain.value=value;return node(from,g)};
  const filter=(from,type,f,q=.707,amount=0)=>{
    const b=ctx.createBiquadFilter();b.type=type;b.frequency.value=f;b.Q.value=q;b.gain.value=amount;return node(from,b)
  };
  const wait=(from,seconds)=>{const d=ctx.createDelay(10);d.delayTime.value=seconds;return node(from,d)};
  const pan=(from,pos)=>{const n=ctx.createStereoPanner();n.pan.value=clamp(pos,-1,1);return node(from,n)};
  const shape=(from,fn)=>{const sh=ctx.createWaveShaper();sh.curve=fxCurve(fn);sh.oversample='4x';return node(from,sh)};
  const move=(param,read)=>{if(segments)vocalCurve(param,segments,when,songStart,rate,read)};
  const chain=fxChainFor(t),c={...p.comp,threshold:p.comp.threshold-fx.control};
  const adapted=segments?.some(s=>s.design);
  // Never reorder an explicitly edited chain. The default personalized path
  // controls dynamics before de-essing to catch newly exposed consonants.
  if(adapted&&t.voiceFit.front&&t.voiceFit.amount&&!t.pluginChain&&chain.join()===pluginDefaults.join()){
    const ix=chain.indexOf('deesser');chain.splice(ix,2,'compressor','deesser');
  }
  let main=polish?.input||src,compensation=0;
  for(const plugin of chain){
    if(plugin==='input'){
      main=filter(gain(main,dbGain(fx.trim)),'highpass',Math.max(p.hp,hp));
      if(adapted)move(main.frequency,s=>Math.max(hp,clamp(p.hp+(s.design?.hp||0),40,210)));
    }
    if(plugin==='eq')p.eq.forEach(([f,db,q],i)=>{
      const macroDb=i===0?macro.body*.035:i===1?macro.presence*.032:0;
      main=filter(main,i===2?'highshelf':'peaking',f,q,db+macroDb+(i===2?fx.tone:0));
      if(adapted&&i===0){
        move(main.gain,s=>s.design?vfBodyGain(db,s.design.body)+macroDb:db+macroDb);
        main=filter(main,'peaking',825,1.12);
        move(main.gain,s=>s.design?.box||0);
      }
      if(adapted&&i===1)move(main.gain,s=>clamp(db+macroDb+(s.design?.focus||0),-12,12));
      if(i===2)move(main.gain,s=>clamp(db+macroDb+fx.tone+s.row.tone+(s.design?.air||0),-12,12));
    });
    if(plugin==='deesser'){
      const clear=gain(main,1),band=filter(main,'bandpass',p.ess.hz,1.45);
      // Only the detector is nonlinear. Subtract the current band, never
      // a delayed, distorted copy of a previous consonant.
      const rect=node(band,ctx.createWaveShaper());rect.curve=essDetector66.rect;
      const linked=gain(rect,1);linked.channelCountMode='explicit';linked.channelCount=1;
      const smooth=filter(linked,'lowpass',100,-6.02);
      const detector=node(smooth,ctx.createWaveShaper());detector.curve=essDetector66.knee;
      const edge=gain(band,0),amount=gain(detector,dbGain(-p.ess.maxDb)-1);
      if(adapted)move(amount.gain,s=>dbGain(-clamp(p.ess.maxDb+(s.design?.ess||0),0,12))-1);
      amount.connect(edge.gain);edge.connect(clear);main=clear;
    }
    if(plugin==='compressor'){
      const comp=node(main,ctx.createDynamicsCompressor());
      comp.threshold.value=c.threshold;comp.ratio.value=c.ratio;comp.knee.value=4;
      comp.attack.value=c.attack/1000;comp.release.value=c.release/1000;
      const dynamic=s=>vfCompSettings({...c,threshold:clamp(c.threshold-s.row.control,-65,-2),ratio:clamp(c.ratio+s.row.control*.12,1.25,10)},s.design);
      move(comp.threshold,s=>dynamic(s).threshold);move(comp.ratio,s=>dynamic(s).ratio);
      move(comp.attack,s=>clamp(dynamic(s).attack*(1-s.row.control*.045),3,70)/1000);
      move(comp.release,s=>clamp(dynamic(s).release*(1-s.row.control*.04),32,230)/1000);
      main=gain(comp,compressorTrim(c));
      move(main.gain,s=>compressorTrim(dynamic(s))*dbGain(s.row.control*.32));
      compensation=clamp((phraseLevel(src.buffer)+3-p.comp.threshold)*(1-1/c.ratio)*.61,0,5);
    }
    if(plugin==='saturation'){
      const drive=dbGain(p.drive);
      if(adapted){main=gain(main,1);move(main.gain,s=>dbGain(s.design?.drive||0))}
      main=shape(main,x=>Math.tanh(drive*x)/drive);
      if(adapted){main=gain(main,1);move(main.gain,s=>dbGain(-(s.design?.drive||0)))}
    }
    if(plugin==='tone'&&hp)main=filter(main,'lowpass',hp>=160?6400:9300);
  }
  // Gates are after the compressor and before the sends. Both branches
  // analyse the same source, so the incoming singer never starts uncompressed.
  const sum=gain(gain(main,dbGain(compensation)),dbGain(level));
  if(segments&&!segments.fixed)move(sum.gain,s=>s.profile===p?dbGain(level+s.row.level):0);
  else if(!hp&&(!state.vocalPlan||state.vocalPlan.legacy)){
    // Keep prior project dynamics until the owner enables section mixing.
    const sections=librarySections(librarySongs().find(s=>s.id===state.libraryId)||{});
    if(sections.length){
      const mult=s=>hookAt(s)?dbGain(p.layers.hookDb):1;
      sum.gain.setValueAtTime(mult(sections.findLast(s=>s.start<=songStart)||sections[0]),when);
      for(const s of sections)if(s.start>songStart)sum.gain.setTargetAtTime(mult(s),when+(s.start-songStart)/rate,.045);
    }
  }
  const width=fx.width/100;
  const spread=(from,pos)=>{
    const stereo=pan(from,pos*width);
    move(stereo.pan,s=>clamp(pos*width*s.row.width/100*(1+(s.design?.width||0)/100),-1,1));return stereo;
  };
  spread(sum,pos/100).connect(destination);
  if(fxHas(chain,'doubler')){
    for(const [delay,side,db] of [[.013,-.32,-12],[.019,.32,-14]]){
      const lift=p.id==='vf_neutral'?-11:0,copy=gain(spread(wait(sum,delay),side),dbGain(db+lift));
      move(copy.gain,s=>dbGain(db+lift+s.row.double));copy.connect(destination);
    }
  }
  const room=p.reverb,echo=p.delay;
  let returns=destination;
  if(polish&&(fxHas(chain,'reverb')||fxHas(chain,'delay'))){
    returns=ctx.createGain();polish.wet(returns).connect(destination);
  }
  if(fxHas(chain,'reverb')&&fx.space>-36){
    const send=gain(sum,dbGain(room.sendDb+roomLift+fx.space));
    move(send.gain,s=>dbGain(Math.min(-2,room.sendDb+roomLift+fx.space+s.row.space+(s.design?.space||0))));
    const feed=t.automation?.reverb?auSend(ctx,send,t.automation,'reverb',when,songStart,rate):send;
    let input=filter(feed,'highpass',hp?300:185);
    input=filter(input,'lowpass',room.lp);
    const conv=ctx.createConvolver();conv.normalize=false;conv.buffer=voiceImpulse(ctx,room);
    wait(input,room.preMs/1000).connect(conv);conv.connect(returns);
  }
  if(fxHas(chain,'delay')&&fx.echo>-36){
    const time=echoSeconds(echo.time,bpmAt(songStart))/rate,base=echo.sendDb+delayLift+fx.echo;
    const send=gain(sum,dbGain(base));move(send.gain,s=>dbGain(Math.min(-3,base+s.row.echo+(s.design?.echo||0))));
    const feed=t.automation?.delay?auSend(ctx,send,t.automation,'delay',when,songStart,rate):send;
    let tail=filter(filter(feed,'highpass',275),'lowpass',Math.min(5100,room.lp*.71));
    for(let i=0;i<4;i++){
      const g=Math.pow(echo.feedback/100,i);
      if(dbGain(base+(segments?8:0))*g<.00035)break;
      tail=wait(tail,time);
      for(const seg of state.tempoMap||[])if(seg.start>songStart){
        const at=when+(seg.start-songStart)/rate;
        tail.delayTime.setTargetAtTime(echoSeconds(echo.time,seg.bpm)/rate,at,.018);
      }
      gain(spread(tail,i%2?-.52:.45),g).connect(returns);
    }
  }
}
let voiceRefreshTicket=0;
function refreshVoice(){
  const ticket=++voiceRefreshTicket,tracks=state.tracks;
  if(voiceAudition)startVoiceAudition();
  if(!state.playing){updateGains();return}
  const pending=tracks.filter(needsTrackAudio);
  if(!pending.length){seek(current());return}
  // Keep the existing graph audible while a new scene is being prepared.
  // Only the newest request may replace it, at the current playback time.
  const valid=()=>ticket===voiceRefreshTicket&&state.playing&&tracks===state.tracks;
  Promise.all(pending.map(prepareTrackAudio)).then(()=>{
    if(!valid())return;
    if(tracks.some(needsTrackAudio))refreshVoice();else seek(current());
  }).catch(e=>{if(valid())deviceError(e)});
}
let voiceAudition=null;
function stopVoiceAudition(){
  if(!voiceAudition)return;
  const {source,output}=voiceAudition;
  voiceAudition=null;source.onended=null;source.stop();source._rackGraph?.dispose();source.disconnect();output.disconnect();
  if($('guidePreview'))$('guidePreview').textContent='试用导唱 8 秒';
}
async function startVoiceAudition(){
  stopVoiceAudition();
  const guide=state.tracks.find(t=>t.guide&&t.role==='主唱');
  if(!guide||!$('guidePreview'))return;
  pause();try{await ensureMonitorOutput()}catch(e){deviceError(e);return}
  if(!$('guidePreview')||!$('panel').open)return;
  const {at:marked,singer}=vocalGuidePosition();
  const start=clamp(marked-guide.offset,0,Math.max(0,trackDuration(guide)-.05));
  const span=Math.min(8,trackDuration(guide)-start);
  const source=ac.createBufferSource(),output=ac.createGain(),when=ac.currentTime+.03;
  source.buffer=arrangedBuffer(guide);
  source._rackGraph=voiceChain(ac,source,output,{role:'主唱',singer,offset:guide.offset},when,start+guide.offset);
  output.gain.value=0;output.gain.setTargetAtTime(.8,when,.008);
  output.gain.setTargetAtTime(0,when+Math.max(0,span-.11),.022);output.connect(bus);
  voiceAudition={source,output};source.onended=stopVoiceAudition;
  source.start(when,start,span);$('guidePreview').textContent='停止导唱';
}
function styleName(id){
  const p=voiceById(id);return p?p.artist+' · '+p.style:'原声';
}
function fxOverview(){
  return rackOverviewMarkup().replace('<div class="mxLinks">','<div class="mxLinks"><button class="rxButton" id="openMix40" aria-pressed="'+!!(state.fx.mix40?.on&&!state.fxBypass)+'">'+icon('mixer')+'总线与母带</button>');
}
function bindVoice(){
  if($('openMix40'))$('openMix40').onclick=()=>openMix40();
  $('editVoice').onclick=voicePanel;
  $('fxBypass').onclick=()=>{historyAction('切换全曲混音效果',()=>{state.fxBypass=!state.fxBypass});refreshVoice();mixPanel()};
}
function recordingTone(ch){
  return room.armTone?.[ch]??(room.recordTone||'off');
}
function armSwitches(ch){
  return '<span class="trackSwitches" data-arm="'+ch+'"><button type="button" data-arm-fx="'+ch+'">FX</button><button type="button" data-arm-at="'+ch+'">AT</button></span>';
}
function paintArmSwitches(){
  if(!room.active)return;
  const pair=$('micRoute').value==='pair';
  const value=pair&&recordingTone(0)!==recordingTone(1)?'split':recordingTone(0);
  if($('recordTone').value!==value)$('recordTone').value=value;
  for(const row of all('[data-arm]',$('roomLanes'))){
    const ch=+row.dataset.arm,fx=row.querySelector('[data-arm-fx]'),at=row.querySelector('[data-arm-at]');
    const configured=!!harmonyInput(ch)||(state.fx.rack?rackAudible(state.fx.rack):!!selectedVoice(routeTrack(ch))&&!!state.fx.chain?.length);
    const on=configured&&!state.fxBypass&&!armFxOff(ch),mode=recordingTone(ch);
    const name='输入 '+(ch+1)+' · ';
    fx.setAttribute('aria-pressed',on);fx.dataset.unset=String(!configured||!!state.fxBypass);
    fx.title=name+(!configured?'选择人声预设':state.fxBypass?'全曲效果已关闭':on?'新录音关闭混音效果':'新录音启用混音效果');
    fx.setAttribute('aria-label',fx.title);
    at.setAttribute('aria-pressed',mode!=='off');
    at.title=name+'新录音 Auto Tone · '+toneRecordName(mode);
    at.setAttribute('aria-label',at.title);
  }
}
function bindArmSwitches(root){
  for(const el of all('[data-harmony-arm]',root))el.onchange=()=>setHarmonyInput(+el.dataset.harmonyArm,el.value);
  for(const row of all('[data-arm]',root)){
    const ch=+row.dataset.arm;
    row.querySelector('[data-arm-fx]').onclick=()=>{
      if(state.busy||state.recording)return;
      if(state.fxBypass||!harmonyInput(ch)&&state.fx.rack&&!rackAudible(state.fx.rack)){openFromRoom(()=>rackPanel());return}
      if(!harmonyInput(ch)&&!state.fx.rack&&(!selectedVoice(routeTrack(ch))||!state.fx.chain?.length)){openFromRoom(voicePanel);return}
      const arm=harmonyArm(ch);
      if(arm)arm.bypass=!arm.bypass;
      else{room.armBypass??=[];room.armBypass[ch]=!room.armBypass[ch]}
      paintArmSwitches();projectSettingsChanged('输入效果开关');
    };
    row.querySelector('[data-arm-at]').onclick=()=>{
      if(state.busy||state.recording)return;
      room.armTone??=[];
      const old=recordingTone(ch);
      if(old!=='off')room.lastTone=old;
      const mode=old==='off'?(room.lastTone||'scale'):'off';
      if($('micRoute').value==='pair')room.armTone[ch]=mode;
      else{room.recordTone=mode;room.armTone=[]}
      paintArmSwitches();projectSettingsChanged('录音修音设置');
    };
  }
}
function trackSwitches(t){
  if(!voiceEligible(t))return '';
  return '<span class="trackSwitches" data-mix-track="'+t.id+'"><button type="button" data-track-fx="'+t.id+'">FX</button><button type="button" data-track-at="'+t.id+'">AT</button>'+(t.voiceColor?'<button type="button" data-color-switch="'+t.id+'">VC</button>':'')+'</span>';
}
function paintTrackSwitches(t){
  if(typeof paintFreeze==='function')paintFreeze(t);
  for(const row of all('[data-mix-track="'+t.id+'"]')){
    const fx=row.querySelector('[data-track-fx]'),at=row.querySelector('[data-track-at]');
    const on=autoToneActive(t),active=hasTrackFX(t)||!!(t.bypassVoiceTools&&!state.fxBypass&&(on||vcActive(t))),rack=rackForTrack(t);
    const info=state.fxBypass?'全曲效果已关闭':t.polish?.on&&(t.profile!=='dry'||rack)?(t.fxBypass?'恢复本轨效果和人声精修':'旁通本轨效果和人声精修'):t.voiceFit?.on&&t.profile!=='dry'?(t.fxBypass?'恢复本轨效果和智能混音':'旁通本轨效果和智能混音'):rack?(!rackAudible(rack)?'编辑效果链':t.fxBypass?'恢复本轨效果器':'旁通本轨效果器'):!selectedVoice(t)?'选择本轨预设':!fxChainFor(t).length?'本轨插件全关':t.fxBypass?'恢复本轨混音效果':'关闭本轨混音效果';
    fx.title=(t.bypassVoiceTools&&!state.fxBypass?(t.fxBypass?'恢复本轨效果':'旁通本轨效果'):info)+(t.bypassVoiceTools?' · 同时控制修音和变声':' · 保留修音和变声');fx.setAttribute('aria-label',t.name+' · '+fx.title);fx.setAttribute('aria-pressed',active);
    fx.dataset.unset=String(!active&&!t.fxBypass);
    at.title=t.fxBypass&&t.bypassVoiceTools?'修音随本轨 FX 旁通，先恢复 FX':(on?'关闭':'打开')+'本轨 Auto Tone · 不改变混音';
    at.setAttribute('aria-label',t.name+' · '+at.title);at.setAttribute('aria-pressed',on);
    at.classList.toggle('processing',on&&needsAutoTone(t));
    const vc=row.querySelector('[data-color-switch]');
    if(vc)vcPaintSwitch(vc,t);
  }
  const polishButton=$('tracks')?.querySelector('[data-polish="'+state.tracks.indexOf(t)+'"]');
  if(polishButton)vpPaintButton(polishButton,t);
  const macroButton=$('tracks')?.querySelector('[data-macro="'+state.tracks.indexOf(t)+'"]');
  if(macroButton)macroButton.textContent=macroButtonLabel(t);
  const fit=$('tracks')?.querySelector('[data-voice-fit="'+state.tracks.indexOf(t)+'"]');
  if(fit){fit.textContent=vfEnabled(t)?'已适配':t.voiceFit?'适配暂停':'智能混音';fit.setAttribute('aria-pressed',String(vfEnabled(t)))}
  const tone=$('tracks')?.querySelector('[data-tone="'+state.tracks.indexOf(t)+'"]');
  if(tone)tone.textContent='Auto Tone · '+autoToneName(t);
}
function bindTrackSwitches(root){
  for(const row of all('[data-mix-track]',root)){
    const t=state.tracks.find(track=>track.id===+row.dataset.mixTrack);
    if(!t)continue;
    paintTrackSwitches(t);
    const vc=row.querySelector('[data-color-switch]');
    if(vc)vc.onclick=()=>t.bypassVoiceTools&&t.fxBypass?toast('音色转换随本轨 FX 旁通，请先恢复 FX。'):vcToggleTrack(t);
    row.querySelector('[data-track-fx]').onclick=()=>{
      if(state.busy||state.recording&&!state.recording.started||state.recording?.finishing)return;
      if(state.fxBypass){toast('全曲效果已关闭，请先在混音中点「恢复效果」。');return}
      const rack=rackForTrack(t);
      const fitted=t.voiceFit?.on&&t.profile!=='dry'||t.polish?.on&&(t.profile!=='dry'||rack)||t.bypassVoiceTools&&(t.fxBypass||t.autoTone?.enabled||vcEngaged(t.voiceColor));
      if(!fitted&&rack&&!rackAudible(rack)){if(!state.recording)openFromRoom(()=>rackPanel(t));return}
      if(!fitted&&!rack&&(!selectedVoice(t)||!fxChainFor(t).length)){
        if(state.recording){toast('录制结束后可在轨道设置中选择预设和插件。');return}
        editRoomTrack(t);
        if(!fxChainFor(t).length&&$('trackPlugins'))$('trackPlugins').open=true;
        $('editTrackProfile')?.focus();return;
      }
      historyAction('切换本轨混音效果',()=>{t.fxBypass=!t.fxBypass;room.trackDirty=true});
      refreshTrackSound(t);paintTrackSwitches(t);roomTransport();
    };
    row.querySelector('[data-track-at]').onclick=()=>{
      if(state.busy||state.recording&&!state.recording.started||state.recording?.finishing)return;
      if(t.bypassVoiceTools&&t.fxBypass)return toast('修音随本轨 FX 旁通，请先恢复 FX。');
      historyAction('切换本轨修音',()=>{
        const enabled=!autoToneActive(t);
        t.autoTone={...autoToneDefaults(),...t.autoTone,enabled};
        if(enabled&&!hasPitchEdits(t)){t.autoTone.localOnly=false;if(!t.autoTone.strength)t.autoTone.strength=autoToneDefaults().strength}
        room.trackDirty=true;
      });
      paintTrackSwitches(t);roomTransport();
      autoToneChanged(t).finally(()=>paintTrackSwitches(t));
    };
  }
}
function trackFxMarkup(t){
  return '<section class="trackFxCard"><div class="between wrapRow"><label class="inline"><input type="checkbox" id="trackFxEnabled" '+(t.fxBypass?'':'checked')+'>本轨混音 FX</label><small id="trackFxInfo"></small></div>'+
    '<label class="inline" title="关闭本轨 FX 时暂停修音和音色转换，恢复时沿用原参数。全曲旁通仍只控制混音。"><input type="checkbox" id="linkVoiceBypass" '+(t.bypassVoiceTools?'checked':'')+'>本轨 FX 同时旁通修音和变声</label>'+
    '<details id="trackPlugins"><summary>单独开关插件</summary><div id="trackPluginGrid"></div><div class="between wrapRow"><small>只修改本轨的插件组合</small><button type="button" class="link" id="trackFxReset">跟随全曲</button></div></details></section>';
}
function bindTrackFx(t){
  let custom=t.pluginChain?.slice()??null;
  const enabled=$('trackFxEnabled'),grid=$('trackPluginGrid'),profile=$('editTrackProfile');
  const chosenRack=()=>profile.value==='__rack__'?t.rack:harmonyOptionRack(profile.value);
  const read=()=>({fxBypass:!enabled.checked,bypassVoiceTools:$('linkVoiceBypass').checked,pluginChain:custom?.slice()??null,rack:chosenRack()});
  const paint=()=>{
    const rack=chosenRack()||(!profile.value&&custom==null?state.fx.rack:null);
    $('trackPlugins').hidden=!!rack;
    if(rack){$('trackFxInfo').textContent=(state.fxBypass||!enabled.checked?'已旁通 · ':'')+rack.name+' · '+rack.devices.length+' 台';return}
    const chain=custom??state.fx.chain,valid=!!selectedVoice({...t,...vocalChoice(profile.value,t),rack:null,pluginChain:custom});
    $('trackFxInfo').textContent=state.fxBypass?'全曲效果已关闭':!enabled.checked?'已关闭 · 保留设置':!valid?'请选择人声预设':(custom?'本轨自选':'跟随全曲')+' · '+chain.length+'/'+pluginDefaults.length;
    const order=[...chain,...pluginDefaults.filter(id=>!chain.includes(id))];
    grid.innerHTML=order.map(id=>'<button type="button" class="chip" data-track-plugin="'+id+'" aria-pressed="'+chain.includes(id)+'">'+pluginNames[id]+'</button>').join('');
    $('trackFxReset').disabled=custom==null;
    all('[data-track-plugin]',grid).forEach(b=>b.onclick=()=>{
      const id=b.dataset.trackPlugin;
      custom=chain.includes(id)?chain.filter(x=>x!==id):[...chain,id];
      paint();grid.querySelector('[data-track-plugin="'+id+'"]').focus({preventScroll:true});
      grid.dispatchEvent(new Event('input',{bubbles:true}));
    });
  };
  $('trackFxReset').onclick=()=>{custom=null;paint();grid.dispatchEvent(new Event('input',{bubbles:true}))};
  enabled.onchange=paint;profile.onchange=()=>{if(!profile.value)custom=null;paint()};paint();return read;
}
function openTrackMacro(t){
  if(!t||!voiceEligible(t)||state.recording||state.busy)return;
  const original=trackMacro(t),values={...original},scroll=$('panelContent').scrollTop;
  const defs=[['presence','存在感','咬字清晰度和高频亮度'],['body','厚度','人声的低中频分量'],['space','空间','混响与延迟的发送量'],['tight','紧致','压缩力度和动态起伏']];
  const profile=profileFor(t);
  const note=rackForTrack(t)?'本轨使用 DIY 效果链。宏会保存，切回内置预设后生效。':
    state.fxBypass||t.fxBypass?'效果已旁通。恢复本轨和全曲效果后，宏才会生效。':
    !profile?'请在轨道列表选择内置人声预设并开启插件，宏会保留到启用时。':
    '只调整当前人声。拖动即可试听，取消会还原本次修改。';
  const controls=defs.map(([id,label,hint])=>'<label class="macroSlider"><span><b>'+label+'</b><small>'+hint+'</small><output id="macroRead_'+id+'"></output></span><input type="range" id="macro_'+id+'" aria-label="'+label+'" min="-100" max="100" step="1" value="'+original[id]+'"></label>').join('');
  modal('轨道快速宏','<div class="stack trackMacroPanel"><div class="between wrapRow"><strong>'+esc(t.name)+'</strong><button class="chip" id="macroPreview">'+(state.playing?'暂停试听':'试听工程')+'</button></div><p class="hint'+(!profile?' macroHeld':'')+'">'+esc(note)+'</p>'+controls+
    '<div class="foot"><button class="link" id="macroReset">恢复默认</button><button class="secondary" id="macroCancel">取消</button><button class="primary" id="macroApply">应用到本轨</button></div></div>');
  let pending=0,finished=false;
  const paint=()=>defs.forEach(([id])=>{
    const el=$('macro_'+id),label=(values[id]>0?'+':'')+values[id]+'%';
    $('macroRead_'+id).textContent=label;el.value=values[id];el.setAttribute('aria-valuetext',label);rangeFill(el);
  });
  const preview=()=>{
    paint();clearTimeout(pending);
    if(!profile)return;
    t._macroPreview={...values};
    if(state.playing)pending=setTimeout(()=>{if(!finished)refreshTrackSound(t)},75);
  };
  const finish=(apply,back=true)=>{
    if(finished)return;finished=true;clearTimeout(pending);
    $('panel').removeEventListener('close',cancel);
    const auditioned=!!t._macroPreview;delete t._macroPreview;
    const changed=apply&&defs.some(([id])=>values[id]!==original[id])&&state.tracks.includes(t);
    if(changed)historyAction('调整轨道快速宏',()=>{t.macro=safeTrackMacro(values);room.trackDirty=true});
    if(changed&&profile)v60LearnMove(t,{warm:values.body-original.body,bright:values.presence-original.presence,
      space:values.space-original.space,steady:values.tight-original.tight},'快速宏调整');
    if(auditioned||changed)refreshTrackSound(t);
    if(back){mixPanel();$('panelContent').scrollTop=scroll;$('tracks')?.querySelector('[data-macro="'+state.tracks.indexOf(t)+'"]')?.focus({preventScroll:true})}
    if(changed)toast((profile?'快速宏已应用 · ':'快速宏已保存，待启用内置预设 · ')+t.name);
  };
  const cancel=()=>finish(false,false);
  $('panel').addEventListener('close',cancel,{once:true});
  for(const [id] of defs)$('macro_'+id).oninput=e=>{values[id]=clamp(+e.target.value,-100,100);preview()};
  $('macroPreview').onclick=toggle;
  $('macroReset').onclick=()=>{Object.assign(values,trackMacroDefaults);preview()};
  $('macroCancel').onclick=()=>finish(false);
  $('macroApply').onclick=()=>finish(true);
  paint();
}
function macroButtonLabel(t){
  return '快速宏'+(Object.values(trackMacro(t)).some(Boolean)?(profileFor(t)?' · 已调':' · 暂停'):'');
}
function trackStyleControl(t,i){
  if(!voiceEligible(t))return '';
  return '<div class="row trackStyleRow">'+trackSwitches(t)+freezeButton(t)+'<label class="fxOverride">本轨预设<select aria-label="第 '+(i+1)+' 轨人声预设" data-voice="'+i+'">'+vocalTrackOptions(t)+'</select></label><button class="chip trackMacro" data-macro="'+i+'" aria-label="编辑第 '+(i+1)+' 轨快速宏">'+macroButtonLabel(t)+'</button><button class="chip trackTone" data-tone="'+i+'">Auto Tone · '+esc(autoToneName(t))+'</button>'+(vfIsTake(t)?vpTrackButton(t,i)+'<button type="button" class="chip trackNoteEdit" data-note-edit="'+i+'" title="逐音修正、画滑音和保留起伏">'+npIcon('piano')+'音高编辑</button><button type="button" class="chip trackColor" data-track-color="'+i+'" aria-pressed="'+vcActive(t)+'" title="人声音色转换">'+vcIcon()+(t.voiceColor?vcLabel(t):'音色转换')+'</button><button class="chip trackFit" data-voice-fit="'+i+'" aria-pressed="'+vfEnabled(t)+'">'+(t.voiceFit?.on?'已适配':'智能混音')+'</button>':'')+'</div>';
}
function bindTrackStyles(){
  bindTrackSwitches($('tracks'));
  for(const b of all('[data-freeze-track]',$('tracks')))b.onclick=()=>toggleFreeze(state.tracks.find(t=>t.id===+b.dataset.freezeTrack));
  all('[data-polish]',$('tracks')).forEach(el=>el.onclick=()=>openPolish(state.tracks[+el.dataset.polish],'mix'));
  all('[data-macro]',$('tracks')).forEach(el=>el.onclick=()=>openTrackMacro(state.tracks[+el.dataset.macro]));
  all('[data-note-edit]',$('tracks')).forEach(el=>el.onclick=()=>openNoteEditor(state.tracks[+el.dataset.noteEdit],'mix'));
  all('[data-track-color]',$('tracks')).forEach(el=>el.onclick=()=>openVoiceColor(state.tracks[+el.dataset.trackColor],'mix'));
  all('[data-voice-fit]',$('tracks')).forEach(el=>el.onclick=()=>openVoiceFit(state.tracks[+el.dataset.voiceFit],'mix'));
  all('[data-tone]',$('tracks')).forEach(el=>el.onclick=()=>editRoomTrack(state.tracks[+el.dataset.tone]));
  all('[data-voice]',$('tracks')).forEach(el=>{
    const t=state.tracks[+el.dataset.voice];el.value=vocalSelection(t);
    el.onchange=()=>{if(el.value==='__rack__')return;historyAction('切换本轨预设',()=>{t.rack=harmonyOptionRack(el.value);Object.assign(t,vocalChoice(el.value,t));if(!el.value)t.pluginChain=null;room.trackDirty=true});refreshTrackSound(t);renderTracks()};
  });
}
function pluginChainMarkup(){
  return '<div class="chainCard"><div class="between"><strong>插件链 · 可自由组合</strong><small>启用模块后可用 ↑↓ 调整顺序</small></div><div id="pluginChain"></div></div>';
}
function bindPluginChain(){
  const host=$('pluginChain');if(!host)return;
  const paint=()=>{
    state.fx=safeFX(state.fx);
    const order=[...state.fx.chain,...pluginDefaults.filter(id=>!state.fx.chain.includes(id))];
    host.innerHTML=order.map((id,i)=>{
      const on=state.fx.chain.includes(id),up=i>0&&on,down=i<order.length-1&&on;
      return '<div class="pluginRow '+(on?'on':'off')+'" data-plugin="'+id+'"><button class="pluginToggle" data-plugin-toggle="'+id+'" aria-pressed="'+on+'"><span class="pluginDot"></span><b>'+esc(pluginNames[id])+'</b></button><small>'+((id==='reverb'||id==='delay'||id==='doubler')?'发送 / 空间':'串联处理')+'</small><button class="pluginMove" data-plugin-up="'+id+'" '+(up?'':'disabled')+' aria-label="上移">↑</button><button class="pluginMove" data-plugin-down="'+id+'" '+(down?'':'disabled')+' aria-label="下移">↓</button></div>';
    }).join('');
    all('[data-plugin-toggle]',host).forEach(b=>b.onclick=()=>{
      const id=b.dataset.pluginToggle,chain=state.fx.chain;
      historyAction('切换插件',()=>{if(chain.includes(id))state.fx.chain=chain.filter(x=>x!==id);else state.fx.chain=[...chain,id]});
      refreshVoice();paint();
    });
    all('[data-plugin-up]',host).forEach(b=>b.onclick=()=>{
      const id=b.dataset.pluginUp,i=state.fx.chain.indexOf(id);if(i>0){historyAction('调整插件顺序',()=>{[state.fx.chain[i-1],state.fx.chain[i]]=[state.fx.chain[i],state.fx.chain[i-1]]});refreshVoice();paint()}
    });
    all('[data-plugin-down]',host).forEach(b=>b.onclick=()=>{
      const id=b.dataset.pluginDown,i=state.fx.chain.indexOf(id);if(i>=0&&i<state.fx.chain.length-1){historyAction('调整插件顺序',()=>{[state.fx.chain[i+1],state.fx.chain[i]]=[state.fx.chain[i],state.fx.chain[i+1]]});refreshVoice();paint()}
    });
  };
  paint();
}
function voicePanel(){
  const artists=[...new Set(profiles.map(p=>p.artist))];
  const slots=state.vocalPlan?.players;
  let target=slots&&state.vocalPlan.enabled&&!state.fx.rack?vocalTargetKey(vocalRowAt(state.time)):'all';
  const selected=()=>{
    if(target==='all')return voiceById(state.mixProfile);
    const [id,type]=target.split('.'),player=playerOf(id);
    return voiceById(player[type]||player.base);
  };
  let artist=selected()?.artist||artists[0];
  const sliders=[
    ['trim','输入增益','dB'],['tone','高频明暗','dB'],['control','压缩深度','dB'],
    ['space','混响发送','dB'],['echo','回声发送','dB'],['width','叠唱声像','%']
  ];
  state.fx=safeFX(state.fx);
  modal('艺人人声预设','<div class="stack fxPanel"><div class="between wrapRow"><div class="row vpPresetTop"><button class="chip" id="previewMix"></button><button id="listenDry" class="chip"></button><button id="artistVocalPlan" class="chip">分段混音</button>'+(slots?'<label class="vpVoiceChoice">应用到<select id="voiceTarget" aria-label="艺人预设应用范围"></select></label>':'')+'</div><button class="link" id="voiceReset">重置共用微调</button></div>'+
    '<button id="artistRack" class="rxLaunch">'+icon('mixer')+'<span>'+(state.fx.rack?'继续编辑 DIY 效果链':'把当前音色做成自己的效果链')+'</span>'+icon('plus')+'</button>'+
    keyControlsMarkup('voice')+pluginChainMarkup()+'<div id="artists" class="fxArtists"></div><div id="styles" class="fxStyles"></div><div id="voiceDetail"></div>'+
    '<div class="fxSliders"><span class="vpShared">共用微调 · 如需只改一段，请使用「分段混音」</span>'+sliders.map(([k,label,unit])=>'<label><span>'+label+'<output id="val_'+k+'"></output></span><input type="range" id="fx_'+k+'" min="'+fxLimits[k][0]+'" max="'+fxLimits[k][1]+'" step="'+(unit==='%'?1:.5)+'"></label>').join('')+'</div>'+
    '<p class="hint" id="fxNote"></p><div class="foot"><button class="link" style="margin-right:auto" id="noStyle">清除全曲预设</button><button id="toMix" class="primary">返回混音</button></div></div>',true);
  $('artistVocalPlan').onclick=()=>vocalEditor('voice');
  $('artistRack').onclick=()=>{stopVoiceAudition();rackPanel()};
  paintPlay();bindKeyControls('voice');bindPluginChain();$('previewMix').onclick=()=>{stopVoiceAudition();toggle()};
  if(state.tracks.some(t=>t.guide&&t.role==='主唱')){
    $('listenDry').insertAdjacentHTML('afterend','<button id="guidePreview" class="chip" title="用已分离的参考导唱试效果，保持工程音轨不变">试用导唱 8 秒</button>');
    $('guidePreview').onclick=()=>voiceAudition?stopVoiceAudition():startVoiceAudition();
    $('panel').addEventListener('close',stopVoiceAudition,{once:true});
  }
  const status=()=>{
    const p=selected();
    if($('voiceTarget')){
      $('voiceTarget').innerHTML=vocalTargetOptions();$('voiceTarget').value=target;
      $('noStyle').textContent=target==='all'?'清除全曲预设':target.endsWith('.base')?'恢复歌手基础音色':'随基础音色自动变化';
    }
    $('listenDry').textContent=state.fxBypass?'恢复效果':'旁通混音';
    $('listenDry').setAttribute('aria-pressed',!!state.fxBypass);
    const n=state.tracks.filter(voiceEligible).length;
    const usingRack=!!state.fx.rack;
    $('artistVocalPlan').setAttribute('aria-pressed',!!state.vocalPlan?.enabled&&!usingRack);
    $('artistRack').querySelector('span').textContent=usingRack?'继续编辑 DIY · '+state.fx.rack.name:state.vocalPlan?.enabled?'以播放位置的音色建立全曲 DIY 效果链':'把当前音色做成自己的效果链';
    $('pluginChain').parentElement.hidden=usingRack;
    document.querySelector('.fxSliders').hidden=usingRack;
    $('voiceDetail').hidden=usingRack;
    $('fxNote').textContent=usingRack?'正在使用自定义效果链。选择艺人风格可以切回原版音色，当前编辑可撤回。':(n?'有 '+n+' 条人声可处理。':'录制或添加人声后生效。')+'伴奏、导唱、导音和成品混音保持原声。'+(target!=='all'?' 选择风格仅修改「'+$('voiceTarget').selectedOptions[0].text+'」，共用微调和插件链仍作用于全曲。':state.vocalPlan?.enabled?' 点击一种风格会改为固定全曲，原分段设置仍会保留。':p?' 当前全曲用「'+p.artist+' · '+p.style+'」。':' 当前全曲为原声。')+' 预设为作品参考设计，参数由合拍编写。';
  };
  const updateSliders=()=>{
    for(const [k,label,unit] of sliders){
      const el=$('fx_'+k);el.value=state.fx[k];rangeFill(el);
      $('val_'+k).textContent=(state.fx[k]===-36?'关':(state.fx[k]>0&&unit!=='%'?'+':'')+state.fx[k]+' '+unit);
    }
  };
  const paint=()=>{
    const choices=profiles.filter(p=>p.artist===artist);
    const p=selected(),c=p?.comp,m=p?.measured;
    $('artists').innerHTML=artists.map((a,i)=>'<button data-artist="'+i+'" aria-pressed="'+(a===artist)+'">'+esc(a)+'</button>').join('');
    $('styles').innerHTML=choices.map(x=>'<button data-style="'+x.id+'" aria-pressed="'+(p===x)+'"><b>'+esc(x.style)+'</b><small>'+esc(x.reference)+'</small></button>').join('');
    all('[data-artist]',$('artists')).forEach(b=>b.onclick=()=>{artist=artists[+b.dataset.artist];paint()});
    all('[data-style]',$('styles')).forEach(b=>b.onclick=()=>{
      historyAction('切换人声预设',()=>{
        if(target==='all'){
          state.mixProfile=b.dataset.style;
          if(state.vocalPlan){state.vocalPlan.enabled=false;state.vocalPlan.legacy=false}
          state.fx=safeFX({mix40:state.fx.mix40});
        }else{
          const [id,type]=target.split('.');
          if(state.fx.rack){state.vocalPlan.parkedRack=safeRack(state.fx.rack);delete state.fx.rack}
          playerOf(id)[type]=b.dataset.style;state.vocalPlan.enabled=true;state.vocalPlan.legacy=false;
        }
        state.fxBypass=false;room.trackDirty=true;
      });refreshVoice();paint()
    });
    const fx=p&&p.artist===artist;
    $('voiceDetail').innerHTML=fx?'<div class="fxDesc"><strong>'+esc(p.artist+' · '+p.style)+'</strong><p>'+esc(p.note)+'</p><div class="fxStats">'+
      [['高通',p.hp+' Hz'],['压缩',c.ratio+' ∶ 1'],['起音 / 释放',c.attack+' / '+c.release+' ms'],['齿音',p.ess.hz/1000+' kHz'],['空间',({plate:'板式',room:'房间',hall:'大厅'})[p.reverb.type]+' '+p.reverb.seconds+' s'],['延迟',p.delay.time+' · '+Math.round(echoSeconds(p.delay.time,bpmAt(state.time))*1000)+' ms']].map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')+
      '</div><details><summary>参考与处理参数</summary><p>'+(m?(p.id==='dream'?'约 30 秒发行试听 · ':p.measureScope?esc(p.reference)+' · '+esc(p.measureScope)+'分离人声 · ':'分离人声测量 · ')+'电平跨度 '+m.rangeDB+' dB，侧声道相对中央 '+m.sideToMidDB+' dB，频谱重心 '+m.centroidHz+' Hz。':'根据本曲演唱分工与编排设计，暂无独立歌手的测量数据。')+'</p><p>均衡 '+p.eq.map(([f,g])=>f+' Hz '+(g>0?'+':'')+g+' dB').join('　')+'</p><p>阈值 '+c.threshold+' dB · 饱和驱动 '+p.drive+' dB · 预延迟 '+p.reverb.preMs+' ms · 回声衰减系数 '+p.delay.feedback+'%</p><p>叠唱 '+p.layers.doubleDb+' dB，高声 '+p.layers.highDb+' dB，低声 '+p.layers.lowDb+' dB，Ad-lib '+p.layers.adlibDb+' dB。</p></details></div>':'<p class="hint">点选上面的风格即可应用。切换歌手时保留当前声音。</p>';
    updateSliders();bindPluginChain();status();
  };
  for(const [k] of sliders){
    const el=$('fx_'+k);
    el.oninput=()=>{if(!editHistory.pending)historyBegin('调整人声参数');state.fx[k]=+el.value;updateSliders()};
    el.onchange=()=>{historyCommit();refreshVoice()};
  }
  $('listenDry').onclick=()=>{historyAction('切换全曲混音效果',()=>{state.fxBypass=!state.fxBypass});refreshVoice();status()};
  if($('voiceTarget'))$('voiceTarget').onchange=e=>{
    stopVoiceAudition();target=e.target.value;artist=selected()?.artist||artists[0];paint();
  };
  $('noStyle').onclick=()=>{historyAction('还原人声预设',()=>{
    if(target==='all'){
      state.mixProfile=null;if(state.vocalPlan){state.vocalPlan.enabled=false;state.vocalPlan.legacy=false}
      state.fxBypass=false;state.fx=safeFX({mix40:state.fx.mix40});
    }else{
      const [id,type]=target.split('.'),player=playerOf(id);
      player[type]=type==='base'?(activeVocalSong()?.vocalPlan?.players.find(p=>p.id===id)?.base||player.base):'';
      artist=selected()?.artist||artists[0];
    }
  });refreshVoice();paint()};
  $('voiceReset').onclick=()=>{historyAction('重置共用微调',()=>{for(const [key] of sliders)state.fx[key]=fxDefaults[key]});refreshVoice();paint()};
  $('toMix').onclick=()=>{stopVoiceAudition();mixPanel()};paint();
}
