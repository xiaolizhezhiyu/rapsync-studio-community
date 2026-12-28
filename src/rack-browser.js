function closeRackDrawer(){
  const d=$('rackDrawer');if(!d||d.hidden)return;
  endLibraryAudition();delete d.dataset.view;
  d.hidden=true;$('rackMain').inert=false;$('panel').querySelector('.modalHead').inert=false;
  $('rackDrawerBody').replaceChildren();
  const origin=rackSession?.drawerOrigin;
  if(origin?.isConnected&&!origin.disabled)origin.focus({preventScroll:true});
}
function showRackDrawer(kind,opts={}){
  const s=rackSession;if(!s||s.drag||s.gesture)return;
  const d=$('rackDrawer'),body=$('rackDrawerBody');
  if(d.hidden)s.drawerOrigin=document.activeElement;
  else endLibraryAudition();
  d.dataset.view=kind;
  d.hidden=false;$('rackMain').inert=true;$('panel').querySelector('.modalHead').inert=true;
  $('rackDrawerName').textContent=({add:'添加效果器',presets:'预设库',save:'保存预设'})[kind];
  body.scrollTop=0;
  if(kind==='add')rackDeviceBrowser(body);
  else if(kind==='presets')rackPresetBrowser(body,opts);
  else rackSaveForm(body,opts);
  if(kind!=='save')$('rackDrawerClose').focus({preventScroll:true});
}
const rackLookups={
  pitch:'变调 变声 移调 升调 降调 八度 低八度 高八度 音高 pitchshift pitchshifter 和声',formant:'元音 口型 机器人 人声塑形 声音 变声',
  eq:'eq 均衡器 音色',drive:'失真 过载 暖 饱和 distortion',tremolo:'颤音 节奏',gate:'门限 底噪 降噪 noisegate',
  reverb:'混响 残响 空间感 hall plate',doubler:'叠唱 加宽 双声道',lofi:'lofi 失真 电话 bitcrusher 比特',
  delay:'回声 延时 乒乓 pingpong',filter:'低切 高切 高通 低通',vibrato:'颤音 颤动',flanger:'镶边 喷气',
  phaser:'扫频 相位',autopan:'声场 环绕 自动平移 左右',ringmod:'机器人 金属 外星',autowah:'哇哇 扫频 wahwah',
  parametric:'参数均衡器 EQ 窄带 削频',tilt:'倾斜均衡器 EQ 明亮 厚度',exciter:'激励 空气感 亮度',tape:'磁带 老旧 暖声',
  wavefold:'折叠 失真 破音',cabinet:'箱体 喇叭 音箱 复古',width:'宽度 宽化 加宽 ms stereo',haas:'加宽 环绕 声场',
  slap:'短回声 短延迟 延时',multitap:'多段延迟 多抽头回声 延时',resonator:'共振 金属',slicer:'切片 断续 侧链感 节奏门 gater'
};
function rememberDevice(type){
  const list=studioSelection('recentFX').filter(id=>id!==type);
  storeStudioPreference('recentFX',[type,...list].slice(0,12));
}
function favoriteDevice(type){
  const list=studioSelection('savedFX');
  const next=list.includes(type)?list.filter(t=>t!==type):[type,...list];
  if(!storeStudioPreference('savedFX',next))rackNotice('无法保存收藏，请检查本机存储空间。',true);
}
function endLibraryAudition(){
  const s=rackSession;if(!s?.trial)return;
  const {keep,resume}=s.trial;s.trial=null;
  if(!keep)stopRackPreview();else if(s.preview)updateRackPreview(true);
  if(resume&&$('panel').open&&!state.playing&&!state.busy&&!state.recording)play();
  paintLibraryAudition();
}
function paintLibraryAudition(){
  const s=rackSession,control=$('rxTrialStop');
  if(!s||!control)return;
  const trial=s.trial;
  control.hidden=!trial;
  if(trial)control.querySelector('span').textContent='停止试听 · '+trial.name;
  for(const b of all('[data-listen]',$('rackDrawer'))){
    const on=trial?.id===b.dataset.listen;
    if(b.getAttribute('aria-pressed')===String(on))continue;
    b.setAttribute('aria-pressed',on);
    b.innerHTML=icon(on?'stop':'headphones');
    b.title=on?'停止试听':'试听「'+b.dataset.sound+'」';b.setAttribute('aria-label',b.title);
  }
}
async function tryLibrarySound(id,name,rack){
  const s=rackSession;if(!s||!rack)return;
  if(s.trial?.id===id){endLibraryAudition();return}
  if(!rackPreviewTrack())return rackNotice('先为工程添加一条可试听的音轨。',true);
  const trial={id,name,rack:safeRack(rack),keep:s.trial?.keep??!!(s.preview||s.starting),resume:s.trial?.resume??!!(state.playing||playPending)};
  s.trial=trial;
  paintLibraryAudition();
  if(s.preview)updateRackPreview(true);
  else{
    if(!s.starting)s.trialReady=startRackPreview();
    await s.trialReady;
  }
  if(s===rackSession&&!s.preview&&!s.starting&&s.trial===trial)endLibraryAudition();
}
function trialMarkup(){
  return '<button class="rxTrialStop" id="rxTrialStop" hidden>'+icon('stop')+'<span></span></button>';
}
function trialButton(id,name){
  return '<button type="button" class="rxListenOne" data-listen="'+esc(id)+'" data-sound="'+esc(name)+'" title="试听">'+icon('headphones')+'</button>';
}
function rackDeviceBrowser(root){
  const types=Object.entries(rackTypes);
  const fresh=new Set('pitch formant vibrato flanger phaser autopan ringmod autowah parametric resonance plosive tilt exciter tape wavefold cabinet width haas slap multitap resonator slicer'.split(' '));
  const categories=['全部','收藏','最近','新增 '+fresh.size,...new Set(types.map(([,d])=>d.category))];
  const session=rackSession;
  let active=clamp(session.catalogCategory||0,0,categories.length-1);
  root.innerHTML='<div class="rxDig"><div class="rxQueryBar"><label class="rxSearch">'+icon('rxFind')+'<input id="rackQuery" placeholder="找效果器、音色或用途" type="search" autocomplete="off" aria-label="搜索效果器"></label>'+
    '<span id="rxFound"></span></div><div class="rxTabs rxCategories">'+categories.map((name,i)=>'<button aria-pressed="'+(i===active)+'" data-cat="'+i+'">'+(i===1?icon('star'):i===2?icon('clock'):'')+name+'</button>').join('')+'</div></div>'+
    '<div id="rackChoices"></div><div class="rxListFoot"><small id="rxListTip">点耳机单独试听，点卡片加入链末。</small>'+trialMarkup()+'</div>';
  $('rxTrialStop').onclick=endLibraryAudition;
  const choices=$('rackChoices');
  const paint=()=>{
    const query=$('rackQuery').value.trim().toLowerCase().replace(/[\s_-]+/g,'');
    const saved=studioSelection('savedFX'),recent=studioSelection('recentFX');
    const list=types.filter(([id,t])=>{
      const names=rackQuickChoices[id].map(f=>f[0]).join(' ');
      const matches=active===0||active===1&&saved.includes(id)||active===2&&recent.includes(id)||active===3&&fresh.has(id)||t.category===categories[active];
      return matches&&(!query||[id,t.name,t.en,t.hint,t.category,rackLookups[id]||'',names].join(' ').toLowerCase().replace(/[\s_-]+/g,'').includes(query));
    });
    if(active===0&&!query)list.sort(([a],[b])=>Number(fresh.has(b))-Number(fresh.has(a)));
    if(active===1||active===2){const order=active===1?saved:recent;list.sort(([a],[b])=>order.indexOf(a)-order.indexOf(b))}
    $('rxFound').textContent=list.length+' / '+types.length;
    const empty=query?'没有符合的效果器，换个关键词试试。':active===1?'点效果器旁的星星，常用设备就会出现在这里。':'添加效果器后，这里会显示最近用过的设备。';
    choices.innerHTML=list.length?list.map(([id,t])=>{
      const favorite=saved.includes(id),seen=session.working.devices.filter(d=>d.type===id).length;
      return '<article class="rxCatalogItem" style="--accent:'+t.color+'"><button class="rxNewDevice" data-new-device="'+id+'" title="添加'+t.name+'">'+
        '<span class="rxLibraryGlyph">'+rackGlyph(id)+'</span><span><b>'+esc(t.name)+'<em>'+esc(t.en)+'</em></b><small>'+esc(t.hint)+'</small></span></button>'+
        '<div class="rxCardActions">'+trialButton(id,t.name)+'<button type="button" data-star="'+id+'" title="'+(favorite?'取消收藏':'收藏')+t.name+'" aria-label="'+(favorite?'取消收藏':'收藏')+t.name+'" aria-pressed="'+favorite+'">'+icon('star')+'</button>'+
        '<span class="rxOnChain">'+(seen?'链中 × '+seen:t.category)+'</span><button class="rxQuickAdd" title="添加'+t.name+'" aria-label="添加'+t.name+'" data-insert="'+id+'">'+icon('plus')+'</button></div></article>';
    }).join(''):'<p class="rxNothing">'+empty+'</p>';
    paintLibraryAudition();
  };
  choices.onclick=e=>{
    const button=e.target.closest('button');if(!button)return;
    const {newDevice,insert,star,listen}=button.dataset;
    if(newDevice||insert){rackAddDevice(newDevice||insert);return}
    if(star){favoriteDevice(star);paint();choices.querySelector('[data-star="'+star+'"]')?.focus({preventScroll:true});return}
    if(listen){
      const d=makeRackDevice(listen),name=rackTypes[listen].name;
      tryLibrarySound(listen,name,{name,devices:[d],mix:100,output:0});
    }
  };
  $('rackQuery').oninput=()=>{paint();choices.scrollTop=0};
  for(const button of all('[data-cat]',root))button.onclick=()=>{
    active=+button.dataset.cat;session.catalogCategory=active;
    for(const b of all('[data-cat]',root))b.setAttribute('aria-pressed',b===button);
    paint();choices.scrollTop=0;
  };
  paint();
}
function rackMiniSignature(rack){
  return '<span class="rxMiniSignature" aria-hidden="true">'+rack.devices.map(d=>'<i style="--accent:'+rackTypes[d.type].color+';opacity:'+(d.enabled?1:.25)+'"></i>').join('')+'</span>';
}
function rackPresetBrowser(root,opts){
  let tab=opts.tab||(harmonyRole(rackSession.track?.role)?'harmony':'starter');
  const tabs=[['starter','灵感'],['harmony','和声'],['personal','我的预设'],['artist','艺人风格']];
  root.innerHTML='<div class="rxTabs rxLibraries">'+tabs.map(([id,name])=>'<button data-library="'+id+'">'+name+'</button>').join('')+'</div>'+
    '<div class="rxFileRow"><button id="importRack" class="rxTextBtn">'+icon('rxImport')+'导入预设</button><input type="file" hidden accept=".json,application/json" id="rackFile">'+
    '<button id="exportRack" class="rxTextBtn">'+icon('rxAttach')+'导出当前预设</button></div>'+
    '<label class="rxSearch">'+icon('rxFind')+'<input type="search" id="presetQuery" placeholder="搜索预设、歌手或效果器" aria-label="搜索预设、歌手或效果器"></label><div id="rackChoices"></div><div class="rxDrawerTip" role="alert"></div><div class="rxListFoot"><small>点耳机试听，点预设名称应用。</small>'+trialMarkup()+'</div>';
  $('rxTrialStop').onclick=endLibraryAudition;
  const choose=$('rackChoices'),tip=root.querySelector('.rxDrawerTip');
  const paint=()=>{
    tip.textContent='';
    for(const b of all('[data-library]',root))b.setAttribute('aria-pressed',b.dataset.library===tab);
    const personal=tab==='personal',artist=tab==='artist';
    let list;
    try{
      list=tab==='harmony'?harmonyVoices.map(v=>({...harmonyRack(v.id),hint:v.hint})):personal?rackLibrary():artist?profiles.map(p=>({
        ...rackFromProfile(p,fxDefaults,{role:rackSession.track?.role||'主唱',bpm:state.bpm,
          buffer:rackSession.track&&trackFrames(rackSession.track)?arrangedBuffer(rackSession.track):null}),hint:p.reference
      })):rackStarters();
    }catch(e){choose.innerHTML='';tip.textContent=e.message;return}
    if(!list.length){
      choose.innerHTML='<div class="rxNothing"><b>把喜欢的调法留在这里</b><p>保存后可以在其他歌曲和音轨上使用。</p><button id="rackFirstSave" class="rxButton rxPrimary">'+icon('save')+'保存当前预设</button></div>';
      $('rackFirstSave').onclick=()=>showRackDrawer('save');return;
    }
    const search=$('presetQuery').value.trim().toLowerCase();
    if(search){
      if(tab==='starter')list.push(...harmonyVoices.map(v=>({...harmonyRack(v.id),hint:'和声 · '+v.hint})));
      list=list.filter(r=>[r.name,r.hint,...r.devices.map(d=>rackTypes[d.type].name+' '+rackTypes[d.type].en)].join(' ').toLowerCase().includes(search));
      if(!list.length){choose.innerHTML='<p class="rxNothing">没有找到相符的预设。</p>';return}
    }
    choose.innerHTML=(artist?'<small class="rxCaption rxFirst">以原版音色为起点，转换成可逐台调节的串联效果链。</small>':'')+
      list.map((item,i)=>'<div class="rxPresetRow">'+trialButton(tab+'-'+i,item.name)+'<button class="rxUse" data-load-rack="'+i+'"><span><b>'+esc(item.name)+'</b><small>'+
        esc(item.hint||item.devices.map(d=>rackTypes[d.type].name).join(' · ')||'空白效果链')+'</small><span class="rxMeta">'+rackMiniSignature(item)+item.devices.length+' 台</span></span>'+icon('rxArrow')+'</button>'+
        (personal?'<div class="rxRecordOps"><button data-rename="'+i+'">重命名</button><button data-send="'+i+'">导出</button><button data-remove="'+i+'">删除</button></div>':'')+'</div>').join('');
    paintLibraryAudition();
    for(const b of all('[data-load-rack]',root))b.onclick=()=>rackLoad(list[+b.dataset.loadRack]);
    for(const [i,b] of all('[data-listen]',root).entries())b.onclick=()=>tryLibrarySound(b.dataset.listen,list[i].name,list[i]);
    for(const b of all('[data-rename]',root))b.onclick=()=>showRackDrawer('save',{rename:list[+b.dataset.rename]});
    for(const b of all('[data-send]',root))b.onclick=()=>exportRackFile(list[+b.dataset.send]);
    for(const b of all('[data-remove]',root))b.onclick=()=>{
      if(!b.dataset.confirm){
        b.textContent='确认删除';b.dataset.confirm='1';
        setTimeout(()=>{b.textContent='删除';delete b.dataset.confirm},3800);return;
      }
      try{endLibraryAudition();removeRackPreset(list[+b.dataset.remove].id);paint();rackNotice('已从我的预设移除，工程中的效果保留')}
      catch(e){tip.textContent=e.message}
    };
  };
  for(const b of all('[data-library]',root))b.onclick=()=>{endLibraryAudition();tab=b.dataset.library;$('presetQuery').value='';paint();choose.scrollTop=0};
  $('presetQuery').oninput=()=>{endLibraryAudition();paint();choose.scrollTop=0};
  $('importRack').onclick=()=>$('rackFile').click();
  $('exportRack').onclick=()=>exportRackFile(rackSession.working);
  $('rackFile').onchange=async e=>{
    const file=e.target.files?.[0];e.target.value='';if(!file)return;
    const session=rackSession;
    try{
      if(file.size>65536)throw Error('请选择 64 KB 以内的合拍预设。');
      const data=decodeRackPreset(await file.text());
      if(session!==rackSession||!choose.isConnected)return;
      rackLoad(data,'导入效果器预设');rackNotice('已应用「'+data.name+'」，点保存预设可以加入本机预设库');
    }catch(e){if(choose.isConnected)rackNotice(e.message||'无法导入该预设。',true)}
  };
  paint();
}
async function exportRackFile(rack){
  const session=rackSession;
  try{
    const file=new Blob([encodeRackPreset(rack)],{type:'application/json'});
    const ok=await download(file,rack.name+'.hepai-fx.json');
    if(ok!==false&&session===rackSession)rackNotice('已导出预设文件');
  }catch(e){if(session===rackSession)rackNotice(e.message||'预设导出失败。',true)}
}
function rackSaveForm(root,opts){
  const s=rackSession,record=opts.rename,data=record||s.working;
  let library=[];try{library=rackLibrary()}catch{}
  const existing=library.find(x=>x.name===data.name);
  if(record)$('rackDrawerName').textContent='重命名预设';
  const summary=data.devices.map(d=>rackTypes[d.type].name).join('  →  ');
  root.innerHTML='<form id="rackSaveForm"><div class="rxSaveChain">'+rackMiniSignature(data)+'<b>'+data.devices.length+' 台效果器</b><small>'+esc(summary||'空白效果链')+'</small></div>'+
    '<label class="field">预设名称<input id="rackName" aria-label="预设名称" required maxlength="48" autocomplete="off" placeholder="例如 近讲主唱 · 夜晚"></label>'+
    '<small>保存在这台电脑的个人预设库。只包含效果和设置，不包含录音。</small>'+
    '<div id="rackSaveError" role="alert"></div><div class="rxFormBottom">'+
    (record?'<button type="button" class="rxButton" id="rackRenameBack">取消</button>':
      existing?'<button type="button" class="rxButton" id="rackUpdate">更新原预设</button>':'')+
    '<button type="submit" id="rackSubmit" class="rxButton rxPrimary">'+(record?'确认重命名':existing?'另存为':'保存并应用')+'</button></div></form>'+
    (!record?'<button id="exportRack" class="rxTextBtn">'+icon('rxAttach')+'导出当前预设文件</button>':'');
  const name=$('rackName');name.value=record||existing?data.name:data.name==='我的效果链'||!data.devices.length?'':data.name;
  const save=replace=>{
    try{
      const value=storeRackPreset({...data,name:name.value},replace?.id||null);
      if(record){showRackDrawer('presets',{tab:'personal'});rackNotice('预设已重命名');return}
      closeRackDrawer();
      if(value.name!==s.working.name||!s.origin)rackChange('保存并应用预设',()=>{s.working.name=value.name});
      rackNotice('已保存到我的预设 · '+value.name);
      if(projects.session.meta||projects.session.saving){
        saveLocalProject({kind:'preset',note:'保存预设 · '+value.name}).catch(e=>toast('预设已保存，工程保存失败。'+e.message));
      }
    }catch(e){$('rackSaveError').textContent=e.message||'保存预设失败';name.focus()}
  };
  $('rackSaveForm').onsubmit=e=>{e.preventDefault();save(record)};
  if($('rackRenameBack'))$('rackRenameBack').onclick=()=>showRackDrawer('presets',{tab:'personal'});
  if($('rackUpdate'))$('rackUpdate').onclick=()=>save(existing);
  if($('exportRack'))$('exportRack').onclick=()=>exportRackFile({...data,name:name.value.trim()||data.name});
  name.focus();name.select();
}
