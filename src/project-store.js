// Browser storage. The project, its previous head and the retention limit
// commit in a single transaction. The current revision token changes on any
// edit, but the timestamp on a musical version survives tag and name changes.
const versionTime=entry=>entry.savedAt||entry.updated;
const projectVersionKey=(id,stamp)=>id+':'+stamp;
// Stable boundaries at each asset keep a header edit from shifting the PCM.
// The weak cache does not retain a project after its buffers have been freed.
const poolBlockSize=2*1024*1024,poolDigests=new WeakMap();
const poolKey=hash=>'media:'+hash;
const pooledVersion=data=>data?.format==='RSPOOL01'&&Array.isArray(data.parts);
let lastPoolWrite=null;
async function mediaHash(blob){
  const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
async function* projectBlocks(blob){
  for(const item of projectParts.get(blob)||[blob]){
    let hashes=poolDigests.get(item);
    if(!hashes)poolDigests.set(item,hashes=[]);
    for(let at=0,i=0;at<item.size;at+=poolBlockSize,i++){
      const block=item.slice(at,at+poolBlockSize);
      const hash=hashes[i]??(hashes[i]=await mediaHash(block));
      yield {hash,block};
    }
  }
}
async function pooledBrowserSave(blob){
  const parts=[],blocks=new Map();
  for await(const {hash,block} of projectBlocks(blob)){
    parts.push([hash,block.size]);blocks.set(hash,block);
  }
  return {data:{format:'RSPOOL01',size:blob.size,parts},blocks};
}
async function verifyBrowserRead(result){
  if(!result?.blocks)return result;
  const {meta,blocks,blob}=result,parts=[],verified=new Set();
  for(const [hash,size] of blob.parts){
    const block=blocks.get(hash);
    if(!(block instanceof Blob)||block.size!==size||!verified.has(hash)&&await mediaHash(block)!==hash)
      throw Error('项目素材校验失败，请从版本时间线恢复。');
    verified.add(hash);parts.push(block);
  }
  const data=new Blob(parts,{type:'application/x-hepai-project'});
  if(data.size!==meta.size)throw Error('项目内容不完整。');
  return {meta,blob:data};
}
async function projectDB(){
  if(projects.database)return projects.database;
  const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('RapSync.LocalProjects',2);
    r.onupgradeneeded=()=>{
      const db=r.result;
      if(!db.objectStoreNames.contains('entries'))db.createObjectStore('entries',{keyPath:'id'});
      if(!db.objectStoreNames.contains('content'))db.createObjectStore('content');
      if(!db.objectStoreNames.contains('versions')){
        const versions=db.createObjectStore('versions',{keyPath:'key'});
        versions.createIndex('projectId','projectId');
      }
    };
    let blocked=false;
    r.onblocked=()=>{blocked=true;reject(Error('项目库正在更新，请关闭其他合拍窗口后重试。'))};
    r.onsuccess=()=>blocked?r.result.close():resolve(r.result);
    r.onerror=()=>reject(r.error||Error('无法打开浏览器项目库。'));
  });
  db.onversionchange=()=>{db.close();projects.database=null};
  projects.database=db;
  return db;
}
async function projectStore(method,args={},blob=null){
  if(method==='Capacity')return browserProjectCapacity();
  if(method==='HealthList')return projectStore('List');
  const db=await projectDB(),write=!['List','Open','OpenVersion','Versions','Audit'].includes(method);
  const pool=method==='Save'&&blob&&crypto.subtle&&typeof projectParts!=='undefined'&&projectParts.has(blob)?await pooledBrowserSave(blob):null;
  let written=0;
  const response=await new Promise((resolve,reject)=>{
    const tx=db.transaction(['entries','content','versions'],write?'readwrite':'readonly');
    const entries=tx.objectStore('entries'),content=tx.objectStore('content'),versions=tx.objectStore('versions');
    const index=versions.index('projectId');
    let result,failure;
    const fail=e=>{failure=e;try{tx.abort()}catch{}};
    const read=(req,fn)=>{req.onsuccess=()=>{try{fn(req.result)}catch(err){fail(err)}}};
    tx.oncomplete=()=>resolve(result);
    tx.onabort=()=>reject(failure||Error(tx.error?.name==='QuotaExceededError'?'浏览器可用空间不足，请备份工程后腾出空间。':'项目读写没有完成，原版本仍保留。'));
    if(method==='List'){
      read(entries.getAll(),rows=>{result=rows.sort((a,b)=>b.updated-a.updated)});return;
    }
    const id=args.id||crypto.randomUUID();
    read(entries.get(id),old=>{
      if((args.id&&!old)||old&&old.updated!==args.expected)throw Error(projectConflict);
      if(!old&&method!=='Save')throw Error('未找到此项目。');
      const updated=Math.max(Date.now(),(old?.updated||0)+1);
      const valid=(data,meta)=>(data instanceof Blob||pooledVersion(data))&&data.size>0&&data.size===meta?.size;
      const open=(meta,data)=>{
        result={meta,blob:data};
        if(!pooledVersion(data))return;
        const blocks=result.blocks=new Map();
        for(const [hash] of data.parts){
          if(blocks.has(hash))continue;
          blocks.set(hash,null);read(content.get(poolKey(hash)),item=>blocks.set(hash,item));
        }
      };
      const put=entry=>{entries.put(entry);result=entry};
      const publish=(next,data,retain)=>{
        if(!valid(data,next)||old?.archived)throw Error('无法更新此项目，请另存副本。');
        const commit=previous=>{
          const deltas=new Map();
          const refs=(value,n)=>{
            if(pooledVersion(value))for(const [hash] of value.parts)deltas.set(hash,(deltas.get(hash)||0)+n);
          };
          refs(data,1);
          if(old&&retain&&valid(previous,old)){
            const key=projectVersionKey(id,versionTime(old));
            versions.put({key,projectId:id,meta:old,blob:previous});
          }else if(old&&retain&&method!=='Restore')throw Error('当前项目数据不完整，请从版本时间线恢复。');
          else refs(previous,-1);
          content.put(data,id);
          // Queue this read after the insert so the new backup counts too.
          read(index.getAllKeys(id),keys=>{
            const stamp=k=>Number(k.slice(k.lastIndexOf(':')+1));
            keys.sort((a,b)=>stamp(b)-stamp(a));
            const expired=keys.slice(projects.backupLimit);
            const updateRefs=()=>{
              for(const [hash,delta] of deltas){
                if(!delta)continue;
                // Keep counters separate. Updating a version must never
                // reserialize an unchanged multi-megabyte Blob into IndexedDB.
                const key=poolKey(hash),counter='refs:'+hash;
                read(content.get(counter),count=>{
                  const refs=(count||0)+delta;
                  if(!Number.isSafeInteger(refs)||refs<0)throw Error('项目素材引用不完整，已取消保存。');
                  if(refs===0){content.delete(key);content.delete(counter)}
                  else{
                    if(!count){
                      const block=pool?.blocks.get(hash);
                      if(!(block instanceof Blob))throw Error('项目素材缺失，已取消保存。');
                      written+=block.size;content.add(block,key);
                    }
                    content.put(refs,counter);
                  }
                });
              }
            };
            let remaining=expired.length;
            if(!remaining)updateRefs();
            for(const key of expired)read(versions.get(key),v=>{
              refs(v?.blob,-1);versions.delete(key);
              if(!--remaining)updateRefs();
            });
            put({...next,id,updated,savedAt:updated,archived:false,damaged:false,versionCount:Math.min(keys.length,projects.backupLimit)});
          });
        };
        if(old)read(content.get(id),commit);else commit();
      };
      if(method==='Versions'){
        read(content.get(id),data=>read(index.getAll(id),rows=>{
          const history=rows.filter(row=>row.meta?.id===id).map(row=>({...row.meta,damaged:!valid(row.blob,row.meta)}));
          result=[{...old,damaged:!valid(data,old)},...history.sort((a,b)=>versionTime(b)-versionTime(a))];
        }));
      }else if(method==='Audit'){
        read(content.get(id),data=>{
          if(!data)result={status:'missing'};
          else if(!valid(data,old))result={status:'broken'};
          else open(old,data);
        });
      }else if(method==='Open'){
        read(content.get(id),data=>{
          if(!valid(data,old))throw Error('项目数据不完整，请从版本时间线恢复。');
          open(old,data);
        });
      }else if(method==='OpenVersion'||method==='Restore'){
        read(versions.get(projectVersionKey(id,args.version)),row=>{
          if(!row||row.projectId!==id||row.meta?.id!==id||versionTime(row.meta)!==args.version||!valid(row.blob,row.meta))
            throw Error('这个备份已损坏或不再保留，请刷新时间线。');
          if(method==='OpenVersion')open(row.meta,row.blob);
          else publish({...row.meta,name:old.name,tags:old.tags||[],favorite:!!old.favorite,kind:'restore',note:args.note},row.blob,true);
        });
      }else if(method==='Save'){
        const {name,artist,tracks,duration,coverId,songId,songTitle,note,kind,bpm,takes,latencyMs,mixName}=args;
        publish({name,artist,tracks,duration,coverId,songId,songTitle,note,kind,bpm,takes,latencyMs,mixName,
          tags:projectTags(args.tags??old?.tags),favorite:!!(args.favorite??old?.favorite),size:blob?.size},pool?.data||blob,args.backup!==false);
      }else if(method==='Rename'){
        put({...old,name:args.name,tags:projectTags(args.tags??old.tags),favorite:!!(args.favorite??old.favorite),savedAt:versionTime(old),updated});
      }else if(method==='Archive')put({...old,archived:!!args.archived,savedAt:versionTime(old),updated});
      else throw Error('未知项目操作。');
    });
  });
  if(pool)lastPoolWrite={id:response.id,size:blob.size,written};
  if(method==='Audit')return response.status?response:inspectBrowserProject(response,args.deep);
  return verifyBrowserRead(response);
}
async function projectNative(method,args,blob){
  if(method!=='Open'&&method!=='OpenVersion'&&method!=='Save')return projectCall(method,args);
  const writing=method==='Save',pooled=!!(writing&&crypto.subtle&&typeof projectParts!=='undefined'&&projectParts.has(blob));
  const begin=await projectCall(writing?'Begin':method,pooled?{...args,pooled}:args);
  const {token,...meta}=begin;
  let finished=false;
  try{
    for(let i=0;i<250&&!windowsSound.projectBuffer;i++)await audioDelay(10);
    const bytes=windowsSound.projectBuffer;
    if(!bytes?.byteLength)throw Error('本机项目传输区没有就绪，请重新打开合拍。');
    if(writing){
      let written=0;
      if(pooled){
        for await(const {hash,block} of projectBlocks(blob)){
          const part={token,hash,length:block.size};
          if(await projectCall('Reuse',part))continue;
          if(block.size>bytes.byteLength)throw Error('项目传输区容量不足。');
          bytes.set(new Uint8Array(await block.arrayBuffer()));
          await projectCall('Write',part);written+=block.size;
        }
      }else for(let pos=0;pos<blob.size;pos+=bytes.byteLength){
        const chunk=new Uint8Array(await blob.slice(pos,pos+bytes.byteLength).arrayBuffer());
        bytes.set(chunk);await projectCall('Write',{token,length:chunk.length});
      }
      const saved=await projectCall('Commit',{token});finished=true;
      if(pooled)lastPoolWrite={id:saved.id,size:blob.size,written};
      return saved;
    }
    let left=meta.size;const parts=[];
    while(left>0){
      const n=await projectCall('Read',{token});
      if(!Number.isInteger(n)||n<1||n>Math.min(left,bytes.length))throw Error('项目内容不完整。');
      parts.push(new Blob([bytes.slice(0,n)]));left-=n;
    }
    finished=true;return {meta,blob:new Blob(parts,{type:'application/x-hepai-project'})};
  }finally{if(!finished)try{await projectCall('Abort',{token})}catch{}}
}
function projectIO(method,args={},blob=null){
  const run=()=>nativeDesktop?projectNative(method,args,blob):projectStore(method,args,blob);
  const job=projects.queue.then(run,run);projects.queue=job.catch(()=>{});return job;
}
