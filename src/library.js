// Public reference links never supply audio. Decode only bundled or selected files.
const localSongPacks=[];
// This display follows the original recording clock, even if the user
// changes the practice metronome. Use only bundled scores or local analysis.
let lastStrip='';
function harmonyAt(t){
  const song=demo.library.find(s=>s.id===state.libraryId)||singleRecords.get(state.libraryId)?.song;
  if(!song?.score)return null;
  const {notes,chords,step,repeat}=song.score;
  const section=song.sections.findLast(s=>s.start<=t)?.name||'';
  const starts=song.score.starts;
  let i=-1;
  if(starts?.length){
    let end=starts.length;
    while(end-i>1){const mid=(i+end)>>1;if(starts[mid]<=t)i=mid;else end=mid}
  }else i=Math.floor((t-song.offset)*song.bpm/(60*step));
  const chord=i<0?'将入 '+chords[0]:chords[repeat?i%chords.length:i]||'—';
  function pitch(list){
    let a=-1,b=list.length;
    while(b-a>1){const k=(a+b)>>1;if(list[k][0]<=t)a=k;else b=k}
    if(a<0||t>=list[a][0]+list[a][1])return '—';
    const n=list[a][2];
    return ['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][n%12]+(Math.floor(n/12)-1);
  }
  return [section,chord,pitch(notes.high),pitch(notes.low)];
}
function paintHarmonyStrip(){
  const strip=$('harmonyStrip'),values=harmonyAt(state.time);
  if(strip.hidden!==!values)strip.hidden=!values;
  if(strip.hidden)return;
  const key=values.join('/');
  if(key===lastStrip)return;
  lastStrip=key;
  ['sectionName','chordName','highPitch','lowPitch'].forEach((id,k)=>$(id).textContent=values[k]);
}
function librarySongs(){
  const songs=Array.isArray(demo.library)?demo.library:demo.library?.songs||[];
  return [...songs,...localSongPacks];
}
// Versions have independent project IDs, clocks, audio and lyric corrections.
function libraryPrimaryId(id){return singleRecords.get(id)?.versionOf||demo.library.find(s=>s.id===id)?.versionOf||id}
function libraryUniqueSongs(songs){
  return [...libraryDirectSongs(songs),...libraryAlbumGroups(songs).flatMap(g=>g.songs)];
}
function libraryRecent(){
  try{
    const a=JSON.parse(localStorage.getItem('rapsync.library.recent.v1')||'[]');
    return Array.isArray(a)?[...new Set(a.filter(x=>typeof x==='string').map(libraryPrimaryId))]:[];
  }catch{return[]}
}
function libraryRemember(id){
  id=libraryPrimaryId(id);
  if(!id)return;
  try{
    localStorage.setItem('rapsync.library.recent.v1',JSON.stringify([id,...libraryRecent().filter(x=>x!==id)].slice(0,8)));
  }catch{}
}
function libraryAlbumKey(song){
  const album=String(song?.album||song?.title||'未命名');
  return libraryIsAlbumSong(song)?'album:'+album:'single:'+String(song?.id||album)+'|'+String(song?.artist||'');
}
function libraryIsAlbumSong(song){return song?.collectionType==='album'||song?.collectionType==='album-track'}
function libraryHasAudio(song){
  const t=song?.tracks?.[0];return !!(t?.data||t?.file||t?.localFile);
}
function libraryKeyLabel(song){
  return (song?.key||'待识别')+(song?.key&&song.scale==='minor'&&!/m/i.test(song.key)?'m':'');
}
function libraryTrackLabel(song){
  if(!libraryHasAudio(song))return '待补音源';
  const count=librarySongs().filter(s=>s.versionOf===song.id&&libraryHasAudio(s)).length+1;
  return song.tracks.length+' 轨'+(count>1?' · '+count+' 版':'');
}
function libraryAlbumLabel(g){return g.songs.length+' 首 · '+g.songs.filter(libraryHasAudio).length+' 首有音轨'}
function libraryAlbumGroups(songs){
  const map=new Map();
  for(const song of songs){
    if(song.versionOf||!libraryIsAlbumSong(song))continue;
    const key=libraryAlbumKey(song);
    let group=map.get(key);
    if(!group){group={key,title:String(song.album||song.title||'未命名'),songs:[],artists:[],cover:'',metadataOnly:true};map.set(key,group)}
    const duplicate=group.songs.findIndex(x=>x.title===song.title);
    const hasAudio=song.tracks?.some(t=>t.data||t.file||t.localFile);
    if(duplicate>=0){
      const old=group.songs[duplicate],oldAudio=old.tracks?.some(t=>t.data||t.file||t.localFile);
      if(hasAudio&&!oldAudio)group.songs[duplicate]=song;
    }else group.songs.push(song);
    if(song.artist&&!group.artists.includes(song.artist))group.artists.push(song.artist);
    if(!group.cover&&song.cover)group.cover=song.cover;
    group.metadataOnly=group.metadataOnly&&!!song.metadataOnly;
  }
  return [...map.values()].map(group=>({...group,artist:[...new Set(group.artists.flatMap(a=>a.split(/\s*\/\s*/)))].join(' / ')}));
}
function libraryAlbumMenu(songs,query='',artist='all',lyrics='all',mode='all'){
  const recent=libraryRecent(),q=query.trim().toLowerCase();
  const groups=libraryAlbumGroups(songs).filter(group=>{
    const text=(group.title+' '+group.artist+' '+group.songs.map(s=>s.title+' '+(s.key||'')).join(' ')).toLowerCase();
    const hasLyrics=group.songs.some(s=>!!s.lyrics?.trim());
    const isFavorite=group.songs.some(s=>songIsFavorite(s.id));
    const isRecent=group.songs.some(s=>recent.includes(s.id));
    return (mode==='all'||mode==='audio'&&group.songs.some(libraryHasAudio)||mode==='recent'&&isRecent||mode==='favorite'&&isFavorite)&&(!q||text.includes(q))&&
      (artist==='all'||group.songs.some(s=>String(s.artist||'').split(/\s*\/\s*/).includes(artist)))&&
      (lyrics==='all'||hasLyrics);
  }).sort((a,b)=>{
    const ra=Math.min(...a.songs.map(s=>{const i=recent.indexOf(s.id);return i<0?999:i}));
    const rb=Math.min(...b.songs.map(s=>{const i=recent.indexOf(s.id);return i<0?999:i}));
    return ra-rb;
  });
  if(!groups.length)return '<div class="libEmpty">'+icon(mode==='favorite'?'heart':'search')+(mode==='favorite'&&!query&&!studioSelection('songs').length?'点专辑里的爱心，把常练的歌放到这里。':'没有符合条件的专辑，试试其他关键词或筛选条件。')+'</div>';
  return groups.map(group=>{
    const favorite=group.songs.some(s=>songIsFavorite(s.id));
    const count=libraryAlbumLabel(group);
    return '<button class="libAlbum" data-album="'+esc(encodeURIComponent(group.key))+'" title="'+esc(group.title+' · '+group.artist)+'">'+
      '<span class="libAlbumArt">'+(group.cover?'<img class="libAlbumCover" alt="" loading="lazy">':icon('albums'))+(favorite?'<i class="libHeart">'+icon('heart')+'</i>':'')+'</span>'+
      '<span class="libSongTop"><b>'+esc(group.title)+'</b></span><small class="libPerson">'+esc(group.artist||'合拍曲库')+'</small>'+
      '<small class="libTempo">'+esc(count)+'</small></button>';
  }).join('');
}
function libraryMenu(songs,selected,query='',artist='all',lyrics='all',mode='all'){
  const recent=libraryRecent(),q=query.trim().toLowerCase();
  const list=songs.filter(s=>{
    const text=(s.title+' '+(s.artist||'')+' '+(s.album||'')+' '+(s.key||'')).toLowerCase();
    const hasLyrics=!!s.lyrics?.trim();
    return (mode==='all'||mode==='audio'&&libraryHasAudio(s)||mode==='recent'&&recent.includes(s.id)||mode==='favorite'&&songIsFavorite(s.id))&&(!q||text.includes(q))&&(artist==='all'||String(s.artist||'').split(/\s*\/\s*/).includes(artist))&&(lyrics==='all'||hasLyrics);
  }).sort((a,b)=>{
    const ra=recent.indexOf(a.id),rb=recent.indexOf(b.id);
    return (ra<0?999:ra)-(rb<0?999:rb);
  });
  if(!list.length)return '<div class="libEmpty">'+icon(mode==='favorite'?'heart':'search')+(mode==='favorite'&&!query&&!studioSelection('songs').length?'点歌曲旁的爱心，把常练的歌放到这里。':'没有符合条件的曲目，试试其他关键词或筛选条件。')+'</div>';
  return list.map(s=>{
    const i=songs.indexOf(s),has=!!s.lyrics?.trim(),favorite=songIsFavorite(s.id);
    return '<button class="libSong" data-song-id="'+esc(s.id)+'" data-song="'+i+'" aria-pressed="'+(s===selected||s.id===selected?.versionOf)+'" title="'+esc([s.title,s.artist||'合拍曲库',s.album!==s.title?s.album:''].filter(Boolean).join(' · '))+'">'+
      '<span class="libArt">'+((demo.library.includes(s)||isPersonalSong(s))&&s.cover?'<img class="libSongCover" alt="" loading="lazy">':icon('albums'))+
      (favorite?'<i class="libHeart">'+icon('heart')+'</i>':'')+'</span>'+
      '<span class="libSongTop"><b>'+esc(s.title)+'</b>'+(s.id===libraryPrimaryId(state.libraryId)?'<i title="当前歌曲">'+icon('meters')+'</i>':'')+'</span>'+
      '<small class="libPerson">'+esc(s.artist||'合拍曲库')+'</small><small class="libTempo">'+esc(libraryKeyLabel(s)+' · '+singleTempoText(s)+' · '+mmss(s.duration))+'</small>'+
      '<span class="libSongMeta '+(has?'hasLyrics':'needsLyrics')+'">'+esc(libraryWordLabel(s))+' · '+libraryTrackLabel(s)+'</span></button>';
  }).join('');
}
function libraryEntry(){
  const songs=libraryUniqueSongs(librarySongs());
  const summary=songs.map(s=>s.title).join(' / ')||'选择本地曲目包';
  return '<button id="openLibrary" class="libEntry">'+icon('music')+'<span><b>合拍曲库'+(songs.length?' · '+songs.length+' 首':'')+'</b><small>'+esc(summary)+'</small></span><span>选曲 ›</span></button>';
}
function librarySections(song){
  const sections=Array.isArray(song.sections)?song.sections:[];
  return sections.map(s=>Array.isArray(s)?{start:s[0],name:s[1],tip:s[2]}:s)
    .filter(s=>s&&Number.isFinite(s.start)&&s.start>=0&&(!song.duration||s.start<song.duration))
    .sort((a,b)=>a.start-b.start);
}
function libraryRaw(song){
  if(typeof song.raw==='string'&&song.raw.trim())return song.raw;
  return librarySections(song).flatMap(s=>[
    stamp(s.start)+'[主唱]'+[s.name,s.lead||s.tip].filter(Boolean).join(' · '),
    s.harmony&&stamp(s.start)+'[和声]'+s.harmony,
    s.adlib&&stamp(s.start)+'[Ad-lib]'+s.adlib
  ].filter(Boolean)).join('\n');
}
function libraryFileName(name){return String(name).split(/[\\/]/).pop().normalize('NFC').toLowerCase()}
function libraryValidate(song){
  const validText=v=>typeof v==='string'&&v.trim()&&v.length<=120;
  if(!song||!validText(song.id)||!validText(song.title)||!Number.isFinite(song.bpm)||song.bpm<30||song.bpm>300||
    !Number.isFinite(song.duration)||song.duration<=0||song.duration>3600||
    (song.offset!=null&&!Number.isFinite(song.offset))||(song.raw!=null&&typeof song.raw!=='string')||
    (song.lyrics!=null&&typeof song.lyrics!=='string')||(song.presetId!=null&&!validText(song.presetId))||
    !Array.isArray(song.tracks)||song.tracks.length>24)throw Error('请检查曲目包的曲名、编号、速度、时长和音轨列表。');
  for(const [i,t] of song.tracks.entries()){
    if(!t||!validText(t.name)||!validText(t.role)||(i===0&&t.role!=='伴奏')||
      (t.data!=null&&typeof t.data!=='string')||(t.file!=null&&typeof t.file!=='string')||
      (t.volume!=null&&!Number.isFinite(t.volume))||(t.offset!=null&&!Number.isFinite(t.offset))||
      (i>0&&!t.data&&!t.file&&!(isPersonalSong(song)&&t.localFile instanceof Blob)&&!song.metadataOnly))throw Error('曲目包第 '+(i+1)+' 轨缺少音源或声部。第一轨须为伴奏。');
  }
  if(song.metadataOnly&&song.tracks.length!==1)throw Error('分析曲目只能保留一条待导入伴奏轨。');
  if(song.sections!=null&&(!Array.isArray(song.sections)||song.sections.length>500))throw Error('请检查曲目包的段落列表。');
  parseLyrics(libraryRaw(song),song.duration);
  if(song.lyrics)parseLyrics(song.lyrics,song.duration);
}
async function libraryReadPack(fileList){
  const files=Array.from(fileList),json=files.filter(f=>/\.json$/i.test(f.name));
  if(json.length!==1)throw Error('请同时选择一个曲目 JSON 和它引用的本地音轨。');
  if(json[0].size>128*1024*1024)throw Error('曲目 JSON 过大，请将音轨作为单独文件导入。');
  let doc;
  try{doc=JSON.parse((await json[0].text()).replace(/^\uFEFF/,''))}catch{throw Error('无法解析曲目 JSON。')}
  const entries=Array.isArray(doc)?doc:Array.isArray(doc?.songs)?doc.songs:[doc];
  if(!entries.length||entries.length>100)throw Error('每次可打开 1 至 100 首曲目。');
  const byName=new Map();
  for(const f of files){
    const key=libraryFileName(f.name);
    if(byName.has(key))throw Error('存在同名文件，请给每条音轨使用不同的文件名。');
    byName.set(key,f);
  }
  const additions=[];
  for(const song of entries){
    if(!song||typeof song!=='object')throw Error('曲目 JSON 中有无效条目。');
    if(song.lyricsFile){
      const lrc=byName.get(libraryFileName(song.lyricsFile));
      if(!lrc)throw Error('请一并选择歌词文件「'+song.lyricsFile+'」。');
      song.lyrics=await textFile(lrc);
    }
    libraryValidate(song);
    if([...librarySongs(),...additions].some(s=>s.id===song.id))throw Error('曲目编号「'+song.id+'」已在当前曲库中。');
    for(const t of song.tracks){
      delete t.localFile;
      if(t.file&&!t.data){
        t.localFile=byName.get(libraryFileName(t.file));
        if(!t.localFile)throw Error('缺少「'+t.file+'」，请与 JSON 一起选择。');
      }
    }
    additions.push(song);
  }
  localSongPacks.push(...additions);
  return additions[0].id;
}
// Immutable built-in audio is safe to share across independent projects.
// No strong reference outlives an open project, its undo stack or an active
// decode. Files selected by the user keep their normal independent import.
const libraryPcm67=new WeakMap();
async function libraryDecode(t){
  if(t.localFile||!t.data||typeof WeakRef!=='function')return libraryDecodeSource67(t);
  const prev=libraryPcm67.get(t);
  if(prev?.key===t.data){
    const cached=prev.buffer?.deref();
    if(cached)return cached;
    if(prev.job)return prev.job;
  }
  const entry={key:t.data,job:libraryDecodeSource67(t)};
  libraryPcm67.set(t,entry);
  try{
    const buffer=await entry.job;
    entry.buffer=new WeakRef(buffer);
    return buffer;
  }finally{
    entry.job=null;
    if(!entry.buffer&&libraryPcm67.get(t)===entry)libraryPcm67.delete(t);
  }
}
async function libraryDecodeSource67(t){
  if(t.localFile)return decode(t.localFile);
  if(!t.data)throw Error('请先为这首歌选择等长伴奏。');
  try{
    let encoded=t.data;
    if(encoded.startsWith('local-media:')){
      const key=encoded.slice(12);
      if(!/^album_[a-z0-9_]{1,45}_[0-9]{2}\.(bed|vocal|high|low)$/.test(key)||
        !demo.library.some(s=>s.localSession&&s.id===key.split('.')[0]&&s.tracks.includes(t)))throw Error('无效音轨');
      const node=document.getElementById(encoded);
      if(node)encoded=node.textContent.trim();
      else{
        if(!nativeDesktop||location.origin!=='https://rapsync.local')throw Error('无法读取本机音轨');
        const response=await fetch('/local-media/'+key,{cache:'no-store'});
        if(!response.ok||response.headers.get('Content-Type')!=='audio/mpeg')throw Error('读取本机音轨失败');
        return await ac.decodeAudioData(await response.arrayBuffer());
      }
    }
    const data=encoded.replace(/^data:audio\/[^,]*;base64,/i,'');
    const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    return await ac.decodeAudioData(bytes.buffer);
  }catch{throw Error('无法解码「'+t.name+'」，请检查曲目包音源。')}
}
// Preserve the grid and the project's exact first-track length. A small
// encoder delay at the tail is handled without stretching or shifting notes.
function libraryFitBed(audio,duration){
  const diff=audio.duration-duration;
  if(Math.abs(diff)>.75)throw Error('伴奏与导板相差 '+Math.abs(diff).toFixed(2)+' 秒，请使用与导板同版、同起点的伴奏（误差不超过 0.75 秒）。');
  const frames=Math.round(duration*audio.sampleRate);
  if(frames===audio.length)return audio;
  const bed=ac.createBuffer(audio.numberOfChannels,frames,audio.sampleRate);
  for(let ch=0;ch<audio.numberOfChannels;ch++)bed.copyToChannel(audio.getChannelData(ch).subarray(0,frames),ch);
  return bed;
}
function libraryMergeLyrics(lyrics,cues,duration,partial=false){
  const sung=parseLyrics(lyrics,duration);
  if(!sung.length)throw Error('未找到可显示的歌词，请检查歌词文件。');
  const backing=parseLyrics(cues,duration).map(g=>({time:g.time,parts:g.parts.filter(v=>
    v.role!=='主唱'||partial&&(g.time<sung[0].time-1||g.time>sung.at(-1).time+2))})).filter(g=>g.parts.length);
  const combined=[...sung,...backing].sort((a,b)=>a.time-b.time);
  return toLRC(parseLyrics(toLRC(combined),duration));
}
async function loadLibrarySong(song,options={}){if(options.initial)return loadLibrarySongRaw(song,options);return historyAction('载入《'+song.title+'》',()=>loadLibrarySongRaw(song,options))}
async function loadLibrarySongRaw(song,{bedFile,lyricFile,restoreBed=false,display,at=0,initial=false,fresh=false}={}){
  libraryValidate(song);
  const same=!fresh&&state.libraryId===song.id&&state.tracks.length>0;
  const duration=same?state.duration:song.duration;
  const cueSheet=libraryRaw(song);
  const lyrics=lyricFile&&display!=='cues'?prepareLibraryWords(song,await textFile(lyricFile)).raw:song.lyrics;
  const mode=(fresh&&display==='keep'?null:display)||(same&&!lyricFile?'keep':lyrics?'both':'cues');
  if((mode==='both'||mode==='lyrics')&&!lyrics?.trim())throw Error('请先选择本地歌词。');
  const raw=mode==='keep'?state.raw:mode==='lyrics'?lyrics:mode==='both'?libraryMergeLyrics(lyrics,cueSheet,duration,!lyricFile&&song.lyricStatus==='partial'):cueSheet;
  const groups=parseLyrics(raw,duration);
  if(mode==='lyrics'&&!groups.length)throw Error('未找到可显示的歌词，请检查歌词文件。');
  const first=song.tracks[0]||{name:'伴奏',role:'伴奏',volume:.82};
  let audio;
  if(!same||bedFile||restoreBed){
    let source;
    if(bedFile)source=await decode(bedFile);
    else if(song.metadataOnly&&!first.data&&!first.localFile)source=ac.createBuffer(2,Math.max(1,Math.round(duration*ac.sampleRate)),ac.sampleRate);
    else source=await libraryDecode(first);
    audio=libraryFitBed(source,duration);
  }
  if(same){
    // Swapping a bed or lyric file on the current song never drops recordings.
    if(audio){
      state.tracks[0].buffer=audio;
      state.tracks[0].name=bedFile?'伴奏 · '+base(bedFile):first.name;
    }
    if(raw!==state.raw){
      state.raw=raw;state.groups=groups;state.filter='';state.loop=false;
    }
    seek(at);paintSong();
  }else{
    const tracks=[track(bedFile?'伴奏 · '+base(bedFile):first.name,'伴奏',audio,clamp(first.volume??.82,0,1.5),!!first.mute)];
    const rest=song.tracks.slice(1),decoded=new Array(rest.length);
    // Two lanes at most, with stable track order and bounded compressed I/O.
    let next=0;
    const worker=async()=>{while(next<rest.length){
      const slot=next++;decoded[slot]=await libraryDecode(rest[slot]);
    }};
    await Promise.all(Array.from({length:Math.min(2,rest.length)},worker));
    for(const [slot,t] of rest.entries()){
      const buffer=decoded[slot];
      const item=track(t.name,t.role,buffer,clamp(t.volume??.6,0,1.5),!!t.mute,Number.isFinite(t.offset)?t.offset:0);
      item.guide=!!t.guide;
      tracks.push(item);
    }
    if(!initial)await flushLocalProject();
    newSession(initial?'home':fresh?'open':'browse');
    setSong({title:song.title,artist:String(song.artist||'合拍曲库'),bpm:song.bpm,raw,tracks,duration,
      time:clamp(at,0,duration),demo:false,libraryId:song.id,beatOffset:song.offset||0,tempoMap:demo.library.includes(song)?song.tempoMap:null,mixProfile:song.presetId||null,vocalPlan:(demo.library.includes(song)||isPersonalSong(song))?song.vocalPlan:null,
      key:song.key||null,scale:song.scale==='minor'||song.scale!=='major'&&minorKey65(song.key)?'minor':'major',keySource:'library',keyConfidence:song.keyConfidence??1});
  }
  libraryRemember(song.id);
  applyAlbumCover(song);
  if(initial)return;
  $('panel').close();
  toast((same?'已更新':'已载入')+'《'+song.title+'》 · '+state.tracks.length+' 轨');
}
// The viewer only uses bundled release files. Browsing never changes the active project.
function showReleaseCover(song){
  const songs=all('#libGrid .libSong').map(b=>demo.library.find(s=>s.id===b.dataset.songId)).filter(s=>s?.cover);
  if(!songs.includes(song))songs.unshift(song);
  let pos=songs.indexOf(song);
  const viewer=document.createElement('dialog');
  viewer.className='releaseViewer';
  viewer.setAttribute('aria-labelledby','releaseName');
  viewer.innerHTML='<img class="releasePicture"><div class="releaseCaption"><div><strong id="releaseName"></strong><small id="releaseCredit"></small></div>'+
    (songs.length>1?'<button class="icon" aria-label="上一张封面" title="上一张封面（←）" data-step="-1">'+icon('back')+'</button>'+
    '<button class="icon" aria-label="下一张封面" title="下一张封面（→）" data-step="1">'+icon('back')+'</button>':'')+
    '<button class="icon" aria-label="关闭封面" title="关闭（Esc）" autofocus>'+icon('close')+'</button></div>';
  document.body.append(viewer);
  const paint=step=>{
    pos=(pos+step+songs.length)%songs.length;
    const s=songs[pos],img=viewer.querySelector('img');
    img.src=s.cover;img.alt='《'+s.album+'》封面';
    $('releaseName').textContent=s.album;
    $('releaseCredit').textContent=(s.title===s.album?'':s.title+' · ')+s.artist;
  };
  viewer.onclick=e=>{
    const b=e.target.closest('button');
    if(b?.dataset.step)paint(Number(b.dataset.step));
    else if(b||e.target===viewer)viewer.close();
  };
  viewer.onkeydown=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();e.stopPropagation();paint(e.key==='ArrowLeft'?-1:1);
    }
  };
  viewer.onclose=()=>viewer.remove();
  paint(0);viewer.showModal();
}
function libraryAlbumPanel(filters={}){
  let songs=libraryUniqueSongs(librarySongs()),groups=libraryAlbumGroups(songs),unique=songs;
  let {query='',artist='all',lyrics='all',mode='all'}=filters;
  const artistNames=[...new Set(songs.flatMap(s=>String(s.artist||'').split(/\s*\/\s*/).filter(Boolean)))].sort((a,b)=>a.localeCompare(b,'zh'));
  modal('合拍曲库','<div class="libPanel"><div class="libraryBrowser"><div class="libFiltersTop"><div class="libTabs">'+[['all','全部'],['audio','有音轨'],['favorite','收藏'],['recent','最近']].map(([id,title])=>'<button data-lib-mode="'+id+'">'+title+'</button>').join('')+'</div><div class="libViews"><button data-lib-view="grid" title="网格视图" aria-label="网格视图">'+icon('grid')+'</button><button data-lib-view="list" title="列表视图" aria-label="列表视图">'+icon('list')+'</button></div></div><div class="libBottomLinks"><button class="link" id="libraryBack">'+icon('upload')+'导入本地歌曲</button><button id="readSongPack" class="link">'+icon('folder')+'打开曲目包</button><input type="file" multiple hidden id="songPackFiles" accept=".json,.lrc,.txt,'+audioAccept+'"></div><div class="libFilters"><label class="libSearch">'+icon('search')+'<input id="libSearch" type="search" placeholder="搜索专辑、歌手或曲名" autocomplete="off"></label><label class="libFilterField"><select id="libArtist" aria-label="歌手"><option value="all">全部歌手</option>'+artistNames.map(a=>'<option value="'+esc(a)+'">'+esc(a)+'</option>').join('')+'</select></label><label class="libCheck"><input id="libLyricsOnly" type="checkbox">只看有歌词的集合</label></div><div class="libGrid" id="libGrid" aria-label="专辑列表"></div></div><div class="libraryDetail"><div class="libDetailScroll"><section class="libSheet libAlbumLanding"><div class="libHero"><i class="libDetailArt">'+icon('albums')+'</i><div class="libTitle"><h3>合拍曲库</h3><small>选一首歌开始录唱</small></div></div><p class="hint">点「有音轨」筛选能直接录唱的歌曲。进入专辑后，点选曲名查看音轨和分段录唱设置。</p>'+ingestLanding()+'<div class="singlePicker"><button class="chip" id="addSingle">'+icon('upload')+'快速添加单轨</button><input id="singleFile" hidden type="file" accept="'+audioAccept+'"><small>一轨即可入库，支持分析补全</small></div><div class="libAlbumStats"><b>'+unique.filter(libraryHasAudio).length+'</b><span>首有音轨</span><b>'+unique.length+'</b><span>首曲目</span></div></section></div></div>'+errBox+'<div class="foot"><button id="libSave" class="link" style="margin-right:auto">保存项目</button></div></div>',true);
  bindSinglePicker();
  $('libraryBack').onclick=importSong;$('libSave').onclick=()=>action($('libSave'),saveLocalAndNotify,'保存中…');$('readSongPack').onclick=()=>$('songPackFiles').click();
  $('songPackFiles').onchange=e=>{const files=Array.from(e.target.files);e.target.value='';if(files.length)action($('readSongPack'),async()=>libraryPanel(await libraryReadPack(files)),'读取中…')};
  let view=studioPreference('libraryView','grid')==='list'?'list':'grid';
  const refresh=()=>{
    const grid=$('libGrid'),recent=libraryRecent(),q=query.trim().toLowerCase();
    const groups=libraryAlbumGroups(songs).filter(g=>{
      const text=(g.title+' '+g.artist+' '+g.songs.map(s=>s.title).join(' ')).toLowerCase();
      const fav=g.songs.some(s=>songIsFavorite(s.id)),rec=g.songs.some(s=>recent.includes(s.id)),has=g.songs.some(s=>!!s.lyrics?.trim());
      return (mode==='all'||mode==='audio'&&g.songs.some(s=>libraryHasAudio(s)&&(!q||[s.title,s.artist,s.album].join(' ').toLowerCase().includes(q))&&(artist==='all'||s.artist.includes(artist))&&(lyrics==='all'||s.lyrics?.trim()))||mode==='favorite'&&fav||mode==='recent'&&rec)&&(!q||text.includes(q))&&(artist==='all'||g.songs.some(s=>String(s.artist||'').split(/\s*\/\s*/).includes(artist)))&&(lyrics==='all'||has);
    });
    const direct=libraryDirectSongs(songs).filter(s=>{
      const text=(s.title+' '+(s.artist||'')+' '+(s.album||'')+' '+(s.key||'')).toLowerCase(),fav=songIsFavorite(s.id),rec=recent.includes(s.id),has=!!s.lyrics?.trim();
      return (mode==='all'||mode==='audio'&&libraryHasAudio(s)||mode==='favorite'&&fav||mode==='recent'&&rec)&&(!q||text.includes(q))&&(artist==='all'||String(s.artist||'').split(/\s*\/\s*/).includes(artist))&&(lyrics==='all'||has);
    });
    grid.dataset.view=view;
    const albumHTML=groups.map(g=>'<button class="libAlbum" data-album="'+esc(encodeURIComponent(g.key))+'" title="'+esc(g.title+' · '+g.artist)+'"><span class="libAlbumArt">'+(g.cover?'<img class="libAlbumCover" alt="" loading="lazy">':icon('albums'))+'</span><span class="libSongTop"><b>'+esc(g.title)+'</b></span><small class="libPerson">'+esc(g.artist||'合拍曲库')+'</small><small class="libTempo">'+libraryAlbumLabel(g)+'</small></button>').join('');
    const directHTML=direct.length?direct.map((s,i)=>'<button class="libSong" data-single-id="'+esc(s.id)+'" title="'+esc([s.title,s.artist||'合拍曲库'].join(' · '))+'"><span class="libArt">'+(s.cover?'<img class="libSongCover" alt="" loading="lazy">':icon('music'))+'</span><span class="libSongTop"><b>'+esc(s.title)+'</b></span><small class="libPerson">'+esc(s.artist||'合拍曲库')+'</small><small class="libTempo">'+esc(libraryKeyLabel(s)+' · '+singleTempoText(s)+' · '+mmss(s.duration))+'</small><span class="libSongMeta '+(s.lyrics?.trim()?'hasLyrics':'needsLyrics')+'">'+esc(libraryWordLabel(s))+' · '+libraryTrackLabel(s)+'</span></button>').join(''):' ';
    grid.innerHTML=(albumHTML+directHTML).trim()||'<div class="libEmpty">没有符合条件的曲目。</div>';
    for(const img of all('img.libAlbumCover',grid)){const g=groups.find(x=>x.key===decodeURIComponent(img.closest('[data-album]').dataset.album));if(g)img.src=g.cover}
    for(const img of all('img.libSongCover',grid)){const s=direct.find(x=>x.id===img.closest('[data-single-id]').dataset.singleId);if(s)img.src=s.cover}
    for(const b of all('[data-lib-mode]'))b.setAttribute('aria-pressed',b.dataset.libMode===mode);for(const b of all('[data-lib-view]'))b.setAttribute('aria-pressed',b.dataset.libView===view);
  };
  $('libGrid').refreshImports=()=>{
    songs=libraryUniqueSongs(librarySongs());groups=libraryAlbumGroups(songs);
    const artists=$('libArtist'),known=new Set([...artists.options].map(o=>o.value));
    for(const s of songs)for(const a of (s.artist||'').split(/\s*\/\s*/))if(a&&!known.has(a)){artists.add(new Option(a,a));known.add(a)}
    const stats=all('.libAlbumStats b');if(stats.length===2){stats[0].textContent=songs.filter(libraryHasAudio).length;stats[1].textContent=songs.length}
    refresh();
  };
  $('libSearch').value=query;$('libArtist').value=artist;$('libLyricsOnly').checked=lyrics==='lyrics';$('libSearch').oninput=e=>{query=e.target.value;refresh()};$('libArtist').onchange=e=>{artist=e.target.value;refresh()};$('libLyricsOnly').onchange=e=>{lyrics=e.target.checked?'lyrics':'all';refresh()};
  for(const b of all('[data-lib-mode]'))b.onclick=()=>{mode=b.dataset.libMode;refresh()};for(const b of all('[data-lib-view]'))b.onclick=()=>{view=b.dataset.libView;storeStudioPreference('libraryView',view);refresh()};
  $('libGrid').onclick=e=>{const btn=e.target.closest?.('[data-album]');if(btn){const key=decodeURIComponent(btn.dataset.album),g=libraryAlbumGroups(songs).find(x=>x.key===key);if(g?.songs[0]){
      const term=query.trim().toLowerCase(),exact=term&&g.songs.find(s=>s.title.toLowerCase()===term);
      const visible=g.songs.filter(s=>(!term||s.title.toLowerCase().includes(term))&&(lyrics==='all'||s.lyrics?.trim())&&(artist==='all'||s.artist.includes(artist)));
      const chosen=exact||visible.find(libraryHasAudio)||visible[0]||g.songs.find(libraryHasAudio)||g.songs[0];
      libraryPanel(chosen.id,{albumKey:key,mode:mode==='audio'?'audio':'all'});
    }return}const single=e.target.closest?.('[data-single-id]');if(single)libraryPanel(single.dataset.singleId,{direct:true,mode:mode==='audio'?'audio':'all'})};refresh();
}
function libraryDirectSongs(songs){return songs.filter(s=>!s.versionOf&&!libraryIsAlbumSong(s));}
function libraryDirectMenu(songs,query='',artist='all',lyrics='all',mode='all'){
  const direct=libraryDirectSongs(songs);
  return libraryMenu(direct,null,query,artist,lyrics,mode);
}
function libraryPanel(selectedId=state.libraryId,filters={}){
  const every=librarySongs(),allSongs=libraryUniqueSongs(every);
  const grouped=filters.albumKey?libraryAlbumGroups(allSongs).find(g=>g.key===filters.albumKey)?.songs:null;
  const songs=grouped||(filters.direct?libraryDirectSongs(allSongs):allSongs);
  const preferred=every.find(s=>s.id===selectedId);
  const song=preferred&&songs.some(s=>s.id===libraryPrimaryId(selectedId))?preferred:songs.find(libraryHasAudio)||songs[0]||preferred||every[0];
  const familyId=libraryPrimaryId(song?.id),versions=every.filter(v=>v.id===familyId||v.versionOf===familyId);
  const editionPicker=versions.length>1?'<label class="libEdition"><span>录音版本</span><select id="libEdition" aria-label="录音版本">'+
    versions.map(v=>'<option value="'+esc(v.id)+'" '+(v===song?'selected':'')+'>'+esc(v.editionLabel||'原有编排')+' · '+mmss(v.duration)+(libraryHasAudio(v)?' · '+v.tracks.length+' 轨':'')+'</option>').join('')+'</select></label>':'';
  const same=!!song&&state.libraryId===song.id;
  const sections=song?librarySections(song):[];
  const first=song?.tracks?.[0];
  const hasBed=!!(first?.data||first?.localFile);
  const cues=song?libraryRaw(song):'';
  let at=same?current():0;
  let section=Math.max(0,sections.findLastIndex(s=>s.start<=at));
  let {query='',artist='all',lyrics='all',mode='all',scroll=0}=filters;
  let view=studioPreference('libraryView','grid')==='list'?'list':'grid';
  const artistNames=[...new Set(songs.flatMap(s=>String(s.artist||'').split(/\s*\/\s*/)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh'));

  const hasRelease=!!song&&(demo.library.includes(song)||isPersonalSong(song))&&!!song.cover;
  const artButton=hasRelease?'<button class="libDetailArt" aria-haspopup="dialog" aria-label="放大专辑封面" title="放大《'+esc(song.album)+'》封面"><img alt="">'+icon('expand')+'</button>':'<i class="libDetailArt">'+icon('albums')+'</i>';
  const releaseName=song?.editionSource||song?.album;
  const album=(hasRelease||isPersonalSong(song))&&releaseName&&releaseName!==song.title?'<small class="libRelease">'+esc('《'+releaseName+'》')+'</small>':'';
  const plan=hasRelease||isPersonalSong(song)?(same?state.vocalPlan:song.vocalPlan):null;
  const mixSummary=plan?.enabled&&(!same||!state.fx.rack)?(plan.players.length>2?plan.players.length+' 人分唱':plan.players.length===2?'双人分唱':'分段混音')+' · '+plan.rows.length+' 段':voiceById(same?state.mixProfile:song?.presetId)?.style;
  const metadata=song?[libraryKeyLabel(song),singleTempoText(song),mmss(song.duration),hasBed?song.tracks.length+' 轨':'需本地伴奏',mixSummary].filter(Boolean).map(esc).join(' · '):'';
  const tracks=song?song.tracks.map((t,i)=>'<span><i class="pip" style="--c:'+color(t.role)+'"></i>'+esc(!i&&!hasBed?'本地伴奏':t.name)+'</span>').join(''):'';
  const tiles=sections.map((s,i)=>'<button class="libPart" data-section="'+i+'" aria-pressed="'+(i===section)+'"><time>'+mmss(s.start)+'</time>'+esc(s.name||'段落 '+(i+1))+'</button>').join('');
  const localControl=(id,caption,types)=>'<label class="libFile">'+icon('upload')+'<span>'+caption+'</span><input type="file" id="'+id+'" accept="'+types+'"></label>';
  const wordsButton=originalWords.has(song)?'<button class="libFile" id="libraryWords">'+icon('edit')+'<span>'+(song.lyrics?'校对歌词':'粘贴歌词')+'</span></button>':'';
  const lyricTemplateButton=song&&!song.lyrics?.trim()&&song.lyricTemplate?'<button class="libFile" id="saveLyricTemplate">'+icon('download')+'<span>下载歌词模板</span></button>':'';
  const lyricSourceButton=librarySourceLink(song);
  const levelBack=filters.albumKey||filters.direct?'<button class="link" id="libraryHome">'+icon('back')+'全部专辑</button>':'';
  modal('合拍曲库','<div class="libPanel"><div class="libraryBrowser"><div class="libFiltersTop"><div class="libTabs">'+
    [['all','全部曲目'],['audio','有音轨'],['favorite','收藏'],['recent','最近']].map(([id,title])=>'<button data-lib-mode="'+id+'">'+title+'</button>').join('')+
    '</div><div class="libViews"><button data-lib-view="grid" title="封面视图" aria-label="封面视图">'+icon('grid')+'</button><button data-lib-view="list" title="列表视图" aria-label="列表视图">'+icon('list')+'</button></div></div><div class="libBottomLinks">'+levelBack+'<button class="link" id="libraryBack">'+icon('upload')+'导入本地歌曲</button><button id="readSongPack" class="link">'+icon('folder')+'打开曲目包</button><input type="file" multiple hidden id="songPackFiles" accept=".json,.lrc,.txt,'+audioAccept+'"></div>'+
    (song?'<div class="libFilters"><label class="libSearch">'+icon('search')+'<input id="libSearch" type="search" placeholder="搜索歌名、歌手、专辑或调式" autocomplete="off"></label><label class="libFilterField"><select id="libArtist" aria-label="歌手"><option value="all">全部歌手</option>'+artistNames.map(a=>'<option value="'+esc(a)+'">'+esc(a)+'</option>').join('')+'</select></label><label class="libCheck"><input id="libLyricsOnly" type="checkbox">只看已有歌词</label></div><div class="libGrid" id="libGrid" aria-label="曲目"></div></div>'+
      '<div class="libraryDetail"><div class="libDetailScroll"><section class="libSheet"><div class="libHero">'+artButton+'<div class="libTitle"><h3>'+esc(song.title)+'</h3><small>'+esc(song.artist||'合拍曲库')+'</small>'+album+(same?'<span>当前歌曲</span>':'')+'</div><button id="libFavorite" class="icon" aria-label="收藏歌曲">'+icon('heart')+'</button></div><small class="libFacts">'+metadata+'</small>'+editionPicker+
      (isPersonalSong(song)?ingestDetail(song):'')+
      (!isPersonalSong(song)&&song.lyricStatus==='draft'&&song.transcriptReview?'<p class="hint">本机转写 · 已对照线上歌词。点「校对歌词」可逐句定位待确认处。</p>':'')+
      (song.downloadEdition?'<p class="hint">分离伴奏已开启。参考人声和上下八度导音默认静音，可逐轨开启。调式、和弦与段落为估计。</p>':song.localSession?'<p class="hint">分离伴奏已开启。参考人声和两条练唱导音默认静音，可在音轨上单独开启。调式与和弦为估计。</p>':'')+
      (song.albumIntro?'<p class="hint albumIntro">'+esc(song.albumIntro)+'</p>':'')+
      (song.description||song.note?'<p class="hint">'+esc(song.description||song.note)+'</p>':'')+
      (song.analysis?'<div class="libAnalysis">'+[['分析',song.analysis.angle],['录唱',song.analysis.take],['混音',song.analysis.mix]].filter(([,v])=>v).map(([k,v])=>'<div><b>'+k+'</b><span>'+esc(v)+'</span></div>').join('')+'</div>':'')+
      (tracks?'<div class="libTracks">'+tracks+'</div>':'')+
      (sections.length?'<div class="libJumpHeading">从哪一段开始</div><div class="libJump" aria-label="选择起点">'+tiles+'</div><div id="libAdvice" aria-live="polite"></div>':'')+'</section>'+
      '<div class="libFiles">'+localControl('libraryBed',!hasBed&&!same?'请选择等长伴奏':'换用等长伴奏',audioAccept)+localControl('libraryLrc','换用本地歌词','.lrc,.txt')+wordsButton+lyricTemplateButton+lyricSourceButton+'</div>'+
      '<div class="row wrapRow hint"><label class="libDisplay">跟唱显示<select id="libDisplay"></select></label>'+
      (same&&hasBed?'<label><input type="checkbox" id="restoreBed"> 恢复曲库伴奏</label>':'')+'</div>'+
      '<p class="hint libCaution">'+(same?'更换伴奏或歌词会保留其他音轨与设置。':'切换歌曲会替换当前工程，请先保存录音。')+' 本地伴奏需同起点、等时长。</p></div>':
      '</div><div class="libraryDetail"><p class="hint">请同时选择曲目 JSON 和其中引用的音轨、歌词文件。</p>')+
    errBox+'<div class="foot"><button id="libSave" class="link" style="margin-right:auto">保存项目</button>'+(song?'<button class="secondary" id="libNewProject">新建歌曲项目</button><button class="primary" id="loadLibrarySong"></button>':'')+'</div></div></div>',true);
  $('libraryBack').onclick=importSong;
  if($('rebuildSingle'))$('rebuildSingle').onclick=()=>ingestRebuild(singleRecords.get(song.id));
  if($('analyzeSingle'))$('analyzeSingle').onclick=()=>singleReview(singleRecords.get(song.id));
  if($('libEdition'))$('libEdition').onchange=e=>libraryPanel(e.target.value,{albumKey:filters.albumKey,direct:filters.direct,query,artist,lyrics,mode,scroll:$('libGrid').scrollTop});
  if($('libraryHome'))$('libraryHome').onclick=()=>libraryAlbumPanel({mode:mode==='audio'?'audio':'all'});
  $('libSave').onclick=()=>action($('libSave'),saveLocalAndNotify,'保存中…');
  $('readSongPack').onclick=()=>$('songPackFiles').click();
  if($('libraryWords'))$('libraryWords').onclick=()=>{
    const saved={albumKey:filters.albumKey,direct:filters.direct,query,artist,lyrics,mode,scroll:$('libGrid').scrollTop};
    const controls=['libraryBed','libraryLrc'].map(id=>$(id).files);
    const restore=$('restoreBed')?.checked;
    libraryWordsEditor(song,()=>{
      libraryPanel(song.id,saved);
      ['libraryBed','libraryLrc'].forEach((id,i)=>{
        if(controls[i].length){$(id).files=controls[i];$(id).onchange()}
      });
      if($('restoreBed'))$('restoreBed').checked=!!restore;
      if(section>=0&&sections[section]?.start===at)document.querySelector('.libJump [data-section="'+section+'"]')?.click();
    });
  };
  if($('saveLyricTemplate'))$('saveLyricTemplate').onclick=()=>download(new Blob([song.lyricTemplate],{type:'text/plain;charset=utf-8'}),song.title+'_歌词模板.lrc');
  $('songPackFiles').onchange=e=>{
    const files=Array.from(e.target.files);e.target.value='';
    if(files.length)action($('readSongPack'),async()=>libraryPanel(await libraryReadPack(files)),'读取中…');
  };
  if(!song)return;
  const hero=document.querySelector('.libDetailArt');
  if(hasRelease){hero.querySelector('img').src=song.cover;hero.onclick=()=>showReleaseCover(song)}
  const refreshMenu=()=>{
    const grid=$('libGrid');if(!grid)return;
    const pos=grid.scrollTop;
    grid.dataset.view=view;
    grid.innerHTML=libraryMenu(songs,song,query,artist,lyrics,mode);
    for(const img of all('img.libSongCover',grid))img.src=songs[+img.closest('[data-song]').dataset.song].cover;
    for(const b of all('[data-lib-view]'))b.setAttribute('aria-pressed',b.dataset.libView===view);
    for(const b of all('[data-lib-mode]'))b.setAttribute('aria-pressed',b.dataset.libMode===mode);
    const fav=songIsFavorite(song.id);
    $('libFavorite').setAttribute('aria-pressed',fav);$('libFavorite').title=fav?'取消收藏':'收藏这首歌';
    $('libFavorite').setAttribute('aria-label',$('libFavorite').title);
    grid.scrollTop=pos;
  };
  $('libSearch').value=query;$('libArtist').value=artist;$('libLyricsOnly').checked=lyrics==='lyrics';
  $('libFavorite').onclick=()=>{toggleSongFavorite(song.id);refreshMenu()};
  for(const b of all('[data-lib-mode]'))b.onclick=()=>{mode=b.dataset.libMode;refreshMenu();$('libGrid').scrollTop=0};
  for(const b of all('[data-lib-view]'))b.onclick=()=>{view=b.dataset.libView;storeStudioPreference('libraryView',view);refreshMenu()};
  refreshMenu();$('libGrid').scrollTop=scroll;
  $('libSearch').oninput=e=>{query=e.target.value;refreshMenu()};
  $('libArtist').onchange=e=>{artist=e.target.value;refreshMenu()};
  $('libLyricsOnly').onchange=e=>{lyrics=e.target.checked?'lyrics':'all';refreshMenu()};
  $('libGrid').onclick=e=>{const btn=e.target.closest?.('[data-song]');if(btn){
    const id=songs[+btn.dataset.song].id;
    if(id!==song.id)libraryPanel(id,{albumKey:filters.albumKey,direct:filters.direct,query,artist,lyrics,mode,scroll:$('libGrid').scrollTop});
    if(matchMedia('(max-width:900px)').matches)document.querySelector('.libraryDetail').scrollIntoView({block:'start'});
  }};
  const refresh=()=>{
    $('loadLibrarySong').textContent=(same?'应用并定位至 ':!hasBed&&!$('libraryBed').files.length?(song.lyrics?'查看歌词 · ':'查看编排 · '):'载入 · ')+mmss(at);
    const selected=sections[section];
    if(!selected)return;
    const fields=[['主唱',selected.lead],['和声',selected.harmony],['Ad-lib',selected.adlib],['提示',selected.tip||selected.note]];
    if(plan?.enabled&&(!same||!state.fx.rack)){
      const from=selected.start,to=sections[section+1]?.start??song.duration;
      const cues=[vocalRowAt(from+.05,plan),...plan.rows.filter(r=>r.start>from+.05&&r.start<to-.25)];
      const names=cues.map(r=>playerName(playerOf(r.singer,plan))).filter((v,i,a)=>v!==a[i-1]);
      fields.unshift(['演唱',names.join(' → ')+' · '+vocalKinds[cues[0].kind]]);
    }
    $('libAdvice').innerHTML=fields.filter(([,v])=>v).map(([role,v])=>'<div><b>'+role+'</b><span>'+esc(v)+'</span></div>').join('');
    all('[data-section]',$('panelContent')).forEach((b,i)=>b.setAttribute('aria-pressed',i===section));
  };
  all('[data-section]',$('panelContent')).forEach(btn=>btn.onclick=()=>{section=+btn.dataset.section;at=sections[section].start;refresh()});
  const displayModes=()=>{
    const local=!!$('libraryLrc').files.length;
    const haveLyrics=local||!!song.lyrics;
    const modes=[];
    if(same&&!local)modes.push(['keep','保留当前内容']);
    if(haveLyrics&&cues)modes.push(['both','歌词 + 和声与 Ad-lib 提示']);
    if(haveLyrics)modes.push(['lyrics',local?'仅本地歌词':song.lyricStatus==='partial'?'仅片段歌词':'仅歌词']);
    if(cues||!modes.length)modes.push(['cues',cues?'仅编排提示':'暂不显示歌词']);
    $('libDisplay').innerHTML=modes.map(([value,text])=>'<option value="'+value+'">'+text+'</option>').join('');
  };
  displayModes();
  for(const [id,reset] of [['libraryBed','restoreBed'],['libraryLrc',null]]){
    const input=$(id),label=input.previousElementSibling,placeholder=label.textContent;
    input.onchange=()=>{
      const file=input.files[0];label.textContent=file?.name||placeholder;label.title=label.textContent;
      if(file&&reset&&$(reset))$(reset).checked=false;
      if(id==='libraryBed')refresh();
      if(id==='libraryLrc')displayModes();
    };
    if(reset&&$(reset))$(reset).onchange=()=>{if($(reset).checked){input.value='';input.onchange()}};
  }
  $('libNewProject').onclick=()=>action($('libNewProject'),async()=>{
    await loadLibrarySong(song,{fresh:true,bedFile:$('libraryBed').files[0],lyricFile:$('libraryLrc').files[0],
      restoreBed:!!$('restoreBed')?.checked,display:$('libDisplay').value,at});
    setTimeout(()=>localEditForm('save'),0);
  },'创建歌曲项目…');
  $('loadLibrarySong').onclick=()=>action($('loadLibrarySong'),()=>loadLibrarySong(song,{
    bedFile:$('libraryBed').files[0],lyricFile:$('libraryLrc').files[0],
    restoreBed:!!$('restoreBed')?.checked,display:$('libDisplay').value,at
  }),'准备音轨…');
  refresh();
}
