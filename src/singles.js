// A personal single is a reusable source, never a reference to a recording
// project. Keep the original File in its own store. Only metadata is revised.
const singleRecords=new Map(),singlePreviews=new Map();
let singleDatabase=null;
function singleDB(){
  if(!singleDatabase)singleDatabase=new Promise((resolve,reject)=>{
    const open=indexedDB.open('RapSync.PersonalSingles',2);
    open.onupgradeneeded=()=>{for(const key of ['songs','sources','queue','payload'])if(!open.result.objectStoreNames.contains(key))open.result.createObjectStore(key)};
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{const db=open.result;db.onversionchange=()=>{db.close();singleDatabase=null};resolve(db)};
  }).catch(e=>{singleDatabase=null;throw e});
  return singleDatabase;
}
function singleSong(r){
  const f=r.fields;
  const song=r.song||{id:r.id,tracks:r.stems?ingestTracks(r.stems):[{name:'原始音频',role:'伴奏',volume:.82,localFile:r.file}],
    cover:r.art?URL.createObjectURL(r.art):'',duration:r.duration,lyrics:r.lyrics,lyricStatus:r.lyrics?(r.draft?'draft':'local'):null};
  Object.assign(song,{sourceDigest:r.digest,versionOf:r.versionOf,editionLabel:r.editionLabel,
    vocalPlan:f.vocalPlan||null,offset:f.offset||0,score:f.score||null,collectionType:'single',
    transcriptReview:r.draft?{times:r.reviewMs||[],lines:r.reviewMs?.length||0,localOnly:true}:null,title:f.title||r.fallback,artist:f.artist||'',album:f.album||'',
    bpm:f.bpm||96,key:f.key||null,scale:f.scale||null,keyConfidence:f.keyConfidence,
    presetId:f.presetId||null,sections:f.sections||[],analysis:f.analysis||null});
  r.song=song;singleRecords.set(r.id,r);
  if(!localSongPacks.includes(song)){localSongPacks.unshift(song);initLibraryWords([song])}
  return song;
}
function isPersonalSong(s){return !!s&&singleRecords.get(s.id)?.song===s}
function singleTempoText(s){return isPersonalSong(s)&&!singleRecords.get(s.id).fields.bpm?'速度待识别':s.bpm+' BPM'}
async function restoreSingles(){
  const db=await singleDB();
  await new Promise((resolve,reject)=>{
    const tx=db.transaction(['songs','sources']),read=tx.objectStore('songs').getAll(),items=[];
    read.onsuccess=()=>{
      for(const data of read.result){
        const f=tx.objectStore('sources').get(data.id);
        f.onsuccess=()=>{if(f.result)items.push({...data,...f.result})};
      }
    };
    tx.onabort=()=>reject(tx.error);
    tx.oncomplete=()=>{for(const r of items.sort((a,b)=>a.created-b.created))singleSong(r);resolve()};
  });
}
async function singleWrite(r,fields,verify,undo=false){
  const db=await singleDB(),revision=r.revision,previous=undo?null:revision?r.fields:null;
  verify();
  const data={id:r.id,created:r.created,duration:r.duration,fallback:r.fallback,digest:r.digest,versionOf:r.versionOf,editionLabel:r.editionLabel,automatic:r.automatic,device:r.device,fields,previous,revision:revision+1};
  await new Promise((resolve,reject)=>{
    const tx=db.transaction(revision?['songs']:['songs','sources'],'readwrite'),songs=tx.objectStore('songs');
    let problem;
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(problem||Error('本机曲库写入失败，请检查剩余空间。'));
    const read=songs.get(r.id);
    read.onsuccess=()=>{
      try{
        verify();
        if((read.result?.revision||0)!==revision)throw Error('单曲已在别处更新，请重新打开合拍后再分析。');
        if(!revision)tx.objectStore('sources').add({file:r.file,art:r.art,lyrics:r.lyrics},r.id);
        songs.put(data,r.id);
      }catch(e){problem=e;tx.abort()}
    };
  });
  Object.assign(r,data);singleSong(r);singlePreviews.delete(r.id);
  return r;
}
async function singleCreate(file,verify=()=>{},manual={}){
  if(!file?.size)throw Error('请选择一首本地音频。');
  const [audio,tags]=await Promise.all([analysisDecode(file),readSongMetadata(file)]);
  if(audio.duration>3600||audio.numberOfChannels>2)throw Error('请选择不超过一小时的单声道或立体声音频。');
  const fields={};
  for(const key of ['title','artist','album','bpm'])if(tags[key])fields[key]=tags[key];
  for(const key of ['title','artist','album','bpm'])if(manual[key])fields[key]=manual[key];
  let lyrics='';
  if(tags.lyrics&&manual.embedded!==false)try{if(parseLyrics(tags.lyrics,audio.duration).length)lyrics=tags.lyrics}catch{}
  if(manual.lyrics){parseLyrics(manual.lyrics,audio.duration);lyrics=manual.lyrics}
  const r={id:'single_'+crypto.randomUUID(),created:Date.now(),duration:audio.duration,revision:0,
    file,art:tags.cover||null,lyrics,fallback:base(file).slice(0,90)||'本地单曲'};
  try{return await singleWrite(r,fields,verify)}
  finally{analysisDecodes.delete(file)}
}
function singleSummary(r){
  const f=r.fields;
  return {songId:r.id,revision:r.revision,title:r.song?.title||f.title||r.fallback,artist:f.artist||null,album:f.album||null,
    durationSec:analysisRound(r.duration,3),bpm:f.bpm||null,key:f.key||null,scale:f.scale||null,
    sourceTracks:r.stems?4:1,hasLyrics:!!(r.song?.lyrics||r.lyrics),hasCover:!!r.art,sectionCount:f.sections?.length||0,
    missing:['title','artist','album','bpm','key','analysis','sections','presetId'].filter(k=>!f[k])};
}
// Compare neighbouring windows using level, high-frequency activity and
// occupancy. Spacing is time based, so a single transient cannot create a verse.
async function singleSections(buffer){
  if(buffer.duration<12)return [];
  const a=buffer.getChannelData(0),b=buffer.numberOfChannels>1?buffer.getChannelData(1):a;
  const width=Math.round(buffer.sampleRate/2),env=[];
  let last=performance.now();
  for(let start=0;start<a.length;start+=width){
    const end=Math.min(a.length,start+width);let p=0,h=0;
    for(let i=start+1;i<end;i+=3){
      p+=a[i]*a[i]+b[i]*b[i];h+=(a[i]-a[i-1])**2+(b[i]-b[i-1])**2;
    }
    env.push([Math.max(-70,10*Math.log10(1e-10+1.5*p/(end-start))),10*Math.log10(.002+h/(p+1e-8))]);
    if(performance.now()-last>25){await analysisYield();last=performance.now()}
  }
  const avg=(i,j,k)=>env.slice(i,j).reduce((n,x)=>n+x[k],0)/(j-i);
  const candidates=[];
  for(let i=10;i<env.length-10;i++){
    const delta=k=>Math.abs(avg(i-8,i,k)-avg(i,i+8,k));
    const score=delta(0)+.8*delta(1);
    if(score>3)candidates.push({i,score});
  }
  const cuts=[0];
  for(const c of candidates.sort((a,b)=>b.score-a.score)){
    if(cuts.length>=Math.min(24,Math.ceil(buffer.duration/15)))break;
    if(env.length-c.i>=14&&cuts.every(i=>Math.abs(i-c.i)>=16))cuts.push(c.i);
  }
  if(cuts.length===1)return [];
  const mean=avg(0,env.length,0);
  return cuts.sort((a,b)=>a-b).map((i,n)=>{
    const level=avg(i,cuts[n+1]||env.length,0);
    const name=level>mean+2?'强段':level<mean-3?'轻段':'平稳段';
    return {start:i/2,name:(n+1)+' · '+name,
      harmony:level>mean+2?'试在重音处叠唱，先比主唱低 9 dB。':'可在尾字轻叠一轨，留出主唱空间。',
      adlib:level<mean-3?'保留空拍，试听后再决定是否加回应。':'优先在换气空隙放一句回应。',
      tip:level>mean+2?'伴奏更密，保持咬字清楚，少放长混响。':'保留人声起伏，在句尾留出换气空间。'};
  });
}
async function singlePreview(r,decoded=null){
  const rev=r.revision;
  const audio=decoded||await decode(r.file),d=await analyzeAudio(audio),sections=d.silent?[]:await singleSections(audio);
  if(rev!==r.revision)throw Error('单曲已变化，请重新分析。');
  const f=r.fields,fill={};
  if(!f.bpm&&d.bpm&&d.beatConfidence>=.25)fill.bpm=d.bpm;
  if(!f.key&&d.key&&d.keyReliable===true)Object.assign(fill,{key:d.key,scale:d.scale,keyConfidence:d.keyConfidence});
  if(!f.sections&&sections.length)fill.sections=sections;
  const rate=f.bpm||fill.bpm;
  const analysis={angle:[d.channels===1?'单声道':'立体声',d.loudnessLUFS==null?'':d.loudnessLUFS+' LUFS',
    d.truePeakDbTP==null?'':d.truePeakDbTP+' dBTP',sections.length?sections.length+' 个能量段':''].filter(Boolean).join(' · '),
    take:rate>=130?'先按半速数拍标记换气，再回原速录主唱。':rate?'按 '+rate+' BPM 跟拍试录，叠唱保留句尾空隙。':'先标记重拍和换气点，再按段试录。',
    mix:d.onlySide?'先处理单边声道，再加入居中主唱。':d.correlation<-.25?'先检查单声道相消，再使用加宽。':
      d.truePeakDbTP>-.3?'原轨峰值接近满刻度，先降低伴奏增益再叠录。':'先让主唱居中，听清咬字后再加空间效果。'};
  if(!f.analysis&&!d.silent)fill.analysis=analysis;
  return {song:singleSummary(r),revision:rev,measurement:d,fill,availablePresets:profiles.slice(0,120).map(p=>({id:p.id,artist:p.artist,style:p.style}))};
}
function singleMerge(r,preview,args){
  if(r.revision!==preview.revision)throw Error('单曲已更新，请重新分析。');
  const f=r.fields,next={...f,...preview.fill};
  for(const k of ['artist','album','title','take','mix','presetId'])if(Object.hasOwn(args,k)){
    const v=args[k];
    if(typeof v!=='string'||!v.trim()||v.length>(['take','mix'].includes(k)?200:90)||/[\x00-\x1f]/.test(v))throw Error('请检查单曲资料内容或长度。');
    if(k==='take'||k==='mix'){
      if(f.analysis?.[k])throw Error('已存在该录唱或混音建议。');
      next.analysis={...next.analysis,[k]:v.trim()};
    }else{
      if(f[k])throw Error('已有资料受保护，不能覆盖。');
      if(k==='presetId'&&!voiceById(v))throw Error('请选择已有预设。');
      next[k]=v.trim();
    }
  }
  if(Object.hasOwn(args,'sectionNotes')){
    const rows=args.sectionNotes,used=new Set();
    if(!Array.isArray(rows)||!rows.length||rows.length>24||f.sections||!next.sections)throw Error('请只给本次检测到的新分段添加提示。');
    next.sections=next.sections.map(row=>({...row}));
    for(const row of rows){
      if(!row||!Number.isInteger(row.index)||!next.sections[row.index]||used.has(row.index))throw Error('分段编号无效或重复。');
      used.add(row.index);
      for(const [k,v] of Object.entries(row)){
        if(k==='index')continue;
        if(!['lead','harmony','adlib'].includes(k)||typeof v!=='string'||!v.trim()||v.length>200||/[\x00-\x1f]/.test(v))throw Error('请检查分声部录唱建议。');
        next.sections[row.index][k]=v.trim();
      }
    }
  }
  if(Object.hasOwn(args,'bpm')){
    if(f.bpm||!Number.isFinite(args.bpm)||args.bpm<30||args.bpm>300)throw Error('速度已存在或超出范围。');
    next.bpm=args.bpm;
  }
  if(Object.hasOwn(args,'key')||Object.hasOwn(args,'scale')){
    if(f.key||!keyRootNames.includes(args.key)||!['major','minor'].includes(args.scale))throw Error('调式已存在或无效。');
    next.key=args.key;next.scale=args.scale;next.keyConfidence=1;
  }
  if(JSON.stringify(next)===JSON.stringify(f))throw Error('没有可补全的字段。');
  return next;
}
async function singleTool(tool,args,fields,verify){
  if(tool==='hepai_library_list'){
    fields('offset');const start=args.offset===undefined?0:args.offset,items=[...singleRecords.values()].sort((a,b)=>b.created-a.created);
    if(!Number.isSafeInteger(start)||start<0)throw Error('无效的分页起点。');
    return {total:items.length,songs:items.slice(start,start+50).map(singleSummary)};
  }
  if(tool==='hepai_library_import'){
    fields('session','importId');const entry=mcpLocal.imports.get(args.importId);
    if(!entry)throw Error('请先在音频分析面板选择素材。');
    const r=await singleCreate(entry.file,()=>{
      verify();mcpAvailable();if(mcpLocal.imports.get(entry.id)!==entry)throw Error('素材已移出。');
    });
    mcpLocal.imports.delete(entry.id);analysisOptions();return singleSummary(r);
  }
  const r=singleRecords.get(args.songId);
  if(!r)throw Error('未找到个人单曲，请先用 hepai_library_list 查询。');
  if(tool==='hepai_library_analyze'){
    fields('songId');
    const preview=await singlePreview(r);verify();
    singlePreviews.set(r.id,preview);return preview;
  }
  fields('session','songId','revision','title','artist','album','take','mix','presetId','key','scale','bpm','sectionNotes');
  const preview=singlePreviews.get(r.id);
  if(!preview||preview.revision!==args.revision)throw Error('请先在本次授权下分析单曲并核对版本。');
  const next=singleMerge(r,preview,args);
  await singleWrite(r,next,()=>{verify();mcpAvailable()});
  toast('已补全曲库 · '+r.song.title+'，现有工程保持原样。');
  return singleSummary(r);
}

async function singleReview(r){
  const song=r.song;
  const back=()=>libraryPanel(song.id,{direct:true});
  modal('单曲资料 · 分析补全','<div id="singleReview" class="stack"><div class="anHead"><h3>'+esc(song.title)+'</h3><span>本机曲库 · 1 轨</span></div>'+
    '<div id="singleResults" aria-live="polite">正在分析原始音频…</div><div class="singleFields"></div>'+
    '<div id="singleSuggestions"></div><small class="anNote">只补空缺字段。能量段是强弱变化的估计，不代表主副歌。原始音轨和已有项目不会变化。</small>'+
    errBox+'<div class="foot"><button class="link" id="singleBack">返回曲库</button>'+
    (r.previous?'<button class="chip" id="singleRestore">撤回上次补全</button>':'')+
    '<button class="primary" id="singleCommit" disabled>补全到曲库</button></div></div>',true);
  const view=$('singleReview'),result=$('singleResults'),commit=$('singleCommit');
  $('singleBack').onclick=back;
  if($('singleRestore'))$('singleRestore').onclick=e=>{
    const button=e.currentTarget;
    action(button,async()=>{await singleWrite(r,r.previous,()=>{},true);back();toast('已恢复上次补全前的单曲资料')});
  };
  try{
    const preview=await singlePreview(r);
    if(!view.isConnected||!$('panel').open)return;
    const {measurement,fill}=preview;
    result.innerHTML=analysisView(measurement);
    const inputs=view.querySelector('.singleFields');
    const addField=(key,label,value,type='text')=>{
      if(r.fields[key])return;
      const row=document.createElement('label');row.className='field';row.textContent=label;
      const input=document.createElement('input');input.type=type;input.maxLength=90;input.dataset.field=key;
      input.value=value||'';input.placeholder=key==='title'?r.fallback:'可留空';row.append(input);inputs.append(row);
    };
    addField('title','曲名');addField('artist','歌手');addField('album','专辑');addField('bpm','速度 · BPM',fill.bpm,'number');
    if(!r.fields.key){
      const label=document.createElement('label');label.className='field';label.textContent='调式';
      const key=document.createElement('select');key.id='singleKey';key.add(new Option('暂不填写',''));
      for(const root of keyRootNames)for(const scale of ['major','minor'])key.add(new Option(analysisKeyText({key:root,scale}),root+'/'+scale));
      if(fill.key)key.value=fill.key+'/'+fill.scale;
      label.append(key);inputs.append(label);
    }
    if(!r.fields.presetId){
      const label=document.createElement('label');label.className='field';label.textContent='初始人声预设';
      const sel=document.createElement('select');sel.dataset.field='presetId';sel.add(new Option('保持原声',''));
      for(const p of profiles)sel.add(new Option(p.artist+' · '+p.style,p.id));
      label.append(sel);inputs.append(label);
    }
    const advice=fill.analysis||r.fields.analysis;
    $('singleSuggestions').innerHTML=(advice?'<div class="anHints">'+[advice.angle,advice.take,advice.mix].filter(Boolean).map(esc).join('<br>')+'</div>':'')+
      (fill.sections?'<div class="singleParts">'+fill.sections.map(s=>'<span>'+mmss(s.start)+'　'+esc(s.name)+'</span>').join('')+'</div>':'');
    commit.disabled=!Object.keys(fill).length&&!inputs.children.length;
    commit.onclick=()=>action(commit,async()=>{
      const args={};
      for(const input of inputs.querySelectorAll('[data-field]')){
        const k=input.dataset.field,v=input.value.trim();
        if(v)args[k]=k==='bpm'?Number(v):v;
      }
      const next={...preview,fill:{...fill}};
      if(!args.bpm)delete next.fill.bpm;
      if($('singleKey')){
        if($('singleKey').value){
          const [key,scale]=$('singleKey').value.split('/');
          if(key!==fill.key||scale!==fill.scale)Object.assign(args,{key,scale});
        }else{delete next.fill.key;delete next.fill.scale;delete next.fill.keyConfidence}
      }
      await singleWrite(r,singleMerge(r,next,args),()=>{});back();toast('已保存到个人曲库');
    });
  }catch(e){if(view.isConnected)result.textContent=e.message}
}
function bindSinglePicker(){
  bindIngestLanding();
  const input=$('singleFile'),button=$('addSingle');
  button.onclick=()=>input.click();
  input.onchange=()=>{
    const file=input.files[0];input.value='';
    if(file)action(button,async()=>{
      const record=await singleCreate(file);
      libraryPanel(record.id,{direct:true});toast('已加入个人曲库，可直接分析补全。');
    },'正在入库…');
  };
}
