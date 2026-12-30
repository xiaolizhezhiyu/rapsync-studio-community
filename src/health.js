// Inspect the current revision only. The read-only transaction gathers Blob
// references first, so no hashing or decoding keeps an IndexedDB transaction open.
async function inspectBrowserProject({meta,blob,blocks},deep){
  try{
    if(blocks){
      const parts=[];
      for(const part of blob.parts){
        if(!Array.isArray(part)||part.length!==2)throw Error();
        const [hash,size]=part,block=blocks.get(hash);
        if(!/^[a-f0-9]{64}$/.test(hash)||!Number.isInteger(size)||size<=0||size>poolBlockSize)throw Error();
        if(!block)return {status:'missing'};
        if(!(block instanceof Blob)||block.size!==size)throw Error();
        parts.push(block);
      }
      blob=new Blob(parts);
      if(deep)for(const [hash,block] of blocks)if(await mediaHash(block)!==hash)throw Error();
    }
    if(blob.size!==meta.size||await blob.slice(0,8).text()!=='RAPSYNC1')throw Error();
    const n=new DataView(await blob.slice(8,12).arrayBuffer()).getUint32(0,true);
    if(n<1||n>8e6||12+n>blob.size)throw Error();
    const info=JSON.parse(await blob.slice(12,12+n).text());
    if(![1,2].includes(info.v)||typeof info.raw!=='string'||typeof info.title!=='string'||
       !Array.isArray(info.tracks)||info.tracks.length!==meta.tracks||!Array.isArray(info.sizes))throw Error();
    let left=blob.size-12-n;
    for(const item of info.sizes){
      if(!Array.isArray(item)||item.length!==2||!Number.isSafeInteger(item[0])||
         item[0]<0||item[0]>left||typeof item[1]!=='string')throw Error();
      left-=item[0];
    }
    if(left!==0)throw Error();
    return {status:'ok',pooled:!!blocks};
  }catch{return {status:'broken'}}
}
async function browserProjectCapacity(){
  const estimate=await navigator.storage?.estimate?.();
  if(!estimate?.quota||!Number.isFinite(estimate.usage))return null;
  return {available:Math.max(0,estimate.quota-estimate.usage),total:estimate.quota};
}
const healthMB=1024*1024;
let capacityJob=null,capacityChecked=0,capacityResult=null,warningSeq=0;
function projectCapacity(fresh=false){
  if(capacityJob)return capacityJob;
  if(!fresh&&Date.now()-capacityChecked<15000)return Promise.resolve(capacityResult);
  capacityJob=projectIO('Capacity').catch(()=>null).then(v=>{
    capacityJob=null;capacityChecked=Date.now();
    return capacityResult=Number.isFinite(v?.available)&&v.available>=0?v:null;
  });
  return capacityJob;
}
function healthFree(v){
  if(!v)return '剩余空间未知';
  const mb=v.available/healthMB;
  return (nativeDesktop?'磁盘可用 ':'浏览器额度约剩 ')+(mb>=1024?(mb/1024).toFixed(1)+' GB':Math.floor(mb)+' MB');
}
function recordingBudget(available,seconds,channels,rate){
  // Float mono recovery journal + 24-bit PCM, with a margin for headers
  // and temporary writes. Camera footage and unrelated projects are excluded.
  const perSecond=7*rate*Math.max(1,channels),reserve=256*healthMB;
  return {low:available<512*healthMB||available<seconds*perSecond+reserve,
    minutes:Math.floor(Math.max(0,available-reserve)/perSecond/60)};
}
async function checkRecordingSpace(seconds=state.duration-state.time,channels=armedRoles().length){
  const seq=++warningSeq,warning=$('roomStorageWarning');
  warning.hidden=true;
  const v=await projectCapacity();
  if(seq!==warningSeq||!room.active||!v)return;
  const {low,minutes}=recordingBudget(v.available,seconds,channels,ac?.sampleRate||48000);
  if(!low)return;
  warning.textContent=healthFree(v)+'，按 '+Math.max(1,channels)+' 路人声估算'+(minutes?'还可录约 '+minutes+' 分钟':'剩余不足 1 分钟')+'，未计视频。建议先腾出空间。  ×';
  warning.setAttribute('aria-label',warning.textContent.slice(0,-1)+'点击关闭提醒');
  warning.onclick=()=>{warning.hidden=true};warning.hidden=false;
}
function bindProjectHealth(){
  const button=$('plHealth'),space=$('plSpace');
  button.onclick=()=>openProjectHealth();
  projectCapacity(true).then(v=>{
    if(!space.isConnected)return;
    space.textContent=' · '+healthFree(v);
    button.classList.toggle('healthLow',!!v&&v.available<512*healthMB);
  });
}
const healthStatus={missing:'缺少工程或素材',broken:'内容校验异常',unreadable:'项目索引无法读取',
  unavailable:'暂时无法读取',changed:'检查时已更新，请重查'};
function healthDescription(row,deep){
  if(row.status==='ok')return !row.pooled?'旧格式 · 结构通过':deep?'素材校验通过':'结构通过';
  return healthStatus[row.status]||healthStatus.unavailable;
}
// Keep the source project and editor session untouched. Only a selected local
// revision may be read. Never pass its id or revision token into Save.
async function healthRestoreCopy(item,version,{name,verify}={}){
  const {meta,blob}=await projectIO('OpenVersion',{id:item.id,expected:item.updated,version,localOnly:true},null,verify);
  verify?.();
  await readProjectData(blob);
  const {artist,tracks,duration,coverId,bpm,takes,latencyMs,mixName,songId,songTitle}=meta;
  const copy=await labeledProjectBlob(blob,item);
  const saved=await projectIO('Save',{name:name||projectTitle('恢复 · '+item.name),artist,tracks,duration,coverId,
    bpm,takes,latencyMs,mixName,songId,songTitle,tags:item.tags,favorite:item.favorite,size:copy.size,
    kind:'copy',note:'从 '+projectTimeLabel(version)+' 恢复'},copy,verify);
  rememberLocal(saved);
  const checked=await projectIO('Audit',{id:saved.id,expected:saved.updated,deep:true});
  if(checked.status!=='ok')throw Error('副本已创建，但未通过复查。原项目保留，请重新体检。');
  return saved;
}
async function chooseHealthVersion(item,actions){
  const versions=await localTask(()=>projectIO('Versions',{id:item.id,expected:item.updated,localOnly:true}));
  if(!versions||!actions.isConnected)return;
  const local=versions.slice(1).filter(v=>!v.cloud&&!v.damaged);
  if(!local.length){
    const tip=document.createElement('span');
    tip.textContent=versions.some(v=>v.cloud)?'仅有云端备份，可在版本时间线查看':'没有可用的本机备份';
    actions.firstChild.replaceWith(tip);
    return;
  }
  actions.innerHTML='<select aria-label="选择本机备份">'+local.map(v=>'<option value="'+versionTime(v)+'">'+
    esc(projectTimeLabel(versionTime(v))+' · '+(v.note||projectVersionKind(v)))+'</option>').join('')+
    '</select><button class="chip">恢复为副本</button>';
  actions.querySelector('button').onclick=async()=>{
    const version=Number(actions.querySelector('select').value);
    const saved=await localTask(()=>healthRestoreCopy(item,version));
    if(saved){
      resetProjectFilters();projectsPanel();toast('已创建并复查副本 · '+saved.name);
    }
  };
}
async function browserPoolStats67(){
  const db=await projectDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['content','versions'],'readonly');
    const refs=new Map();let logical=0,unique=0,maps=0;
    function count(data){
      if(!pooledVersion(data))return;
      maps++;
      for(const [hash,n] of data.parts){
        if(!Number.isSafeInteger(n)||n<=0||n>poolBlockSize||!/^[a-f0-9]{64}$/.test(hash)||
            refs.has(hash)&&refs.get(hash)!==n)throw Error('共享素材索引异常。');
        logical+=n;
        if(!refs.has(hash)){refs.set(hash,n);unique+=n}
      }
    }
    for(const key of ['content','versions']){
      // Skip the media: and refs: keys, never fetch PCM blocks to count them.
      const req=tx.objectStore(key).openCursor(key==='content'?IDBKeyRange.upperBound('media:',true):null);
      req.onsuccess=()=>{
        const cur=req.result;if(!cur)return;
        try{count(key==='content'?cur.value:cur.value.blob);cur.continue()}
        catch{tx.abort()}
      };
    }
    tx.onabort=()=>reject(Error('无法读取共享素材索引。'));
    tx.oncomplete=()=>resolve({logical,unique,maps,blocks:refs.size});
  });
}
function poolLabel67(stats){
  const fmt=n=>n>=1024*healthMB?(n/1024/healthMB).toFixed(2)+' GiB':(n/healthMB).toFixed(2)+' MiB';
  if(!stats?.maps)return '暂无使用共享素材的本机版本。';
  return stats.maps+' 份版本索引 · 引用合计 '+fmt(stats.logical)+' · 去重后 '+fmt(stats.unique)+
    ' · 节省 '+fmt(stats.logical-stats.unique)+'。不含旧格式文件、缓存和云端备份。';
}
function openProjectHealth(){
  modal('工程体检','<section id="healthStudio">'+
    '<div class="healthBar"><button class="chip" id="healthBack">‹ 我的项目</button><span id="healthSpace">正在查询空间…</span></div>'+
    '<div class="healthBar"><button class="chip" id="poolCheck67">查看共享素材占用</button><small id="poolReport67" role="status"></small></div>'+
    '<div class="healthSummary"><div class="healthBar"><strong id="healthState" role="status"></strong><b id="healthCount"></b></div>'+
    '<progress id="healthProgress" aria-label="已检查工程数"></progress><p id="healthScope"></p></div>'+
    '<div class="healthBar"><label><input id="healthOnly" type="checkbox"> 只看异常</label>'+
    '<button class="chip" id="healthCopy" disabled>复制报告</button><button class="chip" id="healthQuick">重新检查</button>'+
    '<button class="primary" id="healthDeep">深度校验</button><button class="chip" id="healthStop">停止检查</button></div>'+
    '<div id="plError" role="alert"></div><textarea id="healthReport" readonly hidden aria-label="检查报告"></textarea>'+
    '<div id="healthResults"></div></section>',true);
  const host=$('healthStudio'),list=$('healthResults'),bar=$('healthProgress'),only=$('healthOnly');
  const visible=()=>$('panel').open&&$('healthStudio')===host;
  let stopped=false,busy=false,deep=false,rows=[],total=0;
  $('healthBack').onclick=projectsPanel;
  $('poolCheck67').onclick=async()=>{
    const btn=$('poolCheck67'),box=$('poolReport67');
    btn.disabled=true;box.textContent='正在汇总本机素材索引…';
    try{box.textContent=poolLabel67(await projectIO('PoolStats'))}
    catch{box.textContent='暂时无法统计，建议先做深度校验。'}
    finally{btn.disabled=false}
  };
  $('healthStop').onclick=()=>{stopped=true;$('healthStop').disabled=true;$('healthState').textContent='检查完当前项目后停止…'};
  $('healthQuick').onclick=()=>scan(false);
  $('healthDeep').onclick=()=>scan(true);
  only.onchange=()=>render();
  $('healthCopy').onclick=async()=>{
    const report=['合拍 · '+(deep?'深度校验':'快速检查')+' · '+$('healthState').textContent,
      $('healthCount').textContent+' · '+$('healthSpace').textContent,$('healthScope').textContent,
      ...rows.map(r=>healthDescription(r,deep)+'\t'+r.item.name+(r.item.archived?'（归档）':''))].join('\n');
    try{await navigator.clipboard.writeText(report);toast('体检报告已复制')}
    catch{if(visible()){const area=$('healthReport');area.hidden=false;area.value=report;area.select()}}
  };
  function render(){
    const issues=rows.filter(r=>r.status!=='ok'),shown=only.checked?issues:issues.concat(rows.filter(r=>r.status==='ok'));
    list.replaceChildren();
    for(const r of shown){
      const it=r.item,ok=r.status==='ok',row=document.createElement('div');
      row.className='healthRow'+(ok?'':' issue');
      const sub=it.unreadable?'请保留原文件，检查项目索引和读取权限':
        [it.archived?'已归档':'',it.tracks+' 轨',projectBytes(it.size),projectTimeLabel(versionTime(it))].filter(Boolean).join(' · ');
      row.innerHTML='<div><strong>'+esc(it.name)+'</strong><small>'+esc(sub)+'</small></div><b>'+healthDescription(r,deep)+'</b>';
      if(!ok&&!it.unreadable&&r.status!=='changed'&&(it.versionCount||it.cloudHistory)){
        const actions=document.createElement('div');actions.className='healthActions';
        actions.innerHTML='<button class="chip">选择备份</button><button class="link">版本时间线</button>';
        actions.firstChild.onclick=()=>chooseHealthVersion(it,actions);
        actions.lastChild.onclick=()=>projectVersions(it);
        row.append(actions);
      }else if(r.status==='broken'||r.status==='missing'){
        const note=document.createElement('small');note.className='healthActions';
        note.textContent='没有本机备份，请保留原文件，检查是否另存过工程。';row.append(note);
      }
      list.append(row);
    }
    if(!shown.length)list.textContent=$('plError').textContent?'':!total?'项目库里还没有工程':only.checked?'已检查的项目中没有异常':'还未完成任何检查';
  }
  async function scan(full){
    if(busy||!visible())return;
    busy=true;deep=full;stopped=false;rows=[];total=0;
    $('plError').textContent='';$('healthReport').hidden=true;
    $('healthCopy').disabled=true;$('healthQuick').hidden=$('healthDeep').hidden=only.disabled=true;
    $('healthStop').hidden=$('healthStop').disabled=false;
    $('healthState').textContent='正在读取项目库…';$('healthCount').textContent='';
    $('healthScope').textContent='检查本机当前版本，含已归档项目。'+(deep?'逐块比对素材校验值，旧格式仅检查结构。':'核对工程结构和素材大小。若仍无法打开，可再做深度校验。')+' 不下载云端备份。';
    bar.removeAttribute('value');list.replaceChildren();
    projectCapacity(true).then(v=>{if(visible())$('healthSpace').textContent=healthFree(v)});
    try{
      const items=await projectIO('HealthList');
      if(!visible())return;
      total=items.length;bar.max=total||1;bar.value=0;
      let issues=0;
      for(const item of items){
        if(!visible()||stopped)break;
        $('healthState').textContent=(deep?'正在校验 · ':'正在检查 · ')+item.name;
        let result;
        if(item.unreadable)result={status:'unreadable'};
        else try{result=await projectIO('Audit',{id:item.id,expected:item.updated,deep})}
        catch(e){result={status:e.message===projectConflict?'changed':'unavailable'}}
        if(!visible())return;
        rows.push({item,...result});if(result?.status!=='ok')issues++;
        bar.value=rows.length;$('healthCount').textContent=rows.length+' / '+total+'  ·  '+issues+' 个异常';
        if(rows.length%6===0)await new Promise(done=>setTimeout(done,0));
      }
      if(!visible())return;
      $('healthState').textContent=stopped&&rows.length<total?'已停止，以下为部分结果':deep?'深度校验完成':'快速检查完成';
      $('healthCopy').disabled=!rows.length;
      if(!total)bar.value=1;
    }catch(e){
      if(!visible())return;
      $('healthState').textContent='检查未完成';$('plError').textContent=e.message;bar.value=0;
    }finally{
      if(visible()){
        busy=false;only.disabled=$('healthQuick').hidden=$('healthDeep').hidden=false;
        $('healthStop').hidden=true;render();
      }
    }
  }
  scan(false);
}
