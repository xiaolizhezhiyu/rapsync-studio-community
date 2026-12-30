// The PCM below never leaves the renderer. A/B uses the same clock, interval,
// channel layout and meters. Master reports also expose the pre-limiter peak.
const mixBands71=['low','box','presence','air','ess'];
const mixRound71=x=>Number.isFinite(x)?Math.round(x*100)/100:null;
function seconds71(a,b){
  const start=Math.round(a*48000)/48000,end=Math.round(b*48000)/48000;
  return {start,end,duration:end-start};
}
function mixWindow71(t,a,limit=120){
  if(a.start===undefined&&a.end===undefined){
    if(t){
      const w=vfWindow(t,'auto',state.time);
      return seconds71(w.start,w.end);
    }
    const from=state.duration<=limit?0:clamp(state.time-2,0,state.duration-limit);
    return seconds71(from,Math.min(state.duration,from+limit));
  }
  mixRequire71(between71(a.start,0,state.duration)&&between71(a.end,a.start+.05,state.duration+.00001)&&a.end-a.start<=limit+.00001,
    '请同时给出有效的起止秒数，单次范围为 0.05 至 '+limit+' 秒。');
  return seconds71(a.start,a.end);
}
function mixJob71(operation,verify){
  mixRequire71(!mcpLocal.render71,'已有离线对比进行中，请稍后重试。');
  mcpAvailable();
  const owner=projects.session,rev=owner.rev,chain=state.tracks.slice(),buffers=chain.map(t=>t.buffer);
  const task={operation,stage:'准备音轨',at:performance.now(),check(){
    verify();mcpAvailable();
    mixRequire71(!task.cancelled&&mcpLocal.render71===task&&owner===projects.session&&owner.rev===rev&&
      state.tracks.length===chain.length&&chain.every((t,i)=>state.tracks[i]===t&&t.buffer===buffers[i]),
      '项目或授权已变化，请重新开始离线分析。');
  },progress(s){task.check();task.stage=s;task.onProgress?.(s);paintMcp71()},finish(){
    if(mcpLocal.render71===task){mcpLocal.render71=null;paintMcp71()}
  }};
  mcpLocal.render71=task;paintMcp71();
  return task;
}
function mixRaw71(t,w,gainDb=0){
  const buf=arrangedBuffer(t),sr=buf.sampleRate;
  mixRequire71(sr===48000,'离线比较需要 48 kHz 的工程音频。');
  const b=ac.createBuffer(2,Math.max(1,Math.round(w.duration*sr)),sr);
  const pos=Math.round((w.start-t.offset)*sr),from=Math.max(0,pos),stop=Math.min(buf.length,pos+b.length);
  if(stop>from)for(let i=0;i<2;i++){
    b.copyToChannel(buf.getChannelData(Math.min(i,buf.numberOfChannels-1)).subarray(from,stop),i,Math.max(0,-pos));
    if(gainDb){const g=vfAmp(gainDb),d=b.getChannelData(i);for(let n=0;n<d.length;n++)d[n]*=g}
  }
  return b;
}
async function measure71(buf,job){
  const v=await listeningMeter.inspect(buf,async()=>{job.check();await delayTask()});
  job.check();
  let m=null;
  if(!v.silent&&buf.duration>=.52)try{m=vfTraits(buf)}catch{/* brief/sparse takes still have valid meters */}
  const width=vfMidSide(buf);
  const summary={lufs:mixRound71(v.loudness),truePeakDb:mixRound71(v.peakDb),silent:v.silent,short:!!v.short,
    onlySide:v.side||null,correlation:mixRound71(v.correlation),widthPct:width===null?null:mixRound71(width*100),
    activeSec:mixRound71(m?.active),dynamicRangeDb:mixRound71(m?.range),
    bandsDb:m?Object.fromEntries(mixBands71.map(k=>[k,mixRound71(m[k])])):null};
  return {summary,traits:m,width};
}
function difference71(b,a){
  const delta=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)?mixRound71(x-y):null;
  const bandsDb=a.bandsDb&&b.bandsDb?Object.fromEntries(mixBands71.map(k=>[k,delta(b.bandsDb[k],a.bandsDb[k])])):null;
  return {lufs:delta(b.lufs,a.lufs),truePeakDb:delta(b.truePeakDb,a.truePeakDb),widthPct:delta(b.widthPct,a.widthPct),
    dynamicRangeDb:delta(b.dynamicRangeDb,a.dynamicRangeDb),bandsDb,
    meanBandErrorDb:bandsDb?mixRound71(Object.values(bandsDb).reduce((s,x)=>s+Math.abs(x),0)/mixBands71.length):null};
}
function reference71(id,t,gain){
  if(id===undefined){mixRequire71(gain===undefined,'指定参考增益时需要提供参考轨。');return null}
  const r=mixLane71(id);
  mixRequire71(t&&r!==t,'请选择与目标不同的参考音轨。');
  mixRequire71(gain===undefined||between71(gain,-24,12),'参考增益请设置在 -24 到 +12 dB 之间。');
  return r;
}
async function trackMeter71(t,w,job){
  await prepareTrackAudio(t);job.check();
  const side=t.role==='伴奏'?planTracks70(state.tracks.filter(x=>!x.guide),mix40SideConfig(null)).side:[];
  const rendered=await vfRenderSection([t],w,side,true);
  job.check();return measure71(rendered,job);
}
async function masterMeter71(t,w,job){
  const tracks=state.tracks.filter(x=>!x.guide).map(x=>x.id===t?.id?t:x);
  const report={};
  const mix=await mixTracks71(tracks,w.start,w.end,report,'linked',job.check);
  job.check();
  const meter=await measure71(mix,job);
  return {...meter.summary,preLimiterPeakDb:mixRound71(report.rawTruePeakDb),ceilingDb:mixRound71(report.ceilingDb),
    attenuationDb:mixRound71(report.attenuation),limitedSec:mixRound71(report.limitedSeconds),
    targetRouted:t?planTracks70(tracks,mix40SideConfig(null)).routed.includes(t)&&!mcpLane71(t).groupMuted:undefined,
    guidesExcluded:true};
}
function matchWarning71(t){
  const warnings=[];
  if(t&&(!mcpLane71(t).routed||t.guide))warnings.push('单轨复测忽略静音和独听，当前轨道未送入正式混音。');
  if(t&&(t.fxBypass||state.fxBypass))warnings.push('已按工程的效果旁通状态计算。');
  if(typeof liveActive47==='function'&&liveActive47())warnings.push('实时外部插件未打印，离线结果只包含工程内可导出的效果。');
  return warnings;
}
function mixRemember71(out){
  const p=mixPlans71.get(out.planId);
  if(p&&mixCurrent71(p)){
    const rows=out.sections?out.sections.filter(s=>s.accepted).map(s=>({window:seconds71(s.start,s.end),expected:s.after})):
      [{window:out.window,expected:out.after}];
    const print={rows,window:out.window,mix:out.mix?.after};
    // Keep the most recent test, retaining a full master measurement for an
    // identical interval even if a later comparison asked only for the strip.
    if(!print.mix&&p.observed?.window.start===out.window.start&&p.observed.window.end===out.window.end)
      print.mix=p.observed.mix;
    p.observed=historyClone(print);
  }
  mcpLocal.review71={out:historyClone(out),grant:mcpLocal.session,rev:projects.session.rev};
  if(!out.sections)mcpLocal.summary71='已复测单轨'+(out.mix?'和最终混音':'')+' · '+(out.after.lufs??'—')+' LUFS';
  else if(!out.improved)mcpLocal.summary71='已复测 · 保留原设置';
  return out;
}
function mixResidual71(expected,actual){
  const same=k=>expected[k]===actual[k]||Number.isFinite(expected[k])&&Number.isFinite(actual[k])&&Math.abs(expected[k]-actual[k])<=.100001;
  const delta=difference71(actual,expected);
  return {matches:expected.silent===actual.silent&&same('lufs')&&same('truePeakDb')&&
    (delta.meanBandErrorDb==null||delta.meanBandErrorDb<=.1),
    lufs:actual.lufs,truePeakDb:actual.truePeakDb,deltaLUFS:delta.lufs,deltaPeakDb:delta.truePeakDb,
    meanBandErrorDb:delta.meanBandErrorDb};
}
async function mixVerifyPrint71(p,verify){
  const job=mixJob71('hepai_mix_commit',verify),print=p.observed,tracks=[];
  try{
    const lane=mixShadow71(p.t);
    for(const [i,row] of print.rows.entries()){
      job.progress('写入后复测单轨 · '+(i+1)+' / '+print.rows.length);
      const now=await trackMeter71(lane,row.window,job);
      tracks.push({window:row.window,...mixResidual71(row.expected,now.summary)});
    }
    let master;
    if(print.mix){
      job.progress('写入后复测伴奏与母带');
      master=mixResidual71(print.mix,await masterMeter71(lane,print.window,job));
    }
    job.check();
    const matches=tracks.every(x=>x.matches)&&(!master||master.matches);
    mcpLocal.summary71=matches?'已写入 · 复测与预览一致':'已写入 · 复测有偏差，可整组撤回';
    return {status:matches?'verified':'different',toleranceDb:.1,tracks,master};
  }finally{job.finish()}
}
async function compare71(t,a,w,ref,job){
  const hasPlan=a.planId!==undefined,base=a.againstPlanId;
  mixRequire71(hasPlan||!!ref||base!==undefined,'请提供候选方案或参考轨。');
  mixRequire71(!Object.hasOwn(a,'includeMix')||typeof a.includeMix==='boolean');
  const old=mixShadow71(t,mixBase71(t,base)),current=hasPlan?mixShadow71(t,mixBase71(t,a.planId)):base===undefined?old:mixShadow71(t);
  const out={trackId:t.id,revision:projects.session.rev,window:w,referenceTrackId:ref?.id,planId:a.planId,againstPlanId:base,warnings:matchWarning71(current)};
  job.progress('测量原混音');
  out.before=(await trackMeter71(old,w,job)).summary;
  job.progress('复测候选效果');
  out.after=old===current?out.before:(await trackMeter71(current,w,job)).summary;
  out.change=difference71(out.after,out.before);
  if(ref){
    job.progress('比较同一位置的参考人声');
    out.reference=(await measure71(mixRaw71(ref,w,a.referenceGainDb),job)).summary;
    mixRequire71(!out.reference.silent,'参考轨在所选位置没有声音，请检查时间或参考轨。');
    out.referenceGainDb=a.referenceGainDb??0;
    out.beforeMinusReference=difference71(out.before,out.reference);
    out.afterMinusReference=difference71(out.after,out.reference);
  }
  if(a.includeMix){
    job.progress('叠加伴奏和总线，检查真峰值');
    const before=await masterMeter71(old,w,job),after=current===old?before:await masterMeter71(current,w,job);
    out.mix={before,after,change:difference71(after,before)};
  }
  job.check();return out;
}
async function renderTool71(tool,a,fields,verify){
  const render=tool==='hepai_mix_render',match=tool==='hepai_mix_match';
  if(render)fields('session','trackId','stage','start','end','planId');
  else if(match)fields('session','trackId','revision','referenceTrackId','referenceGainDb','start','end','basePlanId','sections','passes');
  else fields('session','trackId','start','end','planId','againstPlanId','referenceTrackId','referenceGainDb','includeMix');
  const t=render&&a.stage==='mix'&&a.trackId===undefined?null:mixLane71(a.trackId,match);
  const ref=reference71(a.referenceTrackId,t,a.referenceGainDb);
  const job=mixJob71(tool,verify);
  try{
    if(match){
      const out=await matchMix71(t,ref,a,job);job.check();return mixRemember71(out);
    }
    const w=mixWindow71(t,a);
    if(!render){
      const out=await compare71(t,a,w,ref,job);job.check();return mixRemember71(out);
    }
    mixRequire71(['dry','track','mix'].includes(a.stage),'请选择 dry、track 或 mix。');
    mixRequire71(t||a.planId===undefined,'渲染混音候选需要指定目标音轨。');
    job.progress(({dry:'测量剪辑干声',track:'复测轨道效果',mix:'渲染总线与母带'})[a.stage]);
    const row=t?mixShadow71(t,mixBase71(t,a.planId)):null;
    const result=a.stage==='mix'?await masterMeter71(row,w,job):a.stage==='track'?(await trackMeter71(row,w,job)).summary:
      (await measure71(mixRaw71(row,w),job)).summary;
    job.check();
    const output={stage:a.stage,window:w,revision:projects.session.rev,trackId:t?.id,planId:a.planId,metrics:result,
      warnings:a.stage==='dry'?[]:matchWarning71(row)};
    mcpLocal.summary71=job.stage+' · '+(result.silent?'静音':(result.lufs??'—')+' LUFS · '+(result.truePeakDb??'—')+' dBTP');
    return output;
  }finally{job.finish()}
}
