// A separate, append-only journal. The header and the newest PCM page become
// visible in the same transaction. Never wait for disk on the capture path.
const rescueActive=new Set();
let rescueDatabase=null;
function rescueDB(){
  if(!rescueDatabase)rescueDatabase=new Promise((resolve,reject)=>{
    const req=indexedDB.open('RapSync.RecordingDrafts',1);
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('takes',{keyPath:'id'});
      req.result.createObjectStore('pages');
    };
    req.onsuccess=()=>{
      const db=req.result;
      db.onversionchange=()=>{db.close();rescueDatabase=null};
      resolve(db);
    };
    req.onerror=()=>reject(req.error);
  }).catch(e=>{rescueDatabase=null;throw e});
  return rescueDatabase;
}
async function rescueTransaction(write,action){
  const db=await rescueDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['takes','pages'],write?'readwrite':'readonly',write?{durability:'strict'}:undefined);
    let result;
    tx.oncomplete=()=>resolve(result?.result);
    tx.onabort=()=>reject(tx.error||Error('录音草稿读写失败。'));
    try{result=action(tx.objectStore('takes'),tx.objectStore('pages'))}
    catch(e){tx.abort();reject(e)}
  });
}
const rescueRange=id=>IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER]);
const dropRescue=id=>rescueTransaction(true,(heads,pages)=>{heads.delete(id);pages.delete(rescueRange(id))});
function rescueWarning(t){
  if(t.rescueFailed)return;
  t.rescueFailed=true;
  if(state.recording===t){
    paintLocalStatus();
    roomError('录音仍在继续，临时保护写入失败，请在录完后及时保存工程。');
  }
}
function rescueSample(t,data){
  if(t.rescueFailed)return;
  try{
    if(!t.rescue){
      const id=crypto.randomUUID(),rate=ac.sampleRate;
      const r=t.rescue={id,batch:[],next:0,pending:0,frames:0,chain:Promise.resolve(),
        info:{id,rate,title:projects.session.meta?.name||state.title,artist:state.artist,bpm:state.bpm,
          roles:t.roles.slice(),createdAt:t.createdAt||Date.now(),start:t.start,end:t.end,startFrame:t.startFrame,
          captureShift:t.captureShift||0,latencyMs:t.latencyMs||0,route:t.mic?.route||'mono'}};
      rescueActive.add(id);
      if(navigator.locks){
        const held=new Promise(resolve=>r.release=resolve);
        r.lock=navigator.locks.request('rapsync-draft-'+id,()=>held).catch(()=>{});
      }
    }
    const r=t.rescue;
    r.batch.push({frame:data.frame,a:data.a,b:data.b});r.frames+=data.a.length;
    if(!r.next||r.frames>=r.info.rate/2)flushRescue(t);
  }catch{rescueWarning(t)}
}
function flushRescue(t){
  const r=t.rescue;if(!r?.batch.length||t.rescueFailed)return;
  // If storage cannot keep up, bound the queue and retain the last safe prefix.
  if(r.pending>=12){rescueWarning(t);r.batch=[];return}
  const page=r.batch,last=page.at(-1),index=r.next++,frames=r.frames;
  r.batch=[];r.frames=0;r.pending++;
  const meta={...r.info,count:index+1,updated:Date.now(),last:last.frame+last.a.length};
  r.chain=r.chain.then(()=>{
    if(r.writeError)return;
    return rescueTransaction(true,(heads,pages)=>{pages.add(page,[r.id,index]);heads.put(meta)}).then(()=>{
      releaseCommittedCapture(t,r,index,page,frames);
      if(!r.protected&&state.recording===t){r.protected=true;paintLocalStatus()}
    });
  }).catch(()=>{r.writeError=true;rescueWarning(t)}).finally(()=>r.pending--);
}
async function closeRescue(t,saved,cancelled=false){
  const r=t.rescue;if(!r)return;
  let kept=true;
  try{
    await r.chain;
    if(cancelled||await saved){await dropRescue(r.id);kept=false}
  }catch{}finally{
    r.hot=null;rescueActive.delete(r.id);r.release?.();
    if(kept)scanRescues(true);
  }
}
const rescueLength=m=>Math.min(Math.round((m.end-m.start)*m.rate),m.last-m.startFrame-m.captureShift);
async function availableRescues(){
  const rows=await rescueTransaction(false,heads=>heads.getAll());
  const locks=navigator.locks?await navigator.locks.query():null;
  const held=new Set(locks?.held.map(x=>x.name));
  return rows.filter(m=>!rescueActive.has(m.id)&&!held.has('rapsync-draft-'+m.id)&&
    (locks||Date.now()-m.updated>30000)).sort((a,b)=>b.createdAt-a.createdAt);
}
async function scanRescues(notify=false){
  try{
    const rows=await availableRescues(),button=$('recoverDrafts');
    if(button){
      button.hidden=!rows.length;button.textContent='恢复录音 · '+rows.length;
      button.onclick=showRescues;
    }
    if(notify&&rows.length)toast('有 '+rows.length+' 条未保存录音，请在「我的项目」中恢复。');
  }catch{if($('poolStatus'))$('poolStatus').textContent='临时录音保护不可用，请检查存储权限。'}
}
async function restoreRescue(m,progress){
  const length=rescueLength(m),rate=m.rate,offset=m.start+timingPlan61(m.latencyMs,rate).offset;
  if(!Number.isSafeInteger(length)||length<=0||length>3600*rate)throw Error('没有可恢复的有效录音。');
  const name=projectText('恢复 · '+m.title+' · '+projectTimeLabel(m.createdAt)),items=[],tracks=[],takes=[];
  const {buffers,reports}=await materializeCapture(m,length,rate,progress,true);
  for(const [i,audio] of buffers.entries()){
    const role=m.roles[i];
    await prepareProjectSource(audio);
    const {blob,scale}=projectAudioRecord(audio);
    items.push(blob);
    tracks.push({role,name:role+' · 恢复',data:i,scale,volume:1,offset,latencyMs:m.latencyMs});
    takes.push({track:i,serial:i+1,batch:1,channel:i,route:m.route,createdAt:m.createdAt,
      latencyMs:m.latencyMs,captureReport:reports[i]});
    buffers[i]=null;
  }
  const duration=Math.min(3600,Math.max(1,offset+length/rate)),artist=m.artist||'',bpm=m.bpm||100;
  const blob=packProject({v:1,title:name,artist,bpm,freeTimeline:true,time:m.start,raw:'',duration,
    tracks,takes,sizes:items.map(b=>[b.size,b.type])},items);
  const meta=await projectIO('Save',{name,artist,bpm,duration,size:blob.size,tracks:tracks.length,takes:takes.length,
    kind:'take',note:'中断录音恢复',backup:true},blob);
  const opened=await projectIO('Open',{id:meta.id,expected:meta.updated});
  await readProjectData(opened.blob);
  rememberLocal(meta);return meta;
}
async function resolveRescue(m,discard=false,progress){
  const run=async()=>{
    const current=await rescueTransaction(false,heads=>heads.get(m.id));
    if(!current||current.count!==m.count||rescueActive.has(m.id))throw Error('草稿已变化，请刷新项目列表。');
    const result=discard?null:await restoreRescue(current,progress);
    await dropRescue(m.id);return result;
  };
  if(!navigator.locks)return run();
  return navigator.locks.request('rapsync-draft-'+m.id,{ifAvailable:true},lock=>{
    if(!lock)throw Error('另一个窗口正在使用这条录音。');
    return run();
  });
}
async function showRescues(){
  try{
    const rows=await availableRescues();
    if(!rows.length){await projectsPanel();return}
    modal('恢复录音','<div class="stack rescueList"><p class="hint">按录制时的位置和延迟恢复干声，另建项目。原项目保持不变，伴奏和视频不包含在草稿中。</p>'+
      rows.map((m,i)=>'<div class="rescueRow"><div><strong>'+esc(m.title)+'</strong><small>'+esc(projectTimeLabel(m.createdAt))+' · '+esc(m.roles.join(' / '))+' · '+Math.max(0,rescueLength(m)/m.rate).toFixed(1)+' 秒</small></div>'+
        '<button class="chip" data-drop="'+i+'">丢弃</button><button class="primary" data-recover="'+i+'">恢复为新项目</button></div>').join('')+
      '<p role="alert" id="rescueError"></p><button class="secondary" id="rescueBack">返回我的项目</button></div>');
    $('rescueBack').onclick=projectsPanel;
    for(const b of all('.rescueRow button'))b.onclick=async()=>{
      const discard=b.hasAttribute('data-drop'),m=rows[+(b.dataset.drop??b.dataset.recover)];
      if(discard&&!b.dataset.confirm){b.dataset.confirm='1';b.textContent='确认丢弃';return}
      const panel=b.closest('.rescueList');
      for(const el of all('button',panel))el.disabled=true;
      try{
        await resolveRescue(m,discard,(done,total)=>{
          b.textContent=done===total?'正在保存…':'读取 '+Math.floor(done*100/total)+'%';
        });
        if(panel.isConnected&&$('panel').open)await projectsPanel();
        toast(discard?'草稿已丢弃':'已在「我的项目」中恢复干声');
      }catch(e){
        if(!discard)b.textContent='恢复为新项目';
        panel.querySelector('#rescueError').textContent=e.message;
        for(const el of all('button',panel))el.disabled=false;
      }
    };
  }catch(e){toast('无法读取录音草稿 · '+e.message)}
}
