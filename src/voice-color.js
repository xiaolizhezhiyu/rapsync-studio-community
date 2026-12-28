// Voice color lives on the vocal track like Auto Tone. FX bypass controls
// the downstream mixer by default. A track can explicitly link AT and VC.
function vcActive(t){return !!t&&!(t.fxBypass&&t.bypassVoiceTools)&&vcEngaged(t.voiceColor)&&vfIsTake(t)}
function vcLabel(t){return (t.voiceColor&&!vcActive(t)?'已停用 · ':'')+vcName(t.voiceColor)}
function vcReady(t,source){
  const v=t._vcAudio;
  return !!v?.buffer&&v.source===source&&v.key===vcAudioKey(t,t.voiceColor);
}
function vcPlayback(t,source){return vcReady(t,source)?t._vcAudio.buffer:source}
let vcRunning=0;
const vcQueue=[];
async function vcScheduled(job){
  // Bound the number of full-track copies when a large project is reopened.
  if(vcRunning>=2)await new Promise(resolve=>vcQueue.push(resolve));
  vcRunning++;
  try{return await job()}finally{vcRunning--;vcQueue.shift()?.()}
}
function vcPrepare(t,source){
  const cfg=vcSafe(t.voiceColor),key=vcAudioKey(t,cfg),request=vcOnGrid(t,cfg);
  if(!vcEngaged(cfg))return Promise.resolve(source);
  const v=t._vcAudio;
  if(v?.source===source&&v.key===key){
    if(v.buffer)return Promise.resolve(v.buffer);
    if(v.promise)return v.promise;
  }
  const entry=t._vcAudio={source,key};
  entry.promise=vcScheduled(()=>vcRender(source,request)).then(buffer=>{
    entry.buffer=buffer;entry.promise=null;return buffer;
  },e=>{if(t._vcAudio===entry)t._vcAudio=null;throw e});
  return entry.promise;
}
function vcIcon(){
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 10v4m4-8v12m5-15v18m5-13v8m4-6v4"/></svg>';
}
function vcPaintSwitch(button,t){
  const on=vcActive(t);
  button.setAttribute('aria-pressed',String(on));
  button.title=t.fxBypass&&t.bypassVoiceTools?'音色转换随本轨 FX 旁通，先恢复 FX':(on?'关闭':'恢复')+'音色转换 · '+vcName(t.voiceColor)+'，保留修音与混音';
  button.setAttribute('aria-label',t.name+' · '+button.title);
  button.classList.toggle('processing',on&&needsTrackAudio(t));
  const chip=$('tracks')?.querySelector('[data-track-color="'+state.tracks.indexOf(t)+'"]');
  if(chip){chip.innerHTML=vcIcon()+vcLabel(t);chip.setAttribute('aria-pressed',String(on))}
}
async function vcToggleTrack(t){
  if(state.busy||state.recording||!t.voiceColor||!state.tracks.includes(t))return;
  if(!t.voiceColor.mix)return openFromRoom(()=>openVoiceColor(t,$('tracks')?'mix':'room'));
  const enabled=!t.voiceColor.enabled;
  historyAction(enabled?'恢复音色转换':'停用音色转换',()=>{
    t.voiceColor={...t.voiceColor,enabled};room.trackDirty=true;
  });
  paintTrackSwitches(t);
  await autoToneChanged(t);
  if(state.tracks.includes(t))paintTrackSwitches(t);
}

let vcSession=null;
function vcLive(s){return s===vcSession&&!!$('voiceColorStudio')&&$('panel').open&&(!s.t||state.tracks.includes(s.t))}
function vcStatus(s,text,type=''){
  if(!vcLive(s))return;
  const msg=$('vcMessage');msg.textContent=text;msg.dataset.type=type;
}
function vcWindow(t,mode,cursor){
  const src=arrangedBuffer(t),base=t.offset,sel=mode==='range'?vfSelection():null;
  const start=Math.max(0,base,sel?.start??0),end=Math.min(base+src.duration,state.duration,sel?.end??Infinity);
  if(end-start<.018)throw Error('这个范围没有可试听的人声，请换个选段。');
  let a=start;
  if(mode==='cursor')a=clamp(cursor,start,Math.max(start,end-Math.min(.6,end-start)));
  else if(mode==='auto'&&end-start>10){
    const w=vfWindow(t,'auto',cursor),a0=Math.round((w.start-base)*src.sampleRate);
    // Choose a dense passage inside the detected section, not its leading rest.
    const step=Math.round(.1*src.sampleRate),n=Math.floor(w.duration*src.sampleRate/step);
    const left=src.getChannelData(0),right=src.numberOfChannels>1?src.getChannelData(1):left;
    let best=-1,score=0;const values=[];
    for(let i=0;i<n;i++){
      let power=0;
      for(let j=a0+i*step;j<Math.min(left.length,a0+(i+1)*step);j+=24)power+=left[j]*left[j]+right[j]*right[j];
      values.push(Math.min(1,Math.sqrt(power*2)));
      score+=values[i]-(i>=100?values[i-100]:0);
      if(i>=99&&score>best){best=score;a=w.start+(i-99)*step/src.sampleRate}
    }
  }
  const b=Math.min(end,a+10);
  return {start:a,end:b,duration:b-a};
}
function vcStop(s){
  if(!s)return;
  s.playTicket++;s.playing=false;s.starting=false;
  cancelAnimationFrame(s.raf);vfReleaseNodes(s.nodes,ac.currentTime);s.nodes=null;
  if(vcLive(s)&&$('vcPlay')){
    $('vcPlay').innerHTML=icon('play')+'循环试听';
    $('vcPosition').style.transform='scaleX(0)';
  }
}
function vcDetach(){
  const s=vcSession;if(!s)return;
  vcStop(s);s.ticket++;clearTimeout(s.timer);s.previewAbort?.abort();s.applyAbort?.abort();
  s.handlers.abort();vcSession=null;
}
function vcReturn(s,t=s.t){
  const origin=s.origin;
  vcDetach();
  if(origin==='mix')mixPanel();
  else if(origin==='track'&&t&&state.tracks.includes(t))editRoomTrack(t);
  else closePanel();
}
// Match only the audition levels. A/B comparisons and a loud backing
// share a peak budget, while export keeps the actual processed samples.
function vcLevels(s){
  const {meterA:a,meterB:b,bedPeak}=s.preview,match=$('vcEqual').checked;
  const target=Math.min(a.loud,b.loud);
  const A=match?vfAmp(Math.max(-18,target-a.loud)):1,B=match?vfAmp(Math.max(-18,target-b.loud)):1;
  const bed=$('vcBed').checked ? .62 : 0;
  const trim=Math.min(.84,.94/(Math.max(a.peak*A,b.peak*B)+bedPeak*bed+.0001));
  return {A:trim*A,B:trim*B,bed:trim*bed};
}
function vcVolumes(s){
  if(!s.nodes)return;
  const now=ac.currentTime,levels=vcLevels(s);
  for(const item of s.nodes){
    const on=item.id==='bed'?$('vcBed').checked:s.listen===item.id;
    item.gain.gain.setTargetAtTime(on?levels[item.id]:0,now,.008);
  }
}
function vcListen(s,mode){
  s.listen=mode;
  for(const k of ['A','B'])$('vc'+k).setAttribute('aria-pressed',String(k===mode));
  vcVolumes(s);
}
function vcAttachPreview(s){
  if(!s.playing||!s.preview||!vcLive(s))return;
  const {a,b,bed}=s.preview,at=ac.currentTime+.028;
  const old=s.nodes,seconds=a.duration;
  if(!old)s.anchor=at;
  const pos=Math.max(0,at-s.anchor)%seconds;
  const nodes=[],levels=vcLevels(s);
  // Start both colors and the backing on the same audio clock. A/B changes
  // only the gains. A new draft rejoins the loop at its current sample.
  for(const [id,buffer] of [['A',a],['B',b],['bed',bed]]){
    if(!buffer)continue;
    const src=ac.createBufferSource(),gain=ac.createGain();
    src.buffer=buffer;src.loop=true;src.loopEnd=seconds;src.connect(gain);gain.connect(bus);
    const on=id==='bed'?$('vcBed').checked:s.listen===id;
    gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(on?levels[id]:0,at+.014);
    src.onended=()=>{src.disconnect();gain.disconnect()};
    src.start(at,pos);nodes.push({src,gain,id});
  }
  s.nodes=nodes;vfReleaseNodes(old,at,.014);
  cancelAnimationFrame(s.raf);
  function step(){
    if(!s.playing||!vcLive(s))return;
    const fraction=(Math.max(0,ac.currentTime-s.anchor)%seconds)/seconds;
    $('vcPosition').style.transform='scaleX('+fraction+')';s.raf=requestAnimationFrame(step);
  }
  step();
}
async function vcTogglePlay(s){
  if(s.playing||s.starting){vcStop(s);return}
  if(!s.preview||s.applying)return;
  const ticket=++s.playTicket;s.starting=true;
  $('vcPlay').innerHTML=icon('stop')+'准备中';
  try{
    await ensureMonitorOutput();
    if(ticket!==s.playTicket||!vcLive(s))return;
    s.starting=false;s.playing=true;vcAttachPreview(s);
    $('vcPlay').innerHTML=icon('stop')+'停止试听';
    if(state.muted||!state.level)vcStatus(s,'总监听已静音，请先在录音台恢复音量。','error');
  }catch(e){
    if(ticket===s.playTicket&&vcLive(s)){vcStop(s);vcStatus(s,e.message||'无法开启监听，请检查输出设备。','error')}
  }
}
function vcCurve(buffer){
  try{return vfTraits(buffer).curve}catch{
    // Very short ad-libs can still be displayed even when they do not
    // contain enough steady voice for a full vocal analysis.
    const n=buffer.sampleRate>=36000?2048:1024,table=vfFftTable(n,buffer.sampleRate);
    const x=new Float32Array(n),y=new Float32Array(n),power=new Float64Array(VF_CENTERS.length);
    for(let i=0;i<buffer.numberOfChannels;i++)for(let at=0;at<buffer.length;at+=Math.max(n,Math.floor(buffer.length/80))){
      vfSpectrumFrame(buffer.getChannelData(i),at,buffer.length,x,y,table,power);
    }
    const sum=power.reduce((a,b)=>a+b,0);
    return sum<1e-10?null:Array.from(power,v=>Math.max(-58,vfDb(v/sum)));
  }
}
function vcGraph(s,a,b){
  const graph=$('vcGraph');
  if(!a||!b){
    graph.innerHTML='<div class="vcGhost">这段接近静音，试试更换试听位置</div>';return;
  }
  const x=i=>12+410*i/(a.length-1),y=v=>13+134*clamp(-v/46,0,1);
  function curve(data){
    const points=data.map((v,i)=>[x(i),y(v)]);let d='M'+points[0].join(' ');
    for(let i=1;i<points.length;i++){
      const [x0,y0]=points[i-1],[x1,y1]=points[i],mid=(x0+x1)/2;
      d+=' C'+mid+' '+y0+' '+mid+' '+y1+' '+x1+' '+y1;
    }
    return d;
  }
  const d=curve(b);
  const grid=[1,5,9,12,15,19,23].map(i=>'<path d="M'+x(i)+' 10V148"/><text x="'+x(i)+'" y="168">'+(VF_CENTERS[i]<1000?VF_CENTERS[i]:VF_CENTERS[i]/1000+'k')+'</text>').join('');
  graph.innerHTML='<svg viewBox="0 0 434 177" role="img" aria-label="试听选段的归一化频谱，虚线为原声，实线为转换后"><defs><linearGradient id="vcTint" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".32"/><stop offset="1" stop-color="currentColor" stop-opacity=".008"/></linearGradient></defs>'+
    '<g class="vcGrid">'+grid+'<path d="M12 15H422M12 48H422M12 81H422M12 114H422M12 147H422"/></g><path d="'+d+' L422 148H12Z" fill="url(#vcTint)"/>'+
    '<path d="'+curve(a)+'" fill="none" stroke="#afbdcf" stroke-dasharray="4 4" stroke-width="1.8"/><path d="'+d+'" stroke="currentColor" stroke-linejoin="round" stroke-width="2.7" fill="none"/></svg>';
}
function vcPreviewButtons(s){
  const disabled=s.applying||!s.preview;
  $('vcPlay').disabled=disabled&&!s.playing;
  $('vcA').disabled=$('vcB').disabled=disabled;
  $('vcBed').disabled=disabled||!s.preview?.bed;
  $('vcBed').parentElement.title=s.preview?.bed?'与当前选段同步试听':'这段没有启用的伴奏';
  const ok=vcEngaged(s.cfg)&&!s.applying&&!s.failed;
  $('vcApply').disabled=$('vcLayer').disabled=!ok;
  $('vcRemove').hidden=!s.t.voiceColor;$('vcRemove').disabled=s.applying;
  $('vcCancelRender').hidden=!s.applying;
  $('vcControls').inert=!!s.applying;
  $('vcTrack').disabled=$('vcRange').disabled=!!s.applying;
}
function vcPreparePreview(s,reset=false,debounce=0){
  if(s.applying)return;
  clearTimeout(s.timer);s.previewAbort?.abort();
  const ticket=++s.ticket,valid=()=>vcLive(s)&&ticket===s.ticket&&!s.applying;
  const ctrl=s.previewAbort=new AbortController(),cfg={...s.cfg},t=s.t;
  if(reset){vcStop(s);s.preview=null;s.base=null;s.recent=new Map();$('vcGraph').innerHTML='<div class="vcGhost">正在分析选段…</div>'}
  s.failed=false;s.pending=true;vcPreviewButtons(s);
  vcStatus(s,'正在本机准备试听…','busy');
  s.timer=setTimeout(async()=>{
    try{
      if(!valid())return;
      if(!s.base){
        const w=vcWindow(t,$('vcRange').value,s.cursor);
        $('vcWhere').innerHTML=timeText(w.start)+' – '+timeText(w.end)+'<span class="vcSeconds"> · '+w.duration.toFixed(1)+' 秒</span>';
        if(needsAutoTone(t))await prepareAutoTone(t);
        if(!valid())return;
        const source=pitchedBufferForTrack(t),sr=source.sampleRate;
        const start=Math.round((w.start-t.offset)*sr),length=Math.min(source.length-start,Math.max(1,Math.round(w.duration*sr)));
        // Align section boundaries to the analysis grid so a short audition
        // does not move the synthesis frames used by the full-length render.
        const step=(sr>=70000?1024:sr>=30000?512:256),pad=Math.round(2.35*sr);
        const left=Math.max(0,Math.floor((start-pad)/step)*step),right=Math.min(source.length,start+length+pad);
        const full=left===0&&right===source.length;
        const section=full?source:vfCopyInterval(source,left/sr,(right-left)/sr);
        const cut=b=>start===left&&b.length===length?b:vfCopyInterval(b,(start-left)/sr,length/sr);
        const a=cut(section),beds=vfBedTracks().filter(x=>trackIntersects(x,w.start,w.end));
        const bed=beds.length?await vfRenderSection(beds,w,[],true):null;
        if(!valid())return;
        s.base={a,section,source,offset:left/sr,full,cut,bed,curve:vcCurve(a),meter:vfMeter(a),bedPeak:bed?vfMeter(bed).peak:0,w};
      }
      vcPaintTempo(s);
      const base=s.base,key=vcAudioKey(t,cfg);
      let colored;
      // Keep only a few short audition buffers. Revisiting a color should
      // switch at the current loop position, without a full worker restart.
      const previous=s.recent.get(key);
      if(!previous&&vcReady(t,base.source)&&vcAudioKey(t,t.voiceColor)===key){
        const b=t._vcAudio.buffer;
        colored=base.full?b:null;
        if(!colored){
          const {w}=base;
          colored=vfCopyInterval(b,w.start-t.offset,w.duration);
        }
      }
      const cachedCut=colored&&!base.full;
      if(!colored&&!previous)colored=await vcRender(base.section,vcOnGrid(t,cfg,base.offset),()=>{},ctrl.signal);
      if(!valid())return;
      const b=previous?.b||(cachedCut?colored:base.cut(colored));
      s.preview=previous||{a:base.a,b,bed:base.bed,key,fullBuffer:base.full?colored:null,meterA:base.meter,meterB:vfMeter(b),bedPeak:base.bedPeak,curve:vcCurve(b)};
      s.recent.delete(key);s.recent.set(key,s.preview);
      if(s.recent.size>4)s.recent.delete(s.recent.keys().next().value);
      s.pending=false;
      vcGraph(s,base.curve,s.preview.curve);vcPreviewButtons(s);
      if(!base.bed)$('vcBed').checked=false;
      if(s.playing)vcAttachPreview(s);
      const message=!base.curve?'选段接近静音，试试自动选段。':!vcEngaged(cfg)?'当前与原声相同。选择预设或调整参数后即可应用。':
        '试听位于修音后、混音前。应用会处理整条人声，原始录音保留。';
      vcStatus(s,message);
    }catch(e){
      if(!valid()||e.name==='AbortError')return;
      vcStop(s);s.pending=false;s.failed=true;s.preview=null;vcPreviewButtons(s);
      vcStatus(s,e.message||'试听准备失败，请重新选择人声或范围。','error');
    }
  },debounce);
}
function vcPaintTempo(s){
  if(s.cfg.version!==3)return;
  const at=s.base?.w.start??Math.max(s.t.offset||0,s.cursor);
  $('vcTempo').textContent=(Math.round(bpmAt(at)*10)/10)+' BPM'+(state.tempoMap?.length>1?' · 跟随变速':'');
}
function vcBank(s,rap){
  if((s.cfg.version===3)===rap)return;
  const d=s.drafts.get(s.t);
  vcEdit(s,rap?(d.rap||vcRapPreset('alien')):(d.basic||vcPreset('feminine')));
}
function vcShuffle(s){
  if(s.cfg.version!==3||s.applying)return;
  const spec=vcRapPreset(s.cfg.preset),pick=()=>Math.random()*2-1;
  // Keep the identity and mix of the selected color while varying its timbre.
  vcEdit(s,{formant:spec.formant+pick()*1.7,drive:clamp(spec.drive+pick()*27,25,100),
    motion:clamp(spec.motion+pick()*37,10,100),division:[1,2,3,4].filter(v=>v!==s.cfg.division)[Math.floor(Math.random()*3)]});
}
function vcPaint(s,editing=''){
  const c=s.cfg,rec=s.drafts.get(s.t),rap=c.version===3,preset=(rap?VC_RAP:VC_PRESETS).find(p=>p.id===c.preset);
  rec[rap?'rap':'basic']=c;
  $('vcRapBank').setAttribute('aria-pressed',String(rap));$('vcBasicBank').setAttribute('aria-pressed',String(!rap));
  $('vcPresets').hidden=rap;$('vcRapPresets').hidden=!rap;$('vcRapMotion').hidden=!rap;
  $('vcMode').hidden=rap;$('vcResetPitch').hidden=rap;$('vcShuffle').hidden=!rap;
  for(const b of all('[data-vc-rap]',$('vcRapPresets')))b.setAttribute('aria-pressed',String(b.dataset.vcRap===c.preset));
  for(const b of all('[data-vc-grid]',$('vcRapMotion')))b.setAttribute('aria-pressed',String(+b.dataset.vcGrid===c.division));
  for(const row of all('[data-vc-row]',$('vcSliders'))){
    const key=row.dataset.vcRow;
    row.hidden=rap?['pitch','air'].includes(key):['drive','motion'].includes(key);
    if(rap&&(key==='drive'||key==='motion')){
      const name=key==='drive'?preset.knob:preset.move;
      row.querySelector('strong').textContent=name;
      row.querySelector('input[type=number]').setAttribute('aria-label',name+'数值');
    }
  }
  vcPaintTempo(s);
  $('voiceColorStudio').style.setProperty('--vc-tone',preset?.tint||'#c2a6ff');
  for(const button of all('[data-vc-preset]',$('vcPresets')))button.setAttribute('aria-pressed',String(button.dataset.vcPreset===c.preset));
  $('vcMode').value=c.mode;
  const classic=c.version===1,natural=c.mode==='plain';
  $('vcCharacter').hidden=!natural;
  for(const b of all('[data-vc-depth]',$('vcCharacter'))){
    b.setAttribute('aria-pressed',String(+b.dataset.vcDepth===(classic?0:c.depth)));
  }
  $('vcProtect').disabled=classic;$('vcProtect').checked=!classic&&c.protect;
  $('vcDepthHelp').textContent=classic?'沿用旧版。选一个力度即可试听新算法。':
    c.depth>110?'强化共鸣变化，保留旋律。':c.depth<90?'减少音色偏移，保留更多本声。':'根据音高调整共鸣，兼顾厚度和清晰度。';
  for(const el of all('[data-vc-key]',$('vcSliders'))){
    const k=el.dataset.vcKey,v=c[k];if(el.closest('.vcSlider').hidden)continue;
    if(el.id!==editing)el.value=String(v);
    if(el.type==='range'){
      rangeFill(el);
      el.setAttribute('aria-valuetext',v+(['mix','drive','motion'].includes(k)?'%':k==='air'?' dB':' 半音'));
    }
  }
  $('vcResetPitch').disabled=!c.pitch;
  $('vcUndo').disabled=!rec.past.length;$('vcRedo').disabled=!rec.future.length;
  $('vcRecipe').textContent=vcName(c);
  $('vcRecipe').title=natural?(classic?'2.8 经典音色':'自适应 · '+c.depth+'%'+(c.protect?' · 保护咬字':'')):'';
  $('vcKeyHint').textContent=rap?preset.tip:c.mode==='robot'?'机械音会把有声段拉向固定音高。':c.pitch?
    (c.pitch>0?'升高 ':'降低 ')+Math.abs(c.pitch)+' 个半音。跟原旋律唱可点「保持原调」。':'保持原调 · 只改音色，保留旋律起伏。';
  $('vcKeyHint').classList.toggle('shifted',!!c.pitch||c.mode==='robot');
  $('vcLayer').title='保留当前轨道，新建一条音量降低 6 dB 的变声副轨';
  $('vcApply').title='把当前 B 方案应用到「'+s.t.name+'」全轨';
}
function vcEdit(s,patch,gesture=''){
  if(s.applying)return;
  const rec=s.drafts.get(s.t),next=vcSafe({...s.cfg,...patch,enabled:true});
  if(vcKey(next)===vcKey(s.cfg)&&JSON.stringify(next)===JSON.stringify(s.cfg))return;
  if(!gesture||gesture!==rec.gesture){
    rec.past.push(s.cfg);if(rec.past.length>60)rec.past.shift();
  }
  rec.gesture=gesture;rec.future.length=0;rec.cfg=s.cfg=next;
  vcPaint(s,gesture);vcListen(s,'B');vcPreparePreview(s,false,gesture?135:0);
}
function vcUndo(s,redo=false){
  const rec=s.drafts.get(s.t),stack=redo?rec.future:rec.past;
  if(!stack.length||s.applying)return;
  (redo?rec.past:rec.future).push(s.cfg);rec.gesture='';rec.cfg=s.cfg=stack.pop();
  vcPaint(s);vcListen(s,'B');vcPreparePreview(s);
}
async function vcCommit(s,action='apply'){
  if(!vcLive(s)||s.applying||state.busy||state.recording)return;
  const t=s.t,cfg=action==='remove'?null:vcSafe(s.cfg);
  if(action!=='remove'&&!vcEngaged(cfg))return;
  const layer=action==='layer',ctrl=s.applyAbort=new AbortController();
  vcStop(s);s.applying=true;s.ticket++;s.previewAbort?.abort();clearTimeout(s.timer);
  vcPreviewButtons(s);
  try{
    let source,buffer;
    if(cfg){
      vcStatus(s,'正在准备整条人声…','busy');
      if(needsAutoTone(t))await prepareAutoTone(t);
      if(!vcLive(s)||ctrl.signal.aborted)throw vcCancelled();
      source=pitchedBufferForTrack(t);
      if(vcReady(t,source)&&vcKey(cfg)===vcKey(t.voiceColor))buffer=t._vcAudio.buffer;
      else if(s.base?.source===source&&s.preview?.key===vcAudioKey(t,cfg))buffer=s.preview.fullBuffer;
      if(!buffer)buffer=await vcRender(source,vcOnGrid(t,cfg),p=>{
        if(vcLive(s))vcStatus(s,'正在转换整条人声 · '+Math.round(100*p)+'%','busy');
      },ctrl.signal);
      if(source!==pitchedBufferForTrack(t))throw Error('音轨已改变，请重新打开音色转换。');
    }
    if(!vcLive(s)||ctrl.signal.aborted)throw vcCancelled();
    const target=layer?historyTrack(t):t;
    const label=layer?'新建叠唱轨':!cfg?'移除音色转换':'应用音色转换';
    historyAction(label,()=>{
      if(layer){
        Object.assign(target,{id:++trackId,name:t.name.slice(0,43)+' · '+vcName(cfg)+'叠唱',locked:false,
          mute:false,solo:t.solo,volume:t.volume*.5,master:false,guide:false,comp:null,color:'#c4a6ff'});
        // Both lanes own independent clip metadata. Only their immutable PCM
        // and currently valid processing results can be shared.
        if(autoToneActive(t)&&toneReady(t)){
          target._autoToneSource=toneSource(target);target._autoToneSignature=autoToneSignature(target);
          target._autoToneBuffer=t._autoToneBuffer;
        }
        insertLane(target,t);
      }
      target.voiceColor=cfg;
      target._vcAudio=cfg?{key:vcAudioKey(target,cfg),buffer,source:layer?pitchedBufferForTrack(target):source}:null;
      room.trackDirty=true;room.liveDirty=true;
      if(state.takes.some(x=>x.track===target))state.unsavedTakes=true;
    });
    refreshVoice();
    if(room.active){refreshRoom();if(layer)revealLane(target)}
    vcReturn(s,target);
    toast(label+' · '+target.name+'，可撤回');
  }catch(e){
    if(!vcLive(s))return;
    s.applying=false;s.pending=false;vcPreviewButtons(s);
    if(!s.preview||s.preview.key!==vcAudioKey(t,s.cfg))vcPreparePreview(s);
    vcStatus(s,e.name==='AbortError'?'已取消，本轨保留原设置。':e.message||'处理失败，请重试。',e.name==='AbortError'?'':'error');
  }
}
function vcPresetArt(i){
  const waves=[
    [3,5,7,4,8,13,16,10,7,13,22,17,11,5,9,8,3],
    [5,10,18,23,16,8,10,15,13,7,9,6,8,4,6,4,2],
    [2,4,6,8,4,11,7,16,6,11,5,20,12,23,8,14,5],
    [7,14,20,24,22,17,12,9,6,5,5,4,3,3,3,3,2],
    [6,6,15,15,6,6,22,22,6,6,15,15,6,6,22,22,6],
    [2,2,2,2,6,18,11,22,14,18,11,16,5,2,2,2,2]
  ];
  return '<svg viewBox="0 0 88 29" aria-hidden="true">'+waves[i].map((v,k)=>
    '<path stroke="currentColor" stroke-linecap="round" stroke-width="2.8" opacity="'+(.44+.56*v/24)+'" d="M'+(4+5*k)+' '+(14.5-v/2)+'v'+v+'"/>').join('')+'</svg>';
}
function vcMarkup(){
  const presets=VC_PRESETS.map((p,i)=>'<button type="button" data-vc-preset="'+p.id+'" style="--vc-ink:'+p.tint+'" aria-pressed="false">'+
    vcPresetArt(i)+'<strong>'+p.name+'</strong><small>'+p.hint+'</small></button>').join('');
  const rapPresets=VC_RAP.map((p,i)=>'<button type="button" data-vc-rap="'+p.id+'" style="--vc-ink:'+p.tint+'" title="'+p.tip+'" aria-pressed="false">'+
    vcPresetArt([2,0,3,5,4,1][i])+'<strong>'+p.name+'</strong><small>'+p.hint+'</small></button>').join('');
  const subdivisions=['1/4','1/8','1/8T','1/16'].map((label,i)=>'<button data-vc-grid="'+(i+1)+'" title="'+
    ['四分音符','八分音符','八分音符三连音','十六分音符'][i]+'">'+label+'</button>').join('');
  const sliders=[['drive','效果量','轻微 ↔ 强烈',0,100,1,'%'],['motion','律动','平稳 ↔ 强烈',0,100,1,'%'],['pitch','音高','整体升降旋律',-12,12,.1,'半音'],['formant','共振峰','低厚 ↔ 轻亮',-6,6,.1,'半音'],
    ['air','明亮度','柔和 ↔ 明亮',-6,6,.1,'dB'],['mix','变声比例','原声 ↔ 变声',0,100,1,'%']].map(([k,name,desc,min,max,step,unit])=>{
      const id='vc'+k[0].toUpperCase()+k.slice(1);
      const attr=' data-vc-key="'+k+'" min="'+min+'" max="'+max+'" step="'+step+'"';
      return '<div class="vcSlider" data-vc-row="'+k+'"><label for="'+id+'"><strong>'+name+'</strong><small>'+desc+'</small></label>'+
        '<input id="'+id+'" type="range" title="双击恢复默认值"'+attr+'>'+
        '<label class="vcVal"><input type="number" id="'+id+'Value" aria-label="'+name+'数值"'+attr+'><span>'+unit+'</span></label></div>';
    }).join('');
  return '<section id="voiceColorStudio" aria-label="人声音色转换">'+
    '<div class="vcTop"><div><label for="vcTrack">人声轨</label><select id="vcTrack"></select></div>'+
    '<div><label for="vcRange">试听</label><select id="vcRange"><option value="auto">自动选段</option><option value="cursor">从播放头开始</option>'+
    (vfSelection()?'<option value="range">时间线选区</option>':'')+'</select></div><span id="vcWhere"></span>'+
    '<button class="chip" id="vcBack">'+icon('back')+'返回</button></div>'+
    '<div id="vcControls"><div class="vcBankBar"><div id="vcBanks" role="group" aria-label="选择音色类别">'+
    '<button id="vcRapBank">说唱特效</button><button id="vcBasicBank">基础变声</button></div>'+
    '<button class="chip" id="vcCreative41" title="尾字、和声、叠唱和 MIDI 切片编排">'+icon('grid')+'创意编排</button>'+
    '<button class="chip" id="vcShuffle" title="随机改变当前效果的音色、力度和节奏，可撤回">'+icon('repeat')+'随机变化</button></div>'+
    '<div id="vcRapPresets" role="group" aria-label="说唱特效预设">'+rapPresets+'</div>'+
    '<div id="vcPresets" role="group" aria-label="基础音色预设">'+presets+'</div>'+
    '<div id="vcRapMotion"><strong>跟拍</strong><div class="vcDepthGroup" role="group" aria-label="节奏细分">'+subdivisions+'</div>'+
    '<span id="vcTempo"></span><span class="vcTapHelp">1/8T 为三连音</span></div>'+
    '<div id="vcCharacter"><strong>声线力度</strong><div class="vcDepthGroup" role="group" aria-label="声线力度">'+
    '<button data-vc-depth="65" title="轻微改变共鸣，保留较多本声">轻柔</button><button data-vc-depth="100" title="按音高调整人声共鸣">自然</button>'+
    '<button data-vc-depth="140" title="扩大共鸣和声线厚度的变化">强化</button><button data-vc-depth="0" title="对比 2.8.0 版处理算法">旧版</button></div>'+
    '<span id="vcDepthHelp"></span><label class="vcCheck vcProtect" title="减轻齿音、气声和字头上的处理"><input id="vcProtect" type="checkbox" checked>保护咬字</label></div>'+
    '<div class="vcPanels"><article class="vcPanel vcSpectrum"><div class="vcHead"><strong>音色对比</strong><label class="vcCheck vcEqual" title="仅平衡 A/B 试听音量，不改变混音和导出"><input id="vcEqual" type="checkbox" checked>等响</label><div class="vcLegend"><span>A 原声</span><span>B <b id="vcRecipe"></b></span></div></div>'+
    '<div id="vcGraph"></div><div class="vcHintRow"><span id="vcKeyHint"></span><button id="vcResetPitch" class="chip">保持原调</button></div></article>'+
    '<article class="vcPanel vcParams"><div class="vcHead"><strong>微调</strong><select id="vcMode" aria-label="处理模式"><option value="plain">自然人声</option><option value="robot">机器人</option><option value="phone">电话音</option></select>'+
    '<div class="vcHistory"><button id="vcUndo" title="撤回音色调整 (Ctrl+Z)" aria-label="撤回音色调整">'+icon('undo')+'</button><button id="vcRedo" title="重做音色调整 (Ctrl+Y)" aria-label="重做音色调整">'+icon('redo')+'</button></div>'+
    '</div><div id="vcSliders">'+sliders+'</div></article></div></div>'+
    '<div class="vcInfo"><span role="status" aria-live="polite" id="vcMessage"></span><button class="link" id="vcRemove">移除本轨音色</button><button class="link" id="vcCancelRender" hidden>取消处理</button></div>'+
    '<div class="vcBottom"><div class="vcSeek"><i id="vcPosition"></i></div>'+
    '<div class="vcBottomRow"><div class="vcListen"><button id="vcPlay" class="secondary">'+icon('play')+'循环试听</button><div class="vcAB" role="group" aria-label="对比原声与变声">'+
    '<button id="vcA">A 原声</button><button id="vcB">B 变声</button></div><label class="vcCheck"><input type="checkbox" id="vcBed">带伴奏</label></div>'+
    '<div class="vcActions"><button id="vcLayer" class="secondary">'+icon('plus')+'新建叠唱轨</button><button id="vcApply" class="primary">应用到本轨</button></div></div></div></section>';
}
function vcSelect(s,t){
  const old=s.t;s.t=t;
  if(old&&old!==t)s.drafts.get(old).gesture='';
  let rec=s.drafts.get(t);
  if(!rec){
    const saved=vcSafe(t.voiceColor);
    rec={cfg:saved?{...saved,enabled:true}:vcRapPreset('alien'),past:[],future:[],gesture:''};
    s.drafts.set(t,rec);
  }
  s.cfg=rec.cfg;$('vcTrack').value=String(t.id);
  if($('vcRange').value==='range'){
    const w=vfSelection();
    if(!w||!trackIntersects(t,w.start,w.end))$('vcRange').value='auto';
  }
  vcPaint(s);vcListen(s,'B');vcPreparePreview(s,true);
}
function openVoiceColor(t=null,origin='room'){
  if(state.recording||state.busy)return;
  pause();stopVoiceAudition();
  const takes=state.tracks.filter(vfIsTake);
  if(!takes.length){
    modal('人声音色转换','<section id="voiceColorEmpty">'+vcIcon()+'<h3>先选一条自己的人声</h3><p>录一段，或添加已有的人声文件。伴奏和导唱会保持原样。</p>'+
      '<div class="row wrapRow"><button id="vcEmptyBack" class="link">返回</button><button id="vcImport" class="secondary">'+icon('upload')+'导入人声</button><button class="primary" id="vcRecord">'+icon('mic')+'去录音台</button></div></section>');
    $('vcEmptyBack').onclick=()=>origin==='mix'?mixPanel():closePanel();
    $('vcRecord').onclick=()=>{const active=room.active;closePanel();if(!active)recordPanel(state.time)};
    $('vcImport').onclick=newTracks;
    return;
  }
  t=takes.includes(t)?t:takes.find(x=>x.id===room.selectedClip?.track)||room.last.find(x=>takes.includes(x))||takes.find(x=>!x.mute)||takes[0];
  modal('人声音色转换',vcMarkup(),true);
  const s=vcSession={origin,cursor:state.time,ticket:0,playTicket:0,drafts:new Map(),handlers:new AbortController(),applying:false};
  const picker=$('vcTrack');
  for(const x of takes)picker.add(new Option(pad(state.tracks.indexOf(x)+1)+'  '+x.name,String(x.id)));
  picker.onchange=()=>{if(!s.applying)vcSelect(s,takes.find(x=>x.id===+picker.value))};
  $('vcRange').onchange=()=>vcPreparePreview(s,true);
  $('vcBack').onclick=()=>vcReturn(s);
  $('vcCreative41').onclick=()=>{if(!s.applying)openCreative41(s.t,{origin:s.origin})};
  $('vcCancelRender').onclick=()=>s.applyAbort?.abort();
  $('vcPlay').onclick=()=>vcTogglePlay(s);
  $('vcA').onclick=()=>vcListen(s,'A');$('vcB').onclick=()=>vcListen(s,'B');$('vcBed').onchange=$('vcEqual').onchange=()=>vcVolumes(s);
  $('vcApply').onclick=()=>vcCommit(s);$('vcLayer').onclick=()=>vcCommit(s,'layer');$('vcRemove').onclick=()=>vcCommit(s,'remove');
  $('vcUndo').onclick=()=>vcUndo(s);$('vcRedo').onclick=()=>vcUndo(s,true);
  $('vcResetPitch').onclick=()=>vcEdit(s,{pitch:0});
  $('vcMode').onchange=e=>vcEdit(s,{mode:e.target.value});
  $('vcRapBank').onclick=()=>vcBank(s,true);$('vcBasicBank').onclick=()=>vcBank(s,false);
  $('vcShuffle').onclick=()=>vcShuffle(s);
  for(const b of all('[data-vc-rap]',$('vcRapPresets')))b.onclick=()=>vcEdit(s,vcRapPreset(b.dataset.vcRap));
  for(const b of all('[data-vc-grid]',$('vcRapMotion')))b.onclick=()=>vcEdit(s,{division:+b.dataset.vcGrid});
  for(const b of all('[data-vc-depth]',$('vcCharacter')))b.onclick=()=>{
    const depth=+b.dataset.vcDepth,rec=s.drafts.get(s.t);
    if(!depth&&s.cfg.version===2)rec.protect=s.cfg.protect;
    vcEdit(s,depth?{version:2,depth,protect:s.cfg.protect??rec.protect??true}:{version:1});
  };
  $('vcProtect').onchange=e=>vcEdit(s,{version:2,protect:e.target.checked});
  for(const button of all('[data-vc-preset]',$('vcPresets')))button.onclick=()=>{
    const next=vcPreset(button.dataset.vcPreset);
    if(s.cfg.version===2){next.depth=s.cfg.depth;next.protect=s.cfg.protect}
    vcEdit(s,next);
  };
  for(const el of all('[data-vc-key]',$('vcSliders'))){
    const k=el.dataset.vcKey;
    el.oninput=()=>{if(el.value!==''&&Number.isFinite(el.valueAsNumber))vcEdit(s,{[k]:el.valueAsNumber},el.id)};
    el.onblur=el.onchange=()=>{s.drafts.get(s.t).gesture='';vcPaint(s)};
    if(el.type==='range')el.ondblclick=()=>vcEdit(s,{[k]:s.cfg.version===3?vcRapPreset(s.cfg.preset)[k]:k==='mix'?100:0});
  }
  document.addEventListener('keydown',e=>{
    if(!vcLive(s)||e.isComposing||e.target.matches('input[type=number],select'))return;
    const k=e.key.toLowerCase();
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&(k==='z'||k==='y')){
      e.preventDefault();e.stopPropagation();vcUndo(s,k==='y'||e.shiftKey);return;
    }
    if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
    if(k===' '&&!e.target.matches('button,input[type=checkbox]')){
      e.preventDefault();e.stopPropagation();vcTogglePlay(s);
    }else if(k==='a'||k==='b'){e.preventDefault();e.stopPropagation();vcListen(s,k.toUpperCase())}
  },{capture:true,signal:s.handlers.signal});
  vcSelect(s,t);
}
