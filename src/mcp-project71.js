// Only the current document and its own history are readable by default.
// A switch takes a short-lived handle, never a caller-supplied project id.
Object.assign(mcpNames,{
  hepai_project_overview:'查看当前工程和可切换标签',hepai_project_versions:'查看版本时间线',
  hepai_project_checkpoint:'保存命名快照',hepai_project_copy:'复制当前工程',
  hepai_project_restore:'恢复版本到副本',hepai_project_switch:'切换已授权工程'
});
const projectHandles71=new Map();
function clearProject71(){projectHandles71.clear()}
function projectClock71(s=projects.session){
  return {revision:s.rev,expected:s.meta?.updated??0};
}
function projectHead71(){
  const s=projects.session;
  return {...projectClock71(s),name:projectText(s.meta?.name||state.title,160),
    stored:!!s.meta,dirty:s.rev>s.saved,saving:!!s.saving,saveFailed:!!s.error,
    tracks:state.tracks.length,takes:state.takes.length,version:s.meta?versionTime(s.meta):null,
    pendingImports:mcpLocal.imports.size,followTabs:mcpLocal.followTabs71===true};
}
function projectRows71(rows,start){
  const i=start===undefined?0:start;
  if(!Number.isSafeInteger(i)||i<0||i>100000)throw Error('请提供有效的分页起点。');
  return {items:rows.slice(i,i+32),total:rows.length,next:i+32<rows.length?i+32:null};
}
function projectPermittedTab71(row){
  if(mcpLocal.followTabs71!==true)return null;
  return tabDesk.tabs.find(t=>t!==tabDesk.active&&t.saved&&t.key===row.tab&&
    t.session.meta?.id===row.id&&t.session.rev===row.rev&&(t.session.meta?.updated??0)===row.updated)||null;
}
function projectTarget71(row){
  const now=performance.now();
  for(const [id,prior] of projectHandles71){
    if(prior.until<=now||prior.session!==mcpLocal.session||
       prior.kind==='tab'&&!projectPermittedTab71(prior)){projectHandles71.delete(id);continue}
    if(prior.kind===row.kind&&prior.id===row.id&&prior.tab===row.tab&&prior.updated===row.updated&&prior.rev===row.rev){
      return id;
    }
  }
  const id=crypto.randomUUID();
  projectHandles71.set(id,{...row,until:now+300000,session:mcpLocal.session});
  return id;
}
function projectTargets71(){
  const rows=[];
  if(mcpLocal.followTabs71===true)for(const t of tabDesk.tabs){
    if(t===tabDesk.active||!t.saved)continue;
    const s=t.session,targetId=projectTarget71({kind:'tab',id:s.meta?.id,updated:s.meta?.updated??0,rev:s.rev,tab:t.key});
    rows.push({kind:'tab',targetId,name:projectText(projectTabName(t),160),dirty:tabHasChanges(s)});
  }
  for(const [targetId,target] of projectHandles71){
    if(target.until<=performance.now()||target.session!==mcpLocal.session){projectHandles71.delete(targetId);continue}
    if(target.kind==='copy'&&!openTabFor(target.id))rows.push({kind:'copy',targetId,name:target.name,dirty:false});
  }
  return rows;
}
function projectReceipt71(targetId,target,created){
  return {...projectClock71(),created,targetId,name:target.name,version:target.version,
    sourceVersion:target.sourceVersion,sourceUnchanged:true,expiresInSec:Math.max(0,Math.floor((target.until-performance.now())/1000))};
}
async function projectLock71(work){
  // localTask also locks the timeline and suspends project autosave. Propagate
  // the actual failure to the caller, rather than returning a false success.
  let failure;
  const result=await localTask(async()=>{
    try{return await work()}catch(e){failure=e;return false}
  });
  if(!result)throw failure||Error('项目正在操作中，请稍后重试。');
  return result;
}
async function projectTimeline71(s,check){
  if(!s.meta)return [];
  const rows=await projectIO('Versions',{id:s.meta.id,expected:s.meta.updated,localOnly:true},null,check);
  check();
  if(!rows?.length||rows[0].id!==s.meta.id||rows[0].updated!==s.meta.updated)throw Error(projectConflict);
  return rows;
}
async function projectCheckpoint71(s,name,check){
  let lost=false;
  const savedError=s.error;
  const guard=()=>{try{check()}catch(e){lost=true;throw e}};
  try{
    const entry=await saveLocalProject({kind:'named',force:true,checkpoint:true,note:name,verify:guard});
    return {...projectHead71(),checkpoint:projectText(entry.note,80)};
  }catch(e){
    // A cancelled delegation is not a disk failure. Restore pending autosave.
    if(lost&&projects.session===s){
      s.error=savedError;paintLocalStatus();
      if(!s.error&&s.rev>s.saved){clearTimeout(projects.timer);projects.timer=setTimeout(autoSaveLocal,1500)}
    }
    throw e;
  }
}
async function projectCopy71(s,a,check){
  const name=projectText(a.name,80),sourceVersion=a.version??null;
  for(const [targetId,t] of projectHandles71){
    // Retrying a disconnected command must not create a second identical project.
    if(t.kind==='copy'&&t.session===a.session&&t.until>performance.now()&&t.name===name&&
       t.rev===a.revision&&t.from===a.expected&&t.sourceVersion===sourceVersion)return projectReceipt71(targetId,t,false);
  }
  let entry;
  if(sourceVersion!=null){
    const rows=await projectTimeline71(s,check);
    const item=rows.slice(1).find(row=>versionTime(row)===sourceVersion);
    if(!item||item.damaged||item.cloud)throw Error('请选择当前工程中完整、可用的本机历史版本。');
    entry=await healthRestoreCopy(s.meta,sourceVersion,{name,verify:check});
  }else{
    // Do not use Save As on the live session. That would adopt the copy id,
    // mark unsaved source edits as saved and invalidate the tab's undo owner.
    const meta=projectMeta({name,copy:true,note:'AI · 复制当前工程'}),blob=await projectBlob();
    check();
    entry=await projectIO('Save',{...meta,size:blob.size},blob,check);
    rememberLocal(entry);
    const audit=await projectIO('Audit',{id:entry.id,expected:entry.updated,deep:true});
    if(audit.status!=='ok')throw Error('已生成副本，但复查未通过。原工程已保留，请在项目库检查。');
  }
  check();
  const targetId=projectTarget71({kind:'copy',id:entry.id,updated:entry.updated,name:projectText(entry.name,160),
    version:versionTime(entry),rev:s.rev,from:a.expected,sourceVersion});
  return projectReceipt71(targetId,projectHandles71.get(targetId),true);
}
function projectCanLeave71(){
  if(tabHasChanges(projects.session))throw Error('当前编辑尚未保存完成，请先保存快照或解决保存冲突。');
  if(mcpLocal.imports.size)throw Error('请先处理尚未加入工程的临时素材。');
}
async function projectSwitch71(a,check){
  const target=projectHandles71.get(a.targetId);
  const valid=()=>{
    check();
    if(!target||target.session!==a.session||target.until<=performance.now()||target!==projectHandles71.get(a.targetId))
      throw Error('切换目标已过期，请重新查询工程。');
    projectCanLeave71();
    if(target.kind==='tab'?!projectPermittedTab71(target):openTabFor(target.id))throw Error('目标标签已变化，请重新查询工程。');
  };
  valid();
  if(projectTabBusy())throw Error('请先完成当前编辑。');
  if($('panel').open&&$('analysisStudio'))closePanel();
  if(target.kind==='tab'){
    const next=projectPermittedTab71(target);
    if(tabHasChanges(next.session))throw Error('目标标签有未完成的保存，请在本机检查。');
    // A concurrent save to the parked project must not silently become the
    // source of a new delegation. Delivery stays bound to the in-memory tab.
    if(target.id)await projectIO('Versions',{id:target.id,expected:target.updated,localOnly:true},null,valid);
    valid();mcpCanEdit();
    mcpLocal.projectSwitch71=true;
    try{
      if(!await switchProjectTab(next,false,valid))throw Error('未能切换，已保留原项目。请重新查询状态。');
    }finally{mcpLocal.projectSwitch71=false}
  }else{
    const wasRoom=room.active;
    await projectLock71(async()=>{
      const {meta,blob}=await projectIO('Open',{id:target.id,expected:target.updated,localOnly:true},null,valid);
      valid();
      if(meta.id!==target.id||meta.updated!==target.updated||meta.archived||meta.damaged)throw Error(projectConflict);
      const prepared=await readProjectData(blob);
      valid();
      const oldTab=tabDesk.active,keep=oldTab?.keep,backup=captureProjectTab();
      mcpLocal.projectSwitch71=true;
      try{
        if(oldTab)oldTab.keep=true;
        await applyProjectData(prepared,meta.id);
        attachLocalMeta(meta);projects.session.rev=projects.session.saved=0;
        resetProjectHistory();
        return true;
      }catch(e){
        if(oldTab)oldTab.keep=keep;
        if(tabDesk.active!==oldTab)rollbackProjectTab(oldTab,backup);
        throw e;
      }finally{mcpLocal.projectSwitch71=false}
    });
    if(wasRoom)resumeProjectRoom();else recordPanel(state.time);
    paintLocalStatus();
  }
  return {switched:true,sessionChanged:true,refresh:'hepai_status',requiresGrant:mcpLocal.mode==='off'};
}
async function projectTool71(tool,a,fields,verify){
  const s=projects.session,clock=projectClock71(s);
  const check=()=>{
    verify();
    if(projects.session!==s||clock.revision!==s.rev||clock.expected!==(s.meta?.updated??0))
      throw Error('工程已变化，请重新查询 hepai_project_overview。');
  };
  if(tool==='hepai_project_overview'){
    fields('session','start');
    return {...projectHead71(),targets:projectRows71(projectTargets71(),a.start)};
  }
  if(tool==='hepai_project_versions'){
    fields('session','start');
    const rows=await projectTimeline71(s,check);
    check();
    return {...projectHead71(),versions:projectRows71(rows.map((v,i)=>({
      version:versionTime(v),current:i===0,note:projectText(v.note,120),kind:projectText(v.kind,24),
      tracks:v.tracks,takes:v.takes,bpm:v.bpm,cloud:!!v.cloud,damaged:!!v.damaged,
      restorable:i!==0&&!v.damaged&&!v.cloud
    })),a.start)};
  }
  const copy=tool==='hepai_project_copy',restore=tool==='hepai_project_restore';
  const checkpoint=tool==='hepai_project_checkpoint',change=tool==='hepai_project_switch';
  if(!copy&&!restore&&!checkpoint&&!change)throw Error('未知的工程操作。');
  fields('session','revision','expected','confirm',change?'targetId':'name',...(restore?['version']:[]),...(restore||copy?['open']:[]));
  if(mcpLocal.mode!=='edit'||a.confirm!==true)throw Error('需要编辑授权并明确确认工程操作。');
  if(!Number.isSafeInteger(a.revision)||!Number.isSafeInteger(a.expected)||a.revision!==clock.revision||a.expected!==clock.expected)
    throw Error('请从 hepai_project_overview 获取当前 revision 和 expected。');
  if(s.saving||projectTabBusy()||((copy||checkpoint)&&!state.tracks.length))throw Error('工程正在保存或尚未就绪。');
  if(change)return projectSwitch71(a,check);
  if(a.open!==undefined&&typeof a.open!=='boolean')throw Error('open 必须是布尔值。');
  if(a.open)projectCanLeave71();
  if(typeof a.name!=='string'||!a.name.trim()||a.name.length>80||projectText(a.name,80)!==a.name.trim())
    throw Error('请输入不含控制符的名称，最多 80 个字符。');
  if(restore&&(!Number.isSafeInteger(a.version)||a.version<=0))throw Error('请选择有效的本机历史版本。');
  const saved=await projectLock71(async()=>{
    check();
    if(checkpoint){
      const receipt=await projectCheckpoint71(s,projectText(a.name,80),check);
      verify();return receipt;
    }
    return projectCopy71(s,a,check);
  });
  if(!a.open){verify();return saved}
  // Saving and opening have separate commit points. If opening fails the
  // verified copy remains in the library. Never repeat the write blindly.
  try{
    check();mcpCanEdit();
    const result=await projectSwitch71({...a,targetId:saved.targetId},check);
    return {...result,name:saved.name,version:saved.version,sourceVersion:saved.sourceVersion,
      created:saved.created,sourceUnchanged:true};
  }catch(e){
    return {created:saved.created,copySaved:true,switched:false,refresh:'hepai_status',
      message:'副本已保存在项目库，切换未完成。请重新查询工程状态。'};
  }
}
