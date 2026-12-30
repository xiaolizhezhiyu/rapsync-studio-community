// Clip pitch edits stay on the immutable source clock. Callers see only
// absolute project seconds and small numerical summaries, never lyric text,
// microphone data, PCM, paths, or the editor's working objects.
Object.assign(mcpNames,{hepai_vocal_notes:'查看人声音符与气口',hepai_vocal_preview:'预览逐音精修',hepai_vocal_apply:'应用人声精修'});
const vocalSec71=n=>Math.round(n*1e6)/1e6;
const vocalRange71=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b;
function vocalKeys71(obj,keys){
  if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).some(k=>!keys.includes(k)))
    throw Error('人声调整包含不支持的字段。');
}
function clearVocal71(){
  clearTimeout(mcpLocal.vocalTimer71);
  mcpLocal.vocalPlan71=null;mcpLocal.vocalScan71=(mcpLocal.vocalScan71||0)+1;
}
function vocalTrack71(id,reference=false){
  const t=state.tracks.find(x=>x.id===id);
  if(!t||t.master||t.score68||!trackFrames(t)||t.role==='伴奏'||t.role==='成品混音'||(!reference&&!voiceEligible(t)))
    throw Error(reference?'参考轨需要是当前工程中的独立人声。':'请选择有录音的正式人声轨。');
  return t;
}
function vocalWritable71(t){
  if(editLocked(t))throw Error('请先解锁要精修的人声轨。');
}
function vocalGuard71(t){
  const grant=mcpLocal.session,owner=projects.session,revision=owner.rev,src=t.buffer,parts=t.regions;
  // Pitch maps are immutable and often shared by hundreds of copied clips.
  // Check identity, not a fresh serialization of every point on every await.
  const pieces=parts?.map(c=>({...c})),keys=['source','id','at','from','frames','reverse','gainDb','fadeIn','fadeOut',
    'fadeInSkip','fadeOutSkip','fadeInCurve','fadeOutCurve','pitchEdits','pitchCuts'];
  const moved=()=>pieces&&(pieces.length!==parts.length||pieces.some((c,i)=>!parts[i]||keys.some(k=>c[k]!==parts[i][k])));
  // The revision protects ordinary edits. Also catch an in-place gesture or
  // async key detection finishing between analysis and commit.
  const stamp=()=>JSON.stringify([state.duration,state.bpm,state.key,state.scale,state.keySource,state.keyMap65,state.tempoMap,
    t.offset,t.clipOrigin,t.id,t.locked,t.guide,t.role,t.master,t.fxBypass,t.bypassVoiceTools,t.autoTone,t.automation]);
  const mark=stamp();
  return ()=>{
    if(!grant||grant!==mcpLocal.session||mcpLocal.mode==='off'||owner!==mcpLocal.owner||owner!==projects.session||
       revision!==owner.rev||!state.tracks.includes(t)||src!==t.buffer||parts!==t.regions||
       moved()||mark!==stamp())
      throw Error('音轨、工程或授权已变化，请重新读取人声并预览。');
  };
}
function vocalTone71(t,values){
  const switches=['enabled','localOnly','followSong'],extra=['guard44','chord44','blend44'];
  vocalKeys71(values,[...switches,...toneParams.map(([k])=>k),...extra,'key','scale','palette','notesMask']);
  const bad=()=>{throw Error('请检查本轨修音开关、调式和参数范围。')};
  if(!Object.keys(values).length)bad();
  for(const k of switches)if(Object.hasOwn(values,k)&&typeof values[k]!=='boolean')bad();
  for(const [k,,lo,hi] of toneParams)if(Object.hasOwn(values,k)&&!vocalRange71(values[k],lo,hi))bad();
  for(const k of extra)if(Object.hasOwn(values,k)&&!vocalRange71(values[k],0,100))bad();
  if(Object.hasOwn(values,'palette')&&(typeof values.palette!=='string'||!Object.hasOwn(tonePalettes,values.palette)))bad();
  if(Object.hasOwn(values,'notesMask')&&(!Number.isInteger(values.notesMask)||!vocalRange71(values.notesMask,1,4095)))bad();
  if(Object.hasOwn(values,'scale')&&!['major','minor'].includes(values.scale))bad();
  if(Object.hasOwn(values,'key')&&(typeof values.key!=='string'||!/^[A-G][#b♯♭]?$/.test(values.key)))bad();
  if(values.followSong===true&&(values.key||values.scale))bad();
  const tone={...autoToneDefaults(),...historyClone(t.autoTone),...values};
  if(values.key||values.scale||values.followSong===false){
    const initial=autoToneConfig(t);
    tone.key=values.key?keyRootNames[autoToneRoot(values.key)]:initial.key;
    tone.scale=values.scale||initial.scale;tone.followSong=false;
  }
  if(values.enabled===true&&values.localOnly===undefined&&!hasPitchEdits(t)&&!t.autoTone?.enabled)tone.localOnly=false;
  return tone;
}
function vocalToneInfo71(t){
  const x=autoToneConfig(t);
  return {enabled:x.enabled,active:autoToneActive(t),localOnly:x.localOnly,mode:x.mode,followSong:x.followSong,
    key:x.key,scale:x.scale,palette:x.palette,notesMask:x.notesMask,manual:hasPitchEdits(t),
    ...Object.fromEntries(toneParams.map(([k])=>[k,x[k]])),...tuneFlags44(x)};
}
function vocalParts71(t,start,end,id){
  if(id!==undefined&&(!Number.isSafeInteger(id)||id<1))throw Error('片段编号无效。');
  const sr=t.buffer.sampleRate,out=[];
  for(const c of trackPieces(t)){
    if(id!==undefined&&id!==c.id)continue;
    const at=pieceStart(t,c),a=Math.max(0,Math.round((start-at)*sr)),b=Math.min(c.frames,Math.round((end-at)*sr));
    if(b>a)out.push({c,at,a,b,sr,start:at+a/sr,end:at+b/sr});
  }
  return out.sort((a,b)=>a.start-b.start||a.c.id-b.c.id);
}
async function vocalSlice71(t,part,guard){
  const {c,at,sr,a,b}=part,pad=Math.round(.085*sr);
  // A bounded margin gives the pitch detector context without analysing an
  // entire long recording for a one-word correction.
  const step=Math.max(1,Math.round(.005*sr));
  const lo=Math.max(0,Math.floor((a-pad)/step)*step),hi=Math.min(c.frames,b+pad);
  const clip={...c,from:c.reverse?c.from+c.frames-hi:c.from+lo,frames:hi-lo,at:c.at+lo};
  const raw=npClipAudio(t,clip),analysis=await toneAnalysis(raw);
  guard();
  return {clip,raw,analysis,start:at+lo/sr,first:a-lo,last:b-lo,sr};
}
function vocalStats71(analysis,a,b){
  const result=npPitchStats(analysis,a,b),{hop,pitch,confidence}=analysis;
  let score=0;
  for(let j=Math.max(0,Math.ceil(a/hop-.5));j<Math.min(pitch.length,Math.ceil(b/hop-.5));j++)
    if(pitch[j])score+=confidence[j];
  return {...result,confidence:npRound(clamp(score/Math.max(1,(b-a)/hop,result.voiced),0,1))};
}
function vocalReference71(windows,start,end){
  const hits=windows.filter(w=>w.start+w.first/w.sr<end&&w.start+w.last/w.sr>start);
  if(hits.length!==1)return null;
  const w=hits[0],a=Math.max(w.first,Math.round((start-w.start)*w.sr)),b=Math.min(w.last,Math.round((end-w.start)*w.sr));
  if((b-a)/w.sr<(end-start)*.5)return null;
  const n=vocalStats71(w.analysis,a,b);
  return n.voiced>=6&&n.confidence>=.43&&n.span<3.5?{midi:n.base,confidence:n.confidence}:null;
}
function vocalTarget71(t,c,base,at,cfg=npClipConfig(t,c)){
  return npRound(npClampNote(autoToneTarget(base,cfg,at-pieceStart(t,c))));
}
function vocalEditInfo71(e,at,sr){
  if(!e)return null;
  if(e.kind==='dry')return {kind:'dry'};
  const line=e.line;
  return {kind:line?'curve':'pitch',midi:e.note,amount:e.amount,keep:e.keep,glideMs:e.glide,ease:e.ease44||'smooth',
    ...(line?{pointCount:line.length,points:line.slice(0,24).map(([frame,midi])=>({at:vocalSec71(at+frame/sr),midi}))}:{})};
}
// Keep a time-only word index, including alternate parts on a duet line.
// LRC timing is line-level. Subdivisions are estimates snapped to nearby
// low-energy gaps or the start of a voiced island, never claimed as ASR.
function vocalWords71(start,end,windows){
  const groups=state.groups||[],rows=[];
  const timed=/\[\d{1,4}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(state.raw||'');
  const frameScore=(at,ideal,radius)=>{
    let penalty=.82;
    for(const w of windows){
      const index=Math.floor((at-w.start)*w.sr/w.analysis.hop);
      if(index<0||index>=w.power.length)continue;
      const voiced=w.analysis.pitch[index]>0&&w.analysis.pitch[index-1]>0;
      penalty=Math.min(penalty,(voiced?.38:0)+.42*clamp((w.power[index]+55)/33,0,1));
    }
    return penalty+.64*Math.abs(at-ideal)/radius;
  };
  for(let i=Math.max(0,lineAt(start,groups));i<groups.length&&groups[i].time<end;i++){
    const g=groups[i],a=g.time,b=groups[i+1]?.time??state.duration;
    if(b<=start||b<=a)continue;
    for(let j=0;j<g.parts.length;j++){
      if(rows.length>=192)return {timing:timed?'line':'estimated-line',estimated:true,rows,truncated:true};
      const words=String(g.parts[j].text||'').match(/[A-Za-z0-9]+(?:[’'-][A-Za-z0-9]+)*|[\p{L}\p{N}]/gu)||[];
      if(!words.length)continue;
      const unit=(b-a)/words.length,radius=Math.min(.115,unit*.29);
      const edge=k=>{
        const pos=a+k*unit;
        if(!k||k===words.length||radius<.01||pos<start||pos>end)return pos;
        let best=pos,score=frameScore(pos,pos,radius);
        for(let dt=-radius;dt<=radius;dt+=.005){
          const x=pos+dt;
          if(x<start||x>end)continue;
          const s=frameScore(x,pos,radius);
          if(s<score){score=s;best=x}
        }
        return best;
      };
      const first=Math.max(0,Math.floor((start-a)/unit)-1),last=Math.min(words.length,Math.ceil((end-a)/unit)+1);
      let x=edge(first);
      for(let k=first;k<last;k++){
        const y=edge(k+1);
        if(y>start&&x<end){
          if(rows.length>=192)return {timing:timed?'line':'estimated-line',estimated:true,rows,truncated:true};
          rows.push({line:i+1,part:j+1,word:k+1,start:vocalSec71(x),end:vocalSec71(y)});
        }
        x=y;
      }
    }
  }
  return {timing:timed?'line':'estimated-line',estimated:true,rows,truncated:false};
}
// Ten milliseconds of quiet or a single sibilant do not constitute a
// breath. Find sustained, relatively quiet, aperiodic islands. Exclude the
// very bright hiss band and leave a guard around neighbouring vowels.
function vocalGaps71(w){
  const {raw,analysis:a,first,last,start,sr,clip}=w,{hop,pitch}=a;
  const power=w.power=new Float32Array(pitch.length),zcr=new Float32Array(power.length),bright=new Float32Array(power.length);
  const level=[],channels=Array.from({length:Math.min(2,raw.numberOfChannels)},(_,i)=>raw.getChannelData(i));
  for(let i=0;i<power.length;i++){
    const left=i*hop,right=Math.min(left+hop,raw.length);
    let peak=0;
    for(const c of channels){
      let e=0,d=0,n=0,lastX=c[left];
      for(let j=left;j<right;j++){
        const x=c[j];e+=x*x;d+=(x-lastX)**2;if((x>0)!==(lastX>0))n++;lastX=x;
      }
      if(e<=peak)continue;
      peak=e;zcr[i]=n*sr/(right-left);bright[i]=Math.sqrt(d/(e+1e-14))*sr/48000;
    }
    power[i]=vfDb(peak/(right-left));
    if(pitch[i]&&power[i]>-58)level.push(power[i]);
  }
  const out=[];
  if(level.length<12)return out;
  const typical=vfQuantile(level,.67),min=Math.ceil(.085*sr/hop),max=Math.ceil(.80*sr/hop);
  const good=i=>!pitch[i]&&power[i]>Math.max(-64,typical-35)&&power[i]<typical-3&&
    zcr[i]>800&&zcr[i]<8150&&bright[i]>.075&&bright[i]<.67;
  const begin=Math.max(0,Math.ceil(first/hop)),finish=Math.min(power.length,Math.floor(last/hop));
  for(let i=begin;i<finish;){
    if(!good(i)){i++;continue}
    const from=i;let end=i+1,valid=1;
    while(++i<finish){
      if(pitch[i]||i-end>3||power[i]>=typical-1)break;
      if(good(i)){end=i+1;valid++}
    }
    const count=end-from;
    if(count<min||count>max||valid/count<.63)continue;
    let before=from-1,after=end;
    while(before>=0&&!pitch[before])before--;
    while(after<pitch.length&&!pitch[after])after++;
    if(Math.min(before<0?Infinity:from-before,after===pitch.length?Infinity:after-end)>.72*sr/hop)continue;
    const air=Array.from(power.subarray(from,end)),db=npMiddle(air),depth=typical-db;
    if(depth<5||depth>33)continue;
    const duration=count*hop/sr;
    const confidence=clamp(.32*valid/count+.26*clamp((duration-.065)/.20,0,1)+.21*clamp(depth/14,0,1)+
      (before>=0&&after<pitch.length?.15:.05),0,.94);
    const pad=Math.min(.012,duration*.12);
    out.push({clipId:clip.id,start:npRound(start+from*hop/sr+pad),end:npRound(start+end*hop/sr-pad),
      confidence:vfRound(confidence),medianDb:vfRound(db),suggestedGainDb:-Math.round(clamp((22-depth)*.45,2.5,9)*2)/2,
      fadeMs:Math.min(25,Math.round(180*duration)),review:true});
  }
  return out;
}
async function vocalRead71(t,a,verify){
  const ref=a.referenceTrackId===undefined?null:vocalTrack71(a.referenceTrackId,true);
  if(ref===t)throw Error('请选择另一条人声作为参考。');
  const cursor=a.cursor===undefined?0:a.cursor;
  if(!Number.isSafeInteger(cursor)||!vocalRange71(cursor,0,1000000))throw Error('音符分页位置无效。');
  const only=a.clipId===undefined?null:trackPieces(t).find(c=>c.id===a.clipId);
  if(a.clipId!==undefined&&!only)throw Error('片段编号无效。');
  const right=Math.min(state.duration,only?pieceEnd(t,only):t.offset+trackDuration(t));
  const nextAudio=at=>{
    let next=Infinity;
    for(const c of only?[only]:trackPieces(t))if(pieceEnd(t,c)>at+.000001)next=Math.min(next,Math.max(at,pieceStart(t,c)));
    return next<right-.000001?vocalSec71(next):null;
  };
  const left=nextAudio(0)??Math.max(0,t.offset);
  const start=a.start===undefined?left:a.start,end=a.end===undefined?Math.min(start+60,right):a.end;
  if(!vocalRange71(start,0,state.duration)||!vocalRange71(end,0,state.duration+.000001)||end-start<.02||end-start>60.000001)
    throw Error('请指定工程内 20 毫秒到 60 秒的人声分析范围。');
  const parts=vocalParts71(t,start,end,a.clipId),refs=ref?vocalParts71(ref,start,end):[];
  if(!parts.length){
    const next=nextAudio(end);
    throw Error('这段时间没有人声片段。'+(next==null?'请核对音轨和片段位置。':'下个片段从工程第 '+next+' 秒开始。'));
  }
  if(parts.length+refs.length>192||[...parts,...refs].reduce((n,p)=>n+p.end-p.start,0)>135)
    throw Error('选区叠加的片段过多，请缩小范围或指定 clipId。');
  const check=vocalGuard71(t),checkRef=ref&&vocalGuard71(ref),guard=()=>{verify();mcpAvailable();check();if(checkRef)checkRef()};
  const windows=[],refWindows=[],rows=[],breaths=[];
  for(const p of refs){
    const {analysis,start,first,last,sr}=await vocalSlice71(ref,p,guard);
    refWindows.push({analysis,start,first,last,sr});
  }
  for(const p of parts){
    const w=await vocalSlice71(t,p,guard);
    breaths.push(...vocalGaps71(w));
    windows.push({start:w.start,sr:w.sr,analysis:w.analysis,power:w.power});
    const {analysis,clip,start:at,sr,first,last}=w;
    const config=npClipConfig(t,p.c);
    const raw=npDetect(analysis,clip.frames,sr),notes=npNoteRows(analysis,raw,npLocalEdits(clip),npLocalCuts(clip));
    for(const n of notes){
      const lo=Math.max(first,n.a),hi=Math.min(last,n.b);
      if(hi-lo<1)continue;
      const v=vocalStats71(analysis,lo,hi);
      if(!n.edit&&v.voiced<4)continue;
      const x=at+lo/sr,y=at+hi/sr;
      const base=v.voiced?v.base:null,edit=n.edit?npSliceEdit(n.edit,lo,hi):null;
      const compare=ref?vocalReference71(refWindows,x,y):null;
      rows.push({clipId:clip.id,start:vocalSec71(x),end:vocalSec71(y),midi:base,
        confidence:v.confidence,spanCents:vfRound(v.span*100),voicedMs:Math.round(v.voiced*analysis.hop/sr*1000),
        targetMidi:base==null?null:vocalTarget71(t,p.c,base,(x+y)/2,config),
        ...(ref?{reference:compare,referenceDeltaCents:compare&&base!=null?vfRound((compare.midi-base)*100):null}:{}),
        ...(edit?{edit:vocalEditInfo71(edit,at,sr)}:{})});
    }
  }
  guard();
  const words=vocalWords71(start,end,windows);
  rows.sort((x,y)=>x.start-y.start||x.clipId-y.clipId);
  if(cursor>rows.length)throw Error('音符分页位置超出本次分析。');
  return {trackId:t.id,revision:projects.session.rev,source:'clip-source',clock:'project-seconds',start:vocalSec71(start),end:vocalSec71(end),
    nextStart:nextAudio(end),referenceTrackId:ref?.id,tone:vocalToneInfo71(t),
    total:rows.length,notes:rows.slice(cursor,cursor+64),next:cursor+64<rows.length?cursor+64:null,
    words,breaths:breaths.slice(0,64),breathsTruncated:breaths.length>64,
    guidance:'词位按歌词行和声能估算，行、分部、词序从 1 开始。气口候选需核对。参考音高只比较同一工程时间，不会自动套用。'};
}
// Superimpose a finite smooth dip on the existing project-clock gain lane.
// Keep the original nodes (including locked and non-gain lanes), and sample
// nonlinear source segments at a bounded spacing when a new point splits one.
function vocalGainLane71(t,changes){
  const prior=t.automation?.gain||[],times=new Set(prior.map(p=>p.at)),points=new Map(prior.map(p=>[p.at,p]));
  const add=at=>{if(at>=0&&at<=state.duration+.00051)times.add(npRound(at))};
  changes.sort((x,y)=>x.start-y.start);
  for(let i=0;i<changes.length;i++){
    const {start:a,end:b,fadeMs}=changes[i],f=fadeMs/1000;
    if(i&&a<changes[i-1].end)throw Error('同一轨的两段增益不能重叠。');
    if(prior.some(p=>p.locked&&p.at>=a&&p.at<=b))throw Error('增益区间内有锁定的自动化点，请先避开锁定点。');
    add(a);add(a+f);add(b-f);add(b);
  }
  if(prior.length){
    const first=prior[0],last=prior.at(-1);
    if(changes[0].start<first.at&&first.value!==0)add(first.at-.001);
    if(changes.at(-1).end>last.at&&last.value!==0)add(last.at+.001);
    for(let i=1;i<prior.length;i++){
      const p=prior[i-1],q=prior[i];
      if(p.shape==='linear'||Math.abs(q.value-p.value)<.001||!changes.some(d=>d.start<q.at&&d.end>p.at))continue;
      const count=Math.min(48,Math.ceil(Math.sqrt(Math.abs(q.value-p.value)/.035)));
      for(let j=1;j<count;j++)add(p.at+(q.at-p.at)*j/count);
    }
  }
  if(times.size>auPointLimit)throw Error('增益自动化点将超过上限，请减少本次区间。');
  const gain=[...times].sort((a,b)=>a-b).map(at=>{
    const old=points.get(at);
    const d=changes.find(x=>x.start<=at&&at<x.end);
    if(!d&&old)return {...old};
    const base=auValue(prior,at,0);
    if(!d)return {at,value:base,shape:'linear',locked:false};
    const f=d.fadeMs/1000,edge=clamp(Math.min(at-d.start,d.end-at)/f,0,1);
    const value=base+d.gainDb*edge*edge*(3-2*edge);
    if(value<auLanes.gain.lo-1e-7||value>auLanes.gain.hi+1e-7)
      throw Error('叠加后的自动化增益超出范围，请减小调整量。');
    const ramp=at<npRound(d.start+f)||at>=npRound(d.end-f);
    return {at,value:clamp(value,auLanes.gain.lo,auLanes.gain.hi),shape:ramp?'smooth':'linear',locked:false};
  });
  return {...historyClone(t.automation),gain};
}
function vocalCheckEdit71(t,e){
  const head=['kind','start','end','clipId'],pitch=['amount','keep','glideMs','ease'];
  const variants={pitch:[...pitch,'midi','deltaCents','snap'],curve:[...pitch,'points'],gain:['gainDb','fadeMs'],dry:[],clear:[]};
  if(typeof e?.kind!=='string'||!Object.hasOwn(variants,e.kind))throw Error('不支持的人声操作。');
  vocalKeys71(e,[...head,...variants[e.kind]]);
  const kind=e.kind,level=kind==='gain';
  const start=level?npRound(e.start):e.start,end=level?npRound(e.end):e.end;
  if(!vocalRange71(e.start,0,state.duration+.000001)||!vocalRange71(e.end,0,state.duration+.000001)||
     end-start<(level?.008:.004)-1e-8||end-start>(level?16:12)+1e-8)
    throw Error(level?'气口范围应在工程内，长度 8 毫秒至 16 秒。':'逐音范围应在工程内，长度 4 毫秒至 12 秒。');
  const parts=vocalParts71(t,start,end,e.clipId);
  if(!parts.length)throw Error('选区没有录音，请检查音轨、片段和工程时间。');
  if(level){
    if(!vocalRange71(e.gainDb,-24,6)||!e.gainDb||e.fadeMs!==undefined&&(!Number.isInteger(e.fadeMs)||!vocalRange71(e.fadeMs,2,180)))
      throw Error('增益需为非零的 −24 至 +6 dB，淡化为 2 至 180 毫秒。');
    let tail=start;
    for(const p of vocalParts71(t,start,end)){
      if(p.start<tail-.00004||p.start>tail+.00051||e.clipId!==undefined&&p.c.id!==e.clipId)
        throw Error('气口增益作用于整轨，请避开空白和同轨重叠片段。');
      tail=p.end;
    }
    if(end-tail>.00051)throw Error('增益范围超出录音片段。');
    const fadeMs=Math.min(e.fadeMs??20,Math.floor((end-start)*500+1e-6));
    return {kind,start,end,gainDb:e.gainDb,fadeMs};
  }
  if(parts.length!==1||Math.abs(parts[0].start-start)>.000002+1/t.buffer.sampleRate||Math.abs(parts[0].end-end)>.000002+1/t.buffer.sampleRate)
    throw Error('每条逐音操作需位于同一个片段内。遇到重叠请指定 clipId，跨片段请分开提交。');
  const part=parts[0];
  if(kind==='pitch'){
    if(['midi','deltaCents','snap'].filter(k=>Object.hasOwn(e,k)).length!==1||
       Object.hasOwn(e,'midi')&&!vocalRange71(e.midi,NP_MIN,NP_MAX)||
       Object.hasOwn(e,'deltaCents')&&!vocalRange71(e.deltaCents,-1200,1200)||
       Object.hasOwn(e,'snap')&&!['key','semitone'].includes(e.snap))
      throw Error('音高请仅选 midi、deltaCents 或 snap 中的一种。');
  }
  if(kind==='curve'){
    if(!Array.isArray(e.points)||e.points.length<2||e.points.length>24)throw Error('音高曲线需有 2 至 24 个控制点。');
    let previous=part.a-1;
    for(const q of e.points){
      vocalKeys71(q,['at','midi']);
      const frame=Math.round((q.at-part.at)*part.sr);
      if(!vocalRange71(q.at,start,end)||!vocalRange71(q.midi,NP_MIN,NP_MAX)||frame<=previous||frame>part.b)
        throw Error('请按时间递增提供选区内的曲线点，音高为 24 至 96。');
      previous=frame;
    }
  }
  if(Object.hasOwn(e,'amount')&&!vocalRange71(e.amount,0,100)||Object.hasOwn(e,'keep')&&!vocalRange71(e.keep,0,100)||
     Object.hasOwn(e,'glideMs')&&!vocalRange71(e.glideMs,0,180)||Object.hasOwn(e,'ease')&&!['smooth','linear','early','late'].includes(e.ease))
    throw Error('请检查修音强度、保留比例和滑音时长。');
  return {...e,start:vocalSec71(part.start),end:vocalSec71(part.end),part};
}
function vocalClonePatch71(patch){
  const out={},copies=new Map();
  const cloneMap=x=>{
    if(!copies.has(x))copies.set(x,historyClone(x));
    return copies.get(x);
  };
  for(const [k,x] of Object.entries(patch)){
    if(k!=='regions'){out[k]=historyClone(x);continue}
    // Never walk into an AudioBuffer. The editor swaps immutable region
    // descriptions, and source, video and pitch maps survive undo and reload.
    out.regions=x?.map(c=>({...c,...(c.pitchEdits?{pitchEdits:cloneMap(c.pitchEdits)}:{}),
      ...(c.pitchCuts?{pitchCuts:cloneMap(c.pitchCuts)}:{}),...(c.videoMap46?{videoMap46:{...c.videoMap46}}:{})}))??null;
  }
  return out;
}
function vocalPatch71(planId,trackId){
  const plan=mcpLocal.vocalPlan71;
  if(!plan||!planId||planId!==plan.id||plan.t.id!==trackId||performance.now()>=plan.until)throw Error('请重新预览本轨的人声精修。');
  plan.check();vocalWritable71(plan.t);
  return vocalClonePatch71(plan.patch);
}
function commitVocalPatch71(t,patch){
  Object.assign(t,patch);
  if(Object.hasOwn(patch,'regions')||Object.hasOwn(patch,'autoTone')){
    t._arrangement=null;t._npRegions=null;t._npEditKey='';t._vcAudio=null;
    clearAutoTone(t);
  }
}
function vocalCandidate71(planId,trackId){
  const patch=vocalPatch71(planId,trackId),candidate=historyTrack(mcpLocal.vocalPlan71.t);
  commitVocalPatch71(candidate,patch);
  return candidate;
}
async function vocalPreview71(t,a,verify){
  vocalWritable71(t);
  if(a.revision!==undefined&&(!Number.isSafeInteger(a.revision)||a.revision<0||a.revision!==projects.session.rev))
    throw Error('音符列表来自其他编辑版本，请重新读取。');
  if(a.edits===undefined&&a.tone===undefined||a.edits!==undefined&&(!Array.isArray(a.edits)||!a.edits.length||a.edits.length>64))
    throw Error('请提供 1 至 64 条精修操作，或本轨修音设置。');
  const operations=(a.edits||[]).map(e=>vocalCheckEdit71(t,e)),gains=operations.filter(e=>e.kind==='gain');
  const timed=operations.filter(e=>e.part);
  if(timed.reduce((sum,e)=>sum+e.end-e.start,0)>60.00001)throw Error('一次逐音预览最多分析 60 秒。');
  const overlap=new Map();
  for(const {part:p} of timed){
    const prior=overlap.get(p.c.id)||[];
    if(prior.some(q=>q.a<p.b&&q.b>p.a))throw Error('同一片段的音高操作不能重叠。');
    prior.push(p);overlap.set(p.c.id,prior);
  }
  const check=vocalGuard71(t),patch={},summary=[];
  if(a.tone!==undefined)patch.autoTone=vocalTone71(t,a.tone);
  if(gains.length)patch.automation=vocalGainLane71(t,gains);
  clearVocal71();
  const seq=mcpLocal.vocalScan71;
  const guard=()=>{
    verify();mcpAvailable();check();vocalWritable71(t);
    if(seq!==mcpLocal.vocalScan71)throw Error('已有新的人声预览，请使用最新计划。');
  };
  const changes=new Map(),pitchTrack=patch.autoTone?{...t,autoTone:patch.autoTone}:t;
  for(const op of operations){
    const {part:p,kind,start,end}=op;
    if(kind==='gain'){summary.push({...op});continue}
    const {a:lo,b:hi,c,at,sr}=p;
    const editList=changes.get(c.id)??npLocalEdits(c);
    let edit=null;
    if(kind==='dry')edit={kind:'dry',a:lo,b:hi};
    if(kind==='pitch'||kind==='curve'){
      const w=await vocalSlice71(t,p,guard),stats=vocalStats71(w.analysis,w.first,w.last);
      if(stats.voiced<3||!vocalRange71(stats.base,NP_MIN-2,NP_MAX+2))
        throw Error('选区里缺少稳定的有声音高，请避开静音和单独的辅音。');
      const base=stats.base;
      const line=kind==='curve'?op.points.map(q=>[Math.round((q.at-at)*sr),npRound(q.midi)]):null;
      const midi=line?npLineAt(line,(lo+hi)*.5):op.midi??(op.deltaCents!==undefined?base+op.deltaCents/100:
        op.snap==='semitone'?Math.round(base):vocalTarget71(pitchTrack,c,base,(start+end)/2));
      if(!vocalRange71(midi,NP_MIN,NP_MAX)||Math.abs(midi-base)>12.00001||line?.some(q=>Math.abs(q[1]-base)>12.00001))
        throw Error('目标超出可修音范围，请将音程控制在上下一个八度内。');
      edit={kind:line?'line':'note',a:lo,b:hi,base,note:npRound(midi),amount:op.amount??92,
        keep:op.keep??(line?20:42),glide:op.glideMs??32};
      if(line)edit.line=line;
      if(op.ease&&op.ease!=='smooth')edit.ease44=op.ease;
    }else if(kind==='clear'&&!editList.some(e=>e.a<hi&&e.b>lo))throw Error('选区内没有手动修音可清除。');
    changes.set(c.id,npReplace(editList,lo,hi,edit));
    summary.push({kind,clipId:c.id,start,end,...(edit?.base?{baseMidi:edit.base}:{}),...vocalEditInfo71(edit,at,sr)});
  }
  if(timed.length){
    patch.regions=trackPieces(t).map(c=>changes.has(c.id)?npWritePiece(c,changes.get(c.id),npLocalCuts(c)):c);
    if(!t.regions&&!Number.isFinite(t.clipOrigin))patch.clipOrigin=t.offset;
    const tone=patch.autoTone??{...autoToneDefaults(),...historyClone(t.autoTone)};
    if(timed.some(e=>e.kind!=='clear')){
      if(a.tone?.enabled===undefined)tone.enabled=true;
      if(a.tone?.localOnly===undefined&&a.tone?.enabled!==true&&(!t.autoTone?.enabled||!t.autoTone?.strength))tone.localOnly=true;
    }
    if(!hasPitchEdits(patch)&&tone.localOnly){tone.enabled=false;tone.localOnly=false}
    patch.autoTone=tone;
  }
  guard();
  const candidate={...t,...patch},tone=vocalToneInfo71(candidate),warnings=[];
  if(patch.autoTone&&t.fxBypass&&t.bypassVoiceTools)warnings.push('本轨已联动旁通修音，当前听不到修音变化。');
  if(!tone.enabled&&timed.some(e=>e.kind!=='clear'))warnings.push('已保留逐音修改，本轨修音开关关闭时不生效。');
  if(!t.autoTone?.enabled&&tone.enabled&&hasPitchEdits(t))warnings.push('启用修音也会恢复本轨原有的逐音设置。');
  if(tone.enabled&&tone.localOnly&&!tone.manual)warnings.push('只处理手动音符，目前没有手动修音。');
  if(t.mute||!t.volume)warnings.push('当前轨道已静音或音量为零，工程试听时可能听不到。');
  const id=crypto.randomUUID();
  mcpLocal.vocalPlan71={id,t,patch,check,until:performance.now()+300000};
  mcpLocal.vocalTimer71=setTimeout(()=>{if(mcpLocal.vocalPlan71?.id===id)clearVocal71()},300000);
  return {planId:id,revision:projects.session.rev,trackId:t.id,expiresInSec:300,clock:'project-seconds',
    edits:summary,tone,warnings,automationPoints:candidate.automation?.gain?.length||0};
}
async function vocalTool71(tool,a,fields,verify){
  verify();
  if(tool==='hepai_vocal_notes'){
    fields('session','trackId','start','end','clipId','cursor','referenceTrackId');
    return vocalRead71(vocalTrack71(a.trackId),a,verify);
  }
  if(tool==='hepai_vocal_preview'){
    fields('session','trackId','edits','tone','revision');
    return vocalPreview71(vocalTrack71(a.trackId),a,verify);
  }
  if(tool!=='hepai_vocal_apply')throw Error('未知的人声操作。');
  fields('session','planId','confirm');
  mcpCanEdit();
  const plan=mcpLocal.vocalPlan71;
  if(mcpLocal.mode!=='edit'||a.confirm!==true||!plan||plan.id!==a.planId)throw Error('请先预览并确认人声精修，且允许编辑。');
  const t=plan.t,patch=vocalPatch71(a.planId,t.id);
  historyAction('AI · 人声逐音与气口精修',()=>{
    commitVocalPatch71(t,patch);
    if(state.takes.some(take=>take.track===t))state.unsavedTakes=true;
    room.trackDirty=true;room.liveDirty=true;
  });
  clearVocal71();mcpMarkEdit();mcpRepaint();
  if(patch.autoTone)autoToneChanged(t);
  return {applied:true,trackId:t.id,revision:projects.session.rev,tone:vocalToneInfo71(t),undo:'hepai_undo'};
}
