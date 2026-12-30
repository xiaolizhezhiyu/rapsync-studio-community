const MIX_SCENE_LIMIT=24;
const mixSceneText=value=>String(value??'').replace(/[\\\u0000-\u001f\u007f]/g,'').trim().slice(0,60);
function mixSceneSafe(raw){
  if(!raw||typeof raw!=='object')return null;
  const tracks=Array.isArray(raw.tracks)?raw.tracks.slice(0,256).map((x,i)=>({
    id:Number.isSafeInteger(x?.id)?x.id:null,index:i,name:mixSceneText(x?.name),volume:clamp(Number(x?.volume)||0,0,1.5),pan:clamp(Number(x?.pan)||0,-100,100),mute:!!x?.mute,solo:!!x?.solo,
    fitOrigin:Number.isFinite(x?.fitOrigin)&&Math.abs(x.fitOrigin)<=3600?x.fitOrigin:null,
    bypassVoiceTools:typeof x?.bypassVoiceTools==='boolean'?x.bypassVoiceTools:undefined,
    route64:storedRoute64(x?.route64),automation:safeAutomation(x?.automation),fxBypass:!!x?.fxBypass,macro:safeTrackMacro(x?.macro),polish:vpSafe(x?.polish),profile:typeof x?.profile==='string'?x.profile.slice(0,80):'',singer:mixSceneText(x?.singer).slice(0,16),pluginChain:Array.isArray(x?.pluginChain)?x.pluginChain.slice(0,32):null,rack:typeof safeRack==='function'?safeRack(x?.rack):null,autoTone:historyClone(x?.autoTone||null),voiceFit:typeof vfSafeFit==='function'?vfSafeFit(x?.voiceFit):null,voiceColor:vcSafe(x?.voiceColor)
  })):[];
  const name=mixSceneText(raw.name);if(!name)return null;
  return {id:mixSceneText(raw.id)||crypto.randomUUID(),name,createdAt:Number.isFinite(raw.createdAt)?raw.createdAt:Date.now(),tracks,fxBypass:!!raw.fxBypass,fx:typeof safeFX==='function'?safeFX(raw.fx):historyClone(raw.fx),mixProfile:typeof raw.mixProfile==='string'?raw.mixProfile:null,vocalPlan:historyClone(raw.vocalPlan)};
}
function safeMixScenes(raw){
  if(!Array.isArray(raw))return [];
  const out=[];for(const x of raw.slice(-MIX_SCENE_LIMIT)){const scene=mixSceneSafe(x);if(scene)out.push(scene)}return out;
}
// Session IDs are local to one run. Rebind a stored scene by the original
// source slot, even after reordering tracks or opening a second project.
function projectMixScenes(info,tracks){
  const scenes=safeMixScenes(info.mixScenes),ids=info.sceneTrackIds;
  for(const scene of scenes)for(const [i,row] of scene.tracks.entries()){
    const slot=Array.isArray(ids)?ids.indexOf(row.id):i;
    const oldMatches=!Array.isArray(ids)&&tracks.filter(t=>mixSceneText(t.name)===row.name);
    const track=oldMatches?.length===1?oldMatches[0]:tracks[slot];
    row.id=track?.id??-1;
  }
  return scenes;
}
function mixSceneCapture(name){
  return mixSceneSafe({id:crypto.randomUUID(),name,createdAt:Date.now(),fxBypass:state.fxBypass,fx:state.fx,mixProfile:state.mixProfile,vocalPlan:state.vocalPlan,tracks:state.tracks.map((t,i)=>({id:t.id,index:i,name:t.name,route64:t.route64,automation:t.automation,volume:t.volume,pan:t.pan,mute:t.mute,solo:t.solo,fxBypass:t.fxBypass,macro:trackMacro(t),polish:vpSafe(t.polish),profile:t.profile,singer:t.singer,pluginChain:t.pluginChain,rack:t.rack,autoTone:t.autoTone,voiceFit:t.voiceFit,fitOrigin:t.offset,bypassVoiceTools:!!t.bypassVoiceTools,voiceColor:t.voiceColor}))});
}
function mixSceneApply(scene){
  const safe=mixSceneSafe(scene);if(!safe)return false;
  historyAction('应用混音场景',()=>{
    state.fxBypass=safe.fxBypass;state.fx=safeFX(safe.fx);state.mixProfile=safe.mixProfile;state.vocalPlan=historyClone(safe.vocalPlan);
    const used=new Set();
    for(const [i,entry] of safe.tracks.entries()){
      const t=entry.id==null?state.tracks[i]:state.tracks.find(x=>!used.has(x)&&x.id===entry.id);
      if(!t)continue;used.add(t);
      Object.assign(t,{route64:storedRoute64(entry.route64),automation:safeAutomation(entry.automation,state.duration),volume:entry.volume,pan:entry.pan,mute:entry.mute,solo:entry.solo,fxBypass:entry.fxBypass,macro:safeTrackMacro(entry.macro),polish:voiceEligible(t)?vpSafe(entry.polish):null,profile:entry.profile,singer:entry.singer,pluginChain:entry.pluginChain?.slice()||null,rack:safeRack(entry.rack),autoTone:historyClone(entry.autoTone),voiceFit:vfSafeFit(entry.voiceFit),voiceColor:voiceEligible(t)?vcSafe(entry.voiceColor):null});
      if(t.fitFollowsTrack&&entry.fitOrigin!=null)t.voiceFit=vfShiftRanges(t.voiceFit,t.offset-entry.fitOrigin);
      if(entry.bypassVoiceTools!=null)t.bypassVoiceTools=entry.bypassVoiceTools;
      if(!autoToneActive(t)||!toneReady(t))clearAutoTone(t);
      if(!t.voiceColor)t._vcAudio=null;
    }
    state.mixScenes=safeMixScenes(state.mixScenes);updateGains();refreshVoice();room.trackDirty=true;room.liveDirty=true;
  });
  return true;
}
function mixScenePanel(){
  if(state.recording||state.busy)return;
  const list=Array.isArray(state.mixScenes)?state.mixScenes:[];
  modal('混音场景','<section id="mixScenePanel" class="stack"><div class="between wrapRow"><div><strong>混音场景</strong><p class="hint">保存当前轨道、效果链和人声设置，切换时可撤回。</p></div><button id="mixSceneBack" class="secondary">返回混音</button></div><form id="mixSceneForm" class="row"><input id="mixSceneName" maxlength="60" placeholder="例如：副歌更亮 / 耳机检查" aria-label="混音场景名称"><button class="primary" type="submit">保存当前场景</button></form><div id="mixSceneList" class="stack"></div><p class="hint">最多保留 24 个场景，场景会随工程保存。</p></section>',true);
  const render=()=>{
    const host=$('mixSceneList'),rows=state.mixScenes||[];
    host.innerHTML=rows.length?rows.slice().reverse().map((x,ri)=>'<div class="between mixSceneRow"><div><b>'+esc(x.name)+'</b><small>'+x.tracks.length+' 条轨道 · '+new Date(x.createdAt).toLocaleString()+'</small></div><div class="row"><button class="chip" data-scene-apply="'+(rows.length-1-ri)+'">应用</button><button class="chip" data-scene-delete="'+(rows.length-1-ri)+'" aria-label="删除 '+esc(x.name)+'">删除</button></div></div>').join(''):'<p class="hint">还没有场景。先把音量、声像和效果调好，再保存一个可切换的版本。</p>';
    for(const b of all('[data-scene-apply]',host))b.onclick=()=>{const s=state.mixScenes[+b.dataset.sceneApply];if(mixSceneApply(s)){mixScenePanel();toast('已应用场景 · '+s.name)}};
    for(const b of all('[data-scene-delete]',host))b.onclick=()=>{const i=+b.dataset.sceneDelete;historyAction('删除混音场景',()=>{state.mixScenes.splice(i,1)});render();toast('已删除场景')};
  };
  $('mixSceneForm').onsubmit=e=>{e.preventDefault();const name=mixSceneText($('mixSceneName').value);if(!name)return $('mixSceneName').focus();const scene=mixSceneCapture(name);historyAction('保存混音场景',()=>{state.mixScenes=safeMixScenes([...(state.mixScenes||[]),scene])});$('mixSceneName').value='';render();toast('已保存场景 · '+name)};
  $('mixSceneBack').onclick=()=>mixPanel();render();
}
