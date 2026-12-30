// A draft holds a small, typed track patch. Source PCM stays in the editor.
// Plans share a grant and revision, so one commit invalidates all siblings.
const mixLabels71={hepai_rack_catalog:'列出效果器',hepai_rack_get:'读取效果链',hepai_rack_preview:'预览效果链',
  hepai_mix_render:'离线复测',hepai_mix_compare:'对比混音',hepai_mix_match:'分段匹配参考人声',
  hepai_mix_commit:'应用混音方案',hepai_mix_discard:'释放混音预览'};
Object.assign(mcpNames,mixLabels71);
const mixNames71=new Set(Object.keys(mixLabels71)),mixPlans71=new Map();
function dropMix71(id){
  const p=mixPlans71.get(id);
  if(p)clearTimeout(p.timer);
  if(mcpLocal.review71?.out.planId===id)mcpLocal.review71=null;
  return mixPlans71.delete(id);
}
function clearMix71(){
  for(const id of mixPlans71.keys())dropMix71(id);
  if(mcpLocal.render71)mcpLocal.render71.cancelled=true;
  mcpLocal.summary71='';mcpLocal.review71=null;
}
function mixRequire71(ok,message='混音请求中的字段或数值无效。'){
  if(!ok)throw Error(message);
}
const between71=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
function mixKeys71(o,keys){
  mixRequire71(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k)),'操作包含未支持的字段。');
}
function mixLane71(id,write=false){
  const t=state.tracks.find(x=>x.id===id);
  mixRequire71(t&&trackFrames(t)>0,'找不到有声音的目标音轨，请重新查询 hepai_status。');
  if(write)mixRequire71(!editLocked(t)&&!t.guide&&!t.master,'请使用已解锁的正式音轨，参考和成品轨保持不变。');
  return t;
}
function mixStamp71(t){
  return JSON.stringify([freezeKey(t),t.volume,t.pan,t.mute,t.solo,t.locked,t.guide,t.master,t.route64,t.automation,state.fx.mix40]);
}
function mixCurrent71(p,t=p?.t){
  return !!p&&p.t===t&&p.grant===mcpLocal.session&&p.owner===projects.session&&p.rev===projects.session.rev&&
    p.until>performance.now()&&state.tracks.includes(t)&&p.stamp===mixStamp71(t);
}
function mixPlan71(id,t){
  const p=mixPlans71.get(id);
  mixRequire71(mixCurrent71(p,t),'混音预览已过期、目标不符或工程已变化，请重新预览。');
  return p;
}
function mixDraft71(t,patch,kind){
  return {t,patch,kind,rev:projects.session.rev,grant:mcpLocal.session,owner:projects.session,
    stamp:mixStamp71(t),until:performance.now()+300000};
}
function mixSave71(t,patch,kind,detail={}){
  const planId=crypto.randomUUID(),rev=projects.session.rev;
  for(const [id,p] of mixPlans71)if(p.until<=performance.now()||p.rev!==rev)dropMix71(id);
  while(mixPlans71.size>=6)dropMix71(mixPlans71.keys().next().value);
  mixPlans71.set(planId,{...mixDraft71(t,patch,kind),timer:setTimeout(()=>dropMix71(planId),300000)});
  return {planId,trackId:t.id,revision:rev,expiresInSec:300,changed:Object.keys(patch),...detail};
}
// Older producer proposals and note edits are legitimate A/B inputs. Layers
// and scene creation have no single wet signal and are never silently included.
function mixBase71(t,id){
  if(id===undefined)return {};
  mixRequire71(typeof id==='string'&&id.length>0&&id.length<=72,'无效的预览编号。');
  if(mixPlans71.has(id))return {...mixPlan71(id,t).patch};
  if(proposal42?.id===id){
    const p=proposal42;
    mixRequire71(p.grant===mcpLocal.session&&p.owner===projects.session&&p.rev===projects.session.rev&&p.t===t&&p.patch&&!p.variants,
      '请重新生成单轨混音预览，场景组没有单一的试听结果。');
    return historyClone(p.patch);
  }
  if(mcpLocal.plan48?.id===id){
    const p=mcpLocal.plan48;assistGuard48(p);
    mixRequire71(p.t===t&&p.grant===mcpLocal.session&&!p.steps.some(x=>x.error||x.layers||x.variants||x.goal==='variants'),
      '仅能渲染同一音轨上完整有效的制作计划，不含草稿和多场景。');
    const tmp=historyTrack(t),patch={};
    for(const row of p.steps){
      if(row.goal==='diagnose')continue;
      const part=assistStage48(tmp,row);mixRequire71(!!part.patch,'该制作计划无法渲染为单轨。');
      assistProtect48(tmp,part.patch);Object.assign(tmp,part.patch);Object.assign(patch,part.patch);
    }
    return patch;
  }
  return vocalPatch71(id,t.id);
}
function mixShadow71(t,patch={}){
  // historyTrack deliberately drops live nodes and transient render caches;
  // native clip sources and pitch maps are kept by reference as immutable data.
  return Object.assign(historyTrack(t),patch);
}
function mixRack71(t,at){
  const current=rackForTrack(t);
  if(current)return safeRack(current);
  const {p,fx,row}=vocalRackSnapshot(t,at);
  const r=rackFromProfile(p||vfUnstyled(t),fx,{...t,bpm:bpmAt(at),vocalRow:row});
  if(row&&p)r.name=rackPresetName(p.artist+' · '+vocalKinds[row.kind]+' · '+p.style)||r.name;
  return r;
}
function rackRead71(t,at){
  const r=mixRack71(t,at);
  return {trackId:t.id,revision:projects.session.rev,at,
    source:t.rack?'track':rackForTrack(t)?'shared':followsVocalPlan(t)?'section':profileFor(t,at)?'profile':'dry',
    rack:r,volume:t.volume,pan:t.pan,fxBypass:!!t.fxBypass,globalBypass:!!state.fxBypass,locked:!!editLocked(t),
    activeFit:!!vfEnabled(t),maxDevices:16};
}
function rackCatalog71(type){
  if(type!==undefined){
    mixRequire71(typeof type==='string'&&Object.hasOwn(rackTypes,type),'找不到该内置效果器。');
    const d=rackTypes[type];
    return {type,name:d.name,en:d.en,hint:d.hint,category:d.category,params:d.params.map(x=>({...x}))};
  }
  const types=Object.entries(rackTypes).map(([type,d])=>({type,name:d.name,en:d.en,category:d.category,keys:d.params.map(x=>x.key)}));
  return {total:types.length,types,maxDevices:16,indexBase:0,chain:{mix:[0,100],outputDb:[-18,6]}};
}
function rackParams71(type,values){
  if(values===undefined)return {};
  const specs=rackTypes[type].params;
  mixKeys71(values,specs.map(p=>p.key));
  for(const [k,v] of Object.entries(values)){
    const s=specs.find(p=>p.key===k);
    mixRequire71(between71(v,s.min,s.max)&&(!s.options||Number.isInteger(v)),s.label+'超出允许范围，请查看 hepai_rack_catalog。');
  }
  return values;
}
function rackPreview71(t,a,at){
  const ops=a.operations;mixRequire71(Array.isArray(ops)&&ops.length&&ops.length<=48,'请提供 1 到 48 个效果链操作。');
  const patch=mixBase71(t,a.basePlanId),row=mixShadow71(t,patch),warnings=new Set();
  let r=null;
  const bind=()=>{
    if(!r){
      if(followsVocalPlan(row))warnings.add('将把当前段落的效果转换为本轨独立链，其他轨的分段设置不变。');
      r=mixRack71(row,at);
    }
    return r;
  };
  for(const op of ops){
    const kind=op?.op;
    if(kind==='strip'){
      mixKeys71(op,['op','volume','pan','fxBypass']);mixRequire71(Object.keys(op).length>1);
      for(const k of ['volume','pan','fxBypass'])if(Object.hasOwn(op,k)){
        mixRequire71(k==='fxBypass'?typeof op[k]==='boolean':k==='volume'?between71(op[k],0,1.5):between71(op[k],-100,100));
        patch[k]=row[k]=op[k];
      }
    }else if(kind==='inherit'){
      mixKeys71(op,['op']);r=null;patch.rack=row.rack=null;
    }else if(kind==='clear'){
      mixKeys71(op,['op']);r={name:'自定义效果链',mix:100,output:0,devices:[]};
    }else if(kind==='chain'){
      mixKeys71(op,['op','mix','output','name']);mixRequire71(Object.keys(op).length>1);
      const x=bind();
      for(const k of ['mix','output','name'])if(Object.hasOwn(op,k)){
        mixRequire71(k==='name'?!!rackPresetName(op.name):k==='mix'?between71(op.mix,0,100):between71(op.output,-18,6));
        x[k]=k==='name'?rackPresetName(op.name):op[k];
      }
    }else if(kind==='add'){
      mixKeys71(op,['op','type','index','params','enabled']);
      mixRequire71(typeof op.type==='string'&&Object.hasOwn(rackTypes,op.type),'未知效果器，请先查询设备目录。');
      const ds=bind().devices,idx=op.index===undefined?ds.length:op.index;
      mixRequire71(ds.length<16&&Number.isInteger(idx)&&idx>=0&&idx<=ds.length,'效果链已满或插入位置无效。');
      const d=makeRackDevice(op.type,rackParams71(op.type,op.params));
      if(Object.hasOwn(op,'enabled')){mixRequire71(typeof op.enabled==='boolean');d.enabled=op.enabled}
      ds.splice(idx,0,d);
    }else{
      mixRequire71(['set','remove','move'].includes(kind),'未知的效果链操作。');
      mixKeys71(op,['op','index','deviceId',...(kind==='move'?['to']:kind==='set'?['params','enabled']:[])]);
      const ds=bind().devices;
      mixRequire71(Object.hasOwn(op,'index')!==Object.hasOwn(op,'deviceId'),'请通过 index 或 deviceId 指定一台设备。');
      const i=Object.hasOwn(op,'index')?op.index:ds.findIndex(d=>d.id===op.deviceId);
      mixRequire71(Number.isInteger(i)&&i>=0&&i<ds.length,'找不到指定的效果器。');
      if(kind==='move'){
        mixRequire71(Number.isInteger(op.to)&&op.to>=0&&op.to<ds.length,'移动目标超出效果链。');
        ds.splice(op.to,0,ds.splice(i,1)[0]);
      }else if(kind==='remove')ds.splice(i,1);
      else{
        const d=ds[i],values=rackParams71(d.type,op.params);
        mixRequire71(Object.keys(values).length>0||Object.hasOwn(op,'enabled'),'请提供参数或启用状态。');
        if(Object.hasOwn(op,'enabled')){mixRequire71(typeof op.enabled==='boolean');d.enabled=op.enabled}
        d.params=rackDeviceParams(d.type,{...d.params,...values});
      }
    }
  }
  if(r){
    patch.rack=row.rack=safeRack(r);mixRequire71(!!patch.rack,'效果链无效，请检查参数。');
  }
  if(state.fxBypass||row.fxBypass)warnings.add('效果处于旁通状态，渲染会遵循当前旁通。');
  if(!mcpLane71(t).routed)warnings.add('当前音轨未送入主混音，可用 track 单独复测。');
  return mixSave71(t,patch,'rack',{...rackRead71(row,at),warnings:[...warnings]});
}
async function mixCommit71(a,verify){
  mixRequire71(a.confirm===true,'请确认要写入的混音预览。');
  const p=mixPlan71(a.planId);
  mixRequire71(a.verifyRender===undefined||typeof a.verifyRender==='boolean','verifyRender 必须为布尔值。');
  mixRequire71(!a.verifyRender||p.observed,'请先对候选进行 mix_compare，再要求写入后复测。');
  mixRequire71(!mcpLocal.render71,'已有离线对比进行中，请稍后重试。');
  verify();
  const result=mixApplyPlan71(p,true);
  // The commit is complete at this point. An interrupted meter must never
  // turn a successful write into a retryable failure or duplicate the edit.
  if(a.verifyRender!==false&&p.observed){
    try{
      result.verification=await mixVerifyPrint71(p,verify);
    }catch{
      result.verification={status:'interrupted',message:'已经写入，复测被中断。请先查状态并重新测量，不要重复提交。'};
      if(p.grant!==mcpLocal.session||p.owner!==projects.session)return {applied:true,verification:result.verification};
    }
  }else result.verification={status:a.verifyRender===false?'skipped':'not_compared'};
  return result;
}
function mixApplyPlan71(p,ai=false){
  mixRequire71(mixCurrent71(p),'混音预览已过期或工程已变化，请重新预览。');
  const t=mixLane71(p.t.id,true);
  mcpCanEdit();assistProtect48(t,p.patch);
  const {regions,clipOrigin,autoTone,automation,...settings}=p.patch;
  const vocal={};
  for(const k of ['regions','clipOrigin','autoTone','automation'])if(Object.hasOwn(p.patch,k))vocal[k]=p.patch[k];
  historyAction((ai?'AI · ':'')+(p.kind==='match'?'分段匹配参考人声':'应用效果链'),()=>{
    if(Object.keys(vocal).length)commitVocalPatch71(t,vocal);
    Object.assign(t,settings);
    room.trackDirty=room.liveDirty=true;
    if(state.takes.some(k=>k.track===t))state.unsavedTakes=true;
  });
  if(ai)mcpMarkEdit();
  clearMix71();clearVocal71();mcpRepaint();
  return {applied:true,track:mcpTrackInfo(t),revision:projects.session.rev,changed:Object.keys(p.patch),undo:ai?'hepai_undo':'Ctrl+Z'};
}
async function mixTool71(tool,a,fields,verify){
  if(tool==='hepai_rack_catalog'){fields('session','type');return rackCatalog71(a.type)}
  if(tool==='hepai_mix_commit'){fields('session','planId','confirm','verifyRender');return mixCommit71(a,verify)}
  if(tool==='hepai_mix_discard'){fields('session','planId');mixPlan71(a.planId);return {discarded:dropMix71(a.planId)}}
  if(a.revision!==undefined)mixRequire71(a.revision===projects.session.rev,'工程已变化，请重新读取轨道。');
  if(tool==='hepai_rack_get'||tool==='hepai_rack_preview'){
    const read=tool==='hepai_rack_get';
    if(read)fields('session','trackId','at','planId');
    else fields('session','trackId','at','revision','operations','basePlanId');
    const t=mixLane71(a.trackId,!read),at=a.at===undefined?state.time:a.at;
    mixRequire71(between71(at,0,state.duration),'请提供有效的工程位置。');
    return read?rackRead71(mixShadow71(t,mixBase71(t,a.planId)),at):rackPreview71(t,a,at);
  }
  return renderTool71(tool,a,fields,verify);
}
