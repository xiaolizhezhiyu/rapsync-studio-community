const AUTO_TONE_VERSION=4;
// Neutral extension values keep existing projects on their original settings.
const toneParams=[
  ['strength','修音强度',0,100,92,'%','决定向目标音靠拢的比例'],
  ['speed','响应速度',1,100,82,'%','越快越容易听到电音感'],
  ['transition','换音滑行',0,180,0,' ms','相邻音之间的滑行时间，短音会自动缩短'],
  ['stability','防跳音',0,90,0,' ms','忽略只在邻音停留一瞬的抖动'],
  ['flex','音准容差',0,50,0,' 音分','落在这个范围内的细小偏差保留原声'],
  ['humanize','长音放松',0,100,0,'%','长音逐渐放慢修正，起音仍跟随响应速度'],
  ['vibrato','颤音保留',0,100,0,'%','保留局部音高起伏，同时纠正整体偏移'],
  ['formant','音色保护',0,100,100,'%','调高以保留原来的共鸣，调低让音色随音高变化']
];
const tonePalettes={song:'跟随大小调',chromatic:'十二平均律 · 半音',pentatonic:'五声音阶',harmonicMinor:'和声小调',dorian:'多利亚',blues:'小调布鲁斯',custom:'自选音符'};
function toneSettings(raw={}){
  const v={palette:Object.hasOwn(tonePalettes,raw.palette)?raw.palette:'song',
    notesMask:Number.isInteger(raw.notesMask)&&raw.notesMask>0&&raw.notesMask<4096?raw.notesMask:2741};
  for(const [k,,lo,hi,base] of toneParams)v[k]=Number.isFinite(raw[k])?clamp(raw[k],lo,hi):base;
  return v;
}
const autoToneDefaults=()=>({enabled:false,mode:'scale',key:'',scale:'major',...toneSettings(),events:[]});
const keyRootNames=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const keyMajorProfile=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
const keyMinorProfile=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
const autoToneRootNames=new Map([['C',0],['C#',1],['Db',1],['D',2],['D#',3],['Eb',3],['E',4],['F',5],['F#',6],['Gb',6],['G',7],['G#',8],['Ab',8],['A',9],['A#',10],['Bb',10],['B',11],['♯',0],['♭',0]]);
const autoToneIntervals={major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10]};
const autoToneKey=(at=state.time)=>{
  const seg=state.keySource==='library'&&state.tempoMap?.findLast(r=>r.start<=at);
  if(seg){const root=autoToneRoot(seg.key);return {root,scale:seg.scale,label:keyRootNames[root]}}
  const song=librarySongs?.().find(s=>s.id===state.libraryId);
  const key=String(state.key||song?.key||'C').replace(/♯/g,'#').replace(/♭/g,'b');
  const m=key.match(/^([A-G](?:#|b)?)(m|minor)?/i);
  return {root:autoToneRootNames.get(m?.[1])??0,scale:state.scale==='minor'||state.scale==='major'?state.scale:/m(?:inor)?/i.test(m?.[2]||'')?'minor':'major',label:keyRootNames[autoToneRoot(key)]};
};
let songKeyDetection=0;
function setSongKey(root,scale='major',source='manual',confidence=1){
  if(source==='manual')songKeyDetection++;
  const manual=source==='manual'&&!editHistory.restoring;if(manual)historyBegin('调整调式');
  const wasMapped=!!(state.tempoMap&&state.keySource==='library'),old=autoToneKey(),r=typeof root==='number'?root:autoToneRoot(root);
  state.key=keyRootNames[(r+12)%12];state.scale=scale==='minor'?'minor':'major';state.keySource=source;state.keyConfidence=clamp(Number(confidence)||0,0,1);
  paintSongKey();
  if(manual)historyCommit();
  if(wasMapped||old.root!==r||old.scale!==state.scale)for(const t of state.tracks){
    if(autoToneActive(t)&&autoToneConfig(t).followSong)autoToneChanged(t);
  }
}
function paintSongKey(){
  const {label,scale}=autoToneKey();
  if($('songKey')){$('songKey').textContent=state.key?label+(scale==='minor'?'m':''):'待识别';$('songKey').title=state.key?label+(scale==='minor'?' 小调':' 大调'):'可在录音台识别调式'}
  for(const id of ['room','voice']){
    if($(id+'KeyRoot'))$(id+'KeyRoot').value=label;
    if($(id+'KeyScale'))$(id+'KeyScale').value=scale;
    if($(id+'KeyStatus'))$(id+'KeyStatus').textContent=state.keySource==='auto'&&state.keyConfidence?'自动识别 · '+Math.round(state.keyConfidence*100)+'%':state.keySource==='library'?(state.tempoMap?'分段调式':'曲库调式'):state.key?'手动选择':'待识别';
  }
  if($('roomKey')){$('roomKey').textContent=label+(scale==='minor'?'m':'');$('roomKey').hidden=!state.key}
}
async function detectSongKey(buffer){
  const owner=referenceTrack();
  if(!buffer&&owner)buffer=arrangedBuffer(owner);
  if(!buffer)return null;
  const ticket=++songKeyDetection,best=await estimateAudioKey(buffer);
  if(!best||ticket!==songKeyDetection||owner!==referenceTrack())return null;
  setSongKey(best.root,best.scale,'auto',best.confidence);
  return {key:state.key,scale:state.scale,confidence:best.confidence};
}
// Measuring a file in the analyzer must never retune the open project.
async function estimateAudioKey(buffer,channel=0){
  const a=buffer.getChannelData(channel),sr=buffer.sampleRate,N=2048,hop=Math.max(N,Math.round(sr*.8),Math.floor(a.length/280));
  const taper=Float64Array.from({length:N},(_,i)=>.54-.46*Math.cos(2*Math.PI*i/(N-1)));
  const chroma=new Float64Array(12);let windows=0;
  for(let start=0;start+N<=a.length;start+=hop){
    let rms=0;for(let i=0;i<N;i+=4){const x=a[start+i];rms+=x*x}
    if(rms<.0008)continue;
    const win=Math.min(12,N/2),frame=a.subarray(start,start+N);
    for(let midi=36;midi<=84;midi++){
      const f=440*Math.pow(2,(midi-69)/12),w=2*Math.PI*f/sr,cos=Math.cos(w),sin=Math.sin(w),coeff=2*cos;
      let q0=0,q1=0,q2=0;
      for(let i=0;i<N;i++){q0=coeff*q1-q2+frame[i]*taper[i];q2=q1;q1=q0}
      const energy=q1*q1+q2*q2-coeff*q1*q2;
      chroma[midi%12]+=energy/(1+Math.abs(midi-60)*.003);
    }
    if(++windows%12===0)await new Promise(resolve=>setTimeout(resolve,0));
  }
  if(!windows)return null;
  const score=(profile,root)=>profile.reduce((s,v,i)=>s+v*chroma[(root+i)%12],0);
  let best={score:-Infinity,root:0,scale:'major'},second=-Infinity;
  for(let root=0;root<12;root++)for(const [scale,profile] of [['major',keyMajorProfile],['minor',keyMinorProfile]]){
    const s=score(profile,root);if(s>best.score){second=best.score;best={score:s,root,scale}}else if(s>second)second=s;
  }
  const confidence=best.score>0?clamp((best.score-second)/best.score*3,0,1):0;
  return {...best,confidence,windows};
}
function autoToneConfig(t){
  const d=autoToneDefaults(),raw=t?.autoTone||{},follow=!raw.key||raw.followSong===true;
  const keyMap=follow&&state.keySource==='library'?state.tempoMap:null;
  const keyOrigin=t?.regions?.length&&tuneArrangement(t)?t.offset:(t?.clipOrigin??t?.offset??0);
  const song=autoToneKey(keyMap?0:state.time);
  return {...d,enabled:!!raw.enabled,localOnly:!!raw.localOnly,followSong:follow,keyMap,keyOrigin,key:follow?song.label:keyRootNames[autoToneRoot(raw.key)],
    scale:follow?song.scale:raw.scale==='minor'||/m(inor)?$/i.test(raw.key)?'minor':'major',
    mode:raw.mode==='midi'?'midi':'scale',...toneSettings(raw),...(typeof tuneFlags44==='function'?tuneFlags44(raw):{}),
    chordOrigin44:t?.offset??0,events:Array.isArray(raw.events)?raw.events:[],
    midiOrigin:Number.isFinite(raw.midiOrigin)?raw.midiOrigin:(t?.clipOrigin??t?.offset??0)};
}
function autoToneRoot(key){
  const m=String(key||'C').replace(/♯/g,'#').replace(/♭/g,'b').match(/^([A-G](?:#|b)?)/i);
  return autoToneRootNames.get(m?.[1])??0;
}
function toneMidiGuide(events){
  const ordered=events.filter(e=>Number.isFinite(e?.time)&&Number.isInteger(e.note)&&e.note>=0&&e.note<=127).sort((a,b)=>a.time-b.time);
  let index=0;
  const held=new Set();
  return at=>{
    while(index<ordered.length&&ordered[index].time<=at){
      const e=ordered[index++];held.delete(e.note);
      if(e.velocity!==0)held.add(e.note);
    }
    let last=null;
    for(const n of held)last=n;
    return last;
  };
}
function autoToneScaleTarget(note,root,intervals){
  // A custom scale may omit the tonic. Include the nearest candidate from
  // either octave, without ever adding an excluded pitch class.
  const base=root+12*Math.floor((note-root)/12);
  let best=base+intervals.at(-1)-12,dist=Math.abs(note-best);
  for(let i=0;i<=intervals.length;i++){
    const value=base+(intervals[i]??intervals[0]+12),d=Math.abs(value-note);
    if(d<dist-.012){dist=d;best=value}
  }
  return best;
}
const toneScales={chromatic:[0,1,2,3,4,5,6,7,8,9,10,11],harmonicMinor:[0,2,3,5,7,8,11],dorian:[0,2,3,5,7,9,10],blues:[0,3,5,6,7,10]};
function toneIntervals(cfg,scale=cfg.scale){
  if(cfg.palette==='custom')return toneScales.chromatic.filter(d=>(cfg.notesMask||2741)&(1<<d));
  if(cfg.palette==='pentatonic')return scale==='minor'?[0,3,5,7,10]:[0,2,4,7,9];
  return toneScales[cfg.palette]||autoToneIntervals[scale]||autoToneIntervals.major;
}
function autoToneTarget(note,cfg,at){
  const guided=cfg.mode==='midi'&&cfg.events?.length?toneMidiGuide(cfg.events)(at):null;
  const part=cfg.keyMap?.findLast(r=>r.start<=at+(cfg.keyOrigin||0));
  if(guided!=null)return guided;
  const root=autoToneRoot(part?.key||cfg.key),intervals=toneIntervals(cfg,part?.scale||cfg.scale);
  return cfg.chord44?tuneGoal44(note,root,intervals,tunePlan44()?.at(at+(cfg.chordOrigin44??cfg.keyOrigin??0)),cfg.chord44,cfg.palette==='custom'):autoToneScaleTarget(note,root,intervals);
}
function autoToneRetuneMs(speed){return 1.4+140*((100-speed)/99)**2}
async function autoToneRender(buffer,cfg){
  if(cfg.enabled===false||!cfg.strength)return buffer;
  const analysis=await toneAnalysis(buffer);
  return toneSynthesize(buffer,analysis,toneTargetCurve(analysis,buffer.sampleRate,cfg),cfg);
}
// A periodic bend near a half-step boundary should not generate an extra
// target on every cycle. Test one full and one half cycle of a 4–8 Hz
// movement. This only affects note selection, never the original pitch.
function toneVibratoGuide(pitch,ms){
  const n=pitch.length,centre=new Float32Array(n),notes=new Float32Array(n);
  const half=Math.round(220/ms),minLag=Math.round(125/ms),maxLag=Math.round(250/ms);
  const stride=Math.max(1,Math.round(20/ms));
  for(let i=0;i<n;i++)if(pitch[i])notes[i]=69+12*Math.log2(pitch[i]/440);
  for(let i=half;i+half<n;i+=stride){
    let lo=Infinity,hi=-Infinity,sum=0;
    const a=i-half,b=i+half;
    for(let j=a;j<b;j++){
      const v=notes[j];
      if(!v||j>a&&Math.abs(v-notes[j-1])>.28){lo=-Infinity;break}
      lo=Math.min(lo,v);hi=Math.max(hi,v);sum+=v;
    }
    if(!Number.isFinite(lo)||hi-lo<.12||hi-lo>1.25)continue;
    const mean=sum/(b-a);
    const correlation=lag=>{
      let cross=0,power=0;
      for(let j=a+lag;j<b;j++){
        const x=notes[j]-mean,y=notes[j-lag]-mean;
        cross+=x*y;power+=x*x+y*y;
      }
      return 2*cross/(power+1e-8);
    };
    let best=.68,period=0;
    for(let lag=minLag;lag<=maxLag;lag+=2){
      const score=correlation(lag);
      if(score>best){best=score;period=lag}
    }
    if(!period||correlation(Math.round(period/2))>-.32)continue;
    const first=Math.floor(i-period/2);
    let local=0;
    for(let j=first;j<first+period;j++)local+=notes[j];
    centre.fill(local/period,i-(stride>>1),i+stride-(stride>>1));
  }
  return centre;
}
function toneTargetCurve(analysis,sr,cfg){
  const result=Number.isFinite(cfg.blend44)?tuneBlend44(analysis,sr,cfg):toneTargetPass44(analysis,sr,cfg);
  return cfg.guard44?toneGuard44(result,analysis,cfg):result;
}
function toneTargetPass44(analysis,sr,cfg){
  const {pitch,hop,confidence}=analysis,n=pitch.length,ms=1000*hop/sr;
  const p=toneSettings(cfg),amount=p.strength/100;
  if(!amount)return pitch.slice();
  const target=new Float32Array(n),raw=new Float64Array(n),goals=new Float64Array(n);
  const reset=new Uint8Array(n),manual=new Uint8Array(n);
  const guide=cfg.mode==='midi'?toneMidiGuide(cfg.events||[]):null;
  const vibrato=p.vibrato>=15?toneVibratoGuide(pitch,ms):null;
  let root=autoToneRoot(cfg.key),intervals=toneIntervals(p,cfg.scale),section=-1;
  const plan=cfg.chord44?tunePlan44():null,origin=cfg.chordOrigin44??cfg.keyOrigin??0;
  let last=null,pending=-1,candidate=null,chord=null;
  // Confirm short excursions offline and backdate genuine changes to the
  // original frame. MIDI, rests, key changes and pitch discontinuities split runs.
  for(let i=0;i<n;i++){
    const t=(i+.5)*hop/sr;
    while(cfg.keyMap?.[section+1]&&cfg.keyMap[section+1].start<=t+(cfg.keyOrigin||0)){
      const next=cfg.keyMap[++section];
      root=autoToneRoot(next.key);intervals=toneIntervals(p,next.scale);last=null;
    }
    if(!pitch[i]){last=null;continue}
    const note=raw[i]=69+12*Math.log2(pitch[i]/440),guided=guide?.(t);
    manual[i]=guided!=null;
    if(last==null||manual[i]!==manual[i-1]||Math.abs(note-raw[i-1])>2.76){
      reset[i]=1;last=null;pending=-1;
    }
    const intent=vibrato?.[i]?note+(vibrato[i]-note)*Math.min(1,p.vibrato/65):note;
    if(plan){
      const next=plan.at(t+origin);
      if(next!==chord){chord=next;last=null;pending=-1}
    }
    let goal=guided??(chord?tuneGoal44(intent,root,intervals,chord,cfg.chord44,p.palette==='custom'):autoToneScaleTarget(intent,root,intervals));
    if(!manual[i]&&last!=null){
      if(Math.abs(last-intent)<Math.abs(goal-intent)+.10)goal=last;
      if(p.stability&&goal!==last&&Math.abs(goal-last)<=3){
        if(pending<0||candidate!==goal){pending=i;candidate=goal}
        const distance=Math.abs(intent-last)-Math.abs(intent-goal);
        const confirm=p.stability*(distance>.80?.45:1);
        if((i-pending+1)*ms<confirm){goals[i]=last;continue}
        goals.fill(goal,pending,i);
      }
    }
    pending=-1;goals[i]=last=goal;
  }
  // Keep the pitch centre and its faster modulation separate. Use a symmetric
  // window bounded by this note, with no contribution from a neighbouring note.
  const centreSum=new Float64Array(n+1),desired=new Float64Array(n),smooth=new Float64Array(n);
  const radius=Math.round(90/ms),retune=autoToneRetuneMs(p.speed);
  for(let i=0;i<n;i++)centreSum[i+1]=centreSum[i]+raw[i];
  let prev=0;
  for(let a=0,b;a<n;a=b){
    b=a+1;
    if(!pitch[a])continue;
    while(b<n&&pitch[b]&&!reset[b]&&goals[b]===goals[a])b++;
    const goal=goals[a],guided=manual[a];
    for(let i=a;i<b;i++){
      const age=(i-a)*ms,long=guided?0:clamp((age-70)/210,0,1);
      const half=Math.min(radius,i-a,b-1-i);
      const centre=vibrato?.[i]||(centreSum[i+half+1]-centreSum[i-half])/(2*half+1);
      const motion=guided?0:clamp(raw[i]-centre,-.65,.65)*p.vibrato/100;
      const err=goal-raw[i],gate=guided||!p.flex?1:clamp((Math.abs(err)*100-p.flex)/Math.min(18,p.flex+5),0,1);
      const trust=guided||!confidence?1:clamp((confidence[i]-.62)/.17,0,1);
      desired[i]=(err+motion)*gate*trust;
      smooth[i]=1-Math.exp(-ms/(retune+long*p.humanize*.95));
    }
    // Ease between stable targets in semitones. Half-note caps prevent two
    // glides from colliding, or swallowing the centre of a fast syllable.
    if(!guided&&!reset[a]&&p.transition&&Math.abs(goal-goals[a-1])<=4){
      const r=Math.min(Math.round(p.transition/(2*ms)),Math.floor((a-prev)/2),Math.floor((b-a)/2));
      for(let i=a-r;i<a+r;i++){
        const x=(i+.5-a+r)/(2*r),blend=x*x*(3-2*x);
        desired[i]=desired[i]*(1-Math.sin(Math.PI*x))+
          (goals[a-1]+(goal-goals[a-1])*blend-raw[i])*Math.sin(Math.PI*x);
      }
    }
    prev=a;
  }
  let shift=0;
  for(let i=0;i<n;i++){
    if(!pitch[i])continue;
    const step=clamp(desired[i],-24,24)*amount;
    shift=reset[i]?step:shift+smooth[i]*(step-shift);
    target[i]=pitch[i]*2**(shift/12);
  }
  return target;
}
function hasPitchEdits(t){
  return !!t?.regions?.some(c=>c.pitchEdits?.some(e=>e.a<c.from+c.frames&&e.b>c.from));
}
function autoToneActive(t){
  return voiceEligible(t)&&!(t.fxBypass&&t.bypassVoiceTools)&&!!t.autoTone?.enabled&&(hasPitchEdits(t)||!t.autoTone.localOnly&&autoToneConfig(t).strength>0);
}
function autoToneSignature(t){
  const c=autoToneConfig(t);
  return [AUTO_TONE_VERSION+(typeof tuneKey44==='function'?tuneKey44(c,t):''),c.localOnly?1:0,hasPitchEdits(t)?npEditKey(t):'',c.keyMap?c.keyOrigin+'@'+c.keyMap.map(r=>[r.start,r.key,r.scale].join('/')).join(','):'',c.mode==='midi'&&tuneArrangement(t)?t.offset:0,c.mode,c.key,c.scale,c.palette,c.palette==='custom'?c.notesMask:0,...toneParams.map(([k])=>c[k]),c.mode==='midi'?c.midiOrigin+' '+c.events.map(e=>[e?.time,e?.note,e?.velocity]).join(';'):''].join('|');
}
function clearAutoTone(t){
  t._autoTonePromise=null;t._autoToneBuffer=null;t._autoToneSource=null;t._autoToneSignature='';t._pitchedArrangement=null;
}
// Preserve source-locked MIDI and takes on ordinary single-source edits.
function tuneArrangement(t){return hasPitchEdits(t)||!!(t.autoTone?.chord44>0&&t.regions?.length)||t.regions?.some(c=>c.source&&c.source!==t.buffer||c.reverse)}
function toneSource(t){return tuneArrangement(t)?arrangedBuffer(t):t.buffer}
function toneReady(t){return !!t._autoToneBuffer&&t._autoToneSource===toneSource(t)&&t._autoToneSignature===autoToneSignature(t)}
function needsAutoTone(t){return autoToneActive(t)&&!toneReady(t)}
function prepareAutoTone(t){
  if(!autoToneActive(t))return Promise.resolve(t.buffer);
  const c=autoToneConfig(t),sig=autoToneSignature(t),source=toneSource(t);
  // Manual runs already map source time, trims and calibrated latency per
  // clip. Only a pre-flattened arrangement is timed from its track offset.
  if(!hasPitchEdits(t)&&tuneArrangement(t))c.midiOrigin=t.offset;
  if(t._autoToneSignature===sig&&t._autoToneSource===source){
    if(t._autoToneBuffer)return Promise.resolve(t._autoToneBuffer);
    if(t._autoTonePromise)return t._autoTonePromise;
  }
  clearAutoTone(t);t._autoToneSignature=sig;t._autoToneSource=source;
  const renderConfig={...c,events:c.events.filter(e=>Number.isFinite(e?.time)).map(e=>({...e,time:e.time-c.midiOrigin}))};
  const render=hasPitchEdits(t)?npRenderTrack(t,c,()=>t._autoToneSignature!==sig||t._autoToneSource!==source):autoToneRender(source,renderConfig);
  const job=render.then(b=>{
    if(t._autoTonePromise===job){
      t._autoTonePromise=null;
      if(source===toneSource(t)&&sig===autoToneSignature(t))t._autoToneBuffer=b;
    }
    return b;
  }).catch(e=>{if(t._autoTonePromise===job)clearAutoTone(t);throw e});
  t._autoTonePromise=job;return job;
}
function pitchedBufferForTrack(t){
  if(!autoToneActive(t)||!toneReady(t))return arrangedBuffer(t);
  return tuneArrangement(t)?t._autoToneBuffer:arrangedBuffer(t,t._autoToneBuffer);
}
// Voice color is intentionally downstream of local/melodic correction and
// upstream of the mixer. This keeps analysis, tuning and dry stems reversible.
function bufferForTrack(t){
  const source=pitchedBufferForTrack(t);
  return typeof vcActive==='function'&&vcActive(t)?vcPlayback(t,source):source;
}
function needsTrackAudio(t){
  // A previous loop pass is never heard while its replacement is being cut.
  // Its offline render can finish independently of the next count-in.
  if(state.recording?.loop46?.passes.some(pair=>pair.includes(t))&&(t.mute||state.recording.replace?.includes(t)))return false;
  return needsAutoTone(t)||typeof vcActive==='function'&&vcActive(t)&&!vcReady(t,pitchedBufferForTrack(t));
}
async function prepareTrackAudio(t){
  if(needsAutoTone(t))await prepareAutoTone(t);
  const source=pitchedBufferForTrack(t);
  return typeof vcActive==='function'&&vcActive(t)?vcPrepare(t,source):source;
}
function autoToneName(t){
  const c=autoToneConfig(t);
  if(c.enabled&&hasPitchEdits(t))return c.localOnly?'逐音修正':(c.mode==='midi'?'键盘':'按调')+' + 逐音';
  if(c.localOnly)return '关闭';
  if(c.enabled&&Number.isFinite(c.blend44))return '自然 '+(100-c.blend44)+' / 强力 '+c.blend44+' · '+c.strength+'%';
  return c.enabled?(c.mode==='midi'?'键盘引导':toneMatch(c)?.name||'按调')+' · '+c.strength+'%':'关闭';
}
async function autoToneChanged(t){
  const ticket=t._toneChange=(t._toneChange||0)+1;
  try{
    if(needsTrackAudio(t))await prepareTrackAudio(t);
    if(t._toneChange!==ticket||!state.tracks.includes(t))return;
    refreshTrackSound(t);paintTrackSwitches(t);roomTransport();
  }catch(e){
    if(ticket===t._toneChange&&state.tracks.includes(t))deviceError('人声处理失败，请重试。'+e.message);
  }
}
// Each recipe describes correction only. Selecting one leaves song keys,
// manual notes and MIDI events intact. Values follow toneParams in order.
const tonePresets=[
  ['基础','natural','自然','轻修音准，保留字头和尾音。',72,48,65,42,12,56,72,100],
  ['基础','scale','紧致','音准贴近旋律，换音留一点过渡。',92,82,24,25,4,18,22,100],
  ['基础','strong','强力','快速锁音，突出阶梯感。',100,96,0,10,0,0,0,100],
  ['说唱主歌','verse','干净主歌','让咬字靠前，保留说话时的音高变化。',66,67,28,55,19,24,42,100],
  ['说唱主歌','flow','快嘴切分','缩短换音和确认时间，跟上密集短句。',91,90,8,10,5,7,10,100],
  ['说唱主歌','drill','Drill 低声','减少低声区跳音，保留重拍的下坠。',82,73,32,66,9,26,31,100],
  ['说唱主歌','trap','Trap 硬切','咬字后快速贴音，收尾切得干脆。',100,100,4,20,0,0,0,78],
  ['说唱主歌','lazy','慵懒拖拍','放宽音准，拖长字与字之间的滑行。',76,56,102,46,14,55,57,95],
  ['旋律与副歌','hook','旋律副歌','起音迅速贴准，长音保留少量起伏。',97,87,38,32,2,28,30,100],
  ['旋律与副歌','plugg','PluggnB 滑音','锁住旋律中心，拉长相邻音的连线。',98,92,92,26,1,12,18,84],
  ['旋律与副歌','rnb','R&B 转音','保留细密转音与颤音，允许轻微偏移。',82,61,54,16,11,58,84,100],
  ['旋律与副歌','ballad','抒情长音','慢修长音，突出气声和自然起伏。',78,44,88,48,9,84,88,100],
  ['旋律与副歌','pop','流行领唱','控制持续偏音，保留句尾的颤动。',90,72,52,35,6,32,52,100],
  ['电音与实验','udg','UDG 弹跳','短促锁音，音色随旋律起伏。',100,98,12,5,0,0,4,40],
  ['电音与实验','hyper','Hyperpop 阶梯','瞬间吸附五声音阶，放大跳音效果。',100,100,0,0,0,0,0,12,'pentatonic'],
  ['电音与实验','chrome','半音机器人','半音逐格切换，弱化原始颤音。',100,100,0,15,0,0,0,0,'chromatic'],
  ['电音与实验','liquid','液态滑音','长滑行连接相邻音，适合拖腔。',100,89,170,50,0,4,6,60],
  ['叠唱与 Ad-lib','double','紧贴叠唱','压低尾音摆动，让叠唱更整齐。',97,80,21,39,3,9,13,100],
  ['叠唱与 Ad-lib','airy','空气和声','柔化换音边缘，让和声平稳托底。',88,58,76,56,6,44,36,100],
  ['叠唱与 Ad-lib','adlib','Ad-lib 跳音','用五声音阶放大短促回应的跳动。',99,96,19,10,0,3,9,55,'pentatonic'],
  ['叠唱与 Ad-lib','answer','低声回应','保留低声质感，减少短暂跑调。',75,68,42,70,13,40,33,100]
].map(([group,id,name,hint,strength,speed,transition,stability,flex,humanize,vibrato,formant,palette='song'])=>
  ({group,id,name,hint,settings:{strength,speed,transition,stability,flex,humanize,vibrato,formant,palette}}));
function toneMatch(c,list=tonePresets){
  return list.find(p=>(p.settings.blend44??null)===(c.blend44??null)&&p.settings.palette===c.palette&&(c.palette!=='custom'||p.settings.notesMask===c.notesMask)&&toneParams.every(([k])=>p.settings[k]===c[k]));
}
function tonePresetSettings(id){
  return tonePresets.find(p=>p.id===id)?.settings||{};
}
function toneRecordId(id){return id==='midi'||tonePresets.some(p=>p.id===id)?id:'off'}
function toneRecordName(id){return id==='midi'?'键盘引导':tonePresets.find(p=>p.id===id)?.name||'关闭'}
function toneOptions(list,record=false){
  return [...new Set(list.map(p=>p.group))].map(g=>'<optgroup label="'+esc(g)+'">'+
    list.filter(p=>p.group===g).map(p=>'<option value="'+esc(p.id)+'">'+(record?'Auto Tone · ':'')+esc(p.name)+'</option>').join('')+'</optgroup>').join('');
}
function toneRecordSetup(){
  const box=$('recordTone'),old=box.value;
  box.innerHTML='<option value="off">Auto Tone · 关闭</option><option value="midi">Auto Tone · 键盘引导</option>'+
    toneOptions(tonePresets,true)+'<option value="split" disabled hidden>Auto Tone · 分轨设置</option>';
  box.value=old||'off';
}
// The small graph analyses a bounded excerpt of the current clip, never a
// full-length arrangement. It uses the same clip clocks and curves as export.
function tonePreview(t,read){
  const scope=$('toneScope'),meter=$('toneMeter'),svg=$('toneTrace');
  let sample,frame=0,started=false;
  const alive=()=>scope.isConnected&&scope===$('toneScope');
  function draw(){
    frame=0;
    if(!alive()||!sample)return;
    const {analysis,sr,c,skip,edits,at}=sample,raw=analysis.pitch;
    const cfg=npClipConfig(t,c,autoToneConfig({...t,autoTone:read()}));
    cfg.keyOrigin+=skip/sr;cfg.chordOrigin44=at;
    cfg.events=cfg.events.map(e=>({...e,time:e.time-skip/sr}));
    const wet=cfg.enabled?npCurve(analysis,sr,cfg,edits).target:raw;
    const note=hz=>69+12*Math.log2(hz/440);
    let lo=Infinity,hi=-Infinity,sum=0,count=0;
    for(let i=0;i<raw.length;i++)if(raw[i]){
      const a=note(raw[i]),b=note(wet[i]);
      lo=Math.min(lo,a,b);hi=Math.max(hi,a,b);sum+=Math.abs(a-b);count++;
    }
    svg.hidden=!count;
    if(!count){meter.textContent='这段没有稳定人声';return}
    const mid=(hi+lo)/2,span=Math.max(2,hi-lo+.6);
    const line=curve=>{
      let d='',last=0;
      for(let i=0;i<curve.length;i++){
        if(!curve[i]){last=0;continue}
        const y=note(curve[i]);
        d+=(last&&Math.abs(y-last)<3?'L':'M')+(400*(i+.5)/curve.length).toFixed(1)+' '+(32+(mid-y)*60/span).toFixed(1);
        last=y;
      }
      return d;
    };
    svg.querySelector('.toneDry').setAttribute('d',line(raw));
    svg.querySelector('.toneWet').setAttribute('d',line(wet));
    meter.textContent=timeText(Math.max(0,at))+' 起 · 平均移动 '+Math.round(100*sum/count)+' 音分';
  }
  async function analyse(){
    const sr=t.buffer.sampleRate,pos=Math.round((state.time-t.offset)*sr);
    const pieces=trackPieces(t).filter(c=>c.frames>0).sort((a,b)=>a.at-b.at);
    const c=pieces.find(c=>pos>=c.at&&pos<c.at+c.frames)||pieces.find(c=>c.at>=pos)||pieces[0];
    if(!c){meter.textContent='还没有录音片段';return}
    const frames=Math.min(c.frames,Math.round(5*sr));
    const skip=clamp(pos-c.at-Math.round(.5*sr),0,c.frames-frames);
    const from=c.from+(c.reverse?c.frames-skip-frames:skip);
    const b=npClipAudio(t,{...c,frames,from}),analysis=await toneAnalysis(b);
    if(!alive())return;
    const edits=npLocalEdits(c).filter(e=>e.a<skip+frames&&e.b>skip).map(e=>npRemap(e,x=>x-skip));
    sample={analysis,sr,c,skip,edits,at:t.offset+(c.at+skip)/sr};
    draw();
  }
  return ()=>{
    scope.hidden=!read().enabled;
    if(scope.hidden)return;
    if(!started){started=true;analyse().catch(()=>{if(alive())meter.textContent='暂时无法预览曲线'})}
    else if(sample&&!frame)frame=requestAnimationFrame(draw);
  };
}
function toneRecipe44(v){
  return {...toneSettings(v),...(typeof tuneFlags44==='function'?tuneFlags44(v):{})};
}
function toneSaved(){
  const items=studioPreference('autoTone.recipes.v1',[]);
  return (Array.isArray(items)?items:[]).filter(p=>typeof p?.name==='string'&&p.settings).slice(0,48)
    .map((p,i)=>({name:p.name.slice(0,28),settings:toneRecipe44(p.settings),group:'我的预设',id:'user'+i,hint:'已保存的个人修音参数。'}));
}
const toneInputId=k=>'tone'+k[0].toUpperCase()+k.slice(1);
function toneSliders(fields){
  return fields.map(([k,title,lo,hi,,,tip])=>'<label class="toneSlider" title="'+tip+'"><span>'+title+
    '<output id="'+toneInputId(k)+'Read"></output></span><input aria-label="'+title+'" id="'+toneInputId(k)+
    '" type="range" min="'+lo+'" max="'+hi+'" step="1"></label>').join('');
}
function autoToneMarkup(t){
  const c=autoToneConfig(t),keys=['C','C♯/D♭','D','D♯/E♭','E','F','F♯/G♭','G','G♯/A♭','A','A♯/B♭','B'];
  return '<div class="autoToneBox"><div class="between"><strong>Auto Tone</strong><span id="toneSummary">'+esc(autoToneName(t))+'</span></div>'+
    '<div class="between wrapRow"><label class="inline"><input id="toneEnabled" type="checkbox" '+(c.enabled?'checked':'')+'>启用自动修音</label><div class="row tonePresets">'+
    ['Natural','Tight','Strong'].map((id,i)=>'<button type="button" class="chip" id="tone'+id+'">'+tonePresets[i].name+'</button>').join('')+'</div></div>'+
    '<div class="toneBank"><select id="tonePreset" aria-label="修音预设"></select><button type="button" class="chip" id="toneSave">保存预设</button></div>'+
    '<div class="toneStore" hidden><input id="toneRecipeName" maxlength="28" placeholder="我的修音预设" aria-label="预设名称"><button type="button" class="chip" id="toneCommit">保存</button><button type="button" class="chip" id="toneRemove">删除</button></div>'+
    '<p class="hint" id="toneRecipeHint" role="status"></p>'+
    '<div class="row toneRow"><select id="toneMode" aria-label="修音方式"><option value="scale">按调修音</option><option value="midi">键盘引导</option>'+(hasPitchEdits(t)?'<option value="local">仅手动修改</option>':'')+'</select>'+
    '<select id="toneKey" aria-label="修音根音"><option value="">跟随歌曲</option>'+keys.map(k=>'<option value="'+k.split('/')[0]+'">'+k+'</option>').join('')+'</select><select id="toneScale" aria-label="修音调式"><option value="major">大调</option><option value="minor">小调</option></select></div>'+
    '<div id="toneScope" hidden><div><span>干声</span><b>修音目标</b><small id="toneMeter">正在分析当前片段…</small></div>'+
    '<svg id="toneTrace" viewBox="0 0 400 64" preserveAspectRatio="none" role="img" aria-label="片段干声与修音目标音高"><path class="toneDry"/><path class="toneWet"/></svg></div>'+
    toneSliders(toneParams.slice(0,2))+
    '<details class="toneAdvanced"><summary>进阶修音<span id="toneAdvancedLabel"></span></summary>'+
    '<div class="toneControls"><label>目标音阶<select id="tonePalette">'+Object.entries(tonePalettes).map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join('')+'</select></label>'+
    '<p class="hint">点亮允许吸附的音符，随根音移调。MIDI 按键优先。</p>'+
    '<div role="group" aria-label="选择目标音符" id="toneDegrees">'+keyRootNames.map(()=>'<button type="button" aria-pressed="false"></button>').join('')+'</div>'+toneSliders(toneParams.slice(2))+'</div></details>'+
    '<p id="toneHint" class="hint"></p>'+(vfIsTake(t)?'<button type="button" id="editPitch" class="rxLaunch" title="先应用本页修改，再打开音高编辑">'+npIcon('piano')+'<span>音高编辑 · '+(hasPitchEdits(t)?'已逐音修正':'拖音符 / 画滑音')+'</span>'+icon('plus')+'</button>':'')+'</div>';
}
function autoToneBind(t){
  const c=autoToneConfig(t),enabled=$('toneEnabled'),mode=$('toneMode'),key=$('toneKey'),scale=$('toneScale');
  const palette=$('tonePalette'),menu=$('tonePreset'),hint=$('toneRecipeHint');
  const sliders=toneParams.map(([k])=>$(toneInputId(k)));
  const quick=['Natural','Tight','Strong'].map(id=>$('tone'+id));
  const form=$('toneRecipeName').parentElement,name=$('toneRecipeName'),remove=$('toneRemove'),save=$('toneCommit');
  const degrees=[...$('toneDegrees').children];
  let bank=[],selected='',confirm='',notesMask=2741,displayMask=2741;
  const refresh=()=>{
    bank=[...tonePresets,...toneSaved()];
    menu.innerHTML='<option value="" disabled>自定义参数 · 选择预设</option>'+toneOptions(bank);
  };
  refresh();
  key.value=c.followSong?'':c.key;
  mode.value=c.localOnly&&hasPitchEdits(t)?'local':c.mode;scale.value=c.scale;
  const assign=s=>{
    palette.value=s.palette;notesMask=s.notesMask||2741;
    toneParams.forEach(([k],i)=>sliders[i].value=s[k]);
  };
  assign(c);
  const read=()=>({...c,enabled:enabled.checked,localOnly:mode.value==='local',mode:mode.value==='local'?c.mode:mode.value,followSong:!key.value,key:key.value||autoToneKey().label,
    scale:key.value?scale.value:autoToneKey().scale,palette:palette.value,notesMask,...Object.fromEntries(toneParams.map(([k],i)=>[k,+sliders[i].value]))});
  const graph=tonePreview(t,read);
  const paint=()=>{
    if(!key.value)scale.value=autoToneKey().scale;
    const v=read(),local=v.localOnly,disabled=!v.enabled||local;
    for(const [i,[k,,,,,unit]] of toneParams.entries()){
      const el=sliders[i];el.disabled=disabled;rangeFill(el);
      $(el.id+'Read').textContent=el.value+unit+(k==='speed'?' · '+autoToneRetuneMs(+el.value).toFixed(1)+' ms':'');
    }
    const current=toneMatch(v,bank.filter(p=>p.id===selected))||toneMatch(v,bank);
    menu.value=current?.id||'';
    hint.textContent=Number.isFinite(v.blend44)?'已启用自然与强力混合。选择其他预设或手调响应、滑行与颤音等参数会退出混合。':current?.hint||'自定义参数，可保存到本机。';
    $('toneSummary').textContent=autoToneName({...t,autoTone:v});
    $('toneAdvancedLabel').textContent=tonePalettes[v.palette]+' · '+v.transition+' ms';
    const root=autoToneRoot(v.key);
    displayMask=toneIntervals(v).reduce((m,d)=>m|(1<<d),0);
    degrees.forEach((el,d)=>{
      const label=keyRootNames[(root+d)%12],on=!!(displayMask&(1<<d));
      el.textContent=label;el.setAttribute('aria-pressed',on);
      el.disabled=disabled||displayMask===(1<<d);
      el.title=el.disabled&&!disabled?'至少保留一个音符':(on?'排除 ':'允许 ')+label;
    });
    $('toneHint').textContent=local?'只处理在音高编辑里改过的音符。':(v.mode==='midi'?'按键指定目标音，松键回到音阶。':'')+'录后回听与导出生效。实时耳返可在录音台单独开启。';
    quick.forEach((el,i)=>el.setAttribute('aria-pressed',!disabled&&!!toneMatch(v,[tonePresets[i]])));
    mode.disabled=!enabled.checked;key.disabled=palette.disabled=disabled;
    scale.disabled=disabled||!key.value||!['song','pentatonic'].includes(v.palette);
    form.hidden=true;confirm='';graph();
  };
  function apply(p){
    if(!p)return;
    selected=p.id;enabled.checked=true;if(mode.value==='local')mode.value='scale';
    delete c.blend44;
    if(p.id.startsWith('user')){
      delete c.guard44;delete c.chord44;
      if(typeof tuneFlags44==='function')Object.assign(c,tuneFlags44(p.settings));
    }
    assign(p.settings);enabled.dispatchEvent(new Event('input',{bubbles:true}));
  }
  quick.forEach((el,i)=>el.onclick=()=>apply(tonePresets[i]));
  menu.onchange=()=>apply(bank.find(p=>p.id===menu.value));
  [enabled,mode,key,scale,palette,...sliders].forEach(el=>el.oninput=paint);
  for(const [i,[name]] of toneParams.entries())if(!['strength','formant'].includes(name))sliders[i].oninput=()=>{delete c.blend44;paint()};
  palette.oninput=()=>{if(palette.value==='custom')notesMask=displayMask;paint()};
  degrees.forEach((el,d)=>el.onclick=()=>{
    const next=displayMask^(1<<d);if(!next)return;
    notesMask=next;palette.value='custom';
    enabled.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const reset=()=>{confirm='';save.textContent='保存';remove.textContent='删除'};
  $('toneSave').onclick=()=>{
    form.hidden=!form.hidden;reset();if(form.hidden)return;
    const user=bank.find(p=>p.id===menu.value&&p.id.startsWith('user'));
    remove.hidden=!user;name.value=user?.name||'';name.focus();name.select();
  };
  name.oninput=e=>{e.stopPropagation();reset();remove.hidden=true};
  name.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save.click()}};
  function commit(drop){
    const label=name.value.trim(),list=toneSaved(),idx=list.findIndex(p=>p.name===label);
    if(!label){hint.textContent='请输入预设名称';name.focus();return}
    if(idx>=0&&confirm!==(drop?'drop':'save')){
      reset();confirm=drop?'drop':'save';(drop?remove:save).textContent=drop?'确认删除':'确认覆盖';return;
    }
    if(drop&&idx<0)return;
    if(idx>=0)list.splice(idx,1);
    if(!drop){
      if(list.length>=48){hint.textContent='已存满 48 组，请覆盖或删除一组。';return}
      list.unshift({name:label,settings:toneRecipe44(read())});
    }
    if(!storeStudioPreference('autoTone.recipes.v1',list.map(({name,settings})=>({name,settings})))){
      hint.textContent='本机存储不可用，未更改预设。';return;
    }
    selected=drop?'':'user0';refresh();paint();hint.textContent=(drop?'已删除 · ':'已保存到本机 · ')+label;
  }
  save.onclick=()=>commit(false);remove.onclick=()=>commit(true);
  paint();return read;
}
function keyControlsMarkup(prefix){
  return '<div class="keyCard"><div class="between"><strong>歌曲调式</strong><span id="'+prefix+'KeyStatus"></span></div><div class="row keyRow"><select id="'+prefix+'KeyRoot" aria-label="调式根音">'+keyRootNames.map(k=>'<option value="'+k+'">'+k+'</option>').join('')+'</select><select id="'+prefix+'KeyScale" aria-label="调式类型"><option value="major">大调</option><option value="minor">小调</option></select><button id="'+prefix+'KeyDetect" class="chip">自动识别</button></div></div>';
}
function bindKeyControls(prefix){
  const root=$(prefix+'KeyRoot'),scale=$(prefix+'KeyScale'),detect=$(prefix+'KeyDetect');
  if(!root||!scale)return;
  root.value=state.key||'C';scale.value=state.scale||autoToneKey().scale;
  root.onchange=()=>{setSongKey(root.value,scale.value,'manual',1);roomTransport?.();toast('调式已设为 '+root.value+' '+(scale.value==='minor'?'小调':'大调'))};
  scale.onchange=root.onchange;
  if(detect)detect.onclick=async()=>{
    detect.disabled=true;detect.textContent='识别中…';
    try{if(!referenceTrack())return toast('先录一段人声或拖入伴奏，再识别调式。');const result=await detectSongKey();if(result)toast('已识别 · '+result.key+' '+(result.scale==='minor'?'小调':'大调'))}
    catch{toast('调式识别失败，请手动选择')}
    finally{detect.disabled=false;bindKeyControls(prefix)}
  };
  paintSongKey();
}
