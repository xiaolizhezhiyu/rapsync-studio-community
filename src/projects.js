// The EXE stores projects in the user's RapSync directory. The portable HTML
// uses one IndexedDB transaction for metadata + data, with the same revision
// check as the native bridge. Neither backend needs a file picker.
const projects={session:{meta:null,rev:0,saved:0},list:[],queue:Promise.resolve(),loading:false,
  timer:0,message:'',database:null,view:'recent',query:'',tagQuery:'',generation:0,
  autoBackup:true,backupLimit:20};
try{projects.autoBackup=localStorage.getItem('rapsync.projects.autobackup')!=='0'}catch{}
const projectCall=(method,data={})=>windowsSound.call('project'+method,JSON.stringify(data));
const projectConflict='项目已在别处修改。请重新打开，或将当前修改保存为副本。';
function rememberLocal(entry){
  projects.list=[entry,...projects.list.filter(x=>x.id!==entry.id)].sort((a,b)=>b.updated-a.updated);paintLocalStatus();
}
function attachLocalMeta(entry){
  const s=projects.session;
  s.meta=entry;s.tags=projectTags(entry.tags);s.favorite=!!entry.favorite;
}
async function projectForAction(item){
  const s=projects.session;
  if(s.meta?.id!==item.id){
    const parked=openTabFor(item.id);
    if(parked&&parked.session.meta.updated!==item.updated)throw Error(projectConflict);
    return item;
  }
  await flushLocalProject();
  // Never adopt the other window's revision token for stale editor content.
  if(s!==projects.session||s.meta?.id!==item.id||s.meta.updated<item.updated)throw Error(projectConflict);
  return s.meta;
}
async function updateProjectMeta(item,changes){
  item=await projectForAction(item);
  const entry=await projectIO('Rename',{id:item.id,expected:item.updated,name:changes.name??item.name,
    tags:projectTags(changes.tags??item.tags),favorite:!!(changes.favorite??item.favorite)});
  if(entry.id===projects.session.meta?.id)attachLocalMeta(entry);
  updateParkedMeta(entry);
  rememberLocal(entry);return entry;
}
async function readLocalList(){
  const items=await projectIO('List');projects.list=items||[];paintLocalStatus();return projects.list;
}
function paintLocalStatus(){
  paintProjectTabs();
  const s=projects.session,name=s.meta?.name||state.title;
  const pending=s.rev>s.saved,text=s.error?'保存失败':s.saving?'保存中…':pending?'待保存':s.meta?'已保存':'保存项目';
  $('projectCount').textContent=projects.list.filter(p=>!p.archived).length||'';
  $('projectCount').hidden=!$('projectCount').textContent;
  paintRecent();
  for(const id of ['projectSave','roomSave']){
    const el=$(id);el.querySelector('span').textContent=text;
    el.title=s.error||((s.meta?name+' · ':'')+'保存到我的项目 (Ctrl+S)');
    el.dataset.status=s.error?'error':s.saving?'writing':pending?'dirty':'saved';
    if(id==='roomSave'&&state.recording&&(state.recording.rescue?.protected||state.recording.rescueFailed)){
      const failed=state.recording.rescueFailed;
      const paged=!!state.recording.rescue?.evictedPages;
      el.querySelector('span').textContent=failed?'保护中断':paged?'分段保护中':'干声保护中';
      el.dataset.status=failed?'error':'saved';
      el.title=failed?'草稿写入失败，请录完后立即保存':paged?'较早的录音已写入本机草稿，最近几秒保留在内存中。中断后可从「我的项目」恢复。':'正在分段保存临时干声，录制中断后可从「我的项目」恢复';
    }
  }
  $('activeProject').hidden=!s.meta;$('activeProject').textContent=s.meta?.name||'';
  $('activeProject').title=name+' · 打开我的项目';
  if(room.active){$('roomSong').textContent=name;$('roomSong').title=name+' · '+state.title}
  const bar=$('localCurrent');
  if($('poolStatus')){
    const p=lastPoolWrite,bytes=n=>n?projectBytes(n):'0 KB';
    $('poolStatus').textContent=p&&s.meta?.id===p.id?'增量保存 · 新写入 '+bytes(p.written)+' · 复用 '+bytes(p.size-p.written):'相同素材在本机共享，导出工程包含完整素材。';
  }
  if(bar){bar.querySelector('strong').textContent=name;bar.querySelector('small').textContent=s.error||(!s.meta&&!s.saving&&!pending?'当前工作区 · 尚未保存':text)}
}
function beginLocalSession(){
  const next={meta:null,rev:0,saved:0,tags:[],favorite:false};
  mcpLeaveProject(next);
  clearTimeout(projects.timer);projects.session=next;room.trackDirty=false;paintLocalStatus();
}
function projectChanged(note='编辑工程'){
  if(!state.tracks.length||projects.loading||editHistory.restoring)return;
  const s=projects.session;
  s.rev++;s.note=projectText(note,120);s.error='';paintLocalStatus();
  clearTimeout(projects.timer);projects.timer=setTimeout(autoSaveLocal,2800);
}
function autoSaveLocal(){
  const s=projects.session;
  if(s.saved>=s.rev||s.error)return;
  if(state.recording||state.busy||room.editDrag||editHistory.pending||projects.loading||s.saving){
    projects.timer=setTimeout(autoSaveLocal,1250);return;
  }
  saveLocalProject().catch(e=>toast('项目未能自动保存 · '+e.message));
}
function projectTitle(text){return projectText(text)}
function projectMeta(options){
  const s=projects.session,existing=s.meta,cal=projectLatencyCalibration();
  const kind=options.kind||(options.copy?'copy':options.force?'manual':existing?'auto':'create');
  const note=options.note||(options.copy?'另存副本':s.rev>s.saved?s.note:'')||({create:'新建项目',manual:'手动保存',import:'导入工程'})[kind]||'自动保存';
  return {name:projectTitle(options.name||existing?.name||state.title)||'未命名项目',
    artist:projectText(state.artist,260),duration:state.duration,tracks:state.tracks.length,coverId:state.libraryId||null,songId:state.libraryId||null,songTitle:projectText(state.title,260),
    tags:projectTags(existing?.tags??s.tags),favorite:!!(existing?.favorite??s.favorite),
    kind,note:projectText(note,120),bpm:state.bpm,takes:state.takes.length,latencyMs:cal&&!cal.unset?cal.ms:null,
    mixName:projectMixSummary(),backup:projects.autoBackup||!!options.checkpoint};
}
function saveTakeVersion(added){
  const first=state.takes[0],batch=first?.batch||first?.serial;
  if(first?.calibration)projects.session.calibrations=projectCalibrations(first.calibration);
  const note='录音 '+pad(batch||1)+' · '+added.map(t=>t.role).join(' + ');
  // Snapshot synchronously before another take, removal or undo can alter it.
  return saveLocalProject({kind:'take',note}).catch(e=>{roomError('录音仍在工作区，保存未完成。'+e.message);return null});
}
async function saveLocalAndNotify(){
  const result=await saveLocalProject({force:true});toast('已保存到我的项目 · '+result.name);return true;
}
async function saveLocalProject(options={}){
  const s=projects.session;
  if(!state.tracks.length||state.recording||room.editDrag)throw Error('请先结束录制或编辑。');
  if(s.saving&&!['take','preset'].includes(options.kind)){
    try{await s.saving}catch(err){if(!options.copy)throw err}
    if(s!==projects.session)throw Error('当前项目已切换。');
    if(!options.copy&&!options.name&&!options.force&&s.saved===s.rev)return s.meta;
    if(s.saving)return saveLocalProject(options);
  }
  clearTimeout(projects.timer);
  const rev=s.rev,meta=projectMeta(options),previous=s.saving;
  const job=(async()=>{
    // Capture now, but never let a failed later snapshot clear the saving
    // indicator while an older revision is still committing to disk.
    const [prior,snapshot]=await Promise.allSettled([previous,projectBlob()]);
    if(prior.status==='rejected')throw prior.reason;
    if(snapshot.status==='rejected')throw snapshot.reason;
    const data=snapshot.value;
    if(!data?.size)throw Error('无法创建项目快照。');
    const old=options.copy?null:s.meta;
    if(old){meta.id=old.id;meta.expected=old.updated;if(old.kind==='named')meta.backup=true}
    options.verify?.();
    const result=await projectIO('Save',{...meta,size:data.size},data,options.verify);
    s.meta=result;s.tags=projectTags(result.tags);s.favorite=!!result.favorite;s.saved=rev;s.error='';
    rememberLocal(result);
    if(projects.session===s&&s.rev===rev){
      state.unsavedTakes=false;room.trackDirty=false;roomTransport();
    }
    return result;
  })();
  s.error='';s.saving=job;paintLocalStatus();
  try{return await job}
  catch(e){s.error=(e?.message||'项目保存未完成。')+' 可另存副本或导出备份。';throw e}
  finally{
    if(s.saving===job)s.saving=null;
    if(projects.session===s){
      paintLocalStatus();
      if(!s.error&&s.rev>s.saved){clearTimeout(projects.timer);projects.timer=setTimeout(autoSaveLocal,1500)}
    }
  }
}
async function flushLocalProject(){
  const s=projects.session;
  while(s.saving)await s.saving;
  if(s===projects.session&&s.rev>s.saved)await saveLocalProject();
}
window.projectsClosingState='ready';
window.projectsBeforeClose=()=>{
  if(state.recording||room.editDrag)return false;
  if(editHistory.pending&&!state.busy)historyCommit();
  const s=projects.session;
  if(!s.saving&&s.saved>=s.rev&&!s.error){window.projectsClosingState='ready';return false}
  if(s.error){window.projectsClosingState='error';return false}
  window.projectsClosingState='saving';
  flushLocalProject().then(()=>{window.projectsClosingState=projects.session.rev>projects.session.saved?'error':'ready'},
    ()=>{window.projectsClosingState='error'});
  return true;
};
function projectWhen(ms){
  const d=new Date(ms),now=new Date();
  return (d.toDateString()===now.toDateString()?'今天':(d.getFullYear()===now.getFullYear()?'':d.getFullYear()+'/')+pad(d.getMonth()+1)+'/'+pad(d.getDate()))+' '+pad(d.getHours())+':'+pad(d.getMinutes());
}
function projectBytes(n){return n<1048576?Math.max(1,Math.round(n/1024))+' KB':(n/1048576).toFixed(n>10485760?0:1)+' MB'}
function projectCover(entry){
  const image=(demo.library.find(s=>s.id===entry.coverId)||singleRecords.get(entry.coverId)?.song)?.cover;
  if(image)return '<img class="plCover" src="'+image+'" alt="">';
  const seed=[...entry.name].reduce((a,c)=>a+c.charCodeAt(0),0);
  const bars=Array.from({length:14},(_,i)=>'<i style="height:'+(14+(17*i*i+13*i+seed*(i+1))%66)+'%"></i>').join('');
  return '<div class="plCover plWave" style="--project-color:'+laneColors[seed%laneColors.length]+'" aria-hidden="true">'+bars+'</div>';
}
const projectNormalize=value=>String(value||'').normalize('NFKC').toLowerCase().trim();
function projectTagList(){
  const tags=new Map();
  for(const p of projects.list)for(const tag of projectTags(p.tags))tags.set(projectNormalize(tag),tag);
  return [...tags.values()].sort((a,b)=>a.localeCompare(b,'zh-CN'));
}
function resetProjectFilters(){
  projects.view='recent';projects.query='';projects.tagQuery='';
}
function renderLocalList(){
  const host=$('localList');if(!host)return;
  const terms=projectNormalize(projects.query).split(/\s+/).filter(Boolean),tag=projectNormalize(projects.tagQuery);
  const current=projects.list.filter(p=>!p.archived),archive=projects.view==='archive',favorite=projects.view==='favorite';
  const shown=projects.list.filter(p=>{
    if(!!p.archived!==archive||favorite&&!p.favorite)return false;
    const tags=projectTags(p.tags).map(projectNormalize);
    if(tag&&!tags.includes(tag))return false;
    const text=projectNormalize([p.name,p.artist,...tags].join(' '));
    return terms.every(term=>term.startsWith('#')?tags.includes(term.slice(1)):text.includes(term));
  });
  const choices=projectTagList(),select=$('plTagSearch');
  if(tag&&!choices.some(t=>projectNormalize(t)===tag))choices.unshift(projects.tagQuery);
  select.replaceChildren(new Option('全部标签',''),...choices.map(t=>new Option(t,t)));
  select.value=choices.find(t=>projectNormalize(t)===tag)||'';
  select.disabled=!choices.length;
  for(const [id,view] of [['plRecent','recent'],['plFavorites','favorite'],['plArchive','archive']]){
    $(id).setAttribute('aria-pressed',String(projects.view===view));
  }
  $('plRecent').querySelector('span').textContent=current.length;
  const searching=!!(terms.length||tag);
  const empty=searching?['没有匹配的项目','试试其他关键词或清除筛选。']:
    archive?['暂无归档项目','已归档的项目可以随时恢复。']:favorite?['还没有收藏','点项目旁的星标，把常用工程放到这里。']:
    ['还没有本机项目','从空白时间线开始，或把正在编辑的内容存到这里。'];
  host.innerHTML=shown.length?shown.map((item,i)=>{
    const active=item.id===projects.session.meta?.id,name=esc(item.name),tags=projectTags(item.tags);
    const extra=tags.length?'<span class="plTags">'+tags.slice(0,3).map(t=>'<span>'+esc(t)+'</span>').join('')+
      (tags.length>3?'<span>+'+(tags.length-3)+'</span>':'')+'</span>':'';
    const star=item.favorite?'取消收藏':'收藏';
    return '<article class="plRow" data-local-row="'+i+'"><button class="plOpen" data-project-open="'+i+'" '+(item.archived?'disabled':'')+'>'+
      projectCover(item)+'<div class="plName"><strong title="'+name+'">'+name+'</strong>'+(active?'<b>当前</b>':openTabFor(item.id)?'<b>已打开</b>':'')+
      '<small>'+(item.damaged?'文件不完整 · 查看备份':esc(item.artist||'本地录音')+' · '+mmss(item.duration)+' · '+item.tracks+' 轨')+'</small>'+extra+'</div>'+
      '<div class="plDate"><time>'+projectWhen(item.updated)+'</time><small>'+projectBytes(item.size)+'</small></div></button>'+
      (item.archived?'<button class="chip" data-restore-project="'+i+'">恢复</button>':
       '<div class="plRowTools"><button class="icon plStar" data-project-star="'+i+'" aria-pressed="'+!!item.favorite+'" aria-label="'+star+' '+name+'" title="'+star+'">'+icon('star')+'</button>'+
       '<button class="icon plHistory" data-project-history="'+i+'" aria-label="版本时间线 '+name+'" title="版本时间线">'+icon('clock')+'</button>'+
       '<button class="icon plDots" data-local-more="'+i+'" aria-label="管理 '+name+'" title="标签、改名、复制、备份或归档">'+icon('dots')+'</button></div>')+'</article>';
  }).join(''):'<div class="plEmpty">'+icon(searching?'search':favorite?'star':'folder')+'<b>'+empty[0]+'</b><span>'+empty[1]+'</span>'+
    (searching?'<button id="plClear" class="chip">清除筛选</button>':'')+'</div>';
  if($('plClear'))$('plClear').onclick=()=>{projects.query=projects.tagQuery=$('plSearch').value='';renderLocalList()};
  for(const b of all('[data-project-open]',host))b.onclick=()=>{
    const item=shown[+b.dataset.projectOpen];return item.damaged?projectVersions(item):openLocalProject(item);
  };
  for(const b of all('[data-local-more]',host))b.onclick=()=>manageLocalProject(shown[+b.dataset.localMore]);
  for(const b of all('[data-project-history]',host))b.onclick=()=>projectVersions(shown[+b.dataset.projectHistory]);
  for(const b of all('[data-restore-project]',host))b.onclick=()=>archiveLocalProject(shown[+b.dataset.restoreProject],false);
  for(const b of all('[data-project-star]',host))b.onclick=async()=>{
    const item=shown[+b.dataset.projectStar];
    const entry=await localTask(()=>updateProjectMeta(item,{favorite:!item.favorite}));
    if(entry){renderLocalList();toast(entry.favorite?'已收藏 · '+entry.name:'已取消收藏')}
  };
}
function localError(e){
  const msg=e?.message||String(e);
  if(!$('panel').open){toast(msg);return}
  if($('plError'))$('plError').textContent=msg;
  else if($('err'))fail(msg);else toast(msg);
}
async function localTask(fn){
  if(projects.loading||state.busy||state.recording||room.editDrag)return;
  const host=$('panelContent'),oldCursor=host.style.cursor;
  projects.loading=true;state.busy=true;host.inert=true;host.style.cursor='progress';$('close').disabled=true;
  if($('plError'))$('plError').textContent='';
  try{return await fn()}catch(e){localError(e);return false}
  finally{
    state.busy=false;projects.loading=false;host.inert=false;host.style.cursor=oldCursor;$('close').disabled=false;
    paintLocalStatus();if(room.active)roomTransport();
  }
}
async function openLocalProject(entry){
  if(projects.loading||state.recording)return;
  const existing=openTabFor(entry.id);
  if(existing&&existing!==tabDesk.active)return switchProjectTab(existing);
  if(entry.id===projects.session.meta?.id&&entry.updated===projects.session.meta.updated){
    closePanel();if(!room.active)recordPanel();return;
  }
  const oldRoom=room.active;
  const ok=await localTask(async()=>{
    await flushLocalProject();
    const {meta,blob}=await projectIO('Open',{id:entry.id,expected:entry.updated});
    await applyProjectData(await readProjectData(blob),entry.id);
    attachLocalMeta(meta);projects.session.rev=projects.session.saved=0;
    resetProjectHistory();return true;
  });
  if(ok){
    if(oldRoom)resumeProjectRoom();else recordPanel();
    paintLocalStatus();toast('已打开 · '+entry.name);
  }
}
function resetProjectHistory(){
  editHistory.past.length=editHistory.future.length=0;editHistory.pending=null;historyUpdateUI();
}
function resumeProjectRoom(){
  room.session=null;room.active=false;room.rows=[];room.rangePlaying=false;
  $('recordRoom').hidden=true;$('playerPage').hidden=$('playerHeader').hidden=false;
  recordPanel(state.time);
}
function localEditForm(mode,item){
  const blank=mode==='blank',rename=mode==='rename';
  const name=blank?'未命名项目':rename?item.name:mode==='copy'?(item?.name||projects.session.meta?.name||state.title)+' · 副本':projects.session.meta?.name||state.title;
  modal(blank?'新建项目':rename?'项目改名':mode==='copy'?'另存副本':'保存到我的项目',
    '<div id="plForm" class="stack"><label class="field">项目名称<input id="plName" type="text" maxlength="100" value="'+esc(name)+'"></label>'+
    (blank?'<div class="plFormGrid"><label class="field">速度（BPM）<input id="plBpm" type="number" min="30" max="300" value="120"></label><label class="field">时长（分钟）<input id="plMinutes" type="number" min="1" max="30" step="1" value="3"></label></div>'+
    '<p class="hint">从一条空白人声轨开始。可以直接录音、添加音轨，或把本地音频拖到时间线上。</p>':
    '<p class="hint">'+(rename?'只更改列表里的项目名称，歌名和录音保持不变。':mode==='copy'?'原项目会保留。副本可以独立剪辑和混音。':'音轨、录音、效果链与分段设置会一起保存。')+'</p>')+
    '<div id="plError" role="alert"></div><div class="foot"><button id="plCancel" class="secondary">返回</button><button id="plCommit" class="primary">'+(blank?'创建并进入录音台':rename?'确认改名':mode==='copy'?'保存副本':'保存项目')+'</button></div></div>');
  const input=$('plName');input.focus();input.select();
  $('plCancel').onclick=projectsPanel;
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('plCommit').click()}};
  $('plCommit').onclick=async()=>{
    const next=projectTitle(input.value);if(!next)return localError('请填写项目名称。');
    const bpm=Number($('plBpm')?.value),minutes=Number($('plMinutes')?.value);
    if(blank&&(!Number.isFinite(bpm)||bpm<30||bpm>300||!Number.isInteger(minutes)||minutes<1||minutes>30))return localError('速度可选 30–300 BPM，时长可选 1–30 个整分钟。');
    const fromRoom=room.active;
    const ok=await localTask(async()=>{
      if(blank){
        await flushLocalProject();
        const old=captureProjectTab(),oldTab=tabDesk.active;
        try{
          newSession();
          const t=makeBlankLane('人声 01');
          setSong({title:next,artist:'本地录音',freeTimeline:true,time:0,duration:minutes*60,bpm,raw:'',tracks:[t],demo:false,key:'C',scale:'major',keySource:'manual',keyConfidence:0});
          room.captureTrack=t.id;await saveLocalProject({name:next});resetProjectHistory();
        }catch(err){rollbackProjectTab(oldTab,old);throw err}
      }else if(rename){
        await updateProjectMeta(item,{name:next});
      }else if(mode==='copy'&&item&&item.id!==projects.session.meta?.id){
        const {blob,meta}=await projectIO('Open',{id:item.id,expected:item.updated});
        const {artist,tracks,duration,coverId,tags,favorite,bpm,takes,latencyMs,mixName}=meta;
        const copy=await labeledProjectBlob(blob,meta);
        rememberLocal(await projectIO('Save',{name:next,artist,tracks,duration,coverId,tags,favorite,bpm,takes,latencyMs,mixName,
          size:copy.size,kind:'copy',note:'复制项目'},copy));
      }else{
        // Save As is also the recovery path after a concurrent edit. Never write the prior id first.
        await saveLocalProject({name:next,copy:mode==='copy'||!projects.session.meta});
      }
      return true;
    });
    if(!ok)return;
    if(blank){closePanel();if(fromRoom)resumeProjectRoom();else recordPanel();paintLocalStatus();toast('已创建 · '+next)}
    else{resetProjectFilters();projectsPanel();toast(rename?'已改名':'已保存 · '+next)}
  };
}
async function archiveLocalProject(item,archived){
  const ok=await localTask(async()=>{
    item=await projectForAction(item);
    const entry=await projectIO('Archive',{id:item.id,expected:item.updated,archived});
    if(entry.id===projects.session.meta?.id){projects.session.meta=null;projects.session.saved=projects.session.rev}
    if(archived)dropParkedProject(entry.id);
    rememberLocal(entry);return true;
  });
  if(ok){resetProjectFilters();projectsPanel();toast(archived?'已归档，可在「已归档」恢复':'项目已恢复')}
}
function projectTimeLabel(ms){
  const d=new Date(ms);
  return projectWhen(ms)+':'+pad(d.getSeconds());
}
function projectVersionDescription(item){
  return [item.tracks+' 轨',Number.isInteger(item.takes)?item.takes+' 条录音':'',
    item.bpm?Number(item.bpm.toFixed(2))+' BPM':'',item.mixName,
    Number.isFinite(item.latencyMs)?'补偿 '+item.latencyMs+' ms':'',projectBytes(item.size)].filter(Boolean).join(' · ');
}
function projectVersionKind(row){
  return ({auto:'自动保存',manual:'手动保存',take:'录音',preset:'混音预设',restore:'恢复',create:'新建',import:'导入',copy:'副本',named:'命名版本'})[row.kind]||'已保存';
}
async function restoreProjectVersion(item,version){
  const fromRoom=room.active;
  const ok=await localTask(async()=>{
    await flushLocalProject();
    const args={id:item.id,expected:item.updated,version:versionTime(version)};
    const status=$('plCloudProgress'),timeline=$('plTimeline'),host=$('panelContent');
    let timer=0,busy=false,stopped=false,cancelled=false;
    const stopProgress=()=>{
      stopped=true;clearInterval(timer);
      if(!status||!version.cloud)return;
      host.inert=true;
      for(const el of timeline.children)el.inert=false;
      status.hidden=true;
    };
    if(status&&version.cloud){
      const label=$('plDownloadLabel'),bar=$('plDownloadBar'),cancel=$('plCancelDownload');
      status.hidden=false;label.textContent='正在连接 GitHub · '+projectBytes(version.size);
      for(const el of timeline.children)el.inert=el!==status;
      host.inert=false;cancel.disabled=true;bar.removeAttribute('value');
      cancel.onclick=async()=>{
        cancelled=true;cancel.disabled=true;label.textContent='正在取消下载…';
        await projectCall('CancelDownload').catch(()=>{});
      };
      timer=setInterval(async()=>{
        if(busy||stopped||cancelled)return;
        busy=true;
        try{
          const pct=await projectCall('HistoryProgress');
          if(stopped||cancelled||!(pct>=0))return;
          bar.value=pct;cancel.disabled=pct>=100;
          label.textContent=pct<100?'正在从 GitHub 取回工程 · '+pct+'%':'正在校验工程和音轨…';
        }catch{}finally{busy=false}
      },850);
    }
    try{
      const {blob}=await projectIO('OpenVersion',args);
      // Decode first. The native host checks the version again before
      // promotion and reuses the verified temporary download only once.
      stopProgress();
      if(cancelled)throw Error('已取消下载，当前工程未改动。');
      const prepared=await readProjectData(blob);
      const next=await projectIO('Restore',{...args,note:'恢复至 '+projectTimeLabel(args.version)});
      await applyProjectData(prepared,item.id);
      attachLocalMeta(next);rememberLocal(next);resetProjectHistory();
      return true;
    }finally{
      stopProgress();
      if(nativeDesktop&&item.cloudHistory)await projectIO('ReleasePreview').catch(()=>{});
    }
  });
  if(!ok)return;
  if(fromRoom)resumeProjectRoom();else recordPanel(state.time);
  paintLocalStatus();
  toast(item.damaged?'已从备份恢复工程':'已恢复 · 恢复前的版本已保留');
}
function projectComparePanel(rows){
  if(rows.length<2)return '';
  const select=(key,index)=>'<label class="field">版本 '+key+'<select id="plCompare'+key+'">'+
    rows.map((v,i)=>'<option value="'+i+'"'+(i===index?' selected':'')+'>'+esc((i?'':'当前 · ')+(v.note||projectVersionKind(v))+' · '+projectTimeLabel(versionTime(v)))+'</option>').join('')+'</select></label>';
  return '<details id="plCompare"><summary>比较两个版本</summary><div class="plCompareChoose">'+select('A',0)+select('B',1)+'</div>'+
    '<div id="plCompareResult" role="status"></div><small class="hint">高亮显示保存信息的差异。比较不会切换工程或改动音轨。</small></details>';
}
function bindProjectCompare(rows){
  const left=$('plCompareA'),right=$('plCompareB'),result=$('plCompareResult');
  if(!left||!right||!result)return;
  const fields=[['轨道数','tracks'],['录音条数','takes'],['BPM','bpm'],['延迟补偿','latencyMs'],['工程大小','size'],['混音方案','mixName']];
  const display=(row,k)=>{
    const v=row[k];
    if(v==null||v==='')return '—';
    if(k==='size')return projectBytes(v);
    if(k==='latencyMs')return v+' ms';
    if(k==='bpm')return Number(Number(v).toFixed(2)).toString();
    return String(v);
  };
  let previous=[left.value,right.value];
  const compare=e=>{
    if(left.value===right.value){
      if(e?.target===left)right.value=previous[0];else left.value=previous[1];
    }
    previous=[left.value,right.value];
    const a=rows[+left.value],b=rows[+right.value];
    let count=0;
    const body=fields.map(([label,k])=>{
      const av=display(a,k),bv=display(b,k),different=av!==bv||k==='size'&&a.size!==b.size;
      if(different)count++;
      const sizeDetail=k==='size'&&different&&av===bv;
      return '<tr class="'+(different?'changed':'same')+'"><th scope="row">'+label+'</th><td>'+esc(sizeDetail?a.size+' B':av)+'</td><td>'+esc(sizeDetail?b.size+' B':bv)+'</td></tr>';
    }).join('');
    result.innerHTML='<table><thead><tr><th scope="col">'+(count?count+' 项变化':'信息相同')+'</th><th scope="col">版本 A</th><th scope="col">版本 B</th></tr></thead><tbody>'+body+'</tbody></table>';
  };
  left.onchange=right.onchange=compare;compare();
}
async function projectVersions(item){
  const rows=await localTask(async()=>{
    item=await projectForAction(item);
    return projectIO('Versions',{id:item.id,expected:item.updated});
  });
  if(!rows?.length)return;
  const current=rows[0],active=projects.session.meta?.id===current.id;
  const hasOlder=rows.length>1,cloudMode=!!current.cloudHistory;
  const pending=rows.filter(v=>v.uploadPending).length,online=rows.filter(v=>v.cloud).length;
  const note=current.damaged?'当前文件不完整，请从下方选择可用备份。':
    cloudMode?(pending?'有 '+pending+' 个版本待上传。验证成功后会自动移除本机历史副本。':'当前工程保存在本机。恢复云端版本需要联网，恢复前会保留当前版本。'):
    hasOlder?'恢复前会保留当前版本，项目名称、标签和收藏不变。':
    projects.autoBackup?'下次保存后，当前版本会留在这里。':'已关闭自动备份，可在「我的项目」中开启。';
  const history=rows.map((v,i)=>{
    const kind=projectVersionKind(v),title=v.note||kind,tm=versionTime(v);
    const flags=v.damaged?'<span class="plBroken">不可用</span>':
      !i?'<span class="plCurrent">当前版本</span>':
      '<button class="chip plRestore" data-restore-version="'+i+'" title="恢复 '+esc(title)+'" aria-label="一键恢复 '+esc(title)+'">'+icon('undo')+'一键恢复</button>';
    return '<li class="plVersion" data-version-row="'+i+'" data-kind="'+esc(v.kind||'')+'">'+
      '<i class="plVersionDot" aria-hidden="true"></i><div class="plRevisionBody">'+
      '<div class="plRevisionStamp"><time datetime="'+new Date(tm).toISOString()+'">'+projectTimeLabel(tm)+'</time>'+
      (kind!==title?'<span>'+esc(kind)+'</span>':'')+
      (v.cloud?'<span class="plCloud">GitHub 云端</span>':v.uploadPending?'<span class="plWaiting">待上传</span>':'')+'</div>'+
      '<strong>'+esc(title)+'</strong><small>'+esc(projectVersionDescription(v))+'</small></div>'+flags+'</li>';
  }).join('');
  modal('版本时间线','<section id="plTimeline">'+
    '<div class="plInfo">'+projectCover(current)+'<div><strong>'+esc(current.name)+'</strong>'+
    '<small>'+Math.max(0,rows.length-1)+' 个历史版本 · 自动备份'+(projects.autoBackup?'已开启':'已关闭')+'</small></div></div>'+
    '<p class="plSafety'+(current.damaged?' warning':'')+'">'+icon('clock')+esc(note)+'</p>'+
    (cloudMode?'<div id="plCloudProgress" hidden><div><span id="plDownloadLabel" role="status"></span><progress id="plDownloadBar" aria-label="云端工程下载进度" max="100"></progress></div><button class="chip" id="plCancelDownload">取消下载</button></div>':'')+
    '<ol class="plVersions" aria-label="按保存时间倒序排列">'+history+'</ol>'+projectComparePanel(rows)+
    (active&&!current.damaged?'<form id="plCheckpoint"><input type="text" maxlength="80" id="plVersionName" placeholder="给当前版本起名，如「副歌定稿」" aria-label="版本名称"><button class="chip" id="plSaveVersion" type="submit">'+icon('save')+'保存版本</button></form>':'')+
    '<div id="plError" role="alert"></div><div class="plTimeFoot"><button id="plVersionBack" class="link">'+icon('back')+'我的项目</button>'+
    (cloudMode?'<small>'+online+' 个云端版本'+(pending?' · '+pending+' 个待上传':'')+'</small>'+
      (pending?'<button id="plCloudRetry" class="chip">重试并刷新</button>':''):
      '<small>最多保留 '+projects.backupLimit+' 个历史版本</small>')+'</div></section>');
  if($('plCloudRetry'))$('plCloudRetry').onclick=async()=>{
    const started=await localTask(()=>projectIO('SyncHistory'));
    if(started){await projectVersions(current);toast('已请求重新同步，完成后可刷新时间线查看')}
  };
  for(const btn of all('[data-restore-version]',$('plTimeline'))){
    btn.onclick=()=>restoreProjectVersion(current,rows[+btn.dataset.restoreVersion]);
  }
  $('plVersionBack').onclick=projectsPanel;
  bindProjectCompare(rows);
  if($('plCheckpoint'))$('plCheckpoint').onsubmit=async e=>{
    e.preventDefault();
    const name=projectText($('plVersionName').value,80);
    if(!name){$('plVersionName').focus();return localError('请输入版本名称。')}
    if(projects.session.meta?.id!==current.id||projects.session.meta.updated!==current.updated)return localError(projectConflict);
    const entry=await localTask(()=>saveLocalProject({kind:'named',force:true,checkpoint:true,note:name}));
    if(entry){await projectVersions(entry);toast('已保存版本 · '+name)}
  };
}
function editProjectMeta(item){
  const suggestions=projectTagList().filter(t=>!item.tags?.includes(t)).slice(0,8);
  modal('标签与收藏','<div class="stack" id="plLabels"><div class="plInfo">'+projectCover(item)+'<div><strong>'+esc(item.name)+'</strong><small>'+esc(item.artist||'本地录音')+'</small></div></div>'+
    '<label class="field">项目标签<input id="plTags" maxlength="840" value="'+esc(projectTags(item.tags).join('、'))+'" placeholder="待混音、主唱、夜录"></label>'+
    '<p class="hint">用空格、逗号或顿号分隔。最多 20 个标签，每个不超过 40 字。</p>'+
    (suggestions.length?'<div class="plSuggestions">'+suggestions.map((t,i)=>'<button class="chip" data-suggest-tag="'+i+'">+ '+esc(t)+'</button>').join('')+'</div>':'')+
    '<label class="inline"><input id="plFavorite" type="checkbox" '+(item.favorite?'checked':'')+'>收藏这个项目</label>'+
    '<div id="plError" role="alert"></div><div class="foot"><button id="plMetaBack" class="secondary">返回</button>'+
    '<button id="plMetaSave" class="primary">保存</button></div></div>');
  const input=$('plTags');input.focus();
  $('plMetaBack').onclick=()=>manageLocalProject(item);
  for(const button of all('[data-suggest-tag]'))button.onclick=()=>{
    input.value=[input.value,suggestions[+button.dataset.suggestTag]].filter(Boolean).join('、');
    button.remove();input.focus();
  };
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('plMetaSave').click()}};
  $('plMetaSave').onclick=async()=>{
    const raw=input.value.split(/[、,，\s]+/).filter(Boolean);
    if(raw.some(t=>t.length>40)||new Set(raw.map(projectNormalize)).size>20)return localError('请保留最多 20 个标签，每个不超过 40 字。');
    const favorite=$('plFavorite').checked;
    const ok=await localTask(()=>updateProjectMeta(item,{tags:projectTags(raw),favorite}));
    if(ok){projectsPanel();toast('已更新标签和收藏')}
  };
}
function manageLocalProject(item){
  modal('管理项目','<div class="stack" id="plManage"><div class="plInfo">'+projectCover(item)+'<div><strong>'+esc(item.name)+'</strong><small>'+item.tracks+' 条音轨 · '+mmss(item.duration)+' · '+projectBytes(item.size)+(item.tags?.length?' · '+esc(item.tags.join('、')):'')+'</small></div></div>'+
    '<button id="plRename" class="secondary">更改项目名称</button><button id="plMeta" class="secondary">编辑标签与收藏</button><button id="plVersions" class="secondary">查看版本时间线</button><button id="plCopy" class="secondary">复制为独立项目</button>'+
    '<button id="plBackup" class="secondary">导出 .rapsync 备份</button><button id="plStore" class="link">移到归档</button><div id="plError" role="alert"></div>'+
    '<button class="chip" id="plReturn">返回我的项目</button></div>');
  $('plRename').onclick=()=>localEditForm('rename',item);
  $('plMeta').onclick=()=>editProjectMeta(item);
  $('plVersions').onclick=()=>projectVersions(item);
  if(item.damaged){$('plBackup').disabled=$('plCopy').disabled=true}
  $('plCopy').onclick=()=>localEditForm('copy',item);
  $('plReturn').onclick=projectsPanel;
  $('plStore').onclick=()=>archiveLocalProject(item,true);
  $('plBackup').onclick=()=>localTask(async()=>{
    item=await projectForAction(item);
    const {blob}=await projectIO('Open',{id:item.id,expected:item.updated});
    if(await download(await labeledProjectBlob(blob,item),item.name.replace(/[\\/:*?"<>|]/g,'_')+'.rapsync')!==false)toast('已导出项目备份');
  });
}
async function projectsPanel(){
  if(state.busy||state.recording||room.editDrag)return;
  pause();stopVoiceAudition();
  const generation=++projects.generation;
  modal('我的项目','<section id="plHome">'+
    '<div class="plHeader"><div class="plMessage"><b>'+icon('folder')+(nativeDesktop?'本机项目库':'此浏览器的项目库')+'</b><p>'+(nativeDesktop?'编辑后自动保存在这台电脑上。':'仅保存在当前浏览器中，清理站点数据会移除项目。')+'</p></div>'+
    '<button id="plNew" class="primary">'+icon('plus')+'新建项目</button></div>'+
    '<div id="localCurrent">'+projectCover({name:state.title,coverId:state.libraryId})+'<div><small></small><strong></strong></div>'+
    '<button id="plSave" class="chip">'+icon('save')+(projects.session.meta?'保存修改':'保存当前')+'</button><button id="plSaveAs" class="chip">另存副本</button></div>'+
    '<div class="plSafety"><span id="poolStatus"></span><button class="chip" id="plMcp">音频分析 · MCP</button><button class="chip" id="plHealth">工程体检<span id="plSpace"></span></button><button class="chip" id="recoverDrafts" hidden>恢复录音</button></div>'+
    '<div class="plFilters"><div><button id="plRecent">最近编辑 <span></span></button><button id="plFavorites">收藏</button><button id="plArchive">已归档</button></div>'+
    '<label class="plFind">'+icon('search')+'<input id="plSearch" type="search" placeholder="项目、歌手或标签" aria-label="搜索项目、歌手或标签" value="'+esc(projects.query)+'"></label>'+
    '<select id="plTagSearch" aria-label="标签筛选"><option>全部标签</option></select></div>'+
    '<div id="localList"></div><div id="plError" role="alert"></div>'+
    '<label class="plBackupToggle"><input id="plAutoBackup" type="checkbox" '+(projects.autoBackup?'checked':'')+'><span aria-hidden="true"></span>自动备份<small id="plBackupNote"></small></label>'+
    '<div class="plBottom"><button id="plImport" class="link">'+icon('upload')+'导入工程文件</button><input id="plFile" type="file" hidden accept=".rapsync"><button id="plRefresh" class="link">刷新</button>'+
    '<button id="plDone" class="secondary">返回工作区</button></div></section>',true);
  paintLocalStatus();renderLocalList();scanRescues();
  $('plMcp').onclick=()=>analysisPanel(projectsPanel);
  bindProjectHealth();
  $('plNew').onclick=()=>localEditForm('blank');
  $('plSave').onclick=async()=>{
    if(!projects.session.meta)return localEditForm('save');
    if(await localTask(()=>saveLocalProject({force:true}))){renderLocalList();toast('已保存到我的项目')}
  };
  $('plSaveAs').onclick=()=>localEditForm('copy');
  $('plRecent').onclick=()=>{projects.view='recent';renderLocalList()};
  $('plArchive').onclick=()=>{projects.view='archive';renderLocalList()};
  $('plFavorites').onclick=()=>{projects.view='favorite';renderLocalList()};
  $('plRefresh').onclick=projectsPanel;$('plDone').onclick=closePanel;
  $('plSearch').oninput=e=>{projects.query=e.target.value;renderLocalList()};
  $('plTagSearch').onchange=e=>{projects.tagQuery=e.target.value;renderLocalList()};
  const backupNote=()=>$('plBackupNote').textContent=projects.autoBackup?
    (projects.list.some(v=>v.cloudHistory)?'当前工程保留在本机，历史版本校验后仅保留在 GitHub':'每个项目保留最近 '+projects.backupLimit+' 个历史版本'):
    '只更新当前版本，已有备份仍保留';
  backupNote();
  $('plAutoBackup').onchange=e=>{
    projects.autoBackup=e.target.checked;backupNote();
    try{localStorage.setItem('rapsync.projects.autobackup',projects.autoBackup?'1':'0')}
    catch{localError('无法存储偏好，本次更改仅在当前窗口生效。')}
  };
  $('plImport').onclick=()=>$('plFile').click();
  $('plFile').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    const oldRoom=room.active;
    const ok=await localTask(async()=>{
      await flushLocalProject();await openProjectRaw(file);resetProjectHistory();
      await saveLocalProject({name:file.name.replace(/\.rapsync$/i,''),copy:true,kind:'import',note:'导入工程'});return true;
    });
    if(oldRoom&&!$('panel').open)resumeProjectRoom();
    if(ok){if(!room.active)recordPanel();paintLocalStatus();toast('工程已导入本机项目库')}
  };
  try{await readLocalList();if(generation===projects.generation){renderLocalList();if($('plBackupNote'))backupNote()}}catch(e){if(generation===projects.generation)localError(e)}
}
function bindLocalProjects(){
  $('projectsBtn').onclick=$('activeProject').onclick=projectsPanel;
  $('roomProjects').onclick=()=>openFromRoom(projectsPanel);
  readLocalList().catch(()=>{});
  window.addEventListener('visibilitychange',()=>{
    if(document.hidden&&projects.session.rev>projects.session.saved&&!projects.loading)autoSaveLocal();
  });
}
