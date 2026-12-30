// One dispatcher for the main workstation, floating palette and shortcuts.
let studio50=null,palette50=null;
const stations50={
  home:['工作站','grid'],edit:['片段与分组','scissors'],assistant:['制作助手','fxBox'],engine:['音频引擎','meters'],layout:['工作区设置','settings']
};
const actions50={
  compose:['编曲工作台','music','MIDI、鼓机、采样器与虚拟乐器'],
  library:['曲库','albums','单曲与专辑'],projects:['我的项目','folder','版本与自动备份'],record:['录音台','mic','多轨录制与剪辑'],
  loop:['循环录制','repeat','逐遍录音与选句'],align:['逐句对齐','magnet','只调整勾选的乐句'],calibrate:['录音同步','clock','测量设备延迟并微调录音落点'],
  voice:['人声诊断','meters','动态处理与等响对比'],pitch:['逐音修音','music','音高曲线与和弦跟随'],profile:['我的声音','heart','声线、设备与个人偏好'],
  lab:['说唱实验室','fxBox','组合特效与 XY 运动'],rack:['效果器工作台','layers','调整本轨效果链'],harmony:['和声编排','copy','生成和声与叠唱草稿'],
  mix:['调音台','mixer','声部平衡与声像'],float:['独立调音台','expand',nativeDesktop?'拖到第二块屏幕':'打开网页调音台'],master:['总线与母带','tuning','分组处理与响度'],
  vst:['VST3 插件','fxBox',nativeDesktop?'实时插入与离线渲染':'需使用桌面版'],midi:['MIDI 键盘','music','控制映射与学习'],export:['导出作品','download','混音、分轨与视频'],
  devices:['音频设备','headphones','选择输入和输出'],mcp:['AI 接口','focus','本机授权与分析'],dock:['快捷面板','grid','浮动、吸附与缩放'],
  scenes:['混音场景','layers','切换与对比版本'],classic:['制作工具','list','全部工具'],drift:['检查时间偏移','clock','识别长段累计漂移']
};
function studioTrack50(id){
  const find=x=>state.tracks.find(t=>t.id===x);
  return find(id)||find(room.selectedClip?.track)||state.tracks.find(t=>vfIsTake(t)&&!t.mute)||state.tracks.find(vfIsTake)||state.tracks[0];
}
function trackSelect50(t,id){
  return '<select id="'+id+'" aria-label="当前音轨">'+state.tracks.map((x,i)=>'<option value="'+x.id+'" '+(t===x?'selected':'')+'>'+esc(pad(i+1)+'　'+(x.folder50?x.folder50+' / ':'')+x.name+(x.guide?' · 参考':'')+(x.locked?' · 已锁定':''))+'</option>').join('')+'</select>';
}
function action50(key,t){
  if(state.busy||state.recording||room.pendingMic||room.editDrag||projects.loading)return toast('请先结束当前录制或处理。');
  if((key==='align'||key==='drift')&&t&&!state.tracks.includes(t))return toast('所选音轨已变化，请重新选择。');
  if(!state.tracks.includes(t))t=studioTrack50();
  if((key==='align'||key==='drift')&&!alignmentTarget39(t))return;
  if(Object.hasOwn(stations50,key))return openStudio50(key,t?.id);
  const roomAction=fn=>{closePanel();if(!room.active)recordPanel(state.time);if(room.active)fn?.()};
  const open={
    compose:()=>scoreEditor68(t),
    library:()=>libraryAlbumPanel(),projects:projectsPanel,record:()=>roomAction(),loop:loopPanel46,
    align:()=>roomAction(()=>alignPanel39(false,t)),drift:()=>roomAction(()=>alignPanel39(true,t)),calibrate:()=>roomAction(openLatencyPanel),
    devices:()=>{closePanel();if(nativeDesktop)return openAudioPanel();roomAction(()=>$('micDevice').focus())},
    voice:()=>openVocal49(t),pitch:()=>openTune44(t),profile:()=>openVoice60(t),rack:()=>rackPanel(t),lab:()=>openLab45(t),
    harmony:()=>producer42Tool('harmony',t),mix:()=>{mixPanel();document.querySelector('[data-mix-view="console"]')?.click()},
    float:openFloat46,master:openMix40,export:exportPanel,scenes:mixScenePanel,classic:()=>openProducer42('start',t?.id),
    midi:()=>openProducer42('midi',t?.id),vst:()=>openProducer42('vst',t?.id),mcp:()=>analysisPanel(()=>openStudio50('assistant',t?.id)),
    dock:()=>{closePanel();showPalette50(t?.id)}
  };
  if(!Object.hasOwn(open,key))return;
  if(!t&&!['projects','library','devices','dock','profile'].includes(key))return toast('请先打开工程或导入音轨。');
  if(t&&['pitch','lab','voice','harmony'].includes(key)&&!vfIsTake(t)&&state.tracks.some(vfIsTake))return toast('请先在音轨菜单中选中要处理的正式人声。');
  if(key==='export'&&live47)return showLiveExport47();
  const res=open[key]();res?.catch?.(e=>toast(e.message));
}
function actionTiles50(keys,compact=false){
  return keys.split(' ').map(key=>{
    const [title,glyph,hint]=actions50[key]||stations50[key];
    return '<button type="button" data-do50="'+key+'" title="'+esc(hint||title)+'">'+icon(glyph)+'<span><b>'+title+'</b>'+(compact?'':'<small>'+esc(hint||'')+'</small>')+'</span></button>';
  }).join('');
}
function home50(t){
  const count=state.tracks.filter(vfIsTake).length;
  const groups=[
    ['工程与录制','library projects record loop align calibrate'],['人声制作','voice pitch profile lab rack harmony'],
    ['混音与交付','mix float master vst midi export'],['编曲与工具','compose mcp scenes classic']
  ];
  return '<div class="s50Song"><div><small>当前工程　/　'+state.tracks.length+' 轨　·　'+count+' 条正式人声</small><h3>'+esc(projects.session.meta?.name||state.title)+'</h3><small>'+esc(state.key||'待识别')+(state.scale==='minor'?' 小调':'')+'　·　'+esc(state.bpm)+' BPM　·　'+mmss(state.duration)+'</small></div><button class="primary" data-do50="'+(count?'assistant':'record')+'">'+(count?'制作助手':'开始录制')+icon('forward')+'</button></div>'+
    groups.map(([name,items])=>'<section><h4>'+name+'</h4><div class="s50Tiles">'+actionTiles50(items)+'</div></section>').join('');
}
function closeStudio50(){
  if(!studio50)return;
  clearInterval(studio50.timer);studio50.abort.abort();studio50=null;
}
function openStudio50(page='home',id=null){
  if(state.busy||state.recording||room.pendingMic||projects.loading||room.editDrag||!Object.hasOwn(stations50,page))return;
  const t=studioTrack50(id);
  if(!t&&['edit','assistant'].includes(page))return toast('请先录制或导入音轨。');
  const pageHtml=page==='edit'?editMarkup46(t):page==='assistant'?assistMarkup48(t):page==='engine'?engineMarkup50():page==='layout'?settings50():home50(t);
  const nav=Object.entries(stations50).map(([key,[name,glyph]])=>'<button data-do50="'+key+'" aria-pressed="'+(key===page)+'">'+icon(glyph)+name+'</button>').join('');
  modal('合拍工作站','<div id="studio50"><div class="s50Bar"><div class="s50Version">STUDIO　/　7.0.0</div>'+trackSelect50(t,'s50Track')+
    '<button class="chip" data-do50="dock">'+icon('expand')+'快捷面板</button></div><div class="s50Body"><div class="s50Nav">'+nav+'</div>'+
    '<div id="s50View">'+pageHtml+'</div></div><div class="s50Foot"><output id="s50Message" role="status"></output><button class="primary" id="s50Done">完成</button></div></div>',true);
  const s=studio50={page,id:t?.id,abort:new AbortController(),owner:projects.session};
  const status=msg=>{if(studio50===s)$('s50Message').textContent=msg};
  $('panelHistory').hidden=false;historyUpdateUI();
  $('s50Track').onchange=e=>openStudio50(page,+e.target.value);
  $('s50Done').onclick=closePanel;
  for(const b of all('[data-do50]',$('studio50')))b.onclick=()=>action50(b.dataset.do50,t);
  if(page==='edit')bindEdit46(t,status);
  if(page==='assistant')bindAssist48(t,status);
  if(page==='engine')bindEngine50(t,s,status);
  if(page==='layout')bindSettings50(s,status);
  if(page==='home')status(t?.guide?'已选参考轨。录制或导入自己的人声后可进行诊断与修音。':live47?'实时 VST3 仅供回放。请渲染到新轨后再导出。':'更换顶部音轨后即可为该轨选择工具。');
}
// The local delta also supports older shared HTML shells.
const brand70=$('studioHome50'),version70='7.0.0'.split('.').slice(0,2).join('.');
brand70.setAttribute('aria-label','合拍 '+version70+' 工作站');
if(brand70.querySelector('small'))brand70.querySelector('small').textContent='工作站 '+version70;
brand70.onclick=()=>openStudio50();
function engineMarkup50(){
  const stats=[['cpu','CPU'],['ram',nativeDesktop?'工作集':'JS 内存'],['lag',nativeDesktop?'输出队列':'输出估计'],['loss','监听欠载 / 输入丢帧'],['data','磁盘缓存'],['miss','插件回退']];
  return '<div class="s50Metrics">'+stats.map(([id,name])=>'<div><small>'+name+'</small><b id="s50_'+id+'">—</b></div>').join('')+'</div>'+
    '<section class="s50Box"><div class="s50Line"><h4>设备与延迟</h4><button class="chip" data-do50="devices">声音设置</button><button class="chip" data-do50="calibrate">校准</button></div>'+
    '<p id="s50Stream" hidden></p><p id="s50Route"></p><p id="s50Timing"></p>'+
    (nativeDesktop?'<div class="s50Line"><select id="s50Backend" aria-label="选择声卡驱动"><option value="">WASAPI · 恢复系统默认输入和输出</option></select><button class="secondary" id="s50Pair">应用驱动</button></div><small>ASIO 使用同一驱动的输入和输出。列出本机已注册的驱动，启用时再检查 48 kHz 与硬件状态。</small>':'<small>网页版使用浏览器音频设备。ASIO 和实时 VST3 需要 Windows 桌面版。</small>')+
    '<div class="s50Line"><button class="chip" id="s50Scan">分析本轨漂移</button><button class="chip" data-do50="drift">检查漂移</button></div><p id="s50Drift"></p></section>'+
    '<section class="s50Box"><div class="s50Line"><h4>后台预渲染</h4><button class="chip" id="s50Clear">释放缓存</button></div>'+
    '<p>在正常速度下分段读取处理过的音轨。原始录音保留在工程中，编辑后对应缓存自动失效。开始录音或播放会暂停新任务。</p>'+
    '<div class="s50Line"><button class="secondary" id="s50Prepare">准备本轨</button><button class="secondary" id="s50All">准备全部</button><button class="chip" id="s50Cancel">停止准备</button></div>'+
    '<label class="s50Line"><input type="checkbox" id="s50Auto"> 空闲时自动准备人声轨</label><p id="s50Warm"></p>'+
    '<div id="s50Pages" hidden><div class="s50Line"><b>分段预读</b><span id="s50PageBytes"></span></div>'+
    '<progress id="s50PageMeter" max="48" value="0" aria-label="预读音频占用"></progress><small id="s50ReadStatus"></small></div></section>'+
    '<section class="s50Box"><div class="s50Line"><h4>实时插件</h4><button class="chip" data-do50="vst">VST3 插件</button><button class="chip" id="s50Eject">卸载</button></div><p id="s50Vst"></p></section>';
}
function s50Meter(n){return Number.isFinite(n)?(n/1048576).toFixed(1)+' MB':'—'}
function driftLog50(){
  const raw=studioPreference('drift.v1',[]);
  return Array.isArray(raw)?raw.filter(x=>typeof x?.key==='string'&&Number.isFinite(x.ms)&&Number.isFinite(x.at)).slice(0,20):[];
}
function scanDrift50(t){
  const ref=state.tracks.find(x=>x!==t&&x.guide&&/主唱|原唱|领唱|参考人声|lead/i.test(x.role+' '+x.name)&&trackFrames(x));
  if(!vfIsTake(t))throw Error('请先选择一条录制的人声。');
  const d=driftScan39(t,ref,t.offset,t.offset+trackDuration(t)),take=state.takes.find(x=>x.track===t);
  // A take can have been recorded on a previous device. Never file an
  // imported vocal, or an estimate from an unknown route, under today's mic.
  if(d.ok&&take?.calibration?.key){
    const key=take.calibration.key,ms=Math.round(d.change*1000);
    storeStudioPreference('drift.v1',[{key,ms,at:Date.now()},...driftLog50().filter(x=>x.key!==key)].slice(0,20));
  }
  return driftLabel39(d)+'。估计值只供参考，不会改变录音。';
}
function bindEngine50(t,s,status){
  const route=latencyRoute(),d=driftLog50().find(x=>x.key===route.key);
  $('s50Drift').textContent=d?'这组设备上次的起音趋势为 '+d.ms+' ms，正值表示逐渐抢先。':'打开录音后可与原唱比较起音，检查累计偏移。';
  $('s50Scan').onclick=()=>{try{$('s50Drift').textContent=scanDrift50(t)}catch(e){status(e.message)}};
  const show=()=>{
    const current=latencyRoute(),p=latencyProfile(current),bt=/air\s*pods|蓝牙|bluetooth|buds/i.test(current.label);
    const e=engineState70();
    $('s50Route').textContent=current.label+' · '+e.sampleRate/1000+' kHz · '+e.tracks+' 轨 · '+e.instruments+' 乐器 / '+e.notes+' 音符';
    $('s50Timing').textContent=(p?(timingOrigin61(current).project?'工程补偿':'设备补偿')+' · '+timingStatus61(p.ms):'当前组合尚未校准')+(bt?' · 耳机通话模式可能改变音质和延迟。可选电脑麦克风配耳机输出。':'');
    const queued=timingQueue61();
    $('s50_lag').textContent=queued==null?(nativeDesktop?'空闲':'待测'):queued+' ms';
    $('s50_lag').title='此数值供排查设备状态，录音同步已单独处理，无需手动相加。';
    const io=windowsSound?.counters(),stream=$('s50Stream');
    $('s50_loss').textContent=io?(io.output?io.xruns:'—')+' / '+(io.input?io.drops:'—'):'—';
    $('s50_loss').title='当前设备连接期间的监听欠载次数和输入缓冲丢失帧数。每遍录音的结果可在录音历史中查看。';
    stream.hidden=!io||!(io.input||io.output);
    if(!stream.hidden){
      const warnings=[];
      if(io.input&&io.gaps)warnings.push('驱动报告输入中断 '+io.gaps+' 次');
      if(io.input&&io.drops)warnings.push('输入缓冲丢失 '+io.drops+' 帧');
      if(io.output&&io.xruns)warnings.push('监听欠载 '+io.xruns+' 次');
      stream.textContent=warnings.length?warnings.join(' · ')+'。打开录音历史可逐遍检查。':'当前连接未检测到音频中断';
      stream.classList.toggle('s50Warning',!!warnings.length);
    }
    $('s50_data').textContent=s50Meter([...disk47.values()].reduce((a,e)=>a+e.file.size,0));
    $('s50_miss').textContent=live47?live47.missed+' 块':'未插入';
    $('s50Warm').textContent=disk47.size+' 轨已缓存　·　'+(warm47?(warm47.cancel?'正在停止':'正在后台渲染'):lastWarm47||'已就绪');
    const cache=streamStats47();
    $('s50Pages').hidden=location.protocol==='file:';
    $('s50PageBytes').textContent=(cache.bytes/1048576).toFixed(1)+' / 48 MiB';
    $('s50PageMeter').value=cache.bytes/1048576;
    $('s50ReadStatus').textContent='读取中 '+cache.reading+' · 排队 '+cache.waiting+' · 实时接替 '+(cache.cold+cache.slow)+' · 读取失败 '+cache.errors;
    $('s50ReadStatus').title='缓存尚未就绪或读取过慢时，原轨会实时处理。上限只计算已读入的缓存页。';
    $('s50Vst').textContent=live47?live47.name+' · 当前工程回放 · 补偿 '+(live47.lag/48).toFixed(1)+' ms，导出前请渲染到新轨。':'支持一条实时效果插入。插件超时后使用同步干声。';
    $('s50Eject').hidden=!live47;
    if(location.protocol==='file:'){
      $('s50Warm').textContent='本地网页请使用混音页的冻结本轨。磁盘分段缓存可在合拍桌面版使用。';
      for(const id of ['s50Prepare','s50All','s50Clear','s50Cancel','s50Auto'])$(id).disabled=true;
      return;
    }
    $('s50Prepare').disabled=$('s50All').disabled=$('s50Clear').disabled=!!warm47;
    $('s50Cancel').disabled=!warm47;
  };
  const update=async()=>{
    if(studio50!==s||s.polling)return;
    show();
    if(!nativeDesktop){$('s50_ram').textContent=s50Meter(performance.memory?.usedJSHeapSize);return}
    s.polling=true;
    try{
      const result=await windowsSound.call('performance');if(studio50!==s)return;
      const now=performance.now(),prev=s.prev;
      if(prev&&now>prev.at)$('s50_cpu').textContent=clamp((result.cpuMs-prev.cpuMs)/(now-prev.at)/result.cores*100,0,100).toFixed(1)+' %';
      s.prev={at:now,cpuMs:result.cpuMs};$('s50_ram').textContent=s50Meter(result.working);
      if(!s.drivers){
        const sel=$('s50Backend');s.drivers=true;
        for(const name of result.drivers||[])sel.add(new Option('ASIO · '+name,'asio:'+name));
        if(room.outputDevice?.startsWith('asio:'))sel.value=room.outputDevice;
      }
    }catch(e){status(e.message)}finally{s.polling=false}
  };
  if(nativeDesktop)$('s50Pair').onclick=async e=>{
    const button=e.currentTarget,id=$('s50Backend').value;
    if(state.recording||state.busy||room.pendingMic||room.outputPromise)return;
    button.disabled=true;
    try{
      pause();await refreshInputs();if(studio50!==s)return;
      if(id&&(!windowsSound.endpoint('audioinput',id)||!windowsSound.endpoint('audiooutput',id)))throw Error('驱动未连接，请刷新设备。');
      if(room.mic)await releaseInput();if(windowsSound.stoppingInput)await windowsSound.stoppingInput;
      if(studio50!==s)return;
      if(!await setOutputDevice(id,false,!!id))throw Error('驱动未能启用，请确认声卡支持 48 kHz 并且没有被占用。');
      if(s.owner!==projects.session)return;
      $('micDevice').value=id;$('micRoute').value='mono';rememberDevices();projectSettingsChanged('声卡输入与输出','input');
      status(id?'已切换到所选 ASIO 驱动。':'已恢复系统默认输入和输出。');if(studio50===s)show();
    }catch(err){status(err.message)}finally{button.disabled=false}
  };
  $('s50Eject').onclick=()=>{liveStop47();show()};
  $('s50Prepare').onclick=()=>prepare([t].filter(Boolean));
  $('s50All').onclick=()=>prepare(state.tracks);
  async function prepare(tracks){
    try{await warmTracks47(tracks,status);status('已准备，可正常播放。')}catch(e){status(e.message)}
    if(studio50===s)show();
  }
  $('s50Cancel').onclick=()=>{if(warm47)warm47.cancel=true;show()};
  $('s50Clear').onclick=async()=>{
    if(state.playing||warm47)return status('请先暂停播放和缓存任务。');
    await Promise.all([...disk47.keys()].map(diskRemove47));lastWarm47='已释放';if(studio50===s)show();
  };
  $('s50Auto').checked=autoWarm47;
  $('s50Auto').onchange=e=>{autoWarm47=e.target.checked;storeStudioPreference('autoWarm47',autoWarm47);idleMark47=0;startIdle47()};
  update();s.timer=setInterval(update,1100);
}
const quickDefaults50={home:'W',edit:'E',assistant:'A',engine:'D',pitch:'P',voice:'V',lab:'L',float:'F',dock:'K'};
function loadKeys50(){
  const keys=studioPreference('shortcuts.v1',quickDefaults50),used=new Set(),result={};
  for(const id of Object.keys(quickDefaults50)){
    const key=keys?.[id];
    result[id]=typeof key==='string'&&/^[A-Z0-9]$/.test(key)&&!used.has(key)?key:'';
    used.add(result[id]);
  }
  return result;
}
let quickKeys50=loadKeys50();
function settings50(){
  return '<section class="s50Box"><h4>快捷面板</h4><p>用标题栏拖动，拉右下角改变大小。吸附在屏幕两侧或自由浮动，录音台和播放台共享位置。</p>'+
    '<div class="s50Line">'+['left','float','right'].map((p,i)=>'<button class="secondary" data-side50="'+p+'">'+['靠左','浮动','靠右'][i]+'</button>').join('')+'<button class="chip" id="s50HideDock">收起面板</button></div></section>'+
    '<section class="s50Box"><div class="s50Line"><h4>制作快捷键</h4><button class="chip" id="s50ResetKeys">恢复默认</button></div><p>选择 Ctrl + Alt 搭配的按键。输入文字、录音或编辑其他窗口时不触发。</p>'+
    '<div class="s50Keys">'+Object.entries(quickKeys50).map(([id,key])=>'<label><span>'+ (stations50[id]||actions50[id])[0]+'</span> Ctrl + Alt + <select data-key50="'+id+'"><option value="">关闭</option>'+
      [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].map(c=>'<option '+(c===key?'selected':'')+'>'+c+'</option>').join('')+'</select></label>').join('')+'</div></section>';
}
function bindSettings50(s,status){
  for(const b of all('[data-side50]'))b.onclick=()=>{closePanel();showPalette50(s.id,b.dataset.side50)};
  $('s50HideDock').onclick=()=>{hidePalette50();status('已收起。')};
  for(const sel of all('[data-key50]'))sel.onchange=()=>{
    const id=sel.dataset.key50,v=sel.value;
    if(v&&Object.entries(quickKeys50).some(([k,c])=>k!==id&&c===v)){sel.value=quickKeys50[id];return status('该按键已被占用，请先关闭原来的绑定。')}
    quickKeys50[id]=v;status(storeStudioPreference('shortcuts.v1',quickKeys50)?'快捷键已保存。':'快捷键仅在本次运行中有效。');
  };
  $('s50ResetKeys').onclick=()=>{quickKeys50={...quickDefaults50};storeStudioPreference('shortcuts.v1',quickKeys50);openStudio50('layout',s.id)};
}
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.repeat||e.isComposing||!e.ctrlKey||!e.altKey||e.metaKey||e.shiftKey||e.getModifierState('AltGraph')||
     $('panel').open||state.recording||state.busy||e.target?.closest?.('input,textarea,select,[contenteditable="true"]'))return;
  const key=e.code.match(/^(?:Key|Digit)([A-Z0-9])$/)?.[1];
  const id=Object.keys(quickKeys50).find(k=>key&&quickKeys50[k]===key);
  if(!id)return;
  e.preventDefault();e.stopPropagation();
  if(id==='dock'&&palette50)return hidePalette50();
  action50(id,studioTrack50(palette50?.id));
},true);
function hidePalette50(){
  const p=palette50;if(!p)return;
  clearInterval(p.timer);p.observer.disconnect();p.abort.abort();p.el.remove();palette50=null;
}
function showPalette50(id,side){
  hidePalette50();
  const raw=studioPreference('palette.v1',{}),el=document.createElement('aside');
  const p=palette50={el,side:side||(['left','right','float'].includes(raw.side)?raw.side:'right'),id,abort:new AbortController()};
  const saved=(n,d)=>Number.isFinite(n)?n:d;
  el.id='s50Dock';el.setAttribute('aria-label','制作快捷面板');
  el.style.width=saved(raw.w,265)+'px';el.style.height=saved(raw.h,388)+'px';
  el.innerHTML='<div id="s50Grab"><b>'+icon('grid')+' 工作站</b><button title="靠左" data-place50="left">⇤</button><button title="浮动" data-place50="float">◇</button><button title="靠右" data-place50="right">⇥</button><button title="收起" id="s50CloseDock">'+icon('close')+'</button></div>'+
    '<div id="s50Pick"></div><div class="s50Tiles">'+actionTiles50('home edit voice pitch lab rack mix assistant float master engine layout align drift',true)+'</div><output id="s50DockStatus"></output>';
  document.body.append(el);
  function place(x=el.offsetLeft,y=el.offsetTop){
    const maxX=Math.max(4,innerWidth-el.offsetWidth-6),maxY=Math.max(4,innerHeight-el.offsetHeight-6);
    el.style.left=(p.side==='left'?6:p.side==='right'?maxX:clamp(x,4,maxX))+'px';
    el.style.top=clamp(y,4,maxY)+'px';
    for(const b of all('[data-place50]',el))b.setAttribute('aria-pressed',b.dataset.place50===p.side);
  }
  function remember(){
    storeStudioPreference('palette.v1',{x:el.offsetLeft,y:el.offsetTop,w:el.offsetWidth,h:el.offsetHeight,side:p.side});
  }
  place(side==='float'?(innerWidth-el.offsetWidth)/2:saved(raw.x,80),saved(raw.y,90));
  function refresh(){
    const key=JSON.stringify(state.tracks.map(t=>[t.id,t.name,t.folder50,t.locked,t.guide]));
    if(key!==p.key||p.owner!==projects.session){
      if(p.owner&&p.owner!==projects.session)p.id=null;
      p.owner=projects.session;p.key=key;
      const t=studioTrack50(p.id);p.id=t?.id;
      $('s50Pick').innerHTML=trackSelect50(t,'s50DockTrack');
      $('s50DockTrack').onchange=e=>p.id=+e.target.value;
    }
    const blocked=!!(state.recording||state.busy||room.pendingMic||projects.loading);
    if(p.blocked!==blocked){p.blocked=blocked;for(const b of all('[data-do50]',el))b.disabled=blocked}
    $('s50DockStatus').textContent=(state.recording?'录制中':state.playing?'回放中':'已暂停')+'　'+mmss(current())+'　·　'+state.tracks.length+' 轨'+(liveActive47()?'　VST3':'');
  }
  for(const b of all('[data-do50]',el))b.onclick=()=>action50(b.dataset.do50,studioTrack50(p.id));
  for(const b of all('[data-place50]',el))b.onclick=()=>{p.side=b.dataset.place50;place((innerWidth-el.offsetWidth)/2);remember()};
  const grab=$('s50Grab');let drag;
  grab.onpointerdown=e=>{
    if(e.button!==0||e.target.closest('button'))return;
    drag={x:e.clientX-el.offsetLeft,y:e.clientY-el.offsetTop};grab.setPointerCapture(e.pointerId);
  };
  grab.onpointermove=e=>{if(!drag)return;p.side='float';place(e.clientX-drag.x,e.clientY-drag.y)};
  grab.onlostpointercapture=()=>{
    if(!drag)return;drag=null;
    if(el.offsetLeft<=12)p.side='left';else if(el.offsetLeft+el.offsetWidth>=innerWidth-12)p.side='right';
    place();remember();
  };
  $('s50CloseDock').onclick=hidePalette50;
  p.observer=new ResizeObserver(()=>{place();remember()});p.observer.observe(el);
  addEventListener('resize',()=>place(),{signal:p.abort.signal});
  refresh();p.timer=setInterval(refresh,450);
}
