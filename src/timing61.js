// The native input clock already discounts the output queue. A plug-in
// delays the backing only, never the calibration probe or the dry input.
function timingPlan61(ms,rate=ac.sampleRate){
  const applied=Math.round(clamp(Number.isFinite(ms)?ms:0,-250,1000));
  const frames=Math.round(applied*rate/1000);
  return {ms:applied,captureShift:Math.max(0,frames),offset:Math.max(0,-frames)/rate};
}
function timingAnchor61(t,base,lag=renderLag47){
  t.pluginFrames=Math.round(Math.max(0,lag)*ac.sampleRate);
  t.startFrame=Math.round(base*ac.sampleRate)+t.pluginFrames;
  return t.startFrame/ac.sampleRate;
}
function timingVideo61(t){
  const lead=Number.isFinite(t.videoAt)?t.startFrame/ac.sampleRate-t.videoAt:0;
  return clamp(lead+t.captureShift/ac.sampleRate,0,3);
}
function timingQueue61(){
  const frames=nativeDesktop&&windowsSound.ready()?windowsSound.read(19):0;
  if(nativeDesktop)return frames>0?Math.round(Math.min(4800,frames)*1000/ac.sampleRate):null;
  return Math.round(1000*((ac.baseLatency||0)+(ac.outputLatency||0)))||null;
}
async function timingDrain61(t,end){
  if(!t.started||!t.mic||room.mic!==t.mic||end<=t.start)return;
  // Check actual sample coverage even at zero or negative calibration.
  // Do not wait a second time in closeMic once the requested block arrived.
  const requested=t.startFrame+t.captureShift+Math.round((end-t.start)*ac.sampleRate);
  const budget=t.captureShift*1000/ac.sampleRate+(nativeDesktop?timingQueue61()||0:0)+160;
  const deadline=performance.now()+budget;
  while(room.mic===t.mic){
    const tail=t.chunks.at(-1);
    if(tail&&tail.frame+tail.a.length>=requested){t.tailComplete=true;return}
    if(t.mic.track?.readyState==='ended'||performance.now()>=deadline)break;
    await audioDelay(8);
  }
}
function timingInfo61(raw){
  const data={};
  if(!raw)return data;
  const measured=raw.measuredMs;
  if(Number.isFinite(measured)&&measured>=-250&&measured<=1000){
    data.measuredMs=Math.round(measured);
    data.probe=raw.probe==='clap'?'clap':'auto';
    if(Number.isInteger(raw.hits)&&raw.hits>0&&raw.hits<=5)data.hits=raw.hits;
    if(Number.isFinite(raw.spread)&&raw.spread>=0&&raw.spread<=1000)data.spread=Math.round(raw.spread*10)/10;
    if(Number.isSafeInteger(raw.measuredAt)&&raw.measuredAt>0&&raw.measuredAt<1e14)data.measuredAt=raw.measuredAt;
  }
  if(raw.scope==='project')data.scope='project';
  return data;
}
function timingTake61(t){return state.takes.find(x=>x.track===t)}
function timingKey61(t){return timingTake61(t)?.calibration?.key||''}
function timingProfile61(t){
  const key=timingKey61(t);
  // An imported vocal or an old recording of unknown provenance must not
  // silently inherit the latency of the microphone currently plugged in.
  return key?latencyProfile({key}):null;
}
function timingResidual61(t){
  return Number.isFinite(t.smartAlignOffset)?t.smartAlignOffset:0;
}
function timingDelta61(t,ms){
  // Replace any previous phrase correction only when the user explicitly
  // selects this action. Keep independent manual drags and timeline edits.
  return ((t.latencyMs||0)-ms)/1000-timingResidual61(t);
}
function timingMovement61(seconds){
  const value=Math.round(seconds*1000);
  return value===0?'保持原位':(value>0?'向后 ':'向前 ')+Math.abs(value)+' ms';
}
function timingOrigin61(route){
  const local=projects.session.calibrations?.find(x=>x.key===route.key);
  const global=latencyProfiles.find(x=>x.key===route.key);
  const value=local||global,profile=value&&!value.unset?value:null;
  const different=!!global&&(!profile||global.ms!==profile.ms||global.method!==profile.method);
  const project=!!local&&(different||(!global&&!local.unset)||local.scope==='project');
  return {global,profile,project,different};
}
function timingStatus61(ms){
  return ms>0?'人声提前 '+ms+' ms':ms<0?'人声延后 '+(-ms)+' ms':'不移动人声';
}
function timingReference61(targets){
  const others=state.tracks.filter(t=>!targets.includes(t)&&!t.master&&t.role!=='伴奏'&&trackFrames(t));
  const lead=t=>/主唱|原唱|领唱|lead/i.test(t.role+' '+t.name);
  const marked=others.find(t=>t.guide&&lead(t))||others.find(t=>/原唱|参考人声|导唱/.test(t.name))||others.find(t=>t.guide);
  if(marked)return marked;
  const leads=others.filter(t=>lead(t)&&!timingTake61(t));
  return leads.length===1?leads[0]:null;
}

// Probe matching is independent of the audio graph. Keep the small source
// tapes until the result arrives so a blocked worker can fall back locally.
async function timingMeasure61(run,sr,probe,clap){
  const tapes=run.tapes;run.tapes=null;
  const direct=()=>tapes.map(x=>clap?latencyClapMeasure(x,sr,probe):latencyMeasure(x,sr,probe));
  if(typeof Worker==='undefined'||clap)return direct();
  let url,worker,timeout;
  try{
    const body='const dsp=('+createLatencyDSP.toString()+')();onmessage=({data:d})=>postMessage(d.tapes.map(x=>dsp.measure(x,d.sr,d.probe)))';
    url=URL.createObjectURL(new Blob([body],{type:'text/javascript'}));
    worker=new Worker(url);
    return await new Promise((resolve,reject)=>{
      run.abortAnalysis=()=>reject(staleInput());
      worker.onmessage=e=>resolve(e.data);
      worker.onerror=e=>{e.preventDefault();reject(Error('analysis'))};
      timeout=setTimeout(()=>reject(Error('timeout')),5000);
      worker.postMessage({sr,probe,tapes});
    });
  }catch(err){
    if(run.cancelled||err?.name==='AbortError')throw staleInput();
    return direct();
  }finally{
    run.abortAnalysis=null;clearTimeout(timeout);worker?.terminate();
    if(url)URL.revokeObjectURL(url);
  }
}
function timingResult61(results,clap){
  if(results.length===2&&!results.every(r=>r.ok))throw Error('两路输入没有同时测准。请检查第二路，或切换为单路校准。');
  const first=results[0];
  if(!first.ok)throw Error(first.reason+(clap?'':' 耳机不漏音时请改用「跟拍校准」。'));
  if(results.length===1)return first;
  const second=results[1],diff=Math.abs(first.ms-second.ms);
  if(diff>12)throw Error('两路输入相差 '+Math.round(diff)+' ms，请分开选择输入 1 和输入 2 校准。');
  return {...first,ms:(first.ms+second.ms)/2,hits:Math.min(first.hits,second.hits),
    spread:Math.max(diff,first.spread,second.spread)};
}
