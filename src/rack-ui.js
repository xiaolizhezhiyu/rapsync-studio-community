let rackSession=null;
const rackMasterSpecs={
  '@mix':{min:0,max:100,step:1,default:100,unit:'%',label:'整体干湿'},
  '@output':{min:-18,max:6,step:.1,default:0,unit:'dB',label:'输出增益'}
};
function rackTrackButton(t,i){
  const rack=rackForTrack(t),count=rack?.devices.length;
  return '<button class="mxOpenRack" data-open-rack="'+i+'" aria-label="'+esc(t.name)+' 效果器" title="'+esc(t.name+' · '+rackLabel(t))+'">'+icon('rxWave')+'<span>效果器</span>'+(count?'<b>'+count+'</b>':'')+'</button>';
}
function rackOverviewMarkup(){
  const chain=rackStartingPoint(null),list=chain.devices,custom=!!state.fx.rack;
  const n=state.tracks.filter(followsVoiceRack).length;
  const tiles=list.map((d,i)=>{
    const type=rackTypes[d.type];
    return '<button class="mxMini'+(d.enabled?'':' off')+'" data-mini="'+i+'" style="--accent:'+type.color+'" title="'+esc('编辑 '+type.name)+'">'+rackGlyph(d.type)+'<span>'+esc(type.name)+'</span></button>';
  }).join('');
  return '<section id="rackOverview" class="'+(state.fxBypass?'bypassed':'')+'">'+
    '<div class="mxIntro"><div class="mxSummary"><span class="rxSection">人声效果链</span><strong id="mixVocalLabel">'+esc(rackLabel())+'</strong><small>'+(n?n+' 条人声跟随':'新录人声跟随')+'</small></div>'+
    '<div class="mxLinks"><button class="rxButton" id="mixVocalPlan" title="设置分唱人选、段落和录音分配" aria-pressed="'+!!(state.vocalPlan?.enabled&&!state.fx.rack&&!state.fxBypass)+'">'+icon('layers')+'分段混音</button><button id="editVoice" class="rxButton">'+icon('mic')+'艺人预设</button>'+
    '<button class="rxButton" id="fxBypass" aria-pressed="'+!!state.fxBypass+'">'+icon('rxPower')+(state.fxBypass?'恢复效果':'旁通混音')+'</button>'+
    '<button id="openRack" class="rxButton rxPrimary">'+icon('mixer')+(custom?'编辑效果链':'自定义效果链')+'</button></div></div>'+
    '<div class="mxPath"><div class="mxShip">'+(tiles||'<button class="mxBlank" id="tryStarter">'+icon('rxFold')+'从预设开始</button>')+
    '</div><button id="mixAddFX" aria-label="添加效果器" title="添加效果器">'+icon('plus')+'</button></div></section>';
}
function bindRackOverview(){
  $('mixVocalPlan').onclick=()=>vocalEditor('mix');paintVocalPosition();
  $('openRack').onclick=()=>rackPanel();
  $('mixAddFX').onclick=()=>rackPanel(null,{drawer:'add'});
  if($('tryStarter'))$('tryStarter').onclick=()=>rackPanel(null,{drawer:'presets'});
  for(const b of all('[data-mini]'))b.onclick=()=>rackPanel(null,{index:+b.dataset.mini});
  watchMixLevels();
}
function detachRackSurface(){
  if(stopMixMeters)stopMixMeters();
  const s=rackSession;if(!s)return;
  closeRackDrawer();
  if(s.gesture)rackGesture('',0,'cancel');
  v60LearnRack(s);
  s.cancelDrag?.();stopRackPreview();s.unwatch?.();s.visual?.destroy();s.events.abort();
  clearTimeout(s.noticeTimer);cancelAnimationFrame(s.repaint);clearTimeout(s.auditionTimer);
  rackSession=null;
}
function rackNotice(message,error=false){
  const s=rackSession,el=$('rackNotice');if(!s||!el)return;
  clearTimeout(s.noticeTimer);el.textContent=message;el.hidden=false;el.classList.toggle('rxError',error);
  s.noticeTimer=setTimeout(()=>el.hidden=true,error?4600:2500);
}
function rackPedal(d,i){
  const t=rackTypes[d.type];
  return '<div class="rxPedal'+(d.enabled?'':' off')+'" data-slot="'+i+'" data-type="'+d.type+'" style="--accent:'+t.color+'">'+
    '<button class="rxChoose" aria-label="'+pad(i+1)+' '+esc(t.name)+'" title="'+esc(t.name)+' · 拖动排序 · Alt+左右键换序">'+
    '<span class="rxSeq">'+pad(i+1)+'</span><span class="rxGrip">'+icon('rxDrag')+'</span>'+rackGlyph(d.type)+'<b>'+esc(t.name)+'</b></button>'+
    '<button class="rxPower" data-power="'+i+'" aria-label="'+(d.enabled?'旁通':'启用')+esc(t.name)+'" aria-pressed="'+d.enabled+'" title="'+(d.enabled?'旁通这台效果器':'开启这台效果器')+'">'+icon('rxPower')+'</button></div>';
}
function rackToolbarButton(id,name,title){
  return '<button type="button" class="rxTool" id="'+id+'" title="'+title+'" aria-label="'+title+'">'+icon(name)+'</button>';
}
function rackMarkup(){
  return '<div id="rackStudio">'+
    '<section id="rackMain"><div class="rxTop"><div class="rxPresetGroup">'+
      '<button id="rackPresets" title="选择预设">'+icon('rxFold')+'<span><small>预设库</small><b id="rackTitle"></b></span>'+icon('down')+'</button>'+
      '<button id="rackSave" class="rxButton" title="保存到我的预设">'+icon('save')+'保存预设</button></div>'+
      '<div class="rxTopRight"><div class="rxAB" role="group" aria-label="对比两个临时版本"><button id="rackA" title="切换到 A 版本">A</button><button id="rackB" title="切换到 B 版本">B</button></div>'+
      '<button id="rackABCopy" title="把当前版本复制到另一边" class="rxButton">A → B</button>'+
      '<button class="rxButton" id="rackBypass">'+icon('rxPower')+'<span></span></button></div></div>'+
    '<div class="rxInfo"><span id="rackMode"></span><button id="rackConvert"></button><button id="rackRevert"></button><button id="rackXY" aria-pressed="false" title="拖动控制回声与混响"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M3 10h18M14 3v18"/><circle cx="14" cy="10" r="3" fill="currentColor"/></svg>空间 XY</button></div>'+
    '<div class="rxPathTop"><div><b>效果链</b><span id="rackCount"></span><small>拖动换序</small></div><div>'+
    '<button class="rxTextBtn" id="rackClear">清空</button>'+rackToolbarButton('rackPrev','rxLeft','向左查看效果链')+rackToolbarButton('rackNext','rxRight','向右查看效果链')+
    '<button id="rackAdd" class="rxButton rxPrimary">'+icon('plus')+'添加效果器</button></div></div>'+
    '<div class="rxTrack"><div id="rackChain" role="group" aria-label="效果处理顺序"></div></div>'+
    rackSpaceMarkup()+'<div id="rackDevice"><div class="rxInspectorTop"><div class="rxInspectorName">'+
    '<span id="rackBadge"></span><span><b id="rackDeviceName"></b><small id="rackHint"></small></span></div>'+
    '<div id="rackQuick" role="group" aria-label="只调整这台设备的快捷音色"></div>'+
    '<div class="rxTools">'+rackToolbarButton('deviceLeft','rxLeft','向前移动')+rackToolbarButton('deviceRight','rxRight','向后移动')+
    '<i></i>'+rackToolbarButton('deviceCopy','rxCopy','复制这台效果器')+rackToolbarButton('deviceReset','rxReset','恢复设备默认值')+
    rackToolbarButton('deviceRemove','trash','移除效果器')+'<i></i>'+rackToolbarButton('devicePower','rxPower','旁通这台效果器')+'</div></div>'+
    '<div class="rxInspectorBody"><div class="rxPlot"><canvas id="rackGraph" aria-label="拖动控制点调节效果"></canvas></div><div id="rackDials"></div></div></div>'+
    '<div id="rackEmpty" hidden><div class="rxEmptyText"><b>从一个效果开始</b><small>可以叠加同类效果，随时拖动换序。</small></div><div class="rxPicks">'+
    ['eq','compressor','reverb','delay'].map(type=>'<button data-pick="'+type+'" style="--accent:'+rackTypes[type].color+'">'+rackGlyph(type)+rackTypes[type].name+icon('plus')+'</button>').join('')+
    '</div><button class="rxTextBtn" id="rackEmptyLibrary">浏览预设库 '+icon('rxArrow')+'</button></div>'+
    '<div class="rxBus"><div class="rxMasterControls">'+[['mix','干湿比',0,100,1],['output','输出',-18,6,.1]].map(([key,name,lo,hi,step])=>
    '<label><span>'+name+'</span><input type="range" min="'+lo+'" max="'+hi+'" step="'+step+'" id="rx_'+key+'" aria-label="'+name+'"><output id="rx_val_'+key+'"></output></label>').join('')+'</div>'+
    '<div class="rxLevel" title="总线峰值 · dBFS"><span class="rxLR">L<br>R</span><div class="rxLevelBars"><i id="rackPeakL"></i><i id="rackPeakR"></i></div><span><b id="rackPeak">−∞</b> dB</span></div></div>'+
    '<div class="rxBottom"><div class="rxListen"><button id="rackPreview" class="rxButton"></button><select id="rackPreviewSource" aria-label="循环试听音源" title="只用所选音源试听效果，原轨不变"></select>'+
    '<button class="rxButton" id="previewMix"></button></div><div class="rxExit"><button class="rxTextBtn" id="rackToMix">'+icon('rxLeft')+'声部混音</button>'+
    '<button id="rackDone" class="rxButton rxPrimary">完成</button></div></div></section>'+
    '<div id="rackDrawer" hidden><div class="rxShade"></div><aside class="rxDrawerCard" role="dialog" aria-modal="true" aria-labelledby="rackDrawerName">'+
    '<div class="rxDrawerHeader"><h3 id="rackDrawerName"></h3>'+rackToolbarButton('rackDrawerClose','rxClose','关闭面板')+'</div>'+
    '<div id="rackDrawerBody"></div></aside></div><div id="rackNotice" role="status" hidden></div></div>';
}
function rackPanel(track=null,opts={}){
  if(state.recording||state.busy)return;
  stopVoiceAudition();
  const start=rackStartingPoint(track);
  modal('效果器工作台',rackMarkup(),true);
  const s=rackSession={track,learnStart:track?safeRack(start):null,trackId:track?.id||0,working:start,origin:!!(track?track.rack:state.fx.rack),
    slots:{A:safeRack(start),B:safeRack(start)},side:'A',ticket:0,events:new AbortController(),preview:null,
    selected:null,visual:null,gesture:null,drag:null,previewId:rackPreviewSources(track)?.id};
  const scope=document.createElement('select');scope.id='rackScope';scope.setAttribute('aria-label','编辑范围');
  scope.add(new Option('全曲人声','0'));
  for(const [i,t] of state.tracks.entries())scope.add(new Option(pad(i+1)+'  '+t.name,String(t.id)));
  scope.value=String(s.trackId);$('panelName').append(scope);
  scope.onchange=()=>rackPanel(state.tracks.find(t=>t.id===+scope.value)||null);
  const input=$('rackPreviewSource');
  for(const t of state.tracks.filter(t=>trackFrames(t)))input.add(new Option(t.name,String(t.id)));
  input.value=String(s.previewId);
  input.onchange=()=>{s.previewId=+input.value;if(s.preview||s.starting)startRackPreview();paintRackPlayback()};
  $('rackPreview').onclick=()=>s.preview||s.starting?stopRackPreview():startRackPreview();
  $('previewMix').onclick=()=>{
    stopRackPreview();
    if(!state.playing&&!playPending){
      if(!s.track&&!state.tracks.some(followsVoiceRack))rackNotice('还没有跟随全曲的人声轨，可选一条音源点「循环试听」。');
      else if(s.track&&!audible(s.track))rackNotice('这条轨道当前听不到，可用「循环试听」单独听效果。');
      else if(!s.origin&&s.working.devices.length&&!(s.track&&rackForTrack(s.track)))rackNotice('工程正在使用原预设，点「直接应用」可切换到当前效果链。');
    }
    toggle();paintRackPlayback();
  };
  $('rackToMix').onclick=mixPanel;$('rackDone').onclick=closePanel;
  $('rackPresets').onclick=$('rackEmptyLibrary').onclick=()=>showRackDrawer('presets');
  $('rackSave').onclick=()=>showRackDrawer('save');
  $('rackAdd').onclick=()=>showRackDrawer('add');
  $('rackDrawerClose').onclick=closeRackDrawer;
  $('rackDrawer').querySelector('.rxShade').onclick=closeRackDrawer;
  $('rackBypass').onclick=rackToggleBypass;
  $('rackConvert').onclick=()=>rackChange('应用效果链',()=>{});
  $('rackRevert').onclick=restoreRackOriginal;
  $('rackClear').onclick=()=>rackLoad({name:'空白效果链',mix:100,output:0,devices:[]},'清空效果链');
  $('rackA').onclick=()=>switchRackVersion('A');$('rackB').onclick=()=>switchRackVersion('B');
  $('rackABCopy').onclick=()=>{
    const to=s.side==='A'?'B':'A';s.slots[to]=safeRack(s.working);rackNotice('已将 '+s.side+' 复制到 '+to+'，可切换后继续调整');
  };
  $('rackPrev').onclick=()=>$('rackChain').scrollBy({left:-260,behavior:'smooth'});
  $('rackNext').onclick=()=>$('rackChain').scrollBy({left:260,behavior:'smooth'});
  $('rackChain').onscroll=rackScrollState;
  for(const b of all('[data-pick]',$('rackEmpty')))b.onclick=()=>rackAddDevice(b.dataset.pick);
  $('deviceLeft').onclick=()=>rackMove(s.index,s.index-1);
  $('deviceRight').onclick=()=>rackMove(s.index,s.index+1);
  $('devicePower').onclick=()=>rackOnOff(s.index);
  $('deviceReset').onclick=()=>rackChange('复位效果器',()=>{Object.assign(s.selected,rackDepthSpec(s.selected.type));s.selected.params=rackDeviceParams(s.selected.type,{})});
  $('deviceRemove').onclick=()=>rackChange('移除效果器',()=>{s.working.devices.splice(s.index,1)});
  $('deviceCopy').onclick=()=>rackAddDevice(s.selected.type,s.selected);
  for(const key of ['mix','output']){
    const el=$('rx_'+key);el.oninput=()=>rackGesture('@'+key,+el.value,'input');
    el.onchange=()=>rackGesture('@'+key,+el.value,'end');
    el.ondblclick=()=>rackGesture('@'+key,rackMasterSpecs['@'+key].default,'change');
  }
  const config={signal:s.events.signal};
  window.addEventListener('resize',rackScrollState,config);
  window.addEventListener('blur',()=>{s.cancelDrag();if(s.gesture)rackGesture('',0,'cancel')},config);
  $('panel').addEventListener('cancel',e=>{
    if(s.drag||s.gesture||!$('rackDrawer').hidden){
      e.preventDefault();
      if(s.drag)s.cancelDrag();else if(s.gesture)rackGesture('',0,'cancel');else closeRackDrawer();
    }
  },config);
  $('panel').addEventListener('keydown',e=>{
    if(e.key==='Escape'&&s.drag){e.preventDefault();s.cancelDrag()}
    if(e.key==='Tab'&&!$('rackDrawer').hidden){
      const focus=all('button:enabled,input:enabled,select:enabled,[tabindex="0"]',$('rackDrawer')).filter(el=>el.getClientRects().length);
      if(e.shiftKey&&document.activeElement===focus[0]){e.preventDefault();focus.at(-1)?.focus()}
      else if(!e.shiftKey&&document.activeElement===focus.at(-1)){e.preventDefault();focus[0]?.focus()}
    }
  },config);
  bindRackOrder(s);bindRackSpace(s);
  paintRackSurface(opts.index??Math.max(0,start.devices.findIndex(d=>d.type==='eq')));
  paintRackPlayback();watchRackLevels(s);
  if(opts.drawer)showRackDrawer(opts.drawer);
}
function paintRackPlayback(){
  const s=rackSession;if(!s||!$('rackPreview'))return;
  s.wakeLevels?.();
  s.projectPlaying=!!(state.playing||playPending);
  const preview=$('rackPreview'),t=rackPreviewTrack();
  preview.setAttribute('aria-pressed',!!s.preview);preview.disabled=!t;
  preview.innerHTML=icon(s.preview||s.starting?'stop':'play')+(s.starting?'准备中…':s.preview?'停止循环':'循环试听');
  preview.title=t?'用「'+t.name+'」循环试听当前效果链'+(vfEnabled(t)?'。点击「播放工程」可听含智能混音的完整效果。':'，不改变原轨'):'请先添加音轨';
  if(t&&vfEnabled(t)&&!s.preview&&!s.starting)preview.innerHTML=icon('play')+'试听效果链';
  $('previewMix').innerHTML=playPending&&!state.playing?icon('stop')+'取消准备':icon(s.projectPlaying?'pause':'play')+(s.projectPlaying?'暂停工程':'播放工程');
}
function rackScrollState(){
  const host=$('rackChain');if(!host)return;
  const scrollable=host.scrollWidth>host.clientWidth+2;
  $('rackPrev').hidden=$('rackNext').hidden=!scrollable;
  $('rackPrev').disabled=host.scrollLeft<3;
  $('rackNext').disabled=host.scrollLeft+host.clientWidth>=host.scrollWidth-2;
}
function paintRackHeader(){
  const s=rackSession,r=s.working,t=s.track,bypass=rackBypassed(s),inherited=t&&!t.rack&&!!rackForTrack(t);
  const name=$('rackTitle');name.textContent=r.name;name.title=r.name;
  $('rackCount').textContent=r.devices.length+' / 16';
  const shared=state.tracks.some(followsVoiceRack)?'应用到跟随全曲的人声轨':'新录人声会使用此效果，可先点「循环试听」';
  $('rackMode').textContent=s.origin?(t?'仅应用到「'+t.name+'」':shared):(inherited?'当前跟随全曲，调整后独立应用到本轨':r.devices.length?'从原预设转换，调整后应用':'添加效果器或从预设库开始');
  if(!s.origin&&!inherited&&followsVocalPlan(t||{role:'主唱'})){
    $('rackMode').textContent='当前段落的音色快照 · 编辑后固定到'+(t?'本轨':'跟随全曲的音轨');
  }
  $('rackMode').title=$('rackMode').textContent;
  $('rackConvert').hidden=s.origin||!r.devices.length;
  $('rackConvert').textContent=inherited?'设为本轨独立效果':'直接应用';
  $('rackRevert').hidden=!s.origin;
  $('rackRevert').textContent=t?(t.profile||t.singer||t.pluginChain?'还原本轨原预设':voiceEligible(t)?'跟随全曲':'恢复原声'):state.vocalPlan?.enabled?'恢复分段混音':state.mixProfile?'恢复艺人原版':'恢复原声';
  $('rackBypass').setAttribute('aria-pressed',bypass);
  $('rackBypass').querySelector('span').textContent=bypass?(t&&state.fxBypass?'恢复全曲效果':'恢复效果'):(t?'旁通本轨':'旁通混音');
  $('rackBypass').title=t?.bypassVoiceTools&&!state.fxBypass?'本轨 FX 同时控制修音和变声':'只控制混音，保留修音和变声';
  $('rackStudio').classList.toggle('bypassed',bypass);
  for(const side of ['A','B'])$('rack'+side).setAttribute('aria-pressed',s.side===side);
  $('rackABCopy').textContent=s.side==='A'?'A → B':'B → A';
  $('rackAdd').disabled=r.devices.length>=16;$('rackClear').disabled=!r.devices.length;
  if(s.preview)paintRackPlayback();
}
function paintRackSurface(index){
  const s=rackSession,host=$('rackChain'),scroll=host.scrollLeft;
  host.innerHTML=s.working.devices.map(rackPedal).join('');
  host.scrollLeft=scroll;
  $('rackStudio').classList.toggle('noDevices',!s.working.devices.length);
  rackSelect(index??s.index??0);paintRackHeader();paintRackValues();rackScrollState();
}
function rackSelect(index){
  const s=rackSession;if(!s||s.gesture)return;
  if(s.xy)showRackSpace(false);
  const list=s.working.devices;
  s.index=list.length?clamp(index,0,list.length-1):0;s.selected=list[s.index]||null;
  const host=$('rackChain'),d=s.selected;
  for(const [i,card] of all('.rxPedal',host).entries()){
    const chosen=i===s.index;
    card.classList.toggle('selected',chosen);
    card.querySelector('.rxChoose').setAttribute('aria-pressed',chosen);
    if(chosen){
      const box=card.getBoundingClientRect(),rail=host.getBoundingClientRect();
      if(box.left<rail.left+3)host.scrollLeft-=rail.left+3-box.left;
      if(box.right>rail.right-3)host.scrollLeft+=box.right-rail.right+3;
    }
  }
  s.visual?.destroy();s.visual=null;
  $('rackDevice').hidden=!d;$('rackEmpty').hidden=!!d;
  if(!d)return;
  const type=rackTypes[d.type],name=$('rackDeviceName');
  $('rackDevice').style.setProperty('--accent',type.color);$('rackDevice').classList.toggle('deviceOff',!d.enabled);
  $('rackBadge').textContent=pad(s.index+1);name.textContent=type.name;
  name.insertAdjacentHTML('beforeend','<em>'+esc(type.en)+'</em>');
  paintRackHint(d);
  $('deviceLeft').disabled=s.index===0;$('deviceRight').disabled=s.index===list.length-1;
  $('deviceCopy').disabled=list.length>=16;
  $('devicePower').setAttribute('aria-pressed',d.enabled);
  $('devicePower').title=d.enabled?'旁通这台效果器':'开启这台效果器';$('devicePower').setAttribute('aria-label',$('devicePower').title);
  bindRackQuick(d);bindRackDials(d);
  s.visual=mountRackVisual($('rackGraph'),d,rackGesture);
  s.visual.draw(d,s.spectrum||null);rackScrollState();
}
function paintRackHint(d){
  const label=!d.enabled?'已旁通，仍可调整。点电源键恢复效果。':
    rackCutType(d.type)&&!d.depthDb?'保留旧版衰减。调整最大衰减或切换快捷音色后使用新版分贝刻度。':rackTypes[d.type].hint;
  const s=rackSession,info=s&&vfRackHint(s.track,s.working,d)||label;
  if($('rackHint').textContent!==info)$('rackHint').textContent=info;
  $('rackHint').title=info;
}
function paintRackValues(){
  const s=rackSession;if(!s)return;
  const d=s.selected;
  if(d){paintRackHint(d);paintRackQuick(d);paintRackDials(d);s.visual?.draw(d,s.spectrum||null)}
  for(const key of ['mix','output']){
    const el=$('rx_'+key),v=s.working[key];el.value=v;rangeFill(el);
    $('rx_val_'+key).textContent=rackFormatted(rackMasterSpecs['@'+key],v);
  }
}
function saveRackState(s){
  const data=safeRack(s.working);
  if(!data)throw Error('未能应用效果链，请检查参数。');
  if(s.track)s.track.rack=data;else{state.fx.rack=data;if(state.vocalPlan)delete state.vocalPlan.parkedRack}
  s.origin=true;room.trackDirty=true;
}
function rackChange(label,change,afterIndex){
  const s=rackSession;if(!s||s.gesture||s.drag||state.busy)return;
  historyAction(label,()=>{change();saveRackState(s)});
  syncRackSound(s.track,true);paintRackSurface(afterIndex);
}
function rackHistoryView(){
  const s=rackSession;return s?{scope:s.trackId,side:s.side,index:s.index,xy:s.xy}:null;
}
function restoreRackSurface(saved){
  const s=rackSession;if(!s)return;
  s.cancelDrag();stopRackPreview();closeRackDrawer();
  s.track=state.tracks.find(t=>t.id===s.trackId)||null;
  if(s.trackId&&!s.track||$('rackScope').options.length!==state.tracks.length+1||state.tracks.some((t,i)=>String(t.id)!==$('rackScope').options[i+1]?.value)){
    rackPanel(s.track);return;
  }
  s.working=rackStartingPoint(s.track);s.origin=!!(s.track?s.track.rack:state.fx.rack);
  if(saved&&saved.scope===s.trackId)s.side=saved.side;
  paintRackSurface(saved?.scope===s.trackId?saved.index:s.index);if(saved?.xy&&saved.scope===s.trackId)showRackSpace(true);paintRackPlayback();
}
function rackLoad(rack,label='应用效果器预设'){
  const data=safeRack(rack);if(!data)return rackNotice('无法识别这条效果链。',true);
  closeRackDrawer();
  rackChange(label,()=>{rackSession.working=data},Math.max(0,data.devices.findIndex(d=>d.type==='eq')));
}
function switchRackVersion(to){
  const s=rackSession;if(s.side===to)return;
  s.slots[s.side]=safeRack(s.working);
  const next=safeRack(s.slots[to]);if(!next)return;
  rackChange('切换到 '+to+' 版',()=>{s.side=to;s.working=next},s.index);
}
function restoreRackOriginal(){
  const s=rackSession,t=s.track;
  historyAction('恢复原混音',()=>{if(t)t.rack=null;else delete state.fx.rack;room.trackDirty=true});
  s.working=rackStartingPoint(t);s.origin=false;
  syncRackSound(t,true);paintRackSurface(0);
}
function rackToggleBypass(){
  const s=rackSession,t=s.track,global=!t||state.fxBypass;
  historyAction(global?'切换全曲混音效果':'切换本轨混音效果',()=>{
    if(global)state.fxBypass=!state.fxBypass;else t.fxBypass=!t.fxBypass;
    room.trackDirty=true;
  });
  if(global){
    if(state.playing)for(const track of state.tracks)if(voiceEligible(track)||track.rack)refreshTrackSound(track);
    if(s.preview)updateRackPreview(true);
  }else{
    // A linked FX toggle changes the upstream audio buffer as well as the rack.
    const restart=t.bypassVoiceTools&&(s.preview||s.starting)&&rackPreviewTrack()===t;
    if(restart)stopRackPreview();
    syncRackSound(t,true);
    if(restart)startRackPreview();
    paintTrackSwitches(t);
  }
  paintRackHeader();
}
function rackAddDevice(type,copy=null){
  const s=rackSession,list=s.working.devices;
  if(list.length>=16)return rackNotice('这条链已有 16 台效果器，请先移除一台。',true);
  const d=makeRackDevice(type,copy?.params);if(copy){d.enabled=copy.enabled;if(!copy.depthDb)delete d.depthDb}
  const at=copy?s.index+1:list.length;
  rememberDevice(type);
  closeRackDrawer();
  rackChange((copy?'复制':'添加')+rackTypes[type].name,()=>{
    list.splice(at,0,d);if(s.working.name==='空白效果链')s.working.name='我的效果链';
  },at);
}
function rackMove(from,to){
  const list=rackSession.working.devices;if(from===to||!list[from]||!list[to])return;
  rackChange('调整效果器顺序',()=>list.splice(to,0,list.splice(from,1)[0]),to);
}
function rackOnOff(index){
  const d=rackSession.working.devices[index];if(!d)return;
  rackChange((d.enabled?'旁通':'开启')+rackTypes[d.type].name,()=>d.enabled=!d.enabled,index);
}
function rackGesture(key,value,phase){
  const s=rackSession;if(!s||s.drag||state.busy)return;
  const d=s.selected;
  const master=rackMasterSpecs[key],spec=master||d&&rackTypes[d.type].params.find(x=>x.key===key);
  const field=master?key.slice(1):key,target=master?s.working:d?.params;
  if(phase==='cancel'){
    if(s.gesture?.xy)return rackSpaceEnd(true);
    const g=s.gesture;if(!g)return;
    const previous=g.before;
    s.working.mix=previous.mix;s.working.output=previous.output;
    if(d){Object.assign(d.params,previous.devices[s.index].params);if(!previous.devices[s.index].depthDb)delete d.depthDb}
    if(g.live){if(s.track)s.track.rack=g.saved;else state.fx.rack=g.saved}
    room.trackDirty=g.dirty;s.origin=g.origin;
    s.gesture=null;historyCancel();paintRackHeader();paintRackValues();if(g.live)syncRackSound(s.track);return;
  }
  if(phase==='end'){
    const g=s.gesture;if(!g)return;
    if(!g.live||JSON.stringify(s.working)===JSON.stringify(g.before))return rackGesture('',0,'cancel');
    s.gesture=null;historyCommit();paintRackHeader();paintRackValues();syncRackSound(s.track);return;
  }
  if(!spec||!target||!Number.isFinite(value))return;
  if(!s.gesture){
    historyBegin('调整'+(master?spec.label:rackTypes[d.type].name));
    s.gesture={before:safeRack(s.working),saved:s.track?s.track.rack:state.fx.rack,origin:s.origin,dirty:room.trackDirty,live:false};
  }
  if(phase==='begin')return;
  const next=rackRound(spec,value);
  if(target[field]!==next){
    if(field==='depth'&&d&&rackCutType(d.type))d.depthDb=true;
    target[field]=next;s.gesture.live=true;saveRackState(s);
    paintRackValues();
    if(!s.repaint)s.repaint=requestAnimationFrame(()=>{
      s.repaint=0;if(s===rackSession&&s.gesture)syncRackSound(s.track);
    });
  }
  if(phase==='change')rackGesture('',0,'end');
}
