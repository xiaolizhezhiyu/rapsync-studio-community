function studioPreference(key,fallback){
  try{const text=localStorage.getItem('rapsync.ui.'+key);return text===null?fallback:JSON.parse(text)??fallback}catch{return fallback}
}
function storeStudioPreference(key,value){
  try{localStorage.setItem('rapsync.ui.'+key,JSON.stringify(value));return true}catch{return false}
}
const uiDefaults={theme:'lime',words:100,showTime:true,motion:true};
const appearance={...uiDefaults,...studioPreference('appearance.v1',{})};
const themes={lime:['萤光绿','#c1f769'],ice:['冰川蓝','#85d6ff'],iris:['雾紫','#c3a3ff'],peach:['落日晚霞','#ffb68b']};
const studioSelection=(key)=>{
  const data=studioPreference(key,[]);
  return Array.isArray(data)?data.filter(s=>typeof s==='string'):[];
};
function songIsFavorite(id){return !!id&&studioSelection('songs').some(x=>libraryPrimaryId(x)===libraryPrimaryId(id))}
function toggleSongFavorite(id){
  if(!id)return;
  id=libraryPrimaryId(id);
  const old=[...new Set(studioSelection('songs').map(libraryPrimaryId))],was=old.includes(id);
  if(!storeStudioPreference('songs',was?old.filter(x=>x!==id):[id,...old]))return toast('无法保存收藏，请检查本机存储空间。');
  paintSongFavorite();
}
function paintSongFavorite(){
  const b=$('favoriteSong'),fav=songIsFavorite(state.libraryId);
  b.hidden=!state.libraryId;b.setAttribute('aria-pressed',fav);b.title=fav?'取消收藏':'收藏这首歌';b.setAttribute('aria-label',b.title);
}
function paintAppearance(){
  if(!Object.hasOwn(themes,appearance.theme))appearance.theme='lime';
  if(!Number.isFinite(appearance.words))appearance.words=100;
  appearance.words=clamp(appearance.words,80,140);
  const root=document.documentElement;
  root.style.setProperty('--lime',themes[appearance.theme][1]);root.dataset.accent=appearance.theme;
  root.style.setProperty('--lyrics-scale',String(appearance.words/100));
  root.classList.toggle('timeless',!appearance.showTime);root.classList.toggle('still',!appearance.motion);
  requestAnimationFrame(()=>{centerLine();drawWave(true)});
}
function appearancePanel(){
  const keys=[['播放 / 暂停','空格'],['上句 / 下句','←  →'],['专注提词','K'],['循环当前句','L'],['节拍器','B'],['全屏','F'],['保存到本机项目库','Ctrl S'],['撤回 / 重做','Ctrl Z / Y'],['在录音台开始录制','R'],['分割选中片段','S'],['新建音轨','Shift T'],['跨轨复制','Alt + 拖动'],['粘贴到原时间','Ctrl Shift V'],['复制到新轨','Ctrl Shift D']];
  modal('外观与快捷键','<div class="prefs stack"><div class="between"><h3>强调色</h3><button id="resetLook" class="link">恢复默认</button></div>'+
    '<div class="swatches">'+Object.entries(themes).map(([id,[name,hex]])=>'<button style="--tone:'+hex+'" data-theme="'+id+'"><i></i>'+name+'</button>').join('')+'</div>'+
    '<div class="prefLine"><label for="wordsZoom">提词字号</label><input id="wordsZoom" type="range" min="80" max="140" step="5"><output id="wordsNow"></output></div>'+
    '<label class="between">显示逐句时间<input type="checkbox" id="lineClock"></label><label class="between">界面动效<input type="checkbox" id="uiMotion"></label>'+
    '<h3>常用快捷键</h3><div class="shortcuts">'+keys.map(([label,keys])=>'<span>'+label+'<kbd>'+keys+'</kbd></span>').join('')+'</div>'+
    '<div class="foot"><small style="margin-right:auto">合拍 RapSync · 7.1.0</small><button id="prefsDone" class="primary">完成</button></div></div>');
  const sync=(changed=false)=>{
    if(changed){paintAppearance();if(!storeStudioPreference('appearance.v1',appearance))toast('当前外观仅在本次使用中生效。')}
    for(const b of all('[data-theme]'))b.setAttribute('aria-pressed',appearance.theme===b.dataset.theme);
    $('wordsZoom').value=appearance.words;rangeFill($('wordsZoom'));$('wordsNow').value=appearance.words+'%';
    $('lineClock').checked=appearance.showTime;$('uiMotion').checked=appearance.motion;
  };
  for(const b of all('[data-theme]'))b.onclick=()=>{appearance.theme=b.dataset.theme;sync(true)};
  $('wordsZoom').oninput=e=>{appearance.words=+e.target.value;sync(true)};
  $('lineClock').onchange=e=>{appearance.showTime=e.target.checked;sync(true)};
  $('uiMotion').onchange=e=>{appearance.motion=e.target.checked;sync(true)};
  $('resetLook').onclick=()=>{Object.assign(appearance,uiDefaults);sync(true)};
  $('prefsDone').onclick=closePanel;sync();
}
let workspaceSongId='',visibleParts=[],activePart=-2,railEntries='',railMode='projects';
try{if(localStorage.getItem('RapSync.railMode')==='songs')railMode='songs'}catch{}
function setRailMode(mode){
  railMode=mode;
  try{localStorage.setItem('RapSync.railMode',mode)}catch{}
  paintRecent();
}
function paintRecent(){
  const songs=libraryUniqueSongs(librarySongs()),byId=new Map(songs.map(s=>[s.id,s]));
  const recentProjects=projects.list.filter(p=>!p.archived).slice(0,4);
  const showProjects=!!recentProjects.length&&railMode==='projects';
  $('railRecentTabs').hidden=!recentProjects.length;$('railSongLabel').hidden=!!recentProjects.length;
  $('railProjectTab').setAttribute('aria-pressed',String(showProjects));
  $('railSongTab').setAttribute('aria-pressed',String(!showProjects));
  const more=$('viewRecent');
  more.title=showProjects?'查看全部项目':'在曲库中查看最近播放';more.setAttribute('aria-label',more.title);
  $('libraryCount').textContent=songs.length;
  if(showProjects){
    const active=projects.session.meta?.id;
    const key=JSON.stringify(['projects',active,recentProjects.map(p=>[p.id,p.updated])]);
    if(railEntries===key)return;
    railEntries=key;$('recentTracks').replaceChildren();
    for(const entry of recentProjects){
      const b=document.createElement('button'),isCurrent=active===entry.id;
      b.className='railSong';b.dataset.railProject=entry.id;b.title='打开项目 · '+entry.name;
      b.setAttribute('aria-current',String(isCurrent));
      b.innerHTML='<i class="railArt">'+projectCover(entry)+'</i><span><b>'+esc(entry.name)+'</b><small>'+entry.tracks+' 轨 · '+mmss(entry.duration)+' · '+projectWhen(entry.updated)+'</small></span>'+(isCurrent?icon('meters'):'');
      b.onclick=()=>{if(!state.busy&&!room.active&&!$('panel').open)openLocalProject(entry)};
      $('recentTracks').append(b);
    }
    return;
  }
  const recent=libraryRecent().map(id=>byId.get(id)).filter(Boolean);
  const list=[...recent,...songs.filter(s=>!recent.includes(s))].slice(0,4);
  const key=JSON.stringify([state.libraryId,list.map(s=>s.id),recent.length]);
  if(railEntries===key)return;
  railEntries=key;
  $('railSongLabel').textContent=recent.length>=4?'最近播放':'快捷选曲';
  $('recentTracks').replaceChildren();
  for(const s of list){
    const b=document.createElement('button');b.className='railSong';b.title=s.title+' · '+(s.artist||'合拍曲库');
    b.setAttribute('aria-current',s.id===state.libraryId?'true':'false');
    b.innerHTML='<i class="railArt">'+icon('albums')+'</i><span><b>'+esc(s.title)+'</b><small>'+esc(s.artist||'本地曲目')+'</small></span>'+(s.id===state.libraryId?icon('meters'):'');
    if(s.cover&&(demo.library.includes(s)||isPersonalSong(s))){const img=new Image();img.alt='';img.src=s.cover;b.firstChild.replaceChildren(img)}
    b.onclick=()=>libraryPanel(s.id);$('recentTracks').append(b);
  }
}
function paintPlayerSection(force=false){
  const i=visibleParts.findLastIndex(x=>x.start<=state.time+.0001);
  if(!force&&i===activePart)return;
  activePart=i;
  for(const [k,b] of Array.from($('songParts').children).entries()){
    b.setAttribute('aria-current',k===i?'true':'false');b.classList.toggle('passed',k<i);
  }
}
function paintTrackSummary(){
  $('trackSummary').querySelector('span').textContent=state.tracks.length+' 轨';
  $('trackSummary').title=state.tracks.length+' 条音轨 · 打开声部混音';
}
function paintWorkspace(){
  const song=librarySongs().find(s=>s.id===state.libraryId);
  const key=state.libraryId||null;
  if(!room.active)document.title=state.title+' · 合拍 RapSync';
  if(!state.photo)applyAlbumCover(song);
  if(workspaceSongId!==key){
    workspaceSongId=key;
    const tints={sea:'#16749c',memory:'#65788f',gap:'#2065b4',dream:'#427d50',money:'#606b79',tiger:'#a96436',night:'#784767',stars:'#82963c',hongqiao:'#746d52',tank:'#626978'};
    document.body.style.setProperty('--hue',Object.hasOwn(tints,key)?tints[key]:'#475c88');
  }
  visibleParts=librarySections(song||{}).filter(s=>s.start<state.duration);
  const parts=$('songParts');parts.hidden=visibleParts.length<2;parts.replaceChildren();
  for(const [i,part] of visibleParts.entries()){
    const b=document.createElement('button'),next=visibleParts[i+1]?.start??state.duration;
    b.textContent=part.name||'段落 '+(i+1);b.title=mmss(part.start)+' · '+b.textContent;
    b.style.flexGrow=Math.max(1,next-part.start);b.onclick=()=>{if(!state.recording&&!state.busy)seek(part.start)};parts.append(b);
  }
  $('rackTotal').textContent=Object.keys(rackTypes).length;
  $('artist').title=state.artist;
  paintPlayerSection(true);paintRecent();paintSongFavorite();paintTrackSummary();paintSongKey();
}
function setReadingMode(on){
  if(room.active||$('panel').open)return;
  paintTabReading(on);
  requestAnimationFrame(()=>{centerLine();drawWave(true)});
}
async function quickProjectSave(){
  if(state.busy||room.active||state.recording||$('panel').open||$('projectSave').disabled)return;
  const button=$('projectSave');button.disabled=true;
  state.busy=true;$('playerHeader').inert=$('playerPage').inert=true;historyUpdateUI();
  try{await saveLocalAndNotify()}
  catch(e){toast(e.message||'工程未能保存。')}
  finally{state.busy=false;button.disabled=false;$('playerHeader').inert=$('playerPage').inert=false;historyUpdateUI()}
}
$('favoriteSong').onclick=()=>toggleSongFavorite(state.libraryId);
$('trackSummary').onclick=()=>$('mixBtn').click();
$('playerHome').onclick=()=>{if(document.body.classList.contains('reading'))setReadingMode(false);else $('lyrics').focus({preventScroll:true})};
$('focusLyrics').onclick=()=>setReadingMode(!document.body.classList.contains('reading'));
$('railRecord').onclick=()=>$('record').click();
$('railRack').onclick=()=>rackPanel();
$('railProjectTab').onclick=()=>setRailMode('projects');
$('railSongTab').onclick=()=>setRailMode('songs');
$('viewRecent').onclick=()=>{
  if(!$('railRecentTabs').hidden&&railMode==='projects'){resetProjectFilters();projectsPanel()}
  else libraryPanel(state.libraryId,{mode:libraryRecent().length>=4?'recent':'all'});
};
$('viewSettings').onclick=appearancePanel;
$('projectSave').onclick=quickProjectSave;
$('railSound').onclick=()=>{
  if(nativeDesktop)openAudioPanel();
  else{
    $('record').click();
    if(room.active){$('micDevice').focus({preventScroll:true});$('micDevice').scrollIntoView({block:'nearest'});toast('可在输入电平区选择麦克风和伴奏输出。')}
  }
};
if(!nativeDesktop)$('railSound').title='在录音台设置输入和输出设备';
$('panel').addEventListener('close',()=>{
  if(!$('panel').open&&!room.active){paintTrackSummary();paintRecent();paintSongFavorite();paintSongKey()}
});
document.addEventListener('keydown',e=>{
  if(room.active||$('panel').open||e.isComposing||e.altKey||state.recording||state.busy)return;
  const key=e.key.toLowerCase();
  if(e.ctrlKey||e.metaKey){
    if(key==='s'&&!e.shiftKey){e.preventDefault();if(!e.repeat)quickProjectSave()}
    return;
  }
  if(key==='k'&&!e.repeat){e.preventDefault();$('focusLyrics').click()}
  if(key==='escape'&&document.body.classList.contains('reading'))setReadingMode(false);
});
paintAppearance();

function setConsoleView(view){
  if(!['studio','sing','edit'].includes(view)||room.editDrag)return;
  const root=$('recordRoom');
  if(root.hasAttribute('data-camera-large')&&view!=='sing')camZoom(false,false);
  root.dataset.view=view;
  if(typeof workspace68!=='undefined')workspace68.view(view);
  if(typeof viewDesk63==='function')viewDesk63(view);
  for(const b of all('[data-console]',root))b.setAttribute('aria-pressed',b.dataset.console===view);
  requestAnimationFrame(()=>{
    if(!room.active)return;
    sizeLanes();movePlayhead();
    const current=room.selectedClip?.track;
    if(current&&view==='edit')$('roomLanes').querySelector('[data-track="'+current+'"]')?.scrollIntoView({block:'nearest'});
  });
}
function paintRoomPulse(){
  const c=$('beatCompass'),n=beatIndex(state.time),at=n<0?-1:Math.floor(n)%4;
  if(c.dataset.beat===String(at))return;
  c.dataset.beat=at;
  for(const [i,dot] of Array.from(c.children).entries())dot.classList.toggle('hit',at===i);
}
for(const b of all('[data-console]'))b.onclick=()=>setConsoleView(b.dataset.console);

function bindMixerViews(){
  const choose=(value,save)=>{
    const strips=value==='console';
    $('tracks').hidden=$('trackHelp').hidden=strips;
    $('stripBank').hidden=$('stripHelp').hidden=!strips;
    for(const b of all('[data-mix-view]'))b.setAttribute('aria-pressed',b.dataset.mixView===value);
    if(save){storeStudioPreference('mixView',value);renderMixerStrips()}
  };
  for(const b of all('[data-mix-view]'))b.onclick=()=>choose(b.dataset.mixView,true);
  choose(studioPreference('mixView','tracks')==='console'?'console':'tracks',false);
}
function renderMixerStrips(){
  const bank=$('stripBank');if(!bank||bank.hidden)return;
  const pos=bank.scrollLeft;
  const db=v=>v>0?(v>1?'+':'')+(20*Math.log10(v)).toFixed(1)+' dB':'−∞ dB';
  const panText=n=>!n?'居中':(n<0?'左 ':'右 ')+Math.abs(n);
  bank.innerHTML=state.tracks.map((t,i)=>{
    const name=esc(t.name);
    return '<article class="mxStrip'+(audible(t)?'':' off')+'" style="--c:'+clipColor(t)+'">'+
      '<div class="stripName"><span>'+pad(i+1)+'</span><b title="'+name+'">'+name+'</b></div>'+
      '<div class="stripPan"><label for="stripPan'+i+'">声像</label><output>'+panText(t.pan)+'</output>'+
      '<input id="stripPan'+i+'" aria-label="'+name+' 声像" type="range" min="-100" max="100" value="'+t.pan+'" title="左右声像 · 双击居中"></div>'+
      '<div class="stripWell"><span class="stripTicks" aria-hidden="true"><i>+3</i><i>0</i><i>−6</i><i>−12</i><i>−24</i><i>−∞</i></span>'+
      '<input class="stripFader" type="range" aria-orientation="vertical" aria-label="'+name+' 推杆" title="音量 · 双击回到 0 dB" min="0" max="150" value="'+Math.round(t.volume*100)+'">'+
      '<i class="mxMeter" aria-hidden="true"></i><span class="stripScale" aria-hidden="true"><i>0</i><i>−6</i><i>−12</i><i>−24</i><i>−36</i><i>−48</i></span></div>'+
      '<div class="stripScores"><output class="stripVol">'+db(t.volume)+'</output><output class="stripPeak" title="峰值 dBFS">−∞</output></div>'+
      '<div class="stripSwitches"><button data-strip-toggle="mute" aria-label="'+name+' 静音" aria-pressed="'+t.mute+'">静音</button><button data-strip-toggle="solo" aria-label="'+name+' 独听" aria-pressed="'+t.solo+'">独听</button></div>'+
      (voiceEligible(t)?'<button data-track-route="'+i+'" aria-label="设置 '+name+' 的歌手和音色" title="设置本轨歌手">'+esc(rackLabel(t))+'</button>':'')+
      '<div class="stripRack">'+rackTrackButton(t,i).replace('data-open-rack','data-strip-rack')+
      '<button class="stripPower" data-strip-power="'+i+'">'+icon('rxPower')+'</button></div></article>';
  }).join('');
  bank.scrollLeft=pos;
  for(const [i,strip] of all('.mxStrip',bank).entries()){
    const t=state.tracks[i],row=$('tracks').children[i];
    const pan=strip.querySelector('.stripPan input'),vol=strip.querySelector('.stripFader');
    const base=row.querySelector('input[type=range]'),value=strip.querySelector('.stripVol');
    for(const b of all('[data-strip-toggle]',strip))b.onclick=()=>row.querySelector('[data-f="'+b.dataset.stripToggle+'"]').click();
    strip.querySelector('[data-strip-rack]').onclick=()=>rackPanel(t);
    const route=strip.querySelector('[data-track-route]');
    if(route)route.onclick=()=>{
      document.querySelector('[data-mix-view="tracks"]').click();
      const select=document.querySelector('[data-voice="'+i+'"]');select?.scrollIntoView({block:'nearest'});select?.focus();
    };
    const power=strip.querySelector('[data-strip-power]');
    const syncPower=()=>{
      const linked=t.bypassVoiceTools&&(t.autoTone?.enabled||vcEngaged(t.voiceColor));
      const usable=hasTrackFX({...t,fxBypass:false})||!state.fxBypass&&linked,on=hasTrackFX(t)||!!(linked&&!t.fxBypass&&!state.fxBypass);
      power.disabled=!usable;
      power.title=state.fxBypass?'请先恢复全曲效果':!usable?'本轨尚未启用效果':on?'旁通本轨效果':'恢复本轨效果';
      if(usable)power.title+=t.bypassVoiceTools?' · 同时控制修音和变声':' · 保留修音和变声';
      power.setAttribute('aria-label',t.name+' · '+power.title);power.setAttribute('aria-pressed',on);
    };
    power.onclick=()=>{
      if(power.disabled||state.busy)return;
      historyAction('切换本轨效果',()=>{t.fxBypass=!t.fxBypass;room.trackDirty=true});
      refreshTrackSound(t);paintTrackSwitches(t);syncPower();
    };
    syncPower();
    vol.oninput=()=>{
      base.value=vol.value;base.oninput();
      value.value=db(t.volume);vol.setAttribute('aria-valuetext',value.value);
    };
    vol.onchange=()=>base.onchange();
    vol.ondblclick=()=>{if(+vol.value!==100){vol.value=100;vol.oninput();vol.onchange()}};
    const syncPan=()=>{
      const label=panText(t.pan),end=50+t.pan/2;
      strip.querySelector('.stripPan output').value=label;pan.setAttribute('aria-valuetext',label);
      pan.style.setProperty('--l',Math.min(50,end)+'%');pan.style.setProperty('--r',Math.max(50,end)+'%');
    };
    pan.oninput=()=>{
      if(!editHistory.pending)historyBegin('调整声像');
      t.pan=+pan.value;syncPan();
      // Preserve dual-mono playback at center. Re-route once on entry or exit,
      // then smooth further moves on the same panner without restarting the track.
      const p=t.gain?._stripPan;
      if(t.gain?._automatedPan){t.gain._automatedPan();return}
      if(t.pan&&p)p.pan.setTargetAtTime(t.pan/100,ac.currentTime,.009);
      else if(t.pan||p)refreshTrackSound(t);
    };
    pan.onchange=()=>historyCommit();
    pan.ondblclick=()=>{if(+pan.value){pan.value=0;pan.oninput();pan.onchange()}};
    syncPan();vol.setAttribute('aria-valuetext',value.value);
  }
}

// File Explorer drops open the same review form as the file picker. Never
// commit a song, navigate, or change a live recording on a drop.
function playerAcceptsFiles(){
  return !room.active&&!state.recording&&!state.busy&&!$('importBtn').disabled&&!$('panel').open;
}
let dropHintTimer;
function clearSongDropHint(){clearTimeout(dropHintTimer);$('songDropHint').hidden=true}
document.addEventListener('dragover',e=>{
  if(!e.dataTransfer?.types.includes('Files'))return;
  e.preventDefault();
  if(!playerAcceptsFiles()){
    if(!e.target.closest?.('.fileZone'))e.dataTransfer.dropEffect='none';
    clearSongDropHint();return;
  }
  e.dataTransfer.dropEffect='copy';$('songDropHint').hidden=false;
  clearTimeout(dropHintTimer);dropHintTimer=setTimeout(clearSongDropHint,850);
});
document.addEventListener('drop',e=>{
  if(!e.dataTransfer?.types.includes('Files'))return;
  e.preventDefault();clearSongDropHint();
  if(playerAcceptsFiles())stageAudioDrop(Array.from(e.dataTransfer.files),'musicFile');
});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)clearSongDropHint()});
window.addEventListener('blur',clearSongDropHint);
