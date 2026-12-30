// The queue, large blobs and catalog share a database. Only small receipts are
// listed. A commit publishes all tracks and retires the work copy atomically.
const ingest={jobs:[],live:null,channel:null,wake:false,running:false,caps:{split:false,words:false},seq:0,pending:new Map()};
const ingestParts=['bed','vocal','high','low'];
function ingestTracks(files){
  return [['伴奏','立体声伴奏',.92],['主唱','参考人声 · 分离',.82],['和声高','高八度导音',.38],['和声低','低八度导音',.43]]
    .map(([role,name,volume],i)=>({role,name,volume,mute:!!i,guide:!!i,localFile:files[ingestParts[i]]}));
}
function ingestCall(op,args={}){
  return new Promise((resolve,reject)=>{
    const id=++ingest.seq,timeout=setTimeout(()=>{ingest.pending.delete(id);reject(Error('本机引擎未响应，请重试。'))},30000);
    ingest.pending.set(id,m=>{clearTimeout(timeout);if(m.error)reject(Error(m.error));else resolve(m.value)});
    window.chrome.webview.postMessage({ingest:op,id,...args});
  });
}
async function ingestBoot(){
  if(nativeDesktop){
    window.chrome.webview.addEventListener('message',e=>{
      const id=e.data?.ingestReply,fn=ingest.pending.get(id);
      if(fn){ingest.pending.delete(id);fn(e.data)}
    });
    try{ingest.caps=await ingestCall('capabilities')}catch{}
  }
  if(typeof BroadcastChannel!=='undefined'){
    ingest.channel=new BroadcastChannel('RapSync.library.38');
    ingest.channel.onmessage=async e=>{
      try{
        if(e.data?.saved)await ingestReload(e.data.saved);
        await ingestRefresh();ingestWake();
      }catch{}
    };
  }
  await ingestRefresh();ingestWake();
}
async function ingestTx(names,body){
  const db=await singleDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(names,'readwrite'),store=k=>tx.objectStore(k);let problem,value;
    const stop=err=>{problem=err;tx.abort()};
    tx.onabort=()=>reject(problem||Error(tx.error?.name==='QuotaExceededError'?'本机空间不足，请腾出空间后重试。':'无法保存导入任务。'));
    tx.oncomplete=()=>resolve(value);
    try{body(store,stop,x=>{value=x})}catch(e){stop(e)}
  });
}
async function ingestRead(store,id){
  const db=await singleDB();
  return new Promise((resolve,reject)=>{
    const s=db.transaction(store).objectStore(store),r=id?s.get(id):s.getAll();
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
}
async function ingestReload(id){
  const r=await ingestRead('songs',id),old=singleRecords.get(id);
  if(!r||old?.revision>=r.revision)return;
  const files=await ingestRead('sources',id);
  if(!files)return;
  if(old){
    const i=localSongPacks.indexOf(old.song);
    if(i>=0)localSongPacks.splice(i,1);
    originalWords.delete(old.song);singlePreviews.delete(id);
    if(old.song.cover?.startsWith('blob:'))URL.revokeObjectURL(old.song.cover);
  }
  singleSong({...r,...files});
  if($('panel').open)$('libGrid')?.refreshImports?.();
}
async function ingestRefresh(){
  ingest.jobs=(await ingestRead('queue')).sort((a,b)=>a.created-b.created);
  ingestPaint();
}
async function ingestNotify(saved){
  if(saved)await ingestReload(saved);
  await ingestRefresh();ingest.channel?.postMessage({saved});
}
const ingestInterrupted=()=>new DOMException('任务已改变','AbortError');
async function ingestUpdate(job,changes,payload){
  const next={...job,...changes,ticket:crypto.randomUUID()};
  await ingestTx(['queue','payload'],(s,stop)=>{
    const q=s('queue'),read=q.get(job.id);
    read.onsuccess=()=>{
      if(!read.result||read.result.ticket!==job.ticket){stop(ingestInterrupted());return}
      q.put(next,job.id);
      if(payload===null)s('payload').delete(job.id);
      else if(payload)s('payload').put(payload,job.id);
    };
  });
  Object.assign(job,next);
  await ingestNotify();
}
async function ingestEnqueue(files,options={}){
  if(!files.length)return;
  const batch=Date.now();
  let count=0;
  try{
    for(const file of files){
      if(!file?.size||file.size>536870912||(!/^audio\//.test(file.type)&&!/\.(wav|flac|mp3|m4a|ogg|aac|webm|mp4)$/i.test(file.name)))continue;
      const job={id:crypto.randomUUID(),ticket:crypto.randomUUID(),created:batch+count/1000,name:file.name,
        mode:options.mode||'quick',words:!!options.words,stage:'analyze',status:'queued',target:options.target||'',revision:options.revision||0};
      await ingestTx(['queue','payload'],s=>{
        s('queue').add(job,job.id);s('payload').add({file},job.id);
      });
      count++;
    }
  }finally{await ingestNotify();ingestWake()}
  if(!count)throw Error('请选择不超过 512 MB 的本地音频文件。');
  if(count<files.length)toast('已加入 '+count+' 首，跳过 '+(files.length-count)+' 个空文件、超限或不支持的文件。');
}
async function ingestControl(id,op){
  const job=await ingestRead('queue',id);
  if(!job)return;
  if(op==='open'){libraryPanel(job.songId);return}
  if(op==='cancel'||op==='clear'){
    await ingestTx(['queue','payload'],s=>{s('queue').delete(id);s('payload').delete(id)});
    await ingestNotify();return;
  }
  if(!['queued','failed','paused'].includes(job.status))return;
  const changes={status:op==='pause'?'paused':'queued',error:''};
  if(op==='skip'){
    if(job.stage==='separate')changes.mode='quick';
    if(job.stage==='words')changes.words=false;
    changes.stage='commit';
  }
  await ingestUpdate(job,changes);ingestWake();
}
function ingestWake(){
  ingest.wake=true;
  if(ingest.running)return;
  ingest.running=true;
  const drain=async()=>{
    while(true){
      ingest.wake=false;
      const job=(await ingestRead('queue')).sort((a,b)=>a.created-b.created).find(j=>j.status==='queued');
      if(!job)break;
      try{await ingestProcess(job)}
      catch(e){
        if(e.name!=='AbortError'){
          try{await ingestUpdate(job,{status:'failed',error:String(e.message||'处理失败').slice(0,180)})}
          catch(second){if(second.name!=='AbortError')throw second}
        }
      }finally{ingest.live=null;ingestPaint()}
    }
  };
  // A second window waits for the active owner. Closing or crashing releases
  // the lock automatically; persisted jobs resume at their last checkpoint.
  (navigator.locks?navigator.locks.request('RapSync.library.worker',drain):drain())
    .catch(()=>toast('导入暂时停止，请检查本机存储空间。'))
    .finally(()=>{ingest.running=false;if(ingest.wake)ingestWake()});
}
function ingestProgress(job,label,percent){
  ingest.live={id:job.id,label,percent:Math.round(percent)};ingestPaint();
}
async function ingestCheck(job){
  if((await ingestRead('queue',job.id))?.ticket!==job.ticket)throw ingestInterrupted();
}
async function ingestNative(job,file,mode,bpm){
  if(!nativeDesktop||!ingest.caps[mode])throw Error(mode==='words'?'本机未配置转写模型，可先保留四轨。':'分轨引擎不可用，可改为单轨入库。');
  const token=await ingestCall('begin',{size:file.size,mode});
  try{
    const bytes=384*1024;
    for(let offset=0;offset<file.size;offset+=bytes){
      if(offset%(bytes*8)===0)await ingestCheck(job);
      const part=new Uint8Array(await file.slice(offset,offset+bytes).arrayBuffer());
      let chunk='';
      if(part.toBase64)chunk=part.toBase64();
      else{
        for(let i=0;i<part.length;i+=16384)chunk+=String.fromCharCode(...part.subarray(i,i+16384));
        chunk=btoa(chunk);
      }
      const pos=await ingestCall('append',{token,offset,chunk});
      if(pos!==offset+part.length)throw Error('本机音频传输不完整。');
    }
    await ingestCall('run',{token,bpm});
    const start=Date.now();
    while(Date.now()-start<3600000){
      await new Promise(r=>setTimeout(r,500));await ingestCheck(job);
      const r=await ingestCall('poll',{token});
      if(r.failed&&window.__probeLibrary)throw Error('本机引擎自检失败 '+r.code+' '+JSON.stringify(r.diagnostic));
      if(r.failed)throw Error(mode==='words'?'转写失败，请检查 GPU 显存或先保留四轨。':'分离失败，请检查音源、模型和剩余空间，或先用单轨。');
      if(!r.done){
        if(r.status)ingestProgress(job,r.status.label,(mode==='words'?78:20)+r.status.percent*(mode==='words'?.19:.56));
        continue;
      }
      if(mode==='words')return r.result;
      const stems={};
      for(const part of ingestParts){
        const response=await fetch('/ingest/'+token+'/'+part,{cache:'no-store'});
        if(!response.ok||response.headers.get('Content-Type')!=='audio/mpeg')throw Error('无法读取分离音轨。');
        const blob=await response.blob();
        if(!blob.size)throw Error('分离音轨为空。');
        stems[part]=new File([blob],part+'.mp3',{type:'audio/mpeg'});
      }
      return {stems,data:r.result};
    }
    throw Error('本机处理超时，请重试。');
  }finally{await ingestCall('end',{token}).catch(()=>{})}
}
async function ingestAnalyze(job,p){
  const {file}=p,previous=job.target?singleRecords.get(job.target):null;
  if(job.target&&previous?.revision!==job.revision)throw Error('原单曲已更新，请取消后重新分析。');
  ingestProgress(job,'检查文件与已有版本',3);
  const digest=await mediaHash(file);
  const existing=librarySongs().find(s=>(demo.library.includes(s)||isPersonalSong(s))&&s.sourceDigest===digest);
  if(!previous&&existing){
    await ingestUpdate(job,{status:'duplicate',songId:existing.id,title:existing.title},null);return false;
  }
  if(!previous)for(const r of singleRecords.values()){
    if(!r.digest&&r.file.size===file.size&&await mediaHash(r.file)===digest){
      await ingestUpdate(job,{status:'duplicate',songId:r.id,title:r.song.title},null);return false;
    }
  }
  await ingestCheck(job);
  ingestProgress(job,'读取封面与歌曲信息',6);
  const [audio,tags]=await Promise.all([decode(file),readSongMetadata(file)]);
  if(audio.duration>3600||audio.numberOfChannels>2)throw Error('单曲最长 60 分钟，支持单声道或立体声。');
  const fields={};
  for(const k of ['title','artist','album','bpm'])if(tags[k])fields[k]=tags[k];
  const fallback=base(file).slice(0,90)||'个人单曲',parts=fallback.split(/\s+-\s+/);
  if(!fields.title&&parts.length===2){fields.title=parts[1];fields.artist||=parts[0]}
  let lyrics=previous?.lyrics||'';
  if(!lyrics&&tags.lyrics)try{if(parseLyrics(tags.lyrics,audio.duration).length)lyrics=tags.lyrics}catch{}
  if(previous){
    // Only the last automatic values can be recomputed. Manual fields and
    // earlier MCP additions always take precedence.
    for(const [k,v] of Object.entries(previous.fields))if(!Object.hasOwn(previous.automatic||{},k)||
      JSON.stringify(previous.automatic[k])!==JSON.stringify(v))fields[k]=v;
  }
  const record={id:job.target||'single_'+job.id,revision:job.revision,created:previous?.created||Date.now(),
    fallback,duration:audio.duration,digest,fields,file,art:previous?.art||tags.cover||null,lyrics,
    draft:!!previous?.draft,reviewMs:previous?.reviewMs||[],versionOf:previous?.versionOf,editionLabel:previous?.editionLabel};
  ingestProgress(job,'测量速度、调式与能量分段',11);
  const preview=await singlePreview(record,audio);
  if(preview.measurement.silent)throw Error('未测到有效声音，请检查源文件。');
  record.automatic=preview.fill;Object.assign(fields,preview.fill);
  p.record=record;p.measurement=preview.measurement;
  await ingestUpdate(job,{title:fields.title||fallback,stage:job.mode==='split'?'separate':'commit'},p);
  return true;
}
async function ingestProcess(job){
  const p=await ingestRead('payload',job.id);
  if(!p)throw Error('任务缺少源文件，请重新选择。');
  if(job.stage==='analyze'&&!await ingestAnalyze(job,p))return;
  const r=p.record;
  if(job.stage==='separate'){
    ingestProgress(job,'准备分离人声',20);
    if(r.duration>600||r.duration<1)throw Error('本机分轨支持 1 秒至 10 分钟的歌曲，可选择单轨入库。');
    const {stems,data}=await ingestNative(job,r.file,'split',r.automatic?.bpm?0:r.fields.bpm||0);
    if(Math.abs(data.seconds-r.duration)>.12)throw Error('原曲与分离时长不一致，请检查文件。');
    for(const [part,file] of Object.entries(stems)){
      const buffer=await decode(file);
      if(part==='bed'){
        ingestProgress(job,'复核伴奏调式与转调',75);
        const key=await estimateAudioKey(buffer);
        await ingestCheck(job);
        confirmStemKey65(r,data,key);
      }
      if(Math.abs(buffer.duration-r.duration)>.12)throw Error('分轨时长不一致，已阻止写入。');
    }
    r.stems=stems;r.device=data.device;
    ingestArrange(r,data);
    const corrected=singleRecords.get(job.target)?.song.lyricStatus==='local';
    await ingestUpdate(job,{stage:job.words&&!r.lyrics&&!corrected?'words':'commit',device:r.device},p);
  }
  if(job.stage==='words'){
    ingestProgress(job,'准备本机歌词转写',78);
    const result=await ingestNative(job,r.stems.vocal,'words',r.fields.bpm||96);
    const lines=result.lines.filter(([t,text])=>Number.isFinite(t)&&t>=0&&t<r.duration&&text?.trim());
    if(!lines.length)throw Error('未识别出清晰歌词，可先保留四轨。');
    r.lyrics=lines.map(([t,text])=>stamp(t)+'[主唱]'+text).join('\n');
    r.reviewMs=lines.map(([t])=>Math.round(t*100)*10);r.draft=true;
    parseLyrics(r.lyrics,r.duration);
    await ingestUpdate(job,{stage:'commit'},p);
  }
  ingestProgress(job,'核验轨道并写入曲库',99);
  await ingestCommit(job,r);
}
function ingestFamily(r){
  if(r.revision)return;
  const clean=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  const title=clean(r.fields.title||r.fallback),artist=clean(r.fields.artist);
  const match=librarySongs().find(s=>(demo.library.includes(s)||isPersonalSong(s))&&!s.versionOf&&libraryHasAudio(s)&&artist&&clean(s.artist)===artist&&clean(s.title)===title);
  if(match){r.versionOf=match.id;r.editionLabel='本机 · '+base(r.file).slice(0,64)}
}
async function ingestCommit(job,r){
  ingestFamily(r);
  const {file,art,lyrics,draft,reviewMs,stems,...metadata}=r;
  const receipt={id:job.id,ticket:crypto.randomUUID(),created:job.created,name:job.name,title:job.title,
    status:'done',songId:r.id,tracks:stems?4:1,draft,device:r.device,updated:!!job.target};
  await ingestTx(['songs','sources','queue','payload'],(s,stop)=>{
    const queued=s('queue').get(job.id),read=s('songs').get(r.id);
    read.onsuccess=()=>{
      if(queued.result?.ticket!==job.ticket){stop(ingestInterrupted());return}
      if((read.result?.revision||0)!==r.revision){stop(Error('单曲已经变更，已保留原资料。请重新分析。'));return}
      s('songs').put({...metadata,revision:r.revision+1,previous:null},r.id);
      s('sources').put({file,art,lyrics,draft,reviewMs,stems},r.id);
      s('queue').put(receipt,job.id);s('payload').delete(job.id);
    };
  });
  await ingestNotify(r.id);
  if(!$('ingestList')&&!state.recording)toast('已入库「'+job.title+'」 · '+receipt.tracks+' 轨');
}
