// One click targets the open project only. Analysis is sequential to bound
// memory. A cancelled job has no write path, even after an offline render.
function vfUpgradeTracks(){
  return state.tracks.filter(t=>vfIsTake(t)&&(t.voiceFit||t.singer||t.profile||
    state.takes.some(k=>k.track===t)||/主唱|人声|和声|和音|演唱|叠唱|录音|录制|说唱|点缀|应答|ad.?lib|vocal|backing vocal|harmony|double/i.test(t.role)));
}
function vfOldSlots(t){
  const f=t.voiceFit;
  if(!f)return [{fit:null,bounds:null}];
  const list=[];
  if(f.amount&&!f.front)list.push({fit:f,bounds:null});
  for(const {start,end,fit,moved} of f.ranges||[])if(fit.amount&&!fit.front)list.push({fit,bounds:{start,end,...(moved?{moved:true}:{})}});
  return list;
}
function vfUpgradeSkip(t){
  if(state.fxBypass)return '全曲效果已关闭';
  if(t.fxBypass||t.profile==='dry'||t.voiceFit?.on===false)return '保留旁通或暂停设置';
  if(t.mute||!t.volume)return '已静音';
  if(!vfOldSlots(t).length)return '已使用新版';
  const rack=rackForTrack(t);
  if(rack?!rack.mix||!rack.devices.some(d=>d.enabled):!fxChainFor(t).length)return '效果链已关闭';
  return '';
}
function vfUpgradeSummary(){
  const tracks=vfUpgradeTracks(),old=tracks.filter(t=>vfOldSlots(t).length),ready=old.filter(t=>!vfUpgradeSkip(t));
  return {tracks,old,ready};
}
function vfUpgradeMarkup(){
  const {old,ready}=vfUpgradeSummary();
  if(!old.length)return '';
  const note=ready.length?'当前项目有 '+ready.length+' 条人声可更新。保留原始录音、预设和手调参数，可一次撤回。':
    state.fxBypass?'全曲效果已关闭。开启后可更新混音。':'旧人声已静音、旁通或暂停。开启后可以更新。';
  return '<section id="vfUpgradeBox" aria-label="项目混音更新"><div class="vfUpgradeHead"><div><strong>新版智能混音</strong>'+
    '<p id="vfUpgradeStatus" role="status" aria-live="polite">'+note+'</p></div>'+
    '<button type="button" class="chip" id="vfUpgrade" '+(!ready.length?'disabled':'')+'>一键更新混音</button></div>'+
    '<progress hidden id="vfUpgradeProgress" aria-label="更新进度"></progress><details id="vfUpgradeReport" hidden><summary>查看更新明细</summary><div></div></details></section>';
}
function vfUpgradeReference(t,previous,w){
  const refs=vfSourceList({t}),name=previous?.reference;
  if(name){
    const saved=refs.find(r=>r.name===name);
    if(!saved)throw Error('上次使用的参考不在当前项目。请在智能混音里重新选择。');
    return vfGetReference(saved,w,t);
  }
  if(previous&&previous.mode!=='match')return null;
  const guide=refs.find(r=>r.t?.guide&&!state.demo);
  if(guide){
    try{return vfGetReference(guide,w,t)}catch(err){if(previous?.mode==='match')throw err}
  }
  if(previous?.mode==='match')throw Error('没有可用的独立参考人声。');
  return null;
}
async function vfUpgradeUnit(t,previous,bounds,valid,progress,source=t){
  const w=vfWindow(t,'auto',bounds?.start??state.time,bounds),raw=arrangedBuffer(t);
  const dry=vfDryTraits(raw,Math.max(0,w.start-t.offset),w.duration);
  if(dry.steady)throw Error('没有检测到清晰的演唱。');
  const ref=vfUpgradeReference(t,previous,w);
  const beds=vfBedTracks().filter(x=>trackIntersects(x,w.start,w.end));
  const opts={mode:previous?.mode||(ref?'match':'natural'),amount:previous?.amount??85,
    mud:previous?.mud??true,duck:previous?.duck??(beds.length?1.5:0),reference:ref?.name||''};
  // A staged draft is a shallow copy. Device lookup needs the original take.
  const engine=v60ForTrack(source,w.start+w.duration/2,true),shared=!!engine?.sharedDevice;
  if(engine&&!shared){
    opts.engine=engine;opts.v49=v60Recipe(vocal49Diagnose(raw,dry,w,t.offset),engine);
  }
  const plain={...t,voiceFit:null};
  const [audio,bedA]=await Promise.all([vfRenderSection([plain],w),beds.length?vfRenderSection(beds,w,[],true):null]);
  if(!valid())return;
  const context={t,window:w,dry,ref,beds,base:vfTraits(audio),bedA,audio,bedTraits:vfBedTraits(bedA)};
  const result=await vfRenderDesign(context,opts,bounds,valid,progress);
  if(!result)return;
  const fit=vfSafeFit(result.fit);
  if(!fit?.front||!Number.isFinite(result.check?.final))throw Error('复检未通过，保留原混音。');
  return {fit,peak:result.check.final,reference:(ref?.name||'自然分析')+(shared?' · 共用麦克风，未套用个人档案':'')};
}
function vfUpgradeReport(rows){
  const report=$('vfUpgradeReport'),list=report.querySelector('div');list.replaceChildren();
  for(const [name,msg] of rows){
    const item=document.createElement('p');item.textContent=name+' · '+msg;list.append(item);
  }
  report.hidden=!rows.length;
}
async function vfUpgradeProject(){
  const button=$('vfUpgrade'),box=$('vfUpgradeBox');
  if(!button||!box||state.busy||state.recording||editHistory.pending||projects.loading)return;
  const {tracks,ready}=vfUpgradeSummary(),session=projects.session,revision=session.rev;
  const status=$('vfUpgradeStatus'),bar=$('vfUpgradeProgress');
  if(!ready.length){status.textContent='没有可更新的人声，请检查静音、旁通和智能混音开关。';return}
  const surface=box.parentElement,peers=[...surface.children].filter(el=>el!==box&&!el.inert);
  const staged=[],rows=[],total=ready.reduce((n,t)=>n+vfOldSlots(t).length,0);
  let stopped=false,done=0,updated=0,skipped=0;
  const valid=()=>!stopped&&projects.session===session&&revision===session.rev&&box.isConnected&&$('panel').open;
  const cancel=()=>{stopped=true;button.disabled=true;status.textContent='正在取消，本次更改不会写入项目。'};
  pause();state.busy=true;peers.forEach(el=>el.inert=true);historyUpdateUI();
  bar.hidden=false;bar.value=0;bar.max=total;button.textContent='取消更新';button.onclick=cancel;
  $('vfUpgradeReport').hidden=true;
  try{
    for(const t of tracks){
      const reason=vfUpgradeSkip(t);
      if(reason){rows.push([t.name,reason]);continue}
      if(!valid())break;
      const slots=vfOldSlots(t);
      let next=vfSafeFit(t.voiceFit),changed=0;
      status.textContent='准备人声 · '+t.name;
      try{await prepareTrackAudio(t)}catch(e){rows.push([t.name,'处理失败，保留原混音。'+e.message]);skipped+=slots.length;done+=slots.length;continue}
      for(const {fit,bounds} of slots){
        if(!valid())break;
        const label=t.name+(bounds?' · '+timeText(bounds.start)+' – '+timeText(bounds.end):' · 整轨');
        const progress=msg=>{if(valid())status.textContent=(done+1)+' / '+total+' · '+label+' · '+msg};
        progress('分析干声、参考和伴奏…');
        await delayTask();if(!valid())break;
        try{
          if(fit?.on===false)throw Error('分段适配已暂停。');
          const result=await vfUpgradeUnit({...t,voiceFit:next},fit,bounds,valid,progress,t);
          if(!valid()||!result)break;
          if(bounds)next=vfInsertRange(next,result.fit,bounds);
          else next=vfSafeFit({...result.fit,ranges:next?.ranges});
          changed++;updated++;
          rows.push([label,'已更新 · '+result.reference+(result.peak>=1?' · 注意叠加峰值':'')]);
        }catch(error){skipped++;rows.push([label,'保留原设置 · '+error.message])}
        bar.value=++done;
      }
      if(changed)staged.push({t,fit:next});
    }
    if(!valid()||staged.some(({t})=>!state.tracks.includes(t))){
      status.textContent='已取消更新，本次没有写入任何轨道。';return;
    }
    if(staged.length){
      historyAction('一键更新混音',()=>{
        for(const {t,fit} of staged)t.voiceFit=fit;
        room.trackDirty=true;
        if(state.takes.some(k=>staged.some(x=>x.t===k.track)))state.unsavedTakes=true;
      });
      refreshVoice();renderTracks();if(room.active)refreshRoom();
    }
    vfUpgradeReport(rows);
    status.textContent=staged.length?'已更新 '+staged.length+' 条人声，共 '+updated+' 处。'+(skipped?skipped+' 处保留原设置。':'')+'可一次撤回。':
      '没有写入更改。可展开明细查看原因。';
    if(skipped)$('vfUpgradeReport').open=true;
  }catch(error){
    status.textContent='更新中断 · '+error.message;
  }finally{
    state.busy=false;peers.forEach(el=>el.inert=false);bar.hidden=true;
    const pending=vfUpgradeSummary().ready.length;
    button.textContent=pending?'一键更新混音':'已更新';button.disabled=!pending;button.onclick=vfUpgradeProject;
    historyUpdateUI();if(room.active)roomTransport();
  }
}
function vfUpgradeRefresh(){
  const button=$('vfUpgrade');
  if(!button||state.busy||!$('panel').open)return;
  const {ready,old}=vfUpgradeSummary();
  button.disabled=!ready.length;
  button.textContent=old.length?'一键更新混音':'已更新';
  if(!$('vfUpgradeReport').hidden)return;
  $('vfUpgradeStatus').textContent=ready.length?'当前项目有 '+ready.length+' 条人声可更新。保留原始录音、预设和手调参数，可一次撤回。':
    !old.length?'当前人声已使用新版混音。':state.fxBypass?'全曲效果已关闭。开启后可更新混音。':'旧人声已静音、旁通或暂停。开启后可以更新。';
}
