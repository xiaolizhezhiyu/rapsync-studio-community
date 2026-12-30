const audioAccept='audio/*,.wav,.mp3,.m4a,.ogg,.aac,.flac,.mp4,.webm';
const errBox='<div class="error" role="alert" id="err"></div>';
const originalPortrait=$('portrait').src;
function albumCoverForSong(song){return song?.cover||originalPortrait}
function applyAlbumCover(song=librarySongs?.().find(s=>s.id===state.libraryId)){
  if(state.photo)return;
  const img=$('portrait'),src=albumCoverForSong(song);
  if(img.src!==src)img.src=src;
  img.alt=song?.album?'《'+song.album+'》封面':'合拍标志';
}
const roleOptions=()=>[...new Set([...roleNames,...lyricRoles()])].map(x=>'<option>'+esc(x)+'</option>').join('');
const dropZone=(id,accept,label,sub,ico='music',multi=false)=>'<label class="fileZone">'+icon(ico)+'<strong>'+label+'</strong><small>'+sub+'</small><input id="'+id+'" type="file" accept="'+accept+'" '+(multi?'multiple':'')+'></label>';
function stageDroppedFiles(input,files){
  const data=new DataTransfer();
  for(const f of files)data.items.add(f);
  input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
}
function stageAudioDrop(files,id){
  if(state.busy||state.recording||!files.length)return;
  const song=id==='musicFile',stems=id==='stemFiles';
  const lyrics=files.filter(f=>/\.(lrc|txt)$/i.test(f.name));
  const audio=files.filter(f=>/^audio\//i.test(f.type)||/\.(mp3|wav|wave|m4a|ogg|oga|opus|aac|flac|mp4|webm|aif|aiff|wma)$/i.test(f.name));
  const warn=msg=>$('err')?fail(msg):toast(msg);
  if(!audio.length&&!(song&&lyrics.length&&$('musicFile')?.files.length))return warn('请拖入一首本地歌曲，可附带一份 LRC 或 TXT 歌词。');
  if(!stems&&audio.length>1)return warn('一次只能导入一首歌。添加多条音轨请用「声部混音 → 添加音轨」。');
  if(song&&lyrics.length>1)return warn('一次只能选择一份歌词。');
  if(song&&!$('musicFile'))importSong();
  const input=$(id);if(!input||input.disabled)return;
  if(audio.length)stageDroppedFiles(input,audio);
  if(song&&lyrics.length)stageDroppedFiles($('lrcFile'),lyrics);
}
function setupDrop(id){
  const input=$(id),zone=input.parentElement;
  const update=()=>{if(input.files.length)zone.querySelector('strong').textContent=Array.from(input.files).map(f=>f.name).join('、')};
  input.addEventListener('change',update);
  zone.ondragover=e=>{e.preventDefault();if(!input.disabled&&e.dataTransfer.types.includes('Files')){zone.classList.add('drag');e.dataTransfer.dropEffect='copy'}};
  zone.ondragleave=()=>zone.classList.remove('drag');
  zone.ondrop=e=>{e.preventDefault();e.stopPropagation();zone.classList.remove('drag');if(!input.disabled)stageAudioDrop(Array.from(e.dataTransfer.files),id)};
}
async function action(btn,work,message='处理中…'){
  if(state.busy)return;
  const html=btn.innerHTML;btn.disabled=true;btn.textContent=message;state.busy=true;
  const previous=Array.from($('panel').querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)'));
  previous.forEach(el=>el.disabled=true);
  if($('err'))$('err').textContent='';
  try{await work()}catch(e){fail(e.message||'处理失败，请换一个文件重试。')}
  finally{btn.innerHTML=html;btn.disabled=false;state.busy=false;previous.forEach(el=>el.disabled=false);historyUpdateUI();if(room.active)roomTransport()}
}
async function decode(file){
  if(!file||!file.size)throw Error('请选择有效的音频文件。');
  try{
    const audio=await ac.decodeAudioData(await file.arrayBuffer());
    if(!audio.length)throw Error();
    return audio;
  }catch{throw Error('无法读取音频「'+file.name+'」，请换用 WAV、MP3 或 M4A 文件。')}
}
function newSession(tabMode='open',replaceId=null){
  advanceProjectTab(tabMode,replaceId);
  if(typeof frozenTracks!=='undefined')frozenTracks.clear();
  beginLocalSession();
  room.captureTrack=null;room.selectedClip=null;room.pieceClipboard=null;room.session=null;room.last=[];room.cues=null;room.sections=[];room.reviewing=false;room.range=null;room.repeat=false;
  state.takes.forEach(t=>{if(t.url)URL.revokeObjectURL(t.url)});
  state.takes=[];state.lastRegion=null;$('takesBtn').classList.remove('ready');
  state.crop=null;state.unsavedTakes=false;
  removeClip();stopCamera();resetPhoto();
}
// Read only the file chosen in the import dialog. Unsupported tags or invalid
// cover images must never block an otherwise decodable recording.
async function readSongMetadata(file){
  let input,timer;
  try{
    input=new MB.Input({source:new MB.BlobSource(file),formats:MB.ALL_FORMATS});
    const tags=await Promise.race([input.getMetadataTags(),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),3800)})]);
    if(!tags)return {};
    const text=(value,limit=90)=>typeof value==='string'?value.replace(/[\0-\x1f]/g,' ').trim().slice(0,limit):'';
    const info={title:text(tags.title),artist:text(tags.artist)||text(tags.albumArtist),album:text(tags.album)};
    if(tags.beatsPerMinute>=30&&tags.beatsPerMinute<=300)info.bpm=Number(tags.beatsPerMinute);
    if(typeof tags.lyrics==='string'&&tags.lyrics.length<=256000)info.lyrics=tags.lyrics.replace(/\r\n?/g,'\n').replace(/\0/g,'').trim();
    const images=Array.isArray(tags.images)?tags.images:[];
    for(const img of [...images.filter(x=>x.kind==='coverFront'),...images.filter(x=>x.kind!=='coverFront')].slice(0,5)){
      const bytes=img?.data;
      if(!bytes?.length||bytes.length>12582912)continue;
      const type=bytes[0]===255&&bytes[1]===216?'image/jpeg':bytes[0]===137&&bytes[1]===80?'image/png':
        bytes[0]===82&&bytes[1]===73&&bytes[8]===87&&bytes[9]===69?'image/webp':'';
      if(!type)continue;
      const blob=new Blob([bytes],{type});
      try{
        const bitmap=await createImageBitmap(blob);
        const valid=bitmap.width>0&&bitmap.height>0&&bitmap.width*bitmap.height<=36000000;bitmap.close();
        if(valid){info.cover=blob;break}
      }catch{}
    }
    return info;
  }catch{return {}}finally{clearTimeout(timer);input?.dispose()}
}
function importSong(){
  modal('导入歌曲','<div class="stack songImport"><div class="importGrid"><section class="importSource">'+
    '<div class="importLabel">'+icon('music')+'本地音频</div>'+dropZone('musicFile',audioAccept,'选择歌曲或拖入文件','MP3、WAV、M4A、FLAC 等')+
    '<div id="importMeta"><i>'+icon('albums')+'</i><div><b>专辑封面</b><small>自动读取文件内的图片和曲目信息</small></div></div>'+
    '<div class="scanImport"><button class="chip" id="importScan" disabled>分析音频</button><button class="link" id="useTempo" hidden>采用速度</button><small id="importReport" aria-live="polite"></small></div>'+
    '</section><section class="importFields"><div class="importLabel">'+icon('edit')+'曲目信息</div>'+
    '<label class="field">歌名<input id="newTitle" maxlength="90" placeholder="使用音频文件名"></label>'+
    '<div class="row"><label class="field flex">歌手<input id="newArtist" maxlength="90" placeholder="本地歌曲"></label><label class="field bpmField">速度 · BPM<input id="newBpm" type="number" min="30" max="300" value="96"></label></div>'+
    '<label class="field">同步歌词（可选）<input id="lrcFile" type="file" accept=".lrc,.txt"></label>'+
    '<label class="inline hint" id="importWords" hidden><input type="checkbox" id="embedLyrics" checked>使用歌曲自带歌词</label></section></div>'+
    libraryEntry()+'<div class="importProject"><div class="row wrapRow"><button class="chip" id="openProject">'+icon('folder')+'打开工程</button><input type="file" hidden id="projectFile" accept=".rapsync"><button class="chip" id="saveProject">'+icon('save')+'导出工程备份</button></div>'+
    '<p class="hint">导入会替换当前歌曲和录制。只想叠加人声时，可在「声部混音」里添加音轨。</p></div>'+
    errBox+'<div class="foot"><button id="demoBtn" class="link" style="margin-right:auto">新建空白录音</button><button class="secondary" id="importSingle">存入曲库</button><button class="primary" id="load">'+icon('upload')+'导入歌曲</button></div></div>');
  setupDrop('musicFile');bindImportAnalysis($('musicFile'));
  $('openLibrary').onclick=()=>libraryAlbumPanel();
  const picker=$('musicFile'),titleInput=$('newTitle'),artistInput=$('newArtist'),meta=$('importMeta');
  let reading=Promise.resolve({}),artURL='',revision=0,customBpm=false;
  $('newBpm').oninput=()=>{customBpm=true};
  const release=()=>{if(artURL){URL.revokeObjectURL(artURL);artURL=''}};
  const dispose=()=>{revision++;release();observer.disconnect();$('panel').removeEventListener('close',dispose)};
  const observer=new MutationObserver(()=>{if(!picker.isConnected)dispose()});
  observer.observe($('panelContent'),{childList:true});
  $('panel').addEventListener('close',dispose,{once:true});
  const words=()=>$('importWords').hidden=!meta.dataset.words||!!$('lrcFile').files[0];
  $('lrcFile').onchange=words;
  picker.onchange=()=>{
    const file=picker.files[0],n=++revision;
    if(!file)return;
    release();delete meta.dataset.words;words();$('embedLyrics').checked=true;
    const name=base(file).slice(0,90);
    titleInput.value=name;artistInput.value='';$('err').textContent='';
    if(!customBpm)$('newBpm').value=96;
    meta.innerHTML='<i>'+icon('albums')+'</i><div><b>正在读取曲目信息…</b><small></small></div>';
    reading=readSongMetadata(file).then(data=>{
      if(!picker.isConnected||revision!==n)return {};
      if(data.title&&titleInput.value===name)titleInput.value=data.title;
      if(data.artist&&!artistInput.value)artistInput.value=data.artist;
      if(data.bpm&&!customBpm)$('newBpm').value=data.bpm;
      if(data.cover){
        const img=new Image();img.alt='文件自带的专辑封面';img.src=artURL=URL.createObjectURL(data.cover);
        meta.querySelector('i').replaceChildren(img);
      }
      meta.querySelector('b').textContent=data.album||(data.cover?'已读到专辑封面':'文件未附带封面');
      const format=file.name.split('.').pop().slice(0,8).toUpperCase();
      meta.querySelector('small').textContent=[format,(file.size/1048576).toFixed(1)+' MB',data.lyrics?'含歌词':''].filter(Boolean).join(' · ');
      if(data.lyrics)meta.dataset.words='1';
      words();return data;
    });
  };
  $('importSingle').onclick=()=>action($('importSingle'),async()=>{
    const file=picker.files[0];if(!file)throw Error('请先选择本地音频。');
    const info=await reading,bpm=+$('newBpm').value,lyrics=$('lrcFile').files[0];
    if(customBpm&&(bpm<30||bpm>300))throw Error('请输入 30 至 300 之间的 BPM。');
    const title=titleInput.value.trim(),artist=artistInput.value.trim();
    const record=await singleCreate(file,()=>{},{title:title!==base(file).slice(0,90)?title:info.title,
      artist,bpm:customBpm?bpm:info.bpm,embedded:$('embedLyrics').checked,lyrics:lyrics?await textFile(lyrics):''});
    libraryPanel(record.id,{direct:true});toast('已存入曲库，可分析补全。');
  },'正在入库…');
  $('saveProject').onclick=()=>action($('saveProject'),saveProject,'保存中…');
  $('openProject').onclick=()=>$('projectFile').click();
  $('projectFile').onchange=e=>{const f=e.target.files[0];if(f)action($('openProject'),()=>openProject(f),'读取中…')};
  $('load').onclick=()=>action($('load'),async()=>{
    const file=picker.files[0],lyrics=$('lrcFile').files[0];
    const [audio,info]=await Promise.all([analysisDecode(file),reading]);
    const bpm=+$('newBpm').value;
    if(bpm<30||bpm>300)throw Error('请输入 30 至 300 之间的 BPM。');
    const raw=lyrics?await textFile(lyrics):$('embedLyrics').checked?info.lyrics||'':'';
    try{parseLyrics(raw,audio.duration)}catch(err){
      if(lyrics)throw err;
      throw Error('自带歌词格式无法识别。请取消勾选「使用歌曲自带歌词」或选择另一份歌词。');
    }
    const title=titleInput.value.trim()||base(file),artist=artistInput.value.trim()||'本地歌曲';
    await flushLocalProject();
    await historyAction('导入歌曲',async()=>{
      newSession();setSong({title,artist,bpm,raw,time:0,duration:audio.duration,tracks:[track('伴奏','伴奏',audio,.85)],demo:false,key:null,scale:null,keySource:'auto',keyConfidence:0});
      if(info.cover)await useMedia(info.cover).catch(()=>resetPhoto());
    });
    detectSongKey(audio).then(k=>k&&toast(k.applied?'已识别调式 · '+k.key+' '+(k.scale==='minor'?'小调':'大调'):k.segments.length?'可能存在转调，请在录音台确认分段。':'调式待确认，请在录音台查看候选。')).catch(()=>{});
    $('panel').close();toast(raw?'歌曲与歌词已载入':'歌曲已载入，可继续添加歌词。');
  });
  $('demoBtn').onclick=()=>action($('demoBtn'),async()=>{await flushLocalProject();startBlankStudio();$('panel').close();toast('已新建空白录音')});
}
$('importBtn').onclick=importSong;
function editLyrics(){
  modal('编辑歌词','<div class="stack"><div class="between wrapRow"><div class="row"><button id="readLrc" class="chip">'+icon('upload')+'导入歌词</button><input type="file" accept=".txt,.lrc" id="lyricsFile" hidden><button id="writeLrc" class="chip">'+icon('download')+'保存 LRC</button></div><button id="tapTime" class="chip">标记当前时间</button></div>'+
    '<p class="hint">每行一句。相同时间的不同声部会同时显示。没有时间标签的纯文本会按全曲时长均分。</p>'+
    '<textarea id="lyricText" spellcheck="false" aria-label="歌词内容" placeholder="[00:00.00][主唱]第一句歌词&#10;[00:00.00][和声]第一句和声&#10;[00:02.50][Ad-lib]Hey"></textarea>'+
    '<div class="row wrapRow"><label class="row hint">时间偏移（秒）<input type="number" step="0.1" min="-600" max="600" value="0" id="lyricOffset" style="width:90px"></label><button id="lyricPlay" class="chip" style="margin-left:auto"></button></div>'+errBox+
    '<div class="foot"><button id="noLyric" class="secondary">取消</button><button class="primary" id="applyLyric">应用歌词</button></div></div>',true);
  const box=$('lyricText');box.value=state.raw;
  function label(){$('lyricPlay').innerHTML=icon(state.playing?'pause':'play')+(state.playing?'暂停':'试听')}
  label();$('lyricPlay').onclick=()=>{toggle();label()};
  $('tapTime').onclick=()=>{
    const start=box.selectionStart?box.value.lastIndexOf('\n',box.selectionStart-1)+1:0;
    const old=box.value.slice(start).match(/^\s*\[\d+:\d+(?:[.:]\d+)?\]/)?.[0]||'';
    box.setRangeText(stamp(current()),start,start+old.length,'end');
    const next=box.value.indexOf('\n',box.selectionEnd);box.selectionStart=box.selectionEnd=next<0?box.value.length:next+1;box.focus();
  };
  $('readLrc').onclick=()=>$('lyricsFile').click();
  $('lyricsFile').onchange=async e=>{try{if(e.target.files[0])box.value=await textFile(e.target.files[0])}catch(e){fail(e.message)}};
  const fromBox=()=>{
    const groups=parseLyrics(box.value,state.duration),offset=+$('lyricOffset').value||0;
    if(!groups.length&&box.value.trim())throw Error('未识别到歌词。');
    if(groups.some(g=>g.time+offset>=state.duration))throw Error('偏移后有歌词超出歌曲时长。');
    return toLRC(groups,offset);
  };
  $('writeLrc').onclick=()=>{try{download(new Blob([fromBox()],{type:'text/plain;charset=utf-8'}),state.title+'.lrc')}catch(e){fail(e.message)}};
  $('applyLyric').onclick=()=>{try{
    const raw=fromBox();historyBegin('编辑歌词');state.groups=parseLyrics(raw,state.duration);state.raw=raw;
    state.filter='';state.loop=false;historyCommit();paintLoop();showLyrics();closePanel();toast('歌词已更新');
  }catch(e){fail(e.message)}};
  $('noLyric').onclick=closePanel;
}
$('editBtn').onclick=editLyrics;
function mixPanel(){
  modal('声部混音','<div class="stack mixSurface"><div class="between wrapRow mixActions"><div class="row"><button class="chip" id="previewMix"></button><button class="chip" id="mixNoteEdit">'+npIcon('piano')+'音高编辑</button><button class="chip" id="mixVoiceColor" title="人声音色转换">'+vcIcon()+'音色转换</button><button class="chip" id="mixScenes">场景</button><button class="chip" id="mixVoice60">'+icon('heart')+'我的声音</button><button class="chip" id="mixVoiceFit">'+icon('fxBox')+'智能混音</button><button class="chip" id="resetMix">重置混音</button></div><div class="row"><button class="chip" id="masterBtn" title="使用专业软件导出的完整混音">'+icon('upload')+'导入成品混音</button><button class="chip" id="addTrack">'+icon('plus')+'添加音轨</button></div></div>'+
    vfUpgradeMarkup()+fxOverview()+'<div class="between wrapRow mxModeBar"><div class="mxModes" role="group" aria-label="混音视图"><button data-mix-view="tracks">'+icon('layers')+'轨道列表</button><button data-mix-view="console">'+icon('mixer')+'调音台</button><button id="matrixShortcut64" title="分配声部总线与共享空间发送">'+icon('layers')+'路由矩阵</button></div>'+(state.tracks.some(t=>t.guide)?'<button class="chip" id="guideMute"></button>':'')+'</div>'+
    '<div id="tracks" class="tracks"></div><div id="stripBank" hidden></div><p class="hint" id="stripHelp" hidden>双击推杆还原到 0 dB，双击声像滑块回到中央。按住 Shift 滚动可横向浏览更多轨道。</p><p class="hint" id="trackHelp">偏移为正会推迟该声部，负值会提前。独听可多选。'+(state.demo?'示例主唱为合成导唱，默认静音。':'')+'</p>'+
    errBox+'<div class="foot mixFooter"><label class="row hint">节拍器 BPM <input type="number" id="bpm" min="30" max="300" value="'+state.bpm+'"></label><button id="mixSave" class="link">保存项目</button><button id="openExport" class="secondary">导出混音 / 分轨</button><button class="primary" id="doneMix">完成</button></div></div>',true);
  paintPlay();bindMixerViews();renderTracks();bindVoice();bindRackOverview();
  if($('guideMute'))$('guideMute').onclick=()=>{historyAction('提示轨静音',()=>{
    const mute=state.tracks.some(t=>t.guide&&!t.mute);
    for(const t of state.tracks)if(t.guide){t.solo=false;t.mute=mute||t.role==='主唱'}
    updateGains();renderTracks();
  })};
  $('previewMix').onclick=toggle;
  $('mixScenes').onclick=()=>mixScenePanel();
  $('matrixShortcut64').onclick=()=>openMix40('routes');
  $('mixVoice60').onclick=()=>openVoice60();
  $('mixVoiceFit').onclick=()=>openVoiceFit(null,'mix');
  if($('vfUpgrade'))$('vfUpgrade').onclick=vfUpgradeProject;
  $('mixVoiceColor').onclick=()=>openVoiceColor(null,'mix');
  $('mixNoteEdit').onclick=()=>openNoteEditor(null,'mix');
  $('bpm').onchange=e=>{historyAction('调整 BPM',()=>{state.bpm=clamp(Math.round(+e.target.value||96),30,300);e.target.value=state.bpm;$('tempo').textContent=state.bpm+' BPM';paintMetro();lastBeat=Math.floor(beatIndex(state.time));refreshVoice()})};
  $('resetMix').onclick=()=>historyAction('重置混音',()=>{
    const song=librarySongs().find(s=>s.id===state.libraryId);
    state.vocalPlan=safeVocalPlan(activeVocalSong()?.vocalPlan,state.duration,activeVocalSong());
    state.mixProfile=voiceById(song?.presetId)?.id||null;state.fxBypass=false;state.fx={...fxDefaults};
    for(const [i,t] of state.tracks.entries()){
      const orig=song?.tracks.find(s=>t.guide?s.role===t.role:i===0&&s.role==='伴奏');
      t.mute=!!t.master||!!orig?.mute;t.solo=false;t.volume=orig?.volume??(t.role==='伴奏'?.75:1);t.profile='';t.singer='';t.fxBypass=false;t.route64=null;t.macro=null;t.polish=null;t.pluginChain=null;t.rack=null;t.voiceFit=null;t.voiceColor=null;t._vcAudio=null;t.pan=0;t.automation=null;
    }
    refreshVoice();mixPanel();
  });
  $('doneMix').onclick=closePanel;
  $('mixSave').onclick=()=>action($('mixSave'),saveLocalAndNotify);
  $('openExport').onclick=exportPanel;
  $('addTrack').onclick=newTracks;
  $('masterBtn').onclick=importMaster;
}
function importMaster(){
  modal('导入成品混音','<div class="stack">'+dropZone('masterFile',audioAccept,'选择专业软件导出的混音','建议导入与原曲等长的 WAV 文件')+
    '<p class="hint">成品混音从零点对齐，并自动设为独听。之前的音轨、歌词和人像画面都会保留。若要切回分轨，点「重置混音」。</p>'+errBox+
    '<div class="foot"><button class="secondary" id="masterBack">返回</button><button id="useMaster" class="primary">应用成品混音</button></div></div>');
  setupDrop('masterFile');$('masterBack').onclick=mixPanel;
  $('useMaster').onclick=()=>action($('useMaster'),()=>historyAction('导入成品混音',async()=>{
    const f=$('masterFile').files[0],buf=await decode(f);
    if(Math.abs(buf.duration-state.duration)>.5&&$('masterFile').dataset.accepted!==f.name){
      $('masterFile').dataset.accepted=f.name;
      throw Error('混音与歌曲相差 '+Math.abs(buf.duration-state.duration).toFixed(1)+' 秒，超出部分将截断，不足部分将留白。再次点击确认应用。');
    }
    const master=track('成品混音 · '+base(f),'成品混音',buf);
    master.solo=true;master.master=true;
    for(const t of state.tracks){t.solo=false;if(t.master)t.mute=true}
    state.tracks.splice(1,0,master);seek(current());mixPanel();
  }));
}
function renderTracks(){
  if($('vfUpgrade'))vfUpgradeRefresh();
  if($('guideMute'))$('guideMute').textContent=state.tracks.some(t=>t.guide&&!t.mute)?'静音全部提示轨':'打开和声导音';
  $('tracks').innerHTML=state.tracks.map((t,i)=>{
    const c=clipColor(t);
    return '<div class="track '+(audible(t)?'':'silent')+'" style="--c:'+c+'"><div class="between top"><span class="mxIndex">'+pad(i+1)+'</span><div class="trackTitle" title="'+esc(t.name)+'"><span class="pip" style="--c:'+c+'"></span><strong>'+esc(t.name)+'</strong></div><span class="mxMeter" aria-hidden="true"></span>'+
      '<div class="row mxButtons">'+auButton(t,true)+rackTrackButton(t,i)+'<button data-f="mute" class="chip '+(t.mute?'on':'')+'" aria-pressed="'+t.mute+'">静音</button><button data-f="solo" class="chip '+(t.solo?'on':'')+'" aria-pressed="'+t.solo+'">独听</button>'+
      (i||state.freeTimeline&&state.tracks.length>1?'<button data-f="del" class="icon" aria-label="移除音轨" title="移除音轨">'+icon('trash')+'</button>':'')+'</div></div>'+
      '<div class="row"><div class="slider row flex"><input aria-label="'+esc(t.name)+' 音量" type="range" min="0" max="150" value="'+Math.round(t.volume*100)+'"><output>'+Math.round(t.volume*100)+'%</output></div>'+
      (i||state.freeTimeline?'<label class="inline hint">偏移<input type="number" class="adjust" aria-label="'+esc(t.name)+' 偏移毫秒" min="-'+Math.ceil(trackDuration(t)*1000)+'" max="'+Math.floor(state.duration*1000)+'" step="1" value="'+Math.round(t.offset*1000)+'">ms</label>':'<small>'+mmss(t.buffer.duration+.001)+'</small>')+'</div>'+trackStyleControl(t,i)+'</div>';
  }).join('');
  bindTrackStyles();
  for(const b of all('[data-au-track]',$('tracks')))b.onclick=()=>openAutomation(state.tracks.find(t=>t.id===+b.dataset.auTrack),'mix');
  for(const b of all('[data-open-rack]',$('tracks')))b.onclick=()=>rackPanel(state.tracks[+b.dataset.openRack]);
  all('.track',$('tracks')).forEach((row,i)=>{
    const t=state.tracks[i],range=row.querySelector('input[type=range]');rangeFill(range);
    range.oninput=()=>{if(!editHistory.pending)historyBegin('调整音量');t.volume=+range.value/100;row.querySelector('output').value=range.value+'%';rangeFill(range);updateGains()};
    range.onchange=()=>historyCommit();
    const adjust=row.querySelector('.adjust');
    if(adjust)adjust.onchange=()=>historyAction('调整音轨偏移',()=>{
      moveTrackOffset(t,(+adjust.value||0)/1000);adjust.value=Math.round(t.offset*1000);
      seek(current());
    });
    all('[data-f]',row).forEach(btn=>btn.onclick=()=>{
      const f=btn.dataset.f;
      if(f==='del'){
        if(btn.dataset.confirm!=='1'){btn.textContent='移除';btn.classList.add('danger');btn.dataset.confirm='1';setTimeout(renderIfOpen,2200);return}
        historyAction('移除音轨',()=>{const at=current();stopSources();state.tracks.splice(i,1);if(room.captureTrack===t.id)room.captureTrack=null;lastPixel=-1;seek(at)});
      }else{
        historyAction(f==='mute'?'切换静音':'切换独听',()=>{t[f]=!t[f];if(f==='solo'&&t.solo)t.mute=false;if(f==='mute'&&t.mute)t.solo=false});
      }
      updateGains();renderTracks();
    });
  });
  renderMixerStrips();
}
function renderIfOpen(){if($('tracks'))renderTracks()}
function inferStemRole(n){return (/低和声|和声低|low[ _-]?harm/i.test(n)?'和声低':/和声高|高和声|high[ _-]?harm/i.test(n)?'和声高':/叠唱右|double[ _-]?r/i.test(n)?'叠唱右':/叠唱|double/i.test(n)?'叠唱左':/和声|harm|back/i.test(n)?'和声':/ad.?lib|点缀/i.test(n)?'Ad-lib':/伴奏|beat|instr/i.test(n)?'伴奏':'主唱')}
function newTracks(){
  modal('添加音轨','<div class="stack">'+dropZone('stemFiles',audioAccept,'选择一条或多条音轨','可一次导入多个人声文件','plus',true)+
    '<label class="field">声部<select id="stemRole"><option value="">按文件名识别</option>'+roleOptions()+'<option>伴奏</option></select></label>'+
    (state.vocalPlan?.players.length>1?'<label class="field">人声轨分配<select id="stemSinger">'+vocalOptions(state.vocalPlan,'',true)+'<option value="pair">按人声轨顺序分配给 '+state.vocalPlan.players.map(p=>p.id).join('、')+'</option></select></label>':'')+
    '<label class="field">对齐位置<select id="stemStart"><option value="0">从歌曲起点</option><option value="'+state.time+'">从当前播放位置 '+mmss(state.time)+'</option></select></label>'+
    '<p class="hint">'+(state.freeTimeline?'时间线会随导入内容延长，最长 60 分钟。':'音轨共用第一条歌曲的时间线，超出歌曲时长的部分不会播放。')+'</p>'+errBox+
    '<div class="foot"><button class="secondary" id="backMix">返回</button><button id="acceptStems" class="primary">添加到混音</button></div></div>');
  setupDrop('stemFiles');$('backMix').onclick=mixPanel;
  $('acceptStems').onclick=()=>action($('acceptStems'),()=>historyAction('添加音轨',async()=>{
    const arr=Array.from($('stemFiles').files),offset=+$('stemStart').value;
    if(!arr.length)throw Error('请先选择音频。');
    const tracks=[];
    for(const f of arr){
      const n=base(f),r=$('stemRole').value||inferStemRole(n);
      const tr=track(n,r,await decode(f),.85,false,offset);
      if(voiceEligible(tr)&&$('stemSinger')){
        const mode=$('stemSinger').value;
        tr.singer=safeSinger(mode==='pair'?state.vocalPlan.players[tracks.filter(voiceEligible).length]?.id:mode);
      }
      tracks.push(tr);
    }
    extendForSources(tracks);state.tracks.push(...tracks);seek(current());
    if(!$('recordRoom').hidden){$('panel').close();toast('已添加 '+tracks.length+' 条音轨');return}
    mixPanel();
  }));
}
$('mixBtn').onclick=mixPanel;
function resetPhoto(){
  if(state.photoURL)URL.revokeObjectURL(state.photoURL);
  state.photoURL=null;state.photo=null;applyAlbumCover();
}
function removeClip(){
  const v=$('clip');v.pause();v.hidden=true;v.removeAttribute('src');v.load();
  if(state.clip)URL.revokeObjectURL(state.clip.url);
  state.clip=null;
}
function stopCamera(){
  state.cam?.getTracks().forEach(t=>t.stop());state.cam=null;
  $('camera').srcObject=null;$('camera').hidden=true;$('cameraBtn').lastElementChild.textContent='开启摄像头';
  syncClip();
}
function syncClip(){
  const c=state.clip,v=$('clip');
  if(!c)return;
  const hit=clipVideoHit(c,state.time),local=clipVideoTime(c,state.time,hit),active=!state.cam&&local!=null;
  if(v.hidden===active)v.hidden=!active;
  if(!active){if(!v.paused)v.pause();return}
  const rate=state.rate*(hit?.rate??1),follow=rate>=.25&&rate<=4;
  // Chromium cannot run HTML video backwards. Step it on the same source
  // clock used by the offline frame reader instead of letting it run ahead.
  if(follow&&v.playbackRate!==rate)v.playbackRate=rate;
  if(Math.abs(v.currentTime-local)>(state.playing&&follow?.12:.025))v.currentTime=local;
  if(state.playing&&follow&&v.paused)v.play().catch(()=>{});
  if((!state.playing||!follow)&&!v.paused)v.pause();
}
async function useMedia(blob,start=0,mirror=false,linkedTrack=null){
  const url=URL.createObjectURL(blob);
  try{
    if(blob.type.startsWith('video/')||/\.(mp4|mov|webm|m4v)$/i.test(blob.name||'')){
      const temp=document.createElement('video');temp.muted=true;temp.preload='metadata';
      await new Promise((ok,bad)=>{temp.onloadedmetadata=ok;temp.onerror=bad;temp.src=url});
      const lead=linkedTrack?(linkedTrack.clipOrigin??linkedTrack.offset)-start:0;
      const duration=linkedTrack?linkedTrack.buffer.duration+Math.max(0,lead):(Number.isFinite(temp.duration)?temp.duration:state.duration);
      stopCamera();removeClip();state.clip={url,blob,start,duration,lead,mirror,track:linkedTrack};
      $('clip').classList.toggle('mirror',mirror);$('clip').src=url;$('clip').onloadeddata=syncClip;syncClip();
    }else{
      const img=new Image();img.src=url;await img.decode();
      stopCamera();removeClip();resetPhoto();state.photoURL=url;state.photo=blob;$('portrait').alt='自定义照片';$('portrait').src=url;await $('portrait').decode();
    }
  }catch{URL.revokeObjectURL(url);throw Error('无法读取该画面，请尝试 JPG、PNG 或 H.264 视频。')}
}
$('cameraBtn').onclick=async()=>{
  if(state.cam){stopCamera();return}
  $('cameraBtn').disabled=true;
  try{
    const media=await camGetStream(camPrefs);
    if(room.active){if(!state.recording&&!state.cam&&!room.pendingCam)cameraPreview(media);else stopStream(media);return}
    state.cam=media;$('camera').style.transform=camPrefs.mirror?'scaleX(-1)':'none';$('camera').srcObject=media;$('camera').hidden=false;$('cameraBtn').lastElementChild.textContent='关闭摄像头';
    media.getVideoTracks()[0].onended=stopCamera;syncClip();
  }catch{toast('未能开启摄像头，请检查设备及浏览器授权。也可以更换本地图片或视频。')}
  finally{$('cameraBtn').disabled=false}
};
$('photoBtn').onclick=()=>{
  const restore=librarySongs().some(s=>s.id===state.libraryId&&s.cover)?'恢复专辑封面':'恢复默认人像';
  modal('封面与画面','<div class="stack"><p class="hint">照片会铺满画面。视频从歌曲起点同步播放，仅使用画面，原声可以在声部混音里单独导入。</p><button class="secondary" id="chooseMedia">'+icon('photo')+'选择照片或视频</button>'+
    (state.clip?'<button class="secondary" id="clearClip">移除人像视频</button>':'')+
    '<button id="defaultPhoto" class="secondary">'+restore+'</button>'+errBox+'</div>');
  $('chooseMedia').onclick=()=>$('photoInput').click();
  if($('clearClip'))$('clearClip').onclick=()=>{historyAction('移除人像视频',()=>{removeClip();closePanel()})};
  $('defaultPhoto').onclick=()=>{historyAction(restore,()=>{stopCamera();removeClip();resetPhoto();closePanel()})};
};
$('photoInput').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;e.target.value='';
  try{await historyAction('更换人像',()=>useMedia(f));closePanel();toast('人像画面已更新')}catch(e){fail(e.message)}
};
