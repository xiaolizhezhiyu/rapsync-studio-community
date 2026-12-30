// A grant lives in one window. Its opaque handles, drafts and undo provenance
// never survive switching a tab, changing the permission level or disconnecting.
const mcpWrites71=new Set(['midi_apply','assistant_apply','mix_apply','mix_bus','creative_draft',
  'library_import','library_complete','add_track','set_track','seek','undo','redo','vocal_apply',
  'mix_commit','project_checkpoint','project_copy','project_restore','project_switch'].map(s=>'hepai_'+s));
Object.assign(mcpNames,{hepai_redo:'重做 AI 编辑'});
function mcpRoute71(){
  const solo=activeSolo(),formalSolo=state.tracks.some(t=>!t.guide&&trackFrames(t)&&t.solo);
  return {at:current(),bus:mix40SideConfig(null),solo,formalSolo,takes:new Map((state.takes||[]).map(x=>[x.track,x]))};
}
function mcpLane71(t,ctx=mcpRoute71()){
  const take=ctx.takes.get(t),group=mix40Group(t),{bus,at}=ctx;
  const mutedGroup=!!(bus?.on&&group&&bus.groups?.[group]?.mute);
  const preFader=!!hasPre64(t,bus),frames=trackFrames(t);
  const enabled=!!(frames&&!t.guide&&!t.mute&&!mutedGroup&&(!ctx.formalSolo||t.solo)&&(t.volume>0||preFader));
  const overlaps=enabled&&trackIntersects(t,at,at+.001);
  return {takeSerial:take?.serial??null,takeBatch:take?.batch??null,selected:room.selectedClip?.track===t.id,
    armed:room.captureTrack===t.id,group:group||null,groupMuted:mutedGroup,routed:enabled,preFader,
    monitorAudible:!!(frames&&!mutedGroup&&audibleWithSolo(t,ctx.solo)&&t.volume>0),
    atPlayhead:!!overlaps,autoTone:!!autoToneActive(t),pitchEdits:!!hasPitchEdits(t),
    rackDevices:rackForTrack(t)?.devices.length||0,smartMix:!!vfEnabled(t)};
}
function mcpStatus71(ctx=mcpRoute71()){
  const leads=state.tracks.filter(t=>!t.score68&&vfIsTake(t)&&t.volume>0&&mix40Group(t)==='lead'&&mcpLane71(t,ctx).routed);
  const at=leads.filter(t=>trackIntersects(t,ctx.at,ctx.at+.001)),choices=at.length?at:leads;
  const selected=choices.find(t=>room.selectedClip?.track===t.id);
  const target=selected||((choices.length===1)?choices[0]:null);
  const busy=mcpLocal.render71;
  return {revision:projects.session.rev,version:'7.1.0',followTabs:!!mcpLocal.followTabs71,
    takeCount:state.takes?.length||0,leadTrackIds:leads.map(t=>t.id),suggestedTrackId:target?.id??null,
    selectionReason:selected?'selected':target?(at.length?'at-playhead':'only-routed-lead'):choices.length?'multiple-leads':'no-routed-lead',
    referenceTrackIds:state.tracks.filter(t=>t.guide&&t.role==='主唱'&&trackFrames(t)).map(t=>t.id),
    canUndo:mcpCanHistory71(false),canRedo:mcpCanHistory71(true),
    offlineJob:busy?{operation:busy.operation,stage:busy.stage,elapsedSec:Math.round((performance.now()-busy.at)/100)/10}:null,
    capabilities:{localRender:true,compare:true,match:true,rackLimit:16,allSteps:true,vocalEditing:true,projectVersions:true}};
}
function mcpError71(e){
  const message=String(e?.message||'操作未完成。').slice(0,410);
  const code=e?.code71||(/授权|会话|令牌/.test(message)?'session_changed':
    /只读|编辑权限/.test(message)?'read_only':/过期|发生变化|已变化|已有变动|重新预览/.test(message)?'stale_plan':
    /稍后|录音中|播放中|请先暂停|进行中|处理结束|正在录音/.test(message)?'busy':'invalid_request');
  return {message,code,retryable:code==='busy'};
}
function mcpCanHistory71(redo){
  const x=mcpLocal.lastEdit;
  return !!(x&&x.revision===projects.session.rev&&x.entries?.has((redo?editHistory.future:editHistory.past).at(-1)));
}
function mcpHistory71(redo){
  if(!mcpCanHistory71(redo))throw Error('没有可安全'+(redo?'重做':'撤回')+'的 AI 操作，已保留手动编辑。');
  const x=mcpLocal.lastEdit,dest=redo?editHistory.past:editHistory.future,n=dest.length;
  if(redo)historyRedo();else historyUndo();
  if(n===dest.length||!dest.length)throw Error('编辑器正在处理其他操作，请稍后重试。');
  x.entries.add(dest.at(-1));x.revision=projects.session.rev;
  mcpRepaint();
  return {...(redo?{redone:true}:{undone:true}),revision:x.revision,canUndo:mcpCanHistory71(false),canRedo:mcpCanHistory71(true)};
}
function mcpPanel71(){
  return '<div class="link71"><label><input type="checkbox" id="mcpFollow71">跟随本窗口切换项目</label>'+
    '<small id="mcpPolicy71"></small><button id="mcpReconnect71" class="link" type="button">重新连接</button></div>'+
    '<div id="mcpJob71" role="status" aria-live="polite"></div>'+
    '<button type="button" class="chip" id="mcpReview71" hidden>查看 AI 复测结果</button>';
}
function paintMcp71(){
  if(!$('mcpFollow71'))return;
  const check=$('mcpFollow71'),again=$('mcpReconnect71'),job=$('mcpJob71');
  check.checked=!!mcpLocal.followTabs71;
  check.disabled=!nativeDesktop||!mcpLocal.exe;
  again.disabled=check.disabled||mcpLocal.mode==='off'||!!mcpLocal.render71;
  $('mcpPolicy71').textContent=check.checked?
    '本窗口中打开的项目可由客户端切换和访问。每次切换都会更新会话，退出后关闭。只传数据摘要，不传音频。':
    '默认只开放当前工程。手动切换后断开，退出后关闭。只传数据摘要，不传音频。';
  const busy=mcpLocal.render71,summary=mcpLocal.summary71;
  const review=mcpLocal.review71;
  $('mcpReview71').hidden=!!busy||!review||review.grant!==mcpLocal.session||review.rev!==projects.session.rev;
  job.hidden=!busy&&!summary;
  if(busy)job.textContent='离线处理 · '+busy.stage;
  else if(summary)job.textContent=summary;
  else job.textContent='';
}
function bindMcp71(){
  $('mcpFollow71').onchange=()=>{
    mcpLocal.followTabs71=$('mcpFollow71').checked;
    if(mcpLocal.mode!=='off')mcpGrant(mcpLocal.mode);
    paintMcp71();
  };
  $('mcpReconnect71').onclick=()=>{
    if(!nativeDesktop||mcpLocal.mode==='off'||mcpLocal.render71)return;
    mcpSetMode(mcpLocal.mode);
  };
  if(typeof bindCompare71==='function')bindCompare71();
  $('mcpReview71').onclick=()=>$('mixReview71')?.showMcp71?.();
}
