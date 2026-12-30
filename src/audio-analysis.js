// Local measurement only. Keep promises by identity, so a changed clip arrangement
// (or a different file with the same name) never reuses an earlier report.
const analysisResults=new WeakMap(),analysisDecodes=new WeakMap();
function analysisDecode(file){
  if(!file)return decode(file);
  if(!analysisDecodes.has(file))analysisDecodes.set(file,decode(file).catch(e=>{analysisDecodes.delete(file);throw e}));
  return analysisDecodes.get(file);
}
const analysisYield=()=>new Promise(resolve=>setTimeout(resolve,0));
const analysisRound=(value,digits=2)=>Number.isFinite(value)?+value.toFixed(digits):null;

// 5 ms onset envelope. Accumulate channel powers separately for hard-panned
// and opposite-polarity stereo. Use positive energy changes, not waveform peaks.
async function analysisRhythm(buffer){
  const sr=buffer.sampleRate,hop=Math.round(sr/200),rate=sr/hop;
  const l=buffer.getChannelData(0),r=buffer.numberOfChannels>1?buffer.getChannelData(1):l;
  const frames=Math.ceil(buffer.length/hop),energy=new Float32Array(frames);
  let max=0,left=0,right=0,last=performance.now();
  for(let f=0;f<frames;f++){
    const stop=Math.min(l.length,(f+1)*hop);let ll=0,rr=0;
    for(let j=f*hop;j<stop;j++){ll+=l[j]*l[j];rr+=r[j]*r[j]}
    left+=ll;right+=rr;
    max=Math.max(max,energy[f]=Math.sqrt((ll+rr)/(2*(stop-f*hop))));
    if((f&511)===0&&performance.now()-last>20){await analysisYield();last=performance.now()}
  }
  const gate=Math.max(.0001,max*.028),first=energy.findIndex(x=>x>=gate);
  const result={bpm:null,beatConfidence:null,firstSoundSec:first<0?null:analysisRound(first/rate,3),channel:right>left?1:0};
  if(first<0||frames<rate*4)return result;
  // Use three representative sections for long recordings. Never correlate
  // across section boundaries or fabricate a rate on steady tones.
  const width=Math.min(frames,Math.floor(rate*30)),starts=frames<=3*width?[0]:[0,Math.floor((frames-width)/2),frames-width];
  const sections=[];let count=0;
  for(const start of starts){
    const size=starts.length===1?frames:width,env=new Float32Array(size);
    let mean=0,prev=0,peak=0;
    for(let i=0;i<size;i++){
      const x=Math.log1p(energy[start+i]*50/max);
      const d=Math.max(0,x-Math.max(prev,mean)-.055);
      env[i]=d;peak=Math.max(peak,d);mean+=.16*(x-mean);prev=x;
    }
    let since=100;
    for(let i=0;i<size;i++){
      if(env[i]<Math.max(.06,peak*.09))env[i]=0;
      if(env[i]>0&&since>12){count++;since=0}
      since++;
    }
    sections.push(env);
  }
  if(count<6)return result;
  const min=Math.ceil(rate*60/190),end=Math.floor(rate*60/60);
  const scores=new Float64Array(end+2);
  for(let lag=min-1;lag<=end+1;lag++){
    let xy=0,xx=0,yy=0;
    for(const env of sections)for(let i=lag;i<env.length;i++){
      const a=env[i-lag],b=env[i];xy+=a*b;xx+=a*a;yy+=b*b;
    }
    scores[lag]=xy/Math.max(1e-12,Math.sqrt(xx*yy));
    if(lag%32===0)await analysisYield();
  }
  let best=0,at=0;
  for(let k=min;k<=end;k++){
    if(scores[k]<scores[k-1]||scores[k]<scores[k+1])continue;
    const score=scores[k]+.32*(scores[k-1]+scores[k+1]);
    if(score>best*1.08){best=score;at=k}
  }
  if(!at||best<.16)return result;
  const a=scores[at-1],b=scores[at],c=scores[at+1];
  const fine=at+clamp(.5*(c-a)/Math.max(1e-8,2*b-a-c),-.5,.5);
  result.bpm=analysisRound(60*rate/fine,1);result.beatConfidence=analysisRound(Math.min(1,best));
  return result;
}
async function measureAudio(buffer){
  if(buffer.numberOfChannels>2)throw Error('请使用单声道或立体声素材。');
  const m=await listeningMeter.inspect(buffer,analysisYield);
  const {channel,...rhythm}=await analysisRhythm(buffer);
  const k=m.silent?null:await estimateAudioKey(buffer);
  const hints=[];
  if(m.silent)hints.push('未检测到有效信号，请检查录音输入或音频文件。');
  if(m.side)hints.push('信号集中在'+m.side+'声道，建议转为居中单声道。');
  if(m.correlation<-.25)hints.push('左右声道存在反相风险，建议检查单声道回放。');
  if(m.peakDb>-.3)hints.push('峰值接近或超过满刻度，建议先降低输入增益。');
  if(m.short)hints.push('片段过短，响度只供参考。');
  if(!m.silent&&!rhythm.bpm)hints.push('未找到稳定节拍，可改用伴奏分析速度。');
  if(k?.segments.length)hints.push('检测到可能的转调，请在录音台确认分段。');
  else if(!m.silent&&!k?.reliable)hints.push('调式把握较低，建议对照伴奏确认。');
  return {durationSec:analysisRound(buffer.duration,3),channels:buffer.numberOfChannels,analysisSampleRate:buffer.sampleRate,
    ...rhythm,key:k?keyRootNames[k.root]:null,scale:k?.scale??null,keyConfidence:analysisRound(k?.confidence),
    keyReliable:!!k?.reliable,tuningCents:k&&k.focus>.23?k.cents:null,
    keyCandidates:k?.candidates.map(c=>({key:keyRootNames[c.root],scale:c.scale}))||[],
    keySections:k?.segments.map(c=>({start:c.start,key:keyRootNames[c.root],scale:c.scale}))||[],
    loudnessLUFS:analysisRound(m.loudness,1),truePeakDbTP:analysisRound(m.peakDb,1),silent:m.silent,
    correlation:buffer.numberOfChannels===1?null:analysisRound(m.correlation),onlySide:m.side||null,hints};
}
function analyzeAudio(buffer){
  if(!analysisResults.has(buffer))analysisResults.set(buffer,measureAudio(buffer).catch(e=>{analysisResults.delete(buffer);throw e}));
  return analysisResults.get(buffer);
}
function analysisKeyText(d){return d.key?d.key+(d.scale==='minor'?' 小调':' 大调')+(d.keyReliable===false?' · 待确认':''):'待确认'}
function bindImportAnalysis(picker){
  const btn=$('importScan'),output=$('importReport'),use=$('useTempo');
  let revision=0;
  picker.addEventListener('change',()=>{
    revision++;btn.disabled=!picker.files.length;btn.textContent='分析音频';output.textContent='';use.hidden=true;
  });
  btn.onclick=async()=>{
    const file=picker.files[0],rev=++revision;
    if(!file)return;
    btn.disabled=true;btn.textContent='分析中…';
    try{
      const d=await analyzeAudio(await analysisDecode(file));
      if(rev!==revision||!picker.isConnected)return;
      output.textContent=[d.bpm?d.bpm+' BPM':'速度待确认',analysisKeyText(d),d.loudnessLUFS==null?'响度未知':d.loudnessLUFS+' LUFS',
        d.truePeakDbTP==null?'':d.truePeakDbTP+' dBTP',d.hints[0]].filter(Boolean).join(' · ');
      use.hidden=!d.bpm;
      use.onclick=()=>{const input=$('newBpm');input.value=d.bpm;input.dispatchEvent(new Event('input'));use.hidden=true};
    }catch(e){if(rev===revision)output.textContent=e.message}
    finally{if(rev===revision){btn.disabled=false;btn.textContent='分析音频'}}
  };
}
