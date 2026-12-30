let vpSession=null;
function vpAutoPaint(){
  const b=$('roomPolishAuto'),yes=vpAuto();
  b.setAttribute('aria-pressed',yes);b.textContent=yes?'精修 开':'精修 关';
}
function vpSetAuto(yes){
  try{localStorage.setItem('rapsync.polish.auto',yes?'1':'0');vpAutoPaint()}
  catch{toast('本机无法保存自动精修偏好。')}
}
function vpLabel(t){
  if(!t.polish?.on)return '关闭';
  return vpActive(t)?vpStyles[t.polish.mode][0]:'已暂停';
}
function vpPaintButton(button,t){
  button.textContent=t.polish?.on?'精修 · '+vpLabel(t):'人声精修';
  button.setAttribute('aria-pressed',vpActive(t));
}
function vpTrackButton(t,i){
  return '<button type="button" class="chip vpTrack" data-polish="'+i+'" title="调节轻重句、喷麦、字头、尾音、闷声和刺耳感">人声精修</button>';
}
const vpControls={
  ride:['轻重句平衡','托住轻声，收住过重的字'],
  pop:['抑制喷麦','低频突然冲出时才压低'],
  bite:['字头清晰','突出起音，避开尖锐齿音'],
  duck:['空间让位','开口收尾音，停顿放回声'],
  mud:['动态去闷','只在低中频堆积时收紧厚度'],
  harsh:['柔化刺耳','收住突出的中高频，保留字头']
};
function vpMarkup(t){
  const styles=Object.entries(vpStyles).map(([key,[title,tip]])=>
    '<button data-vp-style="'+key+'"><b>'+title+'</b><small>'+tip+'</small></button>').join('');
  const controls=vpFields.map(key=>{
    const [title,tip]=vpControls[key];
    return '<label class="vpKnob"><span><b>'+title+'</b><output id="vpValue_'+key+'"></output></span>'+
      '<small>'+tip+'</small><input type="range" id="vp_'+key+'" min="0" max="100" step="1" aria-label="'+title+'"></label>';
  }).join('');
  return '<section id="polishStudio"><div class="vpRow"><strong>'+esc(t.name)+'</strong>'+
    '<select aria-label="试听范围" id="vpWindow"><option value="auto">自动找一段</option><option value="cursor">从播放头开始</option>'+
    (vfSelection()?'<option value="range">录音台选区</option>':'')+'</select>'+
    '<button id="vpOn" class="chip"></button></div><div class="vpStyles">'+styles+'</div>'+
    '<div class="vpGraph"><div class="vpRow"><span id="vpBounds"></span><span class="vpLegend">人声强度</span><span class="vpLegend ride">音量调整</span><span class="vpLegend duck">空间衰减</span></div>'+
    '<div id="vpPlot"></div><i id="vpCursor" hidden></i></div><div class="vpControls" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,185px),1fr))">'+controls+'</div>'+
    '<div id="vpNote"></div><div class="vpListen"><button id="vpPlay" class="secondary" disabled>'+icon('play')+'循环试听</button>'+
    '<div class="vpAB"><button id="vpBefore">A 关闭精修</button><button id="vpAfter">B 开启精修</button></div>'+
    '<label><input type="checkbox" id="vpMatch" checked>等响度</label><label><input type="checkbox" id="vpBed">带伴奏</label></div>'+
    '<div id="vpMessage" role="status"></div><div class="vpFoot"><label><input type="checkbox" id="vpAuto" '+(vpAuto()?'checked':'')+'>新录人声自动精修</label>'+
    '<button id="vpCancel" class="chip">取消</button><button id="vpApply" class="primary">应用到本轨</button></div></section>';
}
function vpHasSpace(t){
  const rack=rackForTrack(t);
  if(rack)return rack.mix>0&&rack.devices.some(d=>d.enabled&&['reverb','delay'].includes(d.type)&&d.params.mix>0);
  const fx=state.fx,chain=fxChainFor(t);
  return !!profileFor(t)&&(chain.includes('reverb')&&fx.space>-36||chain.includes('delay')&&fx.echo>-36);
}
function vpPlot(s){
  if(!s.w||!s.env)return;
  const {w,t,env,cfg}=s;
  const wave=[],ride=[],duck=[],tone=[];
  const span=w.duration/240;
  for(let i=0;i<=240;i++){
    const at=w.start-t.offset+i*span,x=i*3;
    let level=0;
    for(let dt=0;dt<span;dt+=env.step)level=Math.max(level,vpRead(env,'level',at+dt));
    const active=s.after&&vpAllowed(t);
    const g=active?vpRead(env,'ride',at)*cfg.ride/100:0;
    const wet=active&&s.wet?vpRead(env,'duck',at)*cfg.duck/100:0;
    const cut=active?Math.min(vpRead(env,'mud',at)*cfg.mud,vpRead(env,'harsh',at)*cfg.harsh)/100:0;
    tone.push(x+','+(44-cut*7).toFixed(2));
    wave.push('M'+x+' '+(44-30*level).toFixed(2)+'v'+(60*level).toFixed(2));
    ride.push(x+','+(44-g*5).toFixed(2));duck.push(x+','+(44-wet*3.2).toFixed(2));
  }
  $('vpPlot').innerHTML='<svg viewBox="0 0 720 90" preserveAspectRatio="none" role="img" aria-label="人声强度、轻重句音量调整、动态均衡和空间衰减示意">'+
    '<path stroke="#46656a" stroke-width="2" d="'+wave.join('')+'"/><path stroke="#80959b" opacity=".6" stroke-dasharray="4 5" d="M0 44H720"/>'+
    '<polyline points="'+duck.join(' ')+'" fill="none" stroke="#c5a0ff" stroke-width="2"/>'+
    '<polyline points="'+tone.join(' ')+'" fill="none" stroke="#ffb772" stroke-width="1.8"/>'+
    '<polyline points="'+ride.join(' ')+'" fill="none" stroke="#d4f682" stroke-width="1.65"/></svg>';
  $('vpBounds').textContent=timeText(w.start)+' – '+timeText(w.end);
}
function vpPaint(s){
  const cfg=s.cfg;
  for(const el of all('[data-vp-style]',$('polishStudio')))el.setAttribute('aria-pressed',el.dataset.vpStyle===cfg.mode);
  $('vpOn').setAttribute('aria-pressed',cfg.on);$('vpOn').textContent=cfg.on?'本轨精修已开启':'本轨精修已关闭';
  for(const key of vpFields){
    const el=$('vp_'+key);el.value=cfg[key];rangeFill(el);$('vpValue_'+key).textContent=cfg[key]+'%';
    el.disabled=key==='duck'&&!s.wet;
  }
  $('vpNote').textContent=!vpAllowed(s.t)?'本轨正在旁通或使用干声。设置可保存，启用轨道效果后再试听。':
    (cfg.mud||cfg.harsh?'橙线显示去闷和柔化刺耳中较大的衰减。':'')+
    (s.wet?'空间让位只控制混响和节拍延迟，保留直达人声。':'本轨未启用混响或节拍延迟，空间让位暂不生效。')+
    (vfEnabled(s.t)?' 已自动减少智能混音中重复的音量调整。':'');
  $('vpBefore').setAttribute('aria-pressed',!s.after);$('vpAfter').setAttribute('aria-pressed',s.after);
  $('vpApply').textContent=cfg.on?'应用到本轨':'保存并关闭精修';
  vpPlot(s);
}
function vpValid(s){return vpSession===s&&$('panel').open&&!!$('polishStudio')}
function vpStop(s){
  s.playing=s.waiting=false;s.playTicket++;cancelAnimationFrame(s.frame);
  vfReleaseNodes(s.nodes,ac.currentTime);s.nodes=null;
  if(vpValid(s)){
    $('vpPlay').innerHTML=icon('play')+'循环试听';$('vpCursor').hidden=true;
    $('vpPlay').setAttribute('aria-pressed','false');
  }
}
function vpDetach(){
  const s=vpSession;if(!s)return;
  clearTimeout(s.timer);s.serial++;vpStop(s);vpSession=null;
}
function vpUpdateListen(s){
  if(!vpValid(s)||!s.result||s.busy)return;
  const {a,b,bed,ma,mb,peak}=s.result,match=$('vpMatch').checked;
  const delta=mb.loudness-ma.loudness,finite=Number.isFinite(delta);
  const reduce=match&&finite?clamp(delta,-12,12):0;
  const gainA=dbGain(Math.min(0,reduce)),gainB=dbGain(Math.min(0,-reduce));
  const withBed=$('vpBed').checked&&bed;
  const safe=Math.min(1,.9/Math.max(.001,Math.max(dbGain(ma.peakDb)*gainA,dbGain(mb.peakDb)*gainB)+(withBed?peak:0)));
  $('vpMessage').textContent=finite?(match?'仅试听补偿 · '+(reduce>=0?'B ':'A ')+vfSigned(-Math.abs(reduce))+' dB':'B 相对 A · '+vfSigned(delta)+' LU')+
    (Math.abs(delta)>12&&match?' · 补偿已限幅':'')+'  ·  '+(s.cfg.on?'保存后整轨开启':'保存后整轨关闭'):'这段人声太轻或已静音，请换一段试听。';
  if(!s.playing)return;
  const at=ac.currentTime+.024,nodes=[];
  if(!s.nodes)s.origin=at;
  const offset=Math.max(0,(at-s.origin)%a.duration);
  for(const [buf,g] of [[s.after?b:a,s.after?gainB:gainA],[withBed,1]]){
    if(!buf)continue;
    const src=ac.createBufferSource(),gain=ac.createGain();
    src.buffer=buf;src.loop=true;src.connect(gain);gain.connect(bus);
    gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(g*safe,at+.016);
    src.onended=()=>{src.disconnect();gain.disconnect()};
    src.start(at,offset);nodes.push({src,gain});
  }
  vfReleaseNodes(s.nodes,at);s.nodes=nodes;
}
async function vpPlay(s){
  if(s.playing||s.waiting){vpStop(s);return}
  if(!s.result||s.busy)return;
  const ticket=++s.playTicket;s.waiting=true;
  try{
    await ensureMonitorOutput();
    if(!vpValid(s)||s.playTicket!==ticket||s.busy)return;
    s.waiting=false;s.playing=true;vpUpdateListen(s);
    $('vpPlay').innerHTML=icon('stop')+'停止试听';$('vpPlay').setAttribute('aria-pressed','true');
    if(state.muted||!state.level)$('vpMessage').textContent='总监听已静音，请恢复监听音量。';
    const cursor=$('vpCursor');cursor.hidden=false;
    const paint=()=>{
      if(!s.playing||!vpValid(s))return;
      const duration=s.result.a.duration;
      cursor.style.left=100*Math.max(0,((ac.currentTime-s.origin)%duration)/duration)+'%';
      s.frame=requestAnimationFrame(paint);
    };paint();
  }catch(e){if(vpValid(s)){vpStop(s);$('vpMessage').textContent=e.message}}
}
function vpQueue(s,newWindow=false,delay=115){
  if(!vpValid(s))return;
  clearTimeout(s.timer);s.serial++;s.busy=true;
  if(newWindow){vpStop(s);s.base=s.result=s.w=null;$('vpPlot').replaceChildren();$('vpBounds').textContent='';}
  if(s.waiting)vpStop(s);
  $('vpPlay').disabled=!s.playing;
  if(!vpAllowed(s.t)){
    s.busy=false;$('vpMessage').textContent='精修设置将随工程保存。';return;
  }
  $('vpMessage').textContent='正在准备对照试听…';
  const serial=s.serial;
  s.timer=setTimeout(()=>vpRender(s,serial),delay);
}
async function vpRender(s,serial){
  const valid=()=>vpValid(s)&&s.serial===serial;
  if(!valid())return;
  if(s.rendering){s.next=serial;return}
  s.rendering=true;
  try{
    const t=s.t;
    if(!s.base){
      const mode=$('vpWindow').value;
      let w;
      if(mode==='range'){
        const range=vfSelection(),start=Math.max(0,t.offset,range.start);
        const end=Math.min(state.duration,t.offset+trackDuration(t),range.end);
        if(end-start<.05)throw Error('选区内没有足够的人声，请换一段试听。');
        w={start,end,duration:end-start};
      }
      else{
        const from=Math.max(0,t.offset),end=Math.min(state.duration,t.offset+trackDuration(t));
        const start=mode==='cursor'?clamp(state.time,from,end):from;
        if(end-start<.05)throw Error('播放头已到轨道末尾，请换成自动找一段。');
        w={start,end,duration:end-start};
        if(mode==='auto'&&w.duration>15)w=vfWindow(t,'auto',state.time);
      }
      w.duration=Math.min(w.duration,15);w.end=w.start+w.duration;
      const beds=vfBedTracks().filter(b=>trackIntersects(b,w.start,w.end));
      await Promise.all([t,...beds].map(prepareTrackAudio));if(!valid())return;
      s.env=vpAnalyze(bufferForTrack(t));s.w=w;vpPlot(s);
      const plain={...t,polish:null};
      const a=await vfRenderSection([plain],w,[],true);if(!valid())return;
      const ma=await listeningMeter.inspect(a);if(!valid())return;
      const bed=beds.length?await vfRenderSection(beds,w,[t],true):null;if(!valid())return;
      s.base={a,ma,bed,peak:bed?vfMeter(bed).peak:0};
      $('vpBed').disabled=!bed;if(!bed)$('vpBed').checked=false;
    }
    const b=await vfRenderSection([{...t,polish:{...s.cfg,on:true}}],s.w,[],true);
    if(!valid())return;
    const mb=await listeningMeter.inspect(b);if(!valid())return;
    s.result={...s.base,b,mb};s.busy=false;$('vpPlay').disabled=false;vpUpdateListen(s);
  }catch(e){
    if(valid()){vpStop(s);s.result=null;s.busy=false;$('vpPlay').disabled=true;$('vpMessage').textContent=e.message||'无法准备试听。'}
  }finally{
    s.rendering=false;
    if(s.next){const n=s.next;s.next=0;vpRender(s,n)}
  }
}
function openPolish(t,origin='mix'){
  if(!vfIsTake(t)||state.recording||state.busy)return;
  pause();stopVoiceAudition();
  const scroll=$('panelContent').scrollTop;
  modal('人声精修',vpMarkup(t),true);
  const cfg=vpSafe(t.polish)||vpPreset(vpRole(t.role));
  const s=vpSession={t,cfg,after:cfg.on,serial:0,playTicket:0,wet:vpHasSpace(t)};
  const back=()=>{
    if(origin==='track')editRoomTrack(t);
    else{mixPanel();$('panelContent').scrollTop=scroll}
  };
  for(const btn of all('[data-vp-style]',$('polishStudio')))btn.onclick=()=>{
    s.cfg=vpPreset(btn.dataset.vpStyle);s.after=true;vpPaint(s);vpQueue(s);
  };
  for(const key of vpFields)$('vp_'+key).oninput=e=>{
    s.cfg[key]=+e.target.value;s.cfg.on=true;s.after=true;vpPaint(s);vpQueue(s);
  };
  $('vpOn').onclick=()=>{s.cfg.on=!s.cfg.on;s.after=s.cfg.on;vpPaint(s);vpUpdateListen(s)};
  $('vpWindow').onchange=()=>vpQueue(s,true,0);
  if(vfSelection()&&Math.min(t.offset+trackDuration(t),room.range[1])-Math.max(t.offset,room.range[0])>=.05)$('vpWindow').value='range';
  $('vpPlay').onclick=()=>vpPlay(s);
  for(const id of ['vpBefore','vpAfter'])$(id).onclick=()=>{s.after=id==='vpAfter';vpPaint(s);vpUpdateListen(s)};
  $('vpMatch').onchange=$('vpBed').onchange=()=>vpUpdateListen(s);
  $('vpCancel').onclick=back;
  $('vpApply').onclick=()=>{
    if(!state.tracks.includes(t)||state.recording)return;
    const next=vpSafe(s.cfg);
    if(JSON.stringify(next)!==JSON.stringify(vpSafe(t.polish))){
      historyAction('调整人声精修',()=>{t.polish=next;room.trackDirty=true});
    }
    vpSetAuto($('vpAuto').checked);
    back();
  };
  vpPaint(s);vpQueue(s,true,0);
}
