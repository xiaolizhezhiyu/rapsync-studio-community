// The editor owns transient preview buffers only. All changes live in a
// cancellable draft until the user applies a recipe to one named track.
let vfSession=null;
function vfSelection(){
  const range=room.active?room.range:null;
  return range?.length===2&&range[1]>range[0]?{start:range[0],end:range[1]}:null;
}
function vfValid(s,n=s.ticket){return vfSession===s&&s.ticket===n&&$('panel').open&&!!$('voiceFitStudio')}
function vfOptions(){
  const raw=studioPreference('voiceprints.v1',[]);
  return Array.isArray(raw)?raw.filter(p=>typeof p?.id==='string'&&/^\d{1,20}$/.test(p.id)&&typeof p.name==='string'&&vfReadProfile(p.data)).slice(0,12):[];
}
function vfGuides(){
  return state.tracks.filter(t=>t.guide&&!t.master&&trackFrames(t)>0&&t.role==='主唱');
}
function vfSourceList(s){
  const refs=vfGuides().map(t=>({id:'track'+t.id,name:(state.demo?'示范 · ':t.name.includes('参考')?'':'参考 · ')+t.name,t}));
  if(s.file)refs.push({id:'file',name:'本机 · '+s.file.name,t:s.file});
  for(const t of state.tracks.filter(vfIsTake))if(t!==s.t)refs.push({id:'track'+t.id,name:'干声 · '+t.name,t});
  for(const p of vfOptions())refs.push({id:'profile'+p.id,name:'声线 · '+p.name,profile:vfReadProfile(p.data)});
  return refs;
}
function vfPartOptions(s){
  const el=$('vfRange'),t=s.t;
  for(const group of all('optgroup',el))group.remove();
  if(!t)return;
  const saved=t.voiceFit?.ranges||[];
  if(saved.length){
    const group=document.createElement('optgroup');group.label='已应用适配的区间';
    for(const [i,p] of saved.entries()){
      if(p.end<=t.offset||p.start>=t.offset+trackDuration(t))continue;
      group.appendChild(new Option(timeText(p.start)+' – '+timeText(p.end)+' · 已适配','saved-'+i));
    }
    el.appendChild(group);
  }
  const spans=vfPartSpans(t);
  if(spans.length){
    const group=document.createElement('optgroup');group.label='按歌手和段落选择';
    for(const p of spans){
      const slot=p.row.singer,name=playerName(playerOf(slot));
      const label=mmss(p.start)+' · '+p.row.name+' · '+(p.row.together?'合唱':name);
      group.appendChild(new Option(label,'part-'+p.i));
    }
    el.appendChild(group);
  }
  const found=saved.findIndex(p=>p.start<=s.cursor&&p.end>s.cursor);
  const firstSaved=el.querySelector('option[value^="saved-"]');
  el.value=found>=0?'saved-'+found:(!t.voiceFit?.amount&&firstSaved?firstSaved.value:'auto');
  if(!el.value)el.value='auto';
}
function vfScopeBounds(s){
  const mode=$('vfRange').value,t=s.t,w=s.window;
  if(!w)return null;
  if(mode.startsWith('saved-'))return t.voiceFit?.ranges?.[+mode.slice(6)]||w;
  if(mode.startsWith('part-'))return vfPartSpans(t).find(p=>p.i===+mode.slice(5))||w;
  const pick=mode==='range'?vfSelection():null;
  if(pick)return {start:Math.max(t.offset,0,pick.start),end:Math.min(t.offset+trackDuration(t),state.duration,pick.end)};
  return w;
}
function vfScopeLabel(s){
  const b=vfScopeBounds(s),n=s.t?.voiceFit?.ranges?.length||0;
  const scope=$('vfScope'),keep=scope.querySelector('[value="all"]'),replace=scope.querySelector('[value="replace"]');
  replace.hidden=replace.disabled=!n;
  if(!n&&scope.value==='replace')scope.value='all';
  const part=scope.value==='part',overwrite=scope.value==='replace';
  keep.textContent=n?'整轨 · 保留 '+n+' 段':'整条人声';
  replace.textContent='整轨 · 替换 '+n+' 段';
  scope.querySelector('[value="part"]').textContent=b?'仅 '+timeText(b.start)+' – '+timeText(b.end):'仅此选段';
  $('vfApply').textContent=part?'应用到这段':overwrite?'替换整轨及 '+n+' 段':n?'应用并保留分段':'应用到本轨';
  $('vfRemovePart').hidden=!$('vfRange').value.startsWith('saved-');
  $('vfRemove').textContent=n?'移除全部适配':'移除适配';
  scope.title=part?(s.t?.fitFollowsTrack?'本段将跟随整轨移动。':'本段固定在工程时间。可在轨道设置中改为跟随整轨移动。'):
    overwrite?'替换本轨适配及全部已有区间，保留歌手分唱方案。':'更新基础适配，保留已有的分段和歌手分唱方案。';
}
function vfLoadSettings(s){
  const mode=$('vfRange').value,t=s.t;
  const existing=mode.startsWith('saved-')?t?.voiceFit?.ranges?.[+mode.slice(6)]?.fit:null;
  const f=s.prior=vfSafeFit(existing||t?.voiceFit);
  s.mode=f?.mode||'natural';s.listen='b';s.ref=null;
  $('vfAmount').value=f?.amount||85;$('vfMud').checked=f?.mud??true;$('vfDuck').value=f?.amount?f.duck:1.5;
  $('vfScope').value=mode.startsWith('part-')||mode.startsWith('saved-')||mode==='range'||mode==='cursor'?'part':'all';
  vfReferenceList(s,true);
  if(!f?.amount&&$('vfReference').value)s.mode='match';
}
function vfReferenceList(s,preselect){
  s.refs=vfSourceList(s);
  const current=preselect??$('vfReference').value,prior=s.prior?.reference;
  $('vfForget').dataset.confirm='';$('vfForget').textContent='删除这份本机声线';
  $('vfReference').innerHTML='<option value="">不使用参考 · 自然均衡</option>'+s.refs.map(r=>'<option value="'+r.id+'">'+esc(r.name)+'</option>').join('');
  let value=current;
  if(preselect===true){
    value=s.prior?.amount?(s.refs.find(r=>prior&&r.name===prior)?.id||''):(s.refs.find(r=>r.t?.guide&&!state.demo)?.id||'');
    s.lostReference=!!(prior&&!value);
  }
  $('vfReference').value=s.refs.some(r=>r.id===value)?value:'';
  $('vfForget').hidden=!$('vfReference').value.startsWith('profile');
}
function vfTarget(s){return s.refs.find(r=>r.id===$('vfReference').value)}
function vfCrop(buf,skip,length){
  if(!skip&&buf.length===length)return buf;
  const b=ac.createBuffer(buf.numberOfChannels,length,buf.sampleRate);
  for(let i=0;i<buf.numberOfChannels;i++)b.copyToChannel(buf.getChannelData(i).subarray(skip,skip+length),i);
  return b;
}
function vfCopyInterval(buf,start,duration){
  const sr=buf.sampleRate,b=ac.createBuffer(Math.min(buf.numberOfChannels,2),Math.max(1,Math.round(duration*sr)),sr),pos=Math.round(start*sr);
  if(pos>=buf.length||-pos>=b.length)return b;
  for(let c=0;c<b.numberOfChannels;c++)b.copyToChannel(buf.getChannelData(c).subarray(Math.max(0,pos),Math.max(0,pos+b.length)),c,Math.max(0,-pos));
  return b;
}
function vfGetReference(r,w,take){
  if(!r)return null;
  if(r.profile)return {traits:r.profile,name:r.name,detail:'本机保存的干声特征，不含录音',profile:true};
  const t=r.t,raw=arrangedBuffer(t);
  // A fixed second singer must not be matched to the first performer just
  // because that person is singing at the same project timestamp.
  const fixed=t.guide&&state.vocalPlan?.enabled?safeSinger(take?.singer):'';
  const at=vocalRowAt(w.start+w.duration*.5);
  const wrongPart=fixed&&at&&!at.together&&at.singer!==fixed;
  const sameSinger=fixed?vfPartSpans(t,fixed).sort((a,b)=>Number(a.row.together===true)-Number(b.row.together===true)||
    Number(b.row.kind===at?.kind)-Number(a.row.kind===at?.kind)||Math.abs(a.start-w.start)-Math.abs(b.start-w.start)):[];
  if(wrongPart&&!sameSinger.length)throw Error('分段中没有这位歌手的独立参考，请换一条参考。');
  if(wrongPart){
    for(const part of sameSinger){
      const refWindow=vfWindow(t,'auto',part.start,part);
      const piece=vfCopyInterval(raw,refWindow.start-t.offset,Math.min(w.duration,refWindow.duration));
      try{
        const traits=vfTraits(piece);
        if(traits.steady)continue;
        return {traits,data:vfCopyInterval(piece,0,w.duration),name:r.name,alternate:true,
          detail:'按固定歌手 '+playerName(playerOf(fixed))+' 另取 '+mmss(refWindow.start)+' 的'+(part.row.together?'合唱':'参考')+'片段'};
      }catch{}
    }
    throw Error('这位歌手的段落里声音过少，请选择独立人声参考。');
  }
  let data=vfCopyInterval(raw,w.start-t.offset,w.duration),traits=null;
  try{traits=vfTraits(data)}catch{}
  if(!traits||traits.active<Math.min(1.2,w.duration*.25)){
    const alt=vfWindow(t,'auto',w.start,sameSinger[0]||null);
    data=vfCopyInterval(raw,alt.start-t.offset,w.duration);
    if(alt.duration>w.duration&&w.duration<14){
      const local={...t,buffer:vfCopyInterval(raw,alt.start-t.offset,alt.duration),regions:null,offset:0};
      const coarse=vfMeter(local.buffer),n=Math.max(1,Math.round(w.duration/.04));
      let sum=0,best=-1,a=0;
      coarse.powers.forEach((p,i)=>{
        sum+=Number(p>coarse.gate)-(i>=n?Number(coarse.powers[i-n]>coarse.gate):0);
        if(sum>best){a=Math.max(0,i-n+1);best=sum}
      });
      data=vfCopyInterval(local.buffer,a*.04,w.duration);
    }
    traits=vfTraits(data);if(traits.steady)throw Error('参考里只有持续单音或噪声。');
    return {traits,data,name:r.name,detail:'同一位置参考人声较少，已另选有声片段',alternate:true};
  }
  if(traits.steady)throw Error('参考里只有持续单音或噪声。');
  return {traits,data,name:r.name,detail:t._vfFile?'本机参考文件按时间位置取样，请确认是独立人声':'参考轨与本轨使用同一时间段'};
}
function vfBedTracks(){
  return state.tracks.filter(t=>t.role==='伴奏'&&!t.guide&&!t.master&&trackFrames(t)&&!t.mute&&t.volume>0);
}
// Render a short real section, using the same graph, tempo map, preparation and
// project offsets as the timeline. Range lead-in primes delays and compressors.
async function vfRenderSection(tracks,w,side=[],strip=false,cache=null){
  const sr=48000,first=Math.max(0,Math.round(w.start*sr)),frames=Math.max(1,Math.round(w.duration*sr));
  let pre=2.5;
  for(const t of tracks){
    const r=rackForTrack(t);
    if(r)pre=Math.max(pre,Math.min(12,rackRenderLead(r,bpmAt(w.start)).seconds+.25));
  }
  const skip=first-Math.max(0,Math.floor((first-pre*sr)/128)*128),start=(first-skip)/sr;
  const ctx=new OfflineAudioContext(2,frames+skip,sr),graphs=[];
  try{
    for(const t of tracks){
      if(!trackIntersects(t,start,w.end))continue;
      const src=ctx.createBufferSource(),g=ctx.createGain();
      src.buffer=bufferForTrack(t);g.gain.value=strip?t.volume:1;
      const when=Math.max(0,t.offset-start);
      const graph=voiceChain(ctx,src,g,t,when,Math.max(start,t.offset),1,side);
      if(graph)graphs.push(graph);
      if(strip)connectTrack(ctx,g,ctx.destination,t,when,Math.max(start,t.offset));else g.connect(ctx.destination);
      src.start(when,Math.max(0,start-t.offset));
    }
    const image=await ctx.startRendering();
    if(cache)Object.assign(cache,{image,start,skip,frames});
    return vfCrop(image,skip,frames);
  }finally{for(const g of graphs)g.dispose()}
}
// Reuse the personalized graph including its pre-roll only when the entire
// front recipe matches. Residual controls can then be auditioned cheaply.
async function vfPostPreview(t,cache){
  const {image,start,skip,frames}=cache,ctx=new OfflineAudioContext(2,image.length,image.sampleRate);
  const src=ctx.createBufferSource();src.buffer=image;
  const when=Math.max(0,t.offset-start),songStart=Math.max(start,t.offset),local=songStart-t.offset;
  const seconds=Math.max(.001,Math.min(trackDuration(t)-local,ctx.length/ctx.sampleRate-when));
  vfPost(ctx,src,ctx.destination,t.voiceFit,vfEnvelope(arrangedBuffer(t)),local,when,1,seconds,songStart,vfLevelWeight(t));
  src.start();return vfCrop(await ctx.startRendering(),skip,frames);
}
function vfStyle(s){
  const options={mode:s.mode,amount:+$('vfAmount').value,mud:$('vfMud').checked,duck:s.beds.length?+$('vfDuck').value:0,reference:s.ref?.name||''};
  options.keepRanges=$('vfScope').value==='all'&&!!s.t?.voiceFit?.ranges?.length;
  if(s.dry&&s.engine60&&$('vfUse60')?.checked){
    const current=v60ForTrack(s.t,s.window.start,true);
    if(!current||current.name!==s.engine60.name||current.sharedDevice!==s.engine60.sharedDevice)throw Error('声音档案已变化，请重新打开智能混音。');
    options.engine=s.engine60;
    const diagnosis=vocal49Diagnose(arrangedBuffer(s.t),s.dry,s.window,s.t.offset);
    options.v49=v60Recipe(diagnosis,s.engine60);
    return options;
  }
  const personal=!s.engine60?.sharedDevice&&typeof vocal49Profile==='function'?vocal49Profile():null;
  if(s.dry&&(s.prior?.v49||personal)){
    options.personal=personal;
    options.v49=s.prior?.v49||vocal49Recipe(vocal49Diagnose(arrangedBuffer(s.t),s.dry,s.window,s.t.offset),personal?.prefs);
    if(!options.v49.mask)options.duck=0;
  }
  return options;
}
function vfStatus(s,msg,kind=''){
  if(!vfValid(s))return;
  $('vfMessage').textContent=msg;$('vfMessage').dataset.kind=kind;
}
function vfPending(s,what){
  s.busy=!!what;
  $('voiceFitStudio').setAttribute('aria-busy',String(s.busy));
  $('vfApply').disabled=s.busy||!s.result||!s.result.fit.amount||s.bypass;
  $('vfPlay').disabled=!s.playing&&(s.busy||!s.result);
  $('vfSave').disabled=!s.dry||s.dry.active<1||s.dry.steady;
  $('vfAnalyze').disabled=!s.t;
  $('vfReferenceListen').disabled=!s.ref?.data;
  $('vfWithBed').disabled=!s.beds.length||s.listen==='ref';
  if(what)vfStatus(s,what,'busy');
}
function vfControls(s){
  const hasRef=!!s.ref;
  if(!hasRef&&s.mode==='match')s.mode='natural';
  for(const el of all('[data-vf-mode]')){
    el.disabled=el.dataset.vfMode==='match'&&!hasRef;el.setAttribute('aria-pressed',el.dataset.vfMode===s.mode);
  }
  $('vfAmountLabel').textContent=$('vfAmount').value+'%';
  $('vfDuckLabel').textContent=+$('vfDuck').value?'−'+(+$('vfDuck').value).toFixed(1)+' dB':'关闭';
  rangeFill($('vfAmount'));rangeFill($('vfDuck'));
  $('vfDuck').disabled=!s.beds.length;
  $('vfRefLegend').hidden=!hasRef;
  $('vfReferenceListen').hidden=!s.ref?.data;
  $('vfWithBed').disabled=!s.beds.length||s.listen==='ref';
  $('vfBedNote').textContent=s.bedTraits?'已分析伴奏频谱，按演唱避让低中频、咬字和齿音区':s.beds.length?'这段伴奏过轻，使用常规避让':'此处没有开启的伴奏轨';
  $('vfForget').hidden=!$('vfReference').value.startsWith('profile');
  for(const el of all('[data-vf-listen]'))el.setAttribute('aria-pressed',el.dataset.vfListen===s.listen);
}
function vfSetTrack(s,t){
  s.fileSerial=(s.fileSerial||0)+1;s.t=t||null;s.bypass=!!(state.fxBypass||t?.fxBypass||t?.profile==='dry');
  s.engine60=t?v60ForTrack(t,t.offset||0,true):null;
  $('vfUse60').checked=!!s.engine60&&!s.engine60.sharedDevice;
  $('vfUse60').parentElement.hidden=!s.engine60;
  $('vfName60').textContent=(s.engine60?.sharedDevice?'共用麦克风 · 本次使用 ':'')+(s.engine60?.name||'');
  const f=vfSafeFit(t?.voiceFit);
  $('vfTrack').value=t?.id||'';$('vfRemove').hidden=!f;$('vfToggle').hidden=!f;
  $('vfToggle').textContent=f?.on?'暂停适配':'恢复适配';
  $('vfSavedName').value=(t?.name||'我的声音').slice(0,32);
  $('vfProfileBox').hidden=true;
  s.window=null;vfPartOptions(s);vfLoadSettings(s);vfScopeLabel(s);
  $('vfEmpty').hidden=!!t;$('vfResults').hidden=!t;$('vfFooter').hidden=!t;
  $('vfChoice').hidden=!t;
  $('vfBypass').hidden=!s.bypass;
  $('vfBypass').textContent=state.fxBypass?'全曲效果已关闭。请在声部混音里恢复效果后再适配。':t?.fxBypass?'本轨 FX 已旁通。恢复本轨效果后才能应用适配。':'本轨选择了仅干声。切换到跟随全曲或其他预设后再适配。';
  if(t)vfAnalyze(s);else vfStatus(s,'先录一段人声，或在声部混音中添加本机人声轨。');
}
async function vfAnalyze(s){
  const t=s.t;if(!t||!vfValid(s))return;
  s.lastRange=$('vfRange').value;
  s.source={session:projects.session,rev:projects.session.rev,fit:t.voiceFit,buffer:t.buffer,regions:t.regions,offset:t.offset};
  const ticket=++s.ticket;
  clearTimeout(s.timer);vfStop(s);s.result=null;s.base=null;s.dry=null;s.ref=null;s.audio=null;
  s.listen='b';s.beds=[];s.bedA=null;s.bedPeakA=undefined;s.bedTraits=null;s.frontCache=null;s.duckCache=null;
  $('vfGraph').innerHTML='<div class="vfGhost">正在读取选段…</div>';
  $('vfFacts').replaceChildren();$('vfMoves').replaceChildren();$('vfReview').replaceChildren();$('vfWhere').textContent='';$('vfMatchInfo').textContent='';$('vfDiff').textContent='';$('vfRegion').textContent='';
  vfPending(s,'正在查找有效人声并测量干声…');
  try{
    await delayTask();if(!vfValid(s,ticket))return;
    const preserve=$('vfScope').value==='all'&&!!t.voiceFit?.ranges?.length;
    const w=s.window=preserve?vocal49Window(t,null):vfWindow(t,$('vfRange').value,s.cursor);
    vfScopeLabel(s);
    const raw=arrangedBuffer(t),dry=vfDryTraits(raw,Math.max(0,w.start-t.offset),w.duration);
    s.dry=dry;
    if(s.engine60){
      const next=v60ForTrack(t,w.start+w.duration/2,true);
      if(next?.name!==s.engine60.name||next?.sharedDevice!==s.engine60.sharedDevice)throw Error('声音档案已变化，请重新打开智能混音。');
      s.engine60=next;
    }
    if(dry.steady)throw Error('检测到持续单音或底噪。请换成带有咬字和停顿的演唱片段。');
    $('vfWhere').textContent=timeText(w.start)+' – '+timeText(w.end)+'  ·  有声 '+dry.active.toFixed(1)+' 秒';
    const route=rackForTrack(t)?.name||vocalRouteName(t,w.start+.5*w.duration);
    $('vfRegion').textContent=route;$('vfRegion').title=route;
    const r=vfTarget(s);
    if(r){
      try{s.ref=vfGetReference(r,w,t)}
      catch(e){throw Error((e.message.includes('歌手')?e.message:'这条参考里没有足够的独立人声。')+' 请换一条参考，或选「不使用参考」。')}
    }
    s.beds=vfBedTracks().filter(x=>trackIntersects(x,w.start,w.end));
    $('vfWithBed').checked=s.preferBed&&s.beds.length>0;
    vfControls(s);vfStatus(s,'正在离线计算原预设、修音和分段效果…','busy');
    await prepareTrackAudio(t);
    if(!vfValid(s,ticket))return;
    const plain={...t,voiceFit:null};
    const [audio,bed]=await Promise.all([vfRenderSection([plain],w),s.beds.length?vfRenderSection(s.beds,w,[],true):null]);
    if(!vfValid(s,ticket))return;
    s.base=vfTraits(audio);s.audio=audio;s.bedA=bed;s.bedTraits=vfBedTraits(bed);
    vfFacts(s);
    await vfAdapt(s);
  }catch(e){
    if(!vfValid(s,ticket))return;
    $('vfGraph').innerHTML='<div class="vfGhost">等待重新分析</div>';
    vfControls(s);vfPending(s,'');vfStatus(s,e.message||'无法分析这个片段，请换一个选段。','error');
  }
}
function vfChange(s){
  vfControls(s);
  if(!s.base)return;
  clearTimeout(s.timer);s.ticket++;
  vfPending(s,'正在更新试听…');
  s.timer=setTimeout(()=>vfAdapt(s),125);
}
async function vfRenderDesign(s,opts,bounds,valid,progress){
  const w=s.window,ref=s.ref?.traits;
  const initial=vfDesign(s.dry,ref,s.bedTraits,opts,vfMidSide(s.ref?.data));
  const front=opts.engine?v60Design(initial,s.dry,opts.engine,opts.v49):
    opts.v49?vocal49Front(initial,s.dry,opts.personal,opts.v49):initial;
  const trial=f=>({...s.t,voiceFit:bounds?vfInsertRange(s.t.voiceFit,f,bounds):opts.keepRanges?vfSafeFit({...f,ranges:s.t.voiceFit?.ranges}):f});
  let fit=vfSafeFit({v:1,...opts,eq:[0,0,0,0],center:s.dry.center,front,seconds:s.dry.active});
  const skip=s.bypass||!fit.amount;
  let after=s.audio,traits=s.base,bedB=s.bedA,pre=s.base,check=null;
  if(!skip){
    progress('正在生成个性化效果链，测量处理后的人声…');
    const key=JSON.stringify([front,fit.amount,fit.v49,bounds?.start,bounds?.end,!!opts.keepRanges]);
    let cache=s.frontCache;
    const firstPass=trial(fit);
    const build=async()=>{
      if(cache?.key===key)return cache;
      const next={key};
      const processed=await vfRenderSection([firstPass],w,[],false,next);
      next.traits=vfTraits(processed);return next;
    };
    // The bed is rendered with the same envelope, volume and spectral
    // weighting as playback. A changed reference cannot reuse another mask.
    const maskKey=!bounds&&!opts.keepRanges&&s.beds.length?
      JSON.stringify([fit.duck,fit.amount,fit.front?.mask,fit.v49?.mask,s.t.offset,s.t.volume,s.t.automation?.gain]):null;
    const renderBed=()=>!s.beds.length||(!fit.duck&&!bounds&&!opts.keepRanges)?s.bedA:
      maskKey&&s.duckCache?.key===maskKey?s.duckCache.bed:vfRenderSection(s.beds,w,[firstPass],true);
    [cache,bedB]=await Promise.all([build(),renderBed()]);
    if(!valid())return;
    if(maskKey)s.duckCache={key:maskKey,bed:bedB};
    s.frontCache=cache;pre=cache.traits;
    fit=vfReview(s.dry,pre,ref,opts,front);
    if(opts.v49){
      fit.v49=vocal49Safe(opts.v49);
      fit.cut=vfRound(fit.cut*(1-.68*fit.v49.eq/100));
      fit.level=vfRound(fit.level*(1-.8*fit.v49.ride/100));
    }
    progress('正在复检人声、伴奏遮蔽和叠加峰值…');
    const fullGraph=!!(bounds||opts.keepRanges||s.t.automation?.mix);
    // Re-render from the source for scoped or automated corrections so the
    // return stays inside the track's wet branch and uses the same clock.
    const finalRender=()=>vfRenderSection([trial(fit)],w);
    after=fullGraph?await finalRender():await vfPostPreview(trial(fit),cache);
    if(!valid())return;
    traits=vfTraits(after);
    const want=s.base.loud-traits.loud,headroom=20*Math.log10(.965/Math.max(.000001,traits.peak));
    const trim=clamp(Math.min(clamp(want,-3,2),headroom),-12,2);
    const strip=await vfCheckStrip(after,s.t,w.start);
    if(!valid())return;
    check=vfCheckBlend(strip,bedB,s.t.volume,trim);
    fit.trim=vfRound(clamp(trim+check.adjust,-12,2));
    if(fit.trim&&fullGraph){
      after=await finalRender();
      if(!valid())return;
      traits=vfTraits(after);
    }else if(fit.trim){
      const gain=vfAmp(fit.trim);
      for(let c=0;c<after.numberOfChannels;c++){
        const a=after.getChannelData(c);for(let j=0;j<a.length;j++)a[j]*=gain;
      }
      traits={...traits,peak:traits.peak*gain,loud:traits.loud+fit.trim};
    }
    const checked=strip===after?strip:await vfCheckStrip(after,s.t,w.start);
    if(!valid())return;
    check.final=vfCheckBlend(checked,bedB,s.t.volume,0).peak;
  }
  return {fit,after,traits,bedB,pre,check};
}
async function vfAdapt(s){
  if(!s.base||!vfValid(s))return;
  const ticket=++s.ticket;
  vfPending(s,'正在匹配音色和试听响度…');
  try{
    const scope=$('vfScope').value,bounds=scope==='part'?vfScopeBounds(s):null;
    if(scope==='part'&&!bounds)throw Error('无法确定选段，请重新选择。');
    const result=await vfRenderDesign(s,vfStyle(s),bounds,()=>vfValid(s,ticket),msg=>vfStatus(s,msg,'busy'));
    if(!vfValid(s,ticket)||!result)return;
    result.scope=scope;
    result.bounds=bounds?{start:bounds.start,end:bounds.end,moved:bounds.moved===true}:null;
    s.result=result;
    const {fit,traits}=result;
    $('vfDiff').textContent=s.ref?'与参考相差 '+vfDistance(s.base,s.ref.traits).toFixed(1)+' → '+vfDistance(traits,s.ref.traits).toFixed(1)+' dB':'';
    vfDraw(s);vfMoves(s);vfUpdateListen(s);vfPending(s,'');vfControls(s);
    const warn=s.dry.clipRatio>.0001?'干声疑似削波，建议降低输入增益后重录。':s.dry.active<3?'有效演唱较短，已减小修正力度。建议录足 5 至 15 秒。':
      s.dry.loud< -40?'干声电平偏低，留意底噪。':s.lostReference&&!s.ref?'上次的外部参考未载入。本轨已保存的适配仍在，重新对标时请再选参考。':s.bypass?'效果旁通中，只显示本轨测量结果。':
      !fit.amount?'适配强度为零，当前与原混音一致。':'';
    vfStatus(s,(warn?(warn+(s.ref?.alternate?' '+s.ref.detail:'')):(s.ref?.detail||'未使用参考，按本轨测量结果调整。'))+(s.t.mute?' · 本轨当前静音，试听时临时独听。':''),warn?'warn':'');
  }catch(e){
    if(!vfValid(s,ticket))return;
    vfStop(s);s.result=null;vfPending(s,'');vfStatus(s,e.message||'无法生成试听，请重试。','error');
  }
}
function vfMixLevels(s){
  const r=s.result,entries={a:[s.audio,s.base],b:[r.after,r.traits]};
  if(s.ref?.data)entries.ref=[s.ref.data,s.ref.traits];
  const match=$('vfEqual').checked;
  // The reference never forces a silent passage to be amplified. A common
  // attenuation protects the monitor across every switch, including the bed.
  const target=Math.min(s.base.loud,r.traits.loud);
  const ratios={},voiceVol=s.t.volume>0?s.t.volume:1;
  let peak=.001;
  for(const [k,[,m]] of Object.entries(entries)){
    ratios[k]=match?vfAmp(Math.min(30,target-m.loud)):1;
    peak=Math.max(peak,m.peak*ratios[k]*voiceVol);
  }
  const bed=$('vfWithBed').checked;
  if(bed&&s.bedA){
    if(s.bedPeakA===undefined)s.bedPeakA=vfMeter(s.bedA).peak;
    if(r.bedPeak===undefined)r.bedPeak=r.bedB===s.bedA?s.bedPeakA:vfMeter(r.bedB).peak;
    peak+=Math.max(s.bedPeakA,r.bedPeak);
  }
  const safe=Math.min(1,.925/(peak*(s.t.pan?Math.SQRT2:1))),key=s.listen;
  return {voice:entries[key][0],gain:safe*voiceVol*ratios[key],bed:bed&&key!=='ref'?(key==='a'?s.bedA:r.bedB):null,
    backing:safe,delta:match?0:r.traits.loud-s.base.loud};
}
function vfReleaseNodes(set,at,fade=.016){
  if(!set)return;
  for(const {src,gain} of set){
    try{
      gain.gain.cancelScheduledValues(at);gain.gain.setValueAtTime(gain.gain.value,at);
      gain.gain.linearRampToValueAtTime(0,at+fade);src.stop(at+fade+.002);
    }catch{}
  }
}
function vfStop(s){
  if(!s)return;
  s.playTicket=(s.playTicket||0)+1;s.playing=false;s.waiting=false;
  vfReleaseNodes(s.nodes,ac.currentTime);s.nodes=null;cancelAnimationFrame(s.raf);
  if(vfSession===s&&$('vfPlay')){
    $('vfPlay').innerHTML=icon('play')+'循环试听';$('vfPlay').disabled=!!s.busy||!s.result;
    $('vfPlay').setAttribute('aria-pressed','false');$('vfScrub').style.transform='scaleX(0)';
  }
}
function vfUpdateListen(s){
  if(!s.result)return;
  vfControls(s);
  const m=vfMixLevels(s);
  $('vfMatchInfo').textContent=$('vfEqual').checked?'等响度试听 · 按人声估算':'B 比 A '+vfSigned(m.delta)+' dB';
  if(!s.playing)return;
  const at=ac.currentTime+.024;
  if(!s.nodes)s.origin=at;
  const start=Math.max(0,(at-s.origin)%s.audio.duration),nodes=[];
  for(const [buf,vol] of [[m.voice,m.gain],[m.bed,m.backing]]){
    if(!buf)continue;
    const src=ac.createBufferSource(),gain=ac.createGain();
    src.buffer=buf;src.loop=true;src.connect(gain);
    const pan=buf===m.voice&&s.listen!=='ref'&&s.t.pan?ac.createStereoPanner():null;
    if(pan){pan.pan.value=clamp(s.t.pan/100,-1,1);gain.connect(pan);pan.connect(bus)}else gain.connect(bus);
    gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(vol,at+.016);
    src.onended=()=>{src.disconnect();gain.disconnect();pan?.disconnect()};
    src.start(at,start%buf.duration);nodes.push({src,gain});
  }
  vfReleaseNodes(s.nodes,at);s.nodes=nodes;
}
async function vfPlay(s){
  if(s.playing||s.waiting){vfStop(s);return}
  if(!s.result||s.busy)return;
  const id=++s.playTicket;s.waiting=true;
  try{
    await ensureMonitorOutput();
    if(!vfValid(s)||id!==s.playTicket)return;
    if(s.busy||!s.result){s.waiting=false;return}
    s.waiting=false;s.playing=true;
    vfUpdateListen(s);
    $('vfPlay').innerHTML=icon('stop')+'停止试听';$('vfPlay').setAttribute('aria-pressed','true');
    if(state.muted||!state.level)vfStatus(s,'总监听已静音，请恢复总音量后再试听。','warn');
    const paint=()=>{
      if(!s.playing||!vfValid(s))return;
      const p=Math.max(0,(ac.currentTime-s.origin)%s.audio.duration)/s.audio.duration;
      $('vfScrub').style.transform='scaleX('+p+')';s.raf=requestAnimationFrame(paint);
    };paint();
  }catch(e){if(vfValid(s)){vfStop(s);vfStatus(s,e.message||'无法打开监听设备，请在录音台里检查输出。','error')}}
}
function detachVoiceFit(){
  const s=vfSession;if(!s)return;
  ++s.ticket;clearTimeout(s.timer);vfStop(s);s.file=null;vfSession=null;
}
const vfSigned=n=>(n>.049?'+':n<-.049?'−':'')+Math.abs(n).toFixed(1);
function vfFacts(s){
  const p=s.dry;
  const blocks=[['厚度',p.low> -4.8?'低中频偏多':p.low< -10?'偏薄':'适中',p.low,'200 – 400 Hz'],
    ['咬字',p.presence< -15?'靠后':p.presence> -8?'突出':'清楚',p.presence,'2 – 4 kHz'],
    ['齿音',p.ess> -7?'较明显':p.ess< -17?'偏少':'适中',p.ess,'高频强音'],
    ['强弱差',p.range>16?'起伏较大':p.range<6?'较平稳':'自然',p.range,'有声帧跨度']];
  $('vfFacts').innerHTML=blocks.map(([title,desc,v,tip])=>'<div title="'+tip+'"><span>'+title+'</span><strong>'+desc+'</strong><small>'+vfSigned(v)+' dB</small></div>').join('');
}
function vfDraw(s){
  const x=i=>42+i*(538/23),y=d=>16+(-clamp(d,-45,0))*148/45;
  let grid='',lines='',dots='';
  for(const db of [0,-10,-20,-30,-40]){
    const pos=y(db);grid+='<path d="M42 '+pos+' H580"/><text x="33" text-anchor="end" y="'+(pos+4)+'">'+db+'</text>';
  }
  for(const [i,hz] of [[1,'100'],[6,'315'],[11,'1k'],[16,'3.15k'],[21,'10k']]){
    grid+='<path d="M'+x(i)+' 14V164"/><text x="'+x(i)+'" y="183" text-anchor="middle">'+hz+'</text>';
  }
  function plot(a,cls){
    const xx=a.curve.map((v,i)=>[x(i),y(v)]);
    let path='M'+xx[0].join(' ');
    for(let j=1;j<xx.length;j++){
      const [a,b]=xx[j-1],[c,d]=xx[j];
      path+=' C'+(a+8)+' '+b+' '+(c-8)+' '+d+' '+c+' '+d;
    }
    if(cls==='after')lines+='<path d="'+path+' V164H42Z" fill="url(#vfFill)" stroke="none"/>';
    lines+='<path class="'+cls+'" d="'+path+'"/>';
  }
  if(s.ref)plot(s.ref.traits,'ref');
  plot(s.base,'before');plot(s.result.traits,'after');
  for(let i=0;i<VF_CENTERS.length;i++){
    const desc=VF_CENTERS[i]+' Hz　A '+s.base.curve[i].toFixed(1)+' dB　B '+s.result.traits.curve[i].toFixed(1)+' dB'+(s.ref?'　参考 '+s.ref.traits.curve[i].toFixed(1)+' dB':'');
    dots+='<g class="vfProbe"><title>'+desc+'</title><rect x="'+(x(i)-10)+'" width="22" y="12" height="152" fill="transparent"/><circle cx="'+x(i)+'" cy="'+y(s.result.traits.curve[i])+'" r="3.5"/></g>';
  }
  $('vfGraph').innerHTML='<svg width="100%" viewBox="0 0 600 194" role="img" aria-label="人声音色对比，横轴为频率，纵轴为各频段相对能量分贝"><defs><linearGradient id="vfFill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--lime)" stop-opacity=".15"/><stop offset="1" stop-color="var(--lime)" stop-opacity="0"/></linearGradient></defs><g class="vfGrid">'+grid+'</g><g class="vfLines">'+lines+'</g>'+dots+'</svg>';
}
function vfMoves(s){
  const {fit:f,check}=s.result,mid=s.window.start+s.window.duration*.5,t=s.t;
  const d=vfFrontAt(f,mid,t),rack=rackForTrack(t),p=selectedVoice(t,mid)||vfUnstyled({...t,voiceFit:f}),m=[];
  const add=(label,v,note)=>m.push('<span title="'+esc(note)+'">'+esc(label)+' <b>'+esc(v)+'</b></span>');
  const db=(key,v,note)=>{if(Math.abs(v)>=.05)add(key,vfSigned(v)+' dB',note)};
  if(!s.bypass&&d){
    if(rack){
      const actual=vfRackAt(rack,{...t,voiceFit:f},mid);
      for(const [i,dev] of actual.devices.entries()){
        if(!dev.enabled)continue;
        const attrs=rackTypes[dev.type].params.filter(k=>Math.abs(dev.params[k.key]-rack.devices[i].params[k.key])>.02);
        const detail=attrs.map(k=>k.label+' '+rackFormatted(k,vfRound(dev.params[k.key])));
        if(detail.length)add(rackTypes[dev.type].name,detail[0],detail.join(' · '));
      }
    }else{
      const chain=fxChainFor(t),body=p?.eq[0][1]||0;
      if(chain.includes('eq')){
        db('厚度',p?vfBodyGain(body,d.body)-body:d.body,'低中频在压缩之前调整，避免先加厚再削减');
        db('咬字',d.focus,'由干声、参考和伴奏中频共同决定');
        db('空气',d.air,'按干声高频与参考调整');
      }
      if(p&&chain.includes('compressor')){
        const c=vfCompSettings(p.comp,d);
        add('压缩比',c.ratio.toFixed(2)+'∶1','基础阈值变化 '+vfSigned(d.threshold)+' dB，速度随动态变化');
      }
      if(p&&chain.includes('deesser'))db('去齿深度',clamp(p.ess.maxDb+d.ess,0,12)-p.ess.maxDb,'正值表示加深对齿音的抑制');
      if(p&&chain.includes('saturation'))db('饱和驱动',d.drive,'根据原始强弱和低中频调整驱动');
      if(p&&state.fx.space> -36&&chain.includes('reverb'))db('混响',d.space,'参考空间、段落和伴奏密度');
      if(p&&state.fx.echo> -36&&chain.includes('delay'))db('延迟',d.echo,'调整发送量，保留原节奏');
      if(p&&(chain.includes('doubler')||chain.includes('delay'))&&Math.abs(d.width)>.5)add('声场',Math.round(100+d.width)+'%','相对原预设的宽度');
    }
  }
  const e=$('vfMoves');
  e.innerHTML=m.join('')||'<span>保留基础效果链</span>';
  const tail=$('vfReview');tail.replaceChildren();
  if(!check)return;
  const max=Math.max(...f.eq.map(v=>Math.abs(v)))*f.amount/100;
  const hasBed=!!s.result.bedB;
  const peak=20*Math.log10(Math.max(check.final,.000001));
  const heading=document.createElement('strong');heading.textContent='末端复检';
  const text=document.createElement('span');text.textContent='微调 EQ ≤ '+max.toFixed(1)+' dB · '+(hasBed?'叠加':'人声')+'峰值 '+peak.toFixed(1)+' dBFS';
  tail.append(heading,text);
  tail.title='复检当前人声和选段内开启的伴奏，未经过总线。输出补偿 '+vfSigned(f.trim)+' dB'+(hasBed?'，避让上限 '+Math.min(3,f.duck*f.amount/100).toFixed(1)+' dB':'');
  if(peak>=0){tail.dataset.warn='1';text.textContent+=' · 建议降低轨道电平'}else delete tail.dataset.warn;
}
function vfSaveProfile(s){
  if(!s.dry||s.dry.active<1||s.dry.steady)return;
  const name=$('vfSavedName').value.trim();
  if(!name){vfStatus(s,'请给这份声线特征起个名字。','warn');return}
  const list=vfOptions();
  if(list.length>=12){vfStatus(s,'本机已保存 12 份声线。请先选择并删除一份旧声线。','warn');return}
  if(list.some(p=>p.name===name)){vfStatus(s,'这个名称已用过，请换一个便于区分的名字。','warn');return}
  list.unshift({id:String(Date.now()),name:name.slice(0,32),data:vfProfileData(s.dry)});
  if(!storeStudioPreference('voiceprints.v1',list)){vfStatus(s,'本机存储不可用，声线未保存。','error');return}
  vfReferenceList(s);$('vfProfileBox').hidden=true;vfStatus(s,'声线「'+name+'」已保存。可在其他歌曲的参考列表中选择，只保存数值特征。');
}
function vfReturn(s){
  const origin=s.originPanel,t=s.t;
  detachVoiceFit();
  if(origin==='mix')mixPanel();
  else if(origin==='track'&&state.tracks.includes(t)&&room.active)editRoomTrack(t);
  else closePanel();
}
function vfCommit(s,action){
  if(!vfValid(s)||!s.t||!state.tracks.includes(s.t))return;
  if(action==='part'&&!vfScopeBounds(s))return;
  if(action==='apply'&&(s.busy||!s.result||!s.result.fit.amount||s.bypass))return;
  const t=s.t;
  let fit=action==='apply'?vfSafeFit(s.result.fit):action==='remove'?null:vfSafeFit(t.voiceFit);
  const source=s.source;
  if(!source||source.session!==projects.session||source.rev!==projects.session.rev||t.voiceFit!==source.fit||
     t.offset!==source.offset||t.regions!==source.regions||t.buffer!==source.buffer){
    vfStatus(s,'音轨已变化，请重测后再应用。','error');return;
  }
  const scoped=action==='apply'&&s.result.scope==='part';
  if(action==='apply'&&s.result.scope!==$('vfScope').value){vfStatus(s,'应用范围已变化，请重测。','error');return}
  try{
    if(scoped||action==='part')fit=vfInsertRange(t.voiceFit,scoped?fit:null,scoped?s.result.bounds:vfScopeBounds(s));
    else if(action==='apply'&&s.result.scope==='all'&&t.voiceFit?.ranges?.length)fit=vfSafeFit({...fit,ranges:t.voiceFit.ranges});
  }catch(e){vfStatus(s,e.message,'error');return}
  if(action==='toggle'&&fit)fit.on=!fit.on;
  const title=action==='part'?'移除此段适配':scoped?'应用分段适配':action==='apply'?'应用智能混音':action==='remove'?'移除智能混音':fit.on?'恢复智能混音':'暂停智能混音';
  vfStop(s);historyAction(title,()=>{
    t.voiceFit=fit;room.trackDirty=true;
    if(state.takes.some(take=>take.track===t))state.unsavedTakes=true;
  });
  refreshVoice();if(room.active)refreshRoom();
  vfReturn(s);toast(title+' · '+t.name+'，可撤回');
}
function vfMarkup(){
  const trial=room.active?'录 15 秒试唱':'去录音台试唱';
  return '<section id="voiceFitStudio" aria-label="智能混音">'+
    '<div class="vfTop"><div class="vfIntro"><span class="vfMark">'+icon('fxBox')+'</span><div><strong>个性化混音</strong><p>先听干声、参考和伴奏，按歌手与段落调整效果链，再复检混合结果。</p></div></div>'+
    '<div class="vfRow"><button class="chip" id="vfProfile60">我的声音</button><button class="chip" id="vfDiagnostic49">听感诊断</button><button class="chip" id="vfTrial" title="使用当前输入单独录制，最多 15 秒。结束后自动分析并保留干声。">'+icon('mic')+trial+'</button><button class="chip" id="vfClose">'+icon('back')+'返回</button></div></div>'+
    '<div id="vfChoice"><div class="vfPick">'+
    '<label>我的人声<select id="vfTrack" aria-label="要适配的人声轨"></select></label>'+
    '<label>分析选段<select id="vfRange"><option value="auto">自动选择 · 最多 15 秒</option><option value="cursor">从播放头开始</option>'+(vfSelection()?'<option value="range">时间线选区 · 最多 15 秒</option>':'')+'</select></label>'+
    '<label>对标参考<select id="vfReference" title="请选择独立人声，完整歌曲里的鼓和乐器会干扰判断"></select></label>'+
    '<div class="vfRow"><button class="chip" id="vfFile" title="仅在本次对标中读取独立人声，不加入项目">'+icon('upload')+'导入参考</button><input type="file" id="vfFileInput" accept="audio/*,.wav,.flac,.m4a,.mp3" hidden>'+
    '<button class="chip" id="vfAnalyze" title="重新测量这段录音和现有混音">'+icon('focus')+'重测</button></div></div>'+
    '<div class="vfRow vfSub"><label class="vfCheck" hidden><input type="checkbox" id="vfUse60"><span id="vfName60"></span></label><span id="vfWhere"></span><span id="vfRegion"></span><span id="vfDiff" title="对比低中频、中频、咬字和高频的平均能量差，仅供音色参考"></span><button class="link" id="vfForget" hidden>删除这份本机声线</button><span class="vfPush"></span>'+(vfUpgradeSummary().ready.length?'<button type="button" class="link" id="vfUpgradeAll" title="按已应用的设置更新当前项目，保留已使用新版的轨道">一键更新混音</button>':'')+'<button class="link" id="vfToggle" hidden></button><button class="link" id="vfRemovePart" hidden>移除此段适配</button><button class="link" id="vfRemove" hidden>移除适配</button></div></div>'+
    '<div id="vfEmpty" hidden><span class="vfEmblem">'+icon('mic')+'</span><h3>先录一段自己的声音</h3><p>用平时唱歌的音量，唱一段有咬字、拖音和停顿的主歌或副歌。</p><p>试唱会另存为一条录音，最多 15 秒，随时可以停止。</p><button class="primary" id="vfEmptyGo">'+icon('record')+trial+'</button></div>'+
    '<div id="vfBypass" hidden></div>'+
    '<div id="vfResults"><div class="vfMain">'+
    '<section class="vfBox vfPlot"><div class="vfRow vfHeading"><strong>人声音色</strong><span class="vfPush"></span><span class="vfLegend before">原混音</span><span class="vfLegend after">适配后</span><span class="vfLegend ref" id="vfRefLegend" hidden>参考</span></div>'+
    '<div id="vfGraph"></div><div class="vfRow vfFactHead"><strong>干声分析</strong><small title="相对能量按各频段占总能量的比例估算，强弱差比较有声帧。">相对能量 · dB</small><span class="vfPush"></span><button id="vfSave" class="link" disabled>'+icon('save')+'保存声线</button></div><div id="vfFacts"></div>'+
    '<div id="vfProfileBox" hidden><div class="vfRow"><input id="vfSavedName" type="text" aria-label="声线名字" maxlength="32" placeholder="例如 日常主唱 · USB 麦"><button class="chip" id="vfConfirmSave">保存</button><button id="vfCancelSave" class="link">取消</button></div><small>仅在本机保存测量数值，换歌后也能选为参考。</small></div></section>'+
    '<section class="vfBox vfParams"><div class="vfRow vfHeading"><strong>适配方向</strong><span class="vfPush"></span><select id="vfScope" aria-label="应用范围"><option value="all">整条人声</option><option value="part">仅此选段</option><option value="replace" disabled hidden>替换全部分段</option></select></div>'+
    '<div class="vfSegment" aria-label="适配方向"><button data-vf-mode="natural" title="保留本声，仅修正突出的部分">自然</button><button data-vf-mode="match" title="向独立参考人声靠近">贴近参考</button><button data-vf-mode="clear" title="提高咬字和空气感">通透</button></div>'+
    '<label class="vfSlide"><span>适配强度 <output id="vfAmountLabel"></output></span><input type="range" id="vfAmount" min="0" max="125" step="1" value="85"></label>'+
    '<label class="vfCheck"><input type="checkbox" id="vfMud" checked>动态去闷<small>跟随低中频</small></label>'+
    '<label class="vfSlide"><span>伴奏避让 <output id="vfDuckLabel"></output></span><input type="range" id="vfDuck" min="0" max="3" step=".1" value="1.5"></label><small id="vfBedNote"></small>'+
    '<div class="vfBreak"></div><div class="vfRow vfHeading"><strong>个性化效果链</strong><span class="vfPush"></span><small>悬停查看依据</small></div><div id="vfMoves"></div><div id="vfReview" aria-live="polite"></div></section></div></div>'+
    '<div role="status" aria-live="polite" id="vfMessage"></div>'+
    '<div id="vfFooter"><div class="vfListen"><button class="secondary" id="vfPlay" disabled>'+icon('play')+'循环试听</button>'+
    '<div class="vfSegment" aria-label="人声对比"><button data-vf-listen="a"><b>A</b> 原混音</button><button data-vf-listen="b"><b>B</b> 适配后</button><button id="vfReferenceListen" data-vf-listen="ref">参考</button></div>'+
    '<div class="vfListenChecks"><div class="vfRow"><label class="vfCheck"><input id="vfEqual" type="checkbox" checked>等响度</label><label class="vfCheck"><input id="vfWithBed" type="checkbox">带伴奏</label></div><small id="vfMatchInfo"></small></div>'+
    '<button class="primary" id="vfApply" disabled>应用到本轨</button></div><div class="vfProgress"><i id="vfScrub"></i></div></div>'+
    '</section>';
}
function openVoiceFit(t=null,originPanel='room'){
  if(state.recording||state.busy)return;
  pause();stopVoiceAudition();
  const takes=state.tracks.filter(vfIsTake);
  t=takes.includes(t)?t:takes.find(x=>x.id===room.selectedClip?.track)||room.last.find(x=>takes.includes(x))||takes.find(x=>!x.mute)||takes[0];
  modal('智能混音',vfMarkup(),true);
  const s=vfSession={originPanel,ticket:0,playTicket:0,cursor:state.time,beds:[],preferBed:false};
  $('vfTrack').innerHTML=takes.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join('');
  $('vfTrack').onchange=()=>vfSetTrack(s,takes.find(x=>x.id===+$('vfTrack').value));
  $('vfRange').onchange=()=>{
    const mode=$('vfRange').value;
    if(mode.startsWith('saved-')||s.lastRange?.startsWith('saved-'))vfLoadSettings(s);
    $('vfScope').value=mode==='auto'?'all':'part';
    s.window=null;vfScopeLabel(s);vfAnalyze(s);
  };
  $('vfScope').onchange=()=>{
    vfScopeLabel(s);
    if(s.t?.voiceFit?.ranges?.length){s.window=null;vfAnalyze(s)}
    else vfChange(s);
  };
  $('vfAnalyze').onclick=()=>vfAnalyze(s);
  $('vfReference').onchange=()=>{
    s.fileSerial=(s.fileSerial||0)+1;s.lostReference=false;$('vfForget').dataset.confirm='';$('vfForget').textContent='删除这份本机声线';
    s.mode=vfTarget(s)?'match':'natural';vfAnalyze(s);
  };
  $('vfFile').onclick=()=>$('vfFileInput').click();
  $('vfFileInput').onchange=async e=>{
    const file=e.target.files?.[0];e.target.value='';if(!file)return;
    const serial=s.fileSerial=(s.fileSerial||0)+1;
    vfStop(s);vfStatus(s,'正在本机读取参考人声…','busy');
    try{
      if(file.size>180*1024*1024)throw Error('参考文件过大，请选 180 MB 以内的独立人声片段。');
      const b=await decode(file);
      if(!vfValid(s)||serial!==s.fileSerial)return;
      s.lostReference=false;s.file={name:base(file).slice(0,64),offset:0,role:'主唱',buffer:b,_vfFile:true};
      vfReferenceList(s,'file');s.mode='match';vfAnalyze(s);
    }catch(e){if(vfValid(s))vfStatus(s,e.message,'error')}
  };
  $('vfProfile60').onclick=()=>openVoice60(s.t);
  $('vfUse60').onchange=()=>vfChange(s);
  $('vfDiagnostic49').onclick=()=>openVocal49(s.t);
  $('vfTrial').onclick=$('vfEmptyGo').onclick=()=>{
    const ready=room.active;
    detachVoiceFit();closePanel();
    if(!ready){recordPanel(state.time);toast('选好输入后，点「智能混音」里的「录 15 秒试唱」。');return}
    beginTake([],true);
  };
  if($('vfUpgradeAll'))$('vfUpgradeAll').onclick=()=>{
    vfStop(s);mixPanel();vfUpgradeProject();
  };
  $('vfClose').onclick=()=>vfReturn(s);
  $('vfAmount').oninput=$('vfDuck').oninput=$('vfMud').onchange=()=>vfChange(s);
  for(const el of all('[data-vf-mode]'))el.onclick=()=>{s.mode=el.dataset.vfMode;vfChange(s)};
  for(const el of all('[data-vf-listen]'))el.onclick=()=>{
    if(el.dataset.vfListen==='ref'&&!s.ref?.data)return;
    s.listen=el.dataset.vfListen;vfControls(s);vfUpdateListen(s);
  };
  $('vfEqual').onchange=()=>vfUpdateListen(s);
  $('vfWithBed').onchange=()=>{s.preferBed=$('vfWithBed').checked;vfUpdateListen(s)};
  $('vfPlay').onclick=()=>vfPlay(s);
  $('vfSave').onclick=()=>{$('vfProfileBox').hidden=false;$('vfSavedName').select()};
  $('vfCancelSave').onclick=()=>{$('vfProfileBox').hidden=true};
  $('vfConfirmSave').onclick=()=>vfSaveProfile(s);
  $('vfSavedName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();vfSaveProfile(s)}};
  $('vfForget').onclick=()=>{
    const r=vfTarget(s);if(!r?.profile)return;
    if($('vfForget').dataset.confirm!==r.id){
      $('vfForget').dataset.confirm=r.id;$('vfForget').textContent='再次点击确认删除';return;
    }
    if(!storeStudioPreference('voiceprints.v1',vfOptions().filter(p=>'profile'+p.id!==r.id))){
      vfStatus(s,'删除失败，请检查本机存储。','error');return;
    }
    vfReferenceList(s,'');s.mode='natural';vfAnalyze(s);
  };
  $('vfApply').onclick=()=>vfCommit(s,'apply');
  $('vfRemove').onclick=()=>vfCommit(s,'remove');
  $('vfRemovePart').onclick=()=>vfCommit(s,'part');
  $('vfToggle').onclick=()=>vfCommit(s,'toggle');
  $('voiceFitStudio').onkeydown=e=>{
    if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.target.matches('input,select,textarea'))return;
    if(!e.repeat&&['a','b'].includes(e.key.toLowerCase())){e.preventDefault();$('voiceFitStudio').querySelector('[data-vf-listen="'+e.key.toLowerCase()+'"]').click()}
  };
  vfSetTrack(s,t);
}
