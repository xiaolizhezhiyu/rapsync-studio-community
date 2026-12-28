// Creative layers only read a selected take. All positions in the draft are
// seconds relative to the analysis window. The timeline gets real, movable clips.
const crModes={tail:'智能尾字',reply:'Ad-lib 回应',harmony:'旋律和声',double:'左右叠唱',pads:'切片打击垫',morph:'音色渐变'};
const crPalettes={tail:'#c4f454',reply:'#ffbf76',harmony:'#90bfff',double:'#8edfd2',pads:'#ff92af',morph:'#c4a6ff'};
const crPadKeys='ASDFGHJK';
let creativeSession=null;
function crScan(buf){
  const sr=buf.sampleRate,hop=Math.max(1,Math.round(sr*.008)),frames=Math.ceil(buf.length/hop);
  const x=buf.getChannelData(0),y=buf.numberOfChannels>1?buf.getChannelData(1):x;
  const env=new Float32Array(frames),flux=new Float32Array(frames);
  for(let i=0;i<frames;i++){
    const lo=i*hop,hi=Math.min(buf.length,lo+hop);
    let power=0,change=0;
    for(let j=lo;j<hi;j+=3){
      power+=x[j]*x[j]+y[j]*y[j];
      if(j)change+=(x[j]-x[j-1])**2+(y[j]-y[j-1])**2;
    }
    env[i]=Math.sqrt(power*1.5/(hi-lo));
    flux[i]=Math.sqrt(change*1.5/(hi-lo));
  }
  const sorted=env.slice().sort(),loud=Math.max(sorted[Math.floor(.92*frames)],sorted[frames-1]*.2);
  const gate=Math.max(.00035,loud*.075,Math.min(loud*.34,sorted[Math.floor(.12*frames)]*2.4));
  const sec=i=>i*hop/sr,spans=[],hits=[];
  let first=-1,last=-1,hot=0;
  for(let i=0;i<=frames;i++){
    if(i<frames&&env[i]>gate){
      if(first<0)first=i;
      last=i;hot++;
    }
    if(first>=0&&(i===frames||sec(i-last)>=.155)){
      if(sec(hot)>.049){
        const a=Math.max(0,first-1),b=Math.min(frames,last+2);
        let tail=Math.max(a,b-Math.round(.19*sr/hop)),min=Infinity;
        // Cut at a valley just before the last vowel instead of a hard duration.
        for(let k=Math.max(a,b-39);k<b-9;k++){
          const cost=(env[k]+(env[k+1]||0))*.5+Math.abs(sec(b-k)-.18)*loud*.75;
          if(cost<min){min=cost;tail=k}
        }
        spans.push({from:sec(a),start:sec(tail),end:Math.min(buf.duration,sec(b))});
        hits.push({i:a,score:loud*1.6});
        for(let k=first+7;k<b-4;k++){
          const score=env[k]-env[k-4]+.55*(flux[k]-flux[k-4]);
          if(score>loud*.24&&env[k]>gate*1.3&&env[k]>=env[k-1])hits.push({i:Math.max(a,k-2),score});
        }
      }
      first=-1;hot=0;
    }
  }
  for(let i=0;i<spans.length;i++){
    const row=spans[i],next=spans[i+1]?.from??buf.duration;
    row.until=next;row.reply=Math.min(next,row.end+.045);
    row.on=next-row.end>=.095;
  }
  const cuts=[];
  for(const {i} of hits.sort((a,b)=>b.score-a.score)){
    if(cuts.length>=8)break;
    if(cuts.every(k=>Math.abs(sec(k-i))>.115))cuts.push(i);
  }
  // With few distinct attacks, use consecutive non-empty slices of held notes.
  for(let i=0;i<env.length&&cuts.length<8;i+=Math.max(1,Math.round(.16*sr/hop))){
    if(env[i]>gate&&cuts.every(k=>Math.abs(sec(k-i))>.115))cuts.push(i);
  }
  cuts.sort((a,b)=>a-b);
  const pads=cuts.map((i,n)=>({start:sec(i),end:Math.min(buf.duration,sec(i)+.42,n+1<cuts.length?sec(cuts[n+1]):Infinity)}));
  return {env,spans,pads,gate};
}
function crDiatonic(midi,amount,root,scale,chord=''){
  const steps=autoToneIntervals[scale]||autoToneIntervals.major;
  const degree=k=>root+steps[(k%7+7)%7]+12*Math.floor(k/7);
  let n=Math.floor((midi-root)/12)*7;
  while(degree(n+1)<=midi)n++;
  if(midi-degree(n)>degree(n+1)-midi)n++;
  let target=degree(n+amount);
  // Resolve a sustained harmony towards a nearby chord tone when available.
  const m=/^([A-G][b#♯♭]?)(maj|min|m|dim|aug|sus2|sus4)?/.exec(chord);
  if(m){
    const base=autoToneRoot(m[1]),quality=m[2],pc=v=>((v-base)%12+12)%12;
    const tones=[0,quality==='sus2'?2:quality==='sus4'?5:['min','m','dim'].includes(quality)?3:4,quality==='dim'?6:quality==='aug'?8:7];
    if(!tones.includes(pc(target))){
      const alt=[target-1,target+1].find(v=>tones.includes(pc(v))&&Math.sign(v-midi)===Math.sign(amount)&&Math.abs(v-midi)>=2);
      if(alt!=null)target=alt;
    }
  }
  return target;
}
function crPitchCurve(analysis,s,opts,amount){
  const {pitch,hop}=analysis,sr=s.raw.sampleRate,target=pitch.slice();
  const chords=s.chords,keyFrames=state.tempoMap||[];
  let hold=NaN,last=NaN,smooth=0;
  for(let i=0;i<pitch.length;i++){
    if(!pitch[i]){hold=last=NaN;continue}
    const t=s.start+i*hop/sr,note=npMidi(pitch[i]);
    let shift=0;
    if(amount===0){
      shift=opts.detune*(s.side<0?-1:1)*.01*(.84+.27*Math.sin(t*2.71+s.side)+.16*Math.sin(t*4.51));
    }else{
      const key=opts.follow&&state.keySource==='library'?keyFrames.findLast(a=>a.start<=t):null;
      const root=key?autoToneRoot(key.key):opts.root,scale=key?.scale||opts.scale;
      const chord=opts.chords?chords.findLast(a=>a.start<=t)?.name:'';
      const voiced=crDiatonic(note,amount,root,scale,chord);
      // Hysteresis avoids retriggering the neighbouring degree on vibrato.
      if(!Number.isFinite(hold)||Math.abs(note-last)>.64||Math.abs(voiced-hold)>2){hold=voiced;last=note}
      shift=clamp(hold-note+.3*(note-last),-10,10);
    }
    const continuous=i&&pitch[i-1]&&Math.abs(Math.log2(pitch[i]/pitch[i-1]))<.17;
    smooth=continuous?smooth+(shift-smooth)*(1-Math.exp(-hop/(sr*.017))):shift;
    target[i]=pitch[i]*2**(smooth/12);
  }
  return target;
}
function crSlice(raw,lo,hi,shift=0){
  const sr=raw.sampleRate,start=clamp(Math.round(lo*sr),0,raw.length-1),stop=clamp(Math.round(hi*sr),start+1,raw.length);
  const rate=2**(shift/12),length=Math.max(1,Math.floor((stop-start)/rate));
  const out=ac.createBuffer(raw.numberOfChannels,length,sr),fade=Math.min(length*.35,sr*.006);
  for(let c=0;c<out.numberOfChannels;c++){
    const x=raw.getChannelData(c),y=out.getChannelData(c);
    for(let i=0;i<length;i++){
      const at=start+i*rate,k=Math.floor(at),f=at-k;
      y[i]=(x[k]+((x[Math.min(k+1,stop-1)]??0)-x[k])*f)*Math.min(1,i/fade,(length-1-i)/fade);
    }
  }
  return out;
}
function crPack(s,name,role,events,pan=0){
  const sr=s.raw.sampleRate,parts=events.filter(e=>e.buffer?.length>=2&&e.at>=0&&e.at<s.raw.duration-.001).sort((a,b)=>a.at-b.at);
  if(!parts.length)throw Error('选段内没有可用的声音，请调整选段或切片位置。');
  const first=Math.round(parts[0].at*sr),regions=[];
  let frames=0;
  for(const e of parts){
    const at=Math.round(e.at*sr),count=Math.min(e.buffer.length,s.raw.length-at);
    if(count<2)continue;
    regions.push({id:regions.length+1,at:at-first,from:frames,frames:count,label:e.label||name,
      gainDb:clamp(e.db||0,-48,12),fadeOut:Math.min(Math.round(sr*.008),Math.floor(count*.35)),fadeIn:Math.min(Math.round(sr*.003),Math.floor(count*.2))});
    frames+=count;
  }
  if(!frames)throw Error('选段太短，请延长范围。');
  const out=ac.createBuffer(s.raw.numberOfChannels,frames,sr);
  regions.forEach((r,i)=>{
    for(let c=0;c<out.numberOfChannels;c++)out.copyToChannel(parts[i].buffer.getChannelData(c).subarray(0,r.frames),c,r.from);
  });
  return {name,role,buffer:out,regions,offset:s.start+first/sr,pan,volume:s.volume,color:crPalettes[s.mode]};
}
function crEcho(s,reply){
  const o=s.options,events=[],raw=s.raw;
  for(const [i,r] of s.scan.spans.entries()){
    if(!r.on||r.end-r.start<.025)continue;
    const beat=beatIndex(s.start+r.end),limit=r.until-.018;
    for(let n=0;n<(reply?1:o.repeats);n++){
      const at=reply?r.reply:beatTime(beat+(n+1)/o.division)-s.start;
      const gap=limit-at;
      if(gap<.037)break;
      const pitch=reply?o.replyShift:clamp(o.shift*(n+1),-12,12);
      // The learned note length gates, rather than stretches, the syllable.
      // Never let a long held key mask the next line or the next grid step.
      const gate=reply||!r.gateMs?Infinity:r.gateMs/1000;
      const length=Math.min((r.end-r.start)/2**(pitch/12),gap,gate,reply?gap:60/bpmAt(s.start+at)/o.division*.97);
      if(length<.025)continue;
      const from=Math.max(r.start,r.end-length*2**(pitch/12));
      const buffer=crSlice(raw,from,r.end,pitch);
      events.push({at,buffer,db:reply?0:-n*o.decay,label:(reply?'回应 ':'尾字 ')+(i+1)+' · '+(n+1)});
    }
  }
  if(!events.length)throw Error(reply?'没有合适的回应空隙，请调整落点。':'尾字后没有足够空隙。可改用 1/16 或延长选段。');
  return [crPack(s,reply?'留白回应':'尾字回弹','Ad-lib',events,reply?20:0)];
}
function crPads(s){
  const hits=[],startBeat=beatIndex(s.start);
  for(const [step,item] of s.steps.entries()){
    if(!item)continue;
    const pad=s.scan.pads[item.pad];
    if(!pad)continue;
    const at=beatTime(startBeat+step/s.options.division)-s.start;
    if(at>=s.raw.duration-.03)continue;
    const buffer=crSlice(s.raw,pad.start,pad.end,s.options.transpose);
    hits.push({at:Math.max(0,at),buffer,db:20*Math.log10(Math.max(.04,item.velocity)),label:'切片 '+(item.pad+1)});
  }
  if(!hits.length)throw Error('点选切片，再在下方的步进格加入落点。');
  return [crPack(s,'人声切片','Ad-lib',hits)];
}
async function crRender(s,signal,update=()=>{}){
  const o=s.options;
  const check=()=>{if(signal.aborted)throw vcCancelled()};
  if(s.mode==='tail'||s.mode==='reply')return crEcho(s,s.mode==='reply');
  if(s.mode==='pads')return crPads(s);
  if(s.mode==='morph'){
    const preset=VC_RAP.some(p=>p.id===o.color)?vcRapPreset(o.color):vcPreset(o.color);
    const wet=await vcRender(s.raw,vcOnGrid({offset:s.start},{...preset,mix:100}),update,signal);
    check();
    const out=ac.createBuffer(s.raw.numberOfChannels,s.raw.length,s.raw.sampleRate);
    const grid=vcRapGrid(vcOnGrid({offset:s.start},vcRapPreset('alien')).clock,s.raw.sampleRate);
    for(let c=0;c<out.numberOfChannels;c++){
      const x=wet.getChannelData(c),y=out.getChannelData(c),dry=s.raw.getChannelData(c);
      for(let i=0;i<y.length;i++){
        const u=i/(y.length-1||1),q=clamp((u-o.inAt/100)/Math.max(.01,(o.outAt-o.inAt)/100),0,1);
        const mix=o.reverse?1-q:q,w=mix*mix*(3-2*mix);
        const mod=1-o.lfo*.005*(1-Math.cos(2*Math.PI*grid.at(i)*o.rate));
        y[i]=(dry[i]*(1-w)+x[i]*w)*mod;
      }
    }
    return [crPack(s,'音色渐变 · '+vcName(preset),'和声',[{at:0,buffer:out}])];
  }
  const analysis=await toneAnalysis(s.raw);check();
  if(s.mode==='harmony'&&!analysis.pitch.some(v=>v>0))throw Error('没有检测到稳定音高，请换一段有旋律的人声。');
  const layers=[],harmony=s.mode==='harmony',choices=harmony?(o.interval===9?[2,4]:[o.interval]):[-1,1];
  for(const [index,amount] of choices.entries()){
    const side=amount<0?-1:1;
    const curve=crPitchCurve(analysis,{...s,side},o,harmony?amount:0);
    const audio=await toneSynthesize(s.raw,analysis,curve,{formant:96});check();
    if(harmony){
      const name=(side<0?'下':'上')+(Math.abs(amount)===2?'三度':'五度');
      layers.push(crPack(s,name+'和声',side<0?'和声低':'和声高',[{at:0,buffer:audio}],choices.length===2?(index?-34:34):0));
    }else{
      // Each side uses a different slowly varying delay. Linear interpolation
      // keeps the output continuous and the original recording stays immutable.
      const shifted=ac.createBuffer(audio.numberOfChannels,audio.length,audio.sampleRate);
      for(let c=0;c<audio.numberOfChannels;c++){
        const x=audio.getChannelData(c),y=shifted.getChannelData(c),sr=audio.sampleRate;
        for(let i=0;i<x.length;i++){
          const t=i/sr,offset=o.delay*.001*sr*(1+side*.23+.16*Math.sin(t*4.1+side*1.5)+.06*Math.sin(t*7.2+side));
          const k=i-offset,j=Math.floor(k);
          if(j>=0&&j+1<x.length)y[i]=(x[j]+(x[j+1]-x[j])*(k-j))*(.97+.03*Math.sin(2.1*t+side));
        }
      }
      layers.push(crPack(s,'自然叠唱 · '+(side<0?'左':'右'),side<0?'叠唱左':'叠唱右',[{at:0,buffer:shifted}],side*o.width));
    }
    update((index+1)/choices.length);
  }
  return layers;
}
function crLive(s){return !!s&&s===creativeSession&&$('panel').open&&!!$('creativeStudio')&&state.tracks.includes(s.t)}
function crStatus(s,text,kind=''){
  if(!crLive(s))return;
  $('crStatus').textContent=text;$('crStatus').dataset.kind=kind;
}
function crStop(s){
  if(!s)return;
  s.playId++;s.playing=false;
  vfReleaseNodes(s.nodes,ac.currentTime);s.nodes=[];
  cancelAnimationFrame(s.raf);s.raf=0;
  if(crLive(s)){
    $('crListen').innerHTML=icon('play')+'试听选段';$('crCursor').hidden=true;
    for(const el of all('[data-cr-step].current'))el.classList.remove('current');
  }
}
function creativeDetach(){
  const s=creativeSession;if(!s)return;
  crStop(s);s.signal?.abort();s.events.abort();s.ticket++;
  for(const node of s.padNodes)vfReleaseNodes([node],ac.currentTime);
  s.padNodes.clear();creativeSession=null;
}
function crInvalidate(s){
  crStop(s);s.ticket++;s.signal?.abort();s.result=null;
  s.busy=false;crEnabled(s);
}
function crEnabled(s){
  const valid=!!s.scan?.spans.length;
  $('crApply').disabled=$('crListen').disabled=s.busy||!valid;
  $('crApply').textContent=s.busy?'处理中…':s.mode==='double'||s.mode==='harmony'&&s.options.interval===9?'新增两轨':'新增一轨';
  $('crUndo').disabled=!s.past.length;$('crRedo').disabled=!s.future.length;
  $('crAbort').hidden=!s.busy;
}
function crSnapshot(s){
  return JSON.stringify({mode:s.mode,options:s.options,steps:s.steps,pad:s.pad,selected:s.selected,
    spans:s.scan.spans,pads:s.scan.pads,volume:s.volume,write:s.write});
}
function crEdit(s,fn,repaint=true){
  if(!crLive(s))return;
  const before=crSnapshot(s);
  fn();
  if(before===crSnapshot(s))return;
  s.past.push(before);if(s.past.length>60)s.past.shift();
  s.future=[];crInvalidate(s);
  if(repaint)crPaint(s);else crGraph(s);
}
function crUndo(s,redo=false){
  const src=redo?s.future:s.past,dst=redo?s.past:s.future;
  if(!src.length)return;
  dst.push(crSnapshot(s));const {spans,pads,...rest}=JSON.parse(src.pop());
  Object.assign(s,rest);Object.assign(s.scan,{spans,pads});crInvalidate(s);crPaint(s);
}
function crLoad(s,t,start,end){
  const raw=arrangedBuffer(t),a=Math.max(0,t.offset),b=Math.min(state.duration,t.offset+raw.duration);
  if(b<=a+.04)throw Error('当前人声在工程范围外，请换一轨。');
  const selected=vfSelection(),range=selected&&selected.start<b&&selected.end>a?selected:null;
  const explicit=Number.isFinite(start);
  if(!Number.isFinite(start))start=range?.start??(state.time>=a&&state.time<b-.4?state.time:a);
  start=clamp(start,0,Math.max(0,state.duration-.05));
  if(!Number.isFinite(end))end=(!explicit&&range?.end)||Math.min(b+1.8,start+16);
  end=Math.min(end,state.duration,start+32);
  if(end<=start+.04||end<=a||start>=b)throw Error('起止时间必须覆盖这条人声，单次最长 32 秒。');
  const piece=vfCopyInterval(raw,start-t.offset,end-start),scan=crScan(piece);
  crInvalidate(s);
  const song=activeVocalSong(),score=song?.score;
  const chords=score?.chords?.map((name,i)=>({name,start:score.starts?.[i]??(song.offset||0)+i*(score.step||4)*60/song.bpm}))||[];
  Object.assign(s,{t,raw:piece,source:raw,offset:t.offset,scan,start,end,chords,selected:0,pad:0,write:0,steps:Array(16).fill(null),past:[],future:[]});
  const key=autoToneKey(start);
  Object.assign(s.options,{root:key.root,scale:key.scale,follow:true,chords:!!chords.length});
  $('crTrack').value=String(t.id);$('crStart').value=start.toFixed(3);$('crEnd').value=end.toFixed(3);
  $('crRange').textContent=timeText(start)+' – '+timeText(end)+' · '+bpmAt(start)+' BPM';
  s.capture=false;s.learn=null;crPaint(s);
}
function crSource(s){
  return s.mode==='pads'?s.scan.pads[s.pad]:s.scan.spans[s.selected];
}
function crGraph(s){
  const env=s.scan.env,len=s.raw.duration,h=104,w=920,px=x=>x/len*w;
  const selected=crSource(s),isCue=['tail','reply','pads'].includes(s.mode);
  let peak=.00001;
  for(const v of env)peak=Math.max(peak,v);
  let wave='',marks='';
  for(let i=0;i<460;i++){
    const start=Math.floor(env.length*i/460),end=Math.min(env.length,Math.ceil(env.length*(i+1)/460));
    let p=0;for(let k=start;k<end;k++)p=Math.max(p,env[k]);
    const dy=Math.max(.6,Math.pow(p/peak,.7)*40);
    wave+='M'+(i*2+1)+' '+(h/2-dy).toFixed(1)+'v'+(2*dy).toFixed(1);
  }
  for(let b=Math.ceil(beatIndex(s.start));b<beatIndex(s.end);b++){
    marks+='<path d="M'+px(beatTime(b)-s.start)+' 0v104" opacity="'+(b%4?.09:.22)+'" stroke="currentColor"/>';
  }
  if(isCue){
    const source=s.mode==='pads'?s.scan.pads:s.scan.spans;
    for(const r of source){
      marks+='<rect x="'+px(r.start)+'" width="'+Math.max(1,px(r.end-r.start))+'" y="3" height="98" rx="2" opacity="'+(r===selected?.34:r.on===false?.04:.13)+'"/>';
      if(r===selected&&s.mode==='reply')marks+='<rect x="'+px(r.reply)+'" width="'+Math.max(1,px(r.until-r.reply))+'" y="6" height="92" opacity=".2" fill="#ffcd81"/>';
    }
  }
  if(s.mode==='morph'){
    const o=s.options,lo=o.reverse?10:93,hi=o.reverse?93:10;
    marks+='<path d="M0 '+lo+' L'+w*o.inAt/100+' '+lo+' L'+w*o.outAt/100+' '+hi+' L920 '+hi+'" stroke="currentColor" stroke-width="3" fill="none"/>';
  }
  $('crWave').innerHTML='<svg viewBox="0 0 920 104" preserveAspectRatio="none" aria-hidden="true" fill="currentColor">'+
    '<path d="'+wave+'" stroke="#99a5b2" stroke-width="1.3" opacity=".77"/>'+marks+'</svg>';
  $('crWave').classList.toggle('clickable',isCue);
  $('crWave').title=isCue?'点选波形，切换到最近的切片':'选段人声波形';
}
function crField(label,key,value,lo,hi,step=1,unit=''){
  return '<label class="crField"><span>'+label+'</span><input data-cr-value="'+key+'" type="range" min="'+lo+'" max="'+hi+'" step="'+step+'" value="'+value+'"><output>'+value+unit+'</output></label>';
}
function crChoose(label,key,value,items){
  return '<label class="crField"><span>'+label+'</span><select data-cr-choice="'+key+'">'+items.map(([k,name])=>'<option value="'+esc(k)+'" '+(value===k?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>';
}
function crTimeField(s,r,key,label){
  return '<label>'+label+'<input type="number" min="'+s.start.toFixed(3)+'" max="'+s.end.toFixed(3)+'" step="0.005" data-cr-at="'+key+'" value="'+(s.start+r[key]).toFixed(3)+'"></label>';
}
function crPaintPads(s){
  const {pads}=s.scan;
  return '<div class="crPadRow">'+Array.from({length:8},(_,i)=>'<button data-cr-pad="'+i+'" aria-pressed="'+(s.pad===i)+'" '+(pads[i]?'':'disabled')+'><b>'+crPadKeys[i]+'</b><span>'+(pads[i]?'切片 '+(i+1):'空')+'</span></button>').join('')+'</div>'+
    '<div class="crPatternHead"><b>步进编排</b><button class="chip" id="crCapture" aria-pressed="'+s.capture+'">'+(s.capture?'写入中 · 下一格 '+(s.write+1):'按键写入')+'</button><button class="chip" id="crClearSteps">清空</button></div>'+
    '<div class="crSteps">'+s.steps.map((v,i)=>{
      const at=beatTime(beatIndex(s.start)+i/s.options.division);
      return '<button data-cr-step="'+i+'" aria-pressed="'+!!v+'" aria-label="第 '+(i+1)+' 格'+(v?' · 切片 '+(v.pad+1):'')+'" '+(at>=s.end-.03?'disabled':'')+'>'+(v?crPadKeys[v.pad]:'·')+'</button>';
    }).join('')+'</div><p>按 A S D F G H J K 或 MIDI 36–43、48–55、60–67 触发。点步进格放置或取消当前切片，按键写入会依次记录力度。</p>';
}
function crPaint(s){
  if(!crLive(s))return;
  const o=s.options,m=s.mode,r=crSource(s),rows=s.scan.spans;
  if(m!=='tail'||s.learn?.row!==r)s.learn=null;
  const div=crChoose('节拍间隔','division',o.division,[[1,'1/4'],[2,'1/8'],[3,'1/8T'],[4,'1/16']]);
  const controls=[],panel=$('crBody');
  $('creativeStudio').style.setProperty('--cr',crPalettes[m]);
  for(const b of all('[data-cr-mode]'))b.setAttribute('aria-pressed',String(b.dataset.crMode===m));
  const timeEdit=r?'<div class="crTimeEdit">'+crTimeField(s,r,'start','切入 / 秒')+crTimeField(s,r,'end','切出 / 秒')+(m==='reply'?crTimeField(s,r,'reply','回应 / 秒'):'')+'</div>':'';
  let main='',hint='';
  if(m==='tail'||m==='reply'){
    main='<div class="crPhrases">'+rows.map((v,i)=>'<button data-cr-phrase="'+i+'" aria-pressed="'+(s.selected===i)+'"><b>'+(v.on?'● ':'○ ')+timeText(s.start+v.end)+'</b><small>空隙 '+Math.round((v.until-v.end)*1000)+' ms</small></button>').join('')+'</div>'+
      timeEdit+(r?'<div class="crRow"><label><input id="crCueOn" type="checkbox" '+(r.on?'checked':'')+'> 使用此句</label><button id="crOnly" class="chip">只用此句</button>'+
      (m==='reply'?'<button id="crArm" class="chip" '+(r.until-r.reply<.2?'disabled':'')+'>定位补录</button>':'')+'</div>':'');
    if(m==='tail'){
      if(r)main+='<div class="crRow crGate"><label>最长时值 <input id="crGateMs" type="number" min="0" max="4000" step="1" aria-label="当前尾字最长时值毫秒" value="'+(r.gateMs||0)+'"> ms</label>'+
        '<button id="crLearn" class="chip" aria-pressed="'+!!s.learn+'">'+(s.learn?'取消学习':'MIDI 学习时值')+'</button></div>';
      controls.push(div,crField('重复次数','repeats',o.repeats,1,6,1,' 次'),crField('逐次变调','shift',o.shift,-5,5,1,' 半音'),crField('逐次衰减','decay',o.decay,0,12,1,' dB'));
      hint='按节拍重复选中尾字，遇到下一句自动收尾。最长时值填 0 自动，或点 MIDI 学习时值并按住一个键再松开。';
    }else{
      controls.push(crField('回应变调','replyShift',o.replyShift,-12,12,1,' 半音'));
      hint='将当前尾字移到空隙里作回应。空隙超过 0.2 秒可点「定位补录」切换到 Ad-lib 录音，需手动开始录制。';
    }
  }else if(m==='pads'){
    main=crPaintPads(s)+timeEdit;controls.push(div,crField('切片移调','transpose',o.transpose,-12,12,1,' 半音'));
    hint='用人声录音编排 16 步节奏，应用后每次触发都是独立的可拖动片段。';
  }else if(m==='harmony'){
    const labels=[[2,'上三度'],[4,'上五度'],[-2,'下三度'],[-4,'下五度'],[9,'上三度 + 上五度']];
    main='<div class="crDegree">'+labels.map(([n,v])=>'<button class="chip" data-cr-interval="'+n+'" aria-pressed="'+(o.interval===n)+'">'+v+'</button>').join('')+'</div>'+
      '<p>'+(!state.key&&o.follow?'未检测到歌曲调式，请先确认下方调式。':'沿用人声节奏与换气，按每个音符计算音阶内的三度或五度。')+'</p>'+
      '<div class="crChords">'+(s.chords.length?s.chords.filter((v,k)=>v.start<s.end&&(s.chords[k+1]?.start??Infinity)>s.start).slice(0,20).map(v=>'<span>'+esc(v.name)+'</span>').join(''):'暂无和弦提示，按所选调式编排')+'</div>';
    controls.push(crChoose('主音','root',o.root,keyRootNames.map((v,i)=>[i,v])),crChoose('调式','scale',o.scale,[['major','大调'],['minor','自然小调']]),
      '<label class="crCheck"><input type="checkbox" id="crChords" '+(o.chords?'checked':'')+(s.chords.length?'':'disabled')+'> 优先靠近和弦音</label>');
    hint='和弦可让相邻音高向和弦内音靠拢。主音和调式只影响新和声，原唱与工程调式不变。';
  }else if(m==='double'){
    controls.push(crField('错开时间','delay',o.delay,5,48,1,' ms'),crField('音准浮动','detune',o.detune,0,25,1,' 音分'),crField('声像宽度','width',o.width,0,100,1,'%'));
    main='<div class="crStereo"><span style="left:'+(50-o.width*.42)+'%">L</span><i>主唱</i><span style="left:'+(50+o.width*.42)+'%">R</span></div><p>左侧稍早、右侧稍晚，两侧分别加入轻微的音高与时间漂移。</p>';
    hint='新增两个独立叠唱声部。时间差建议从 12–25 ms 开始，合并到单声道时留意人声厚度。';
  }else{
    controls.push(crChoose('目标音色','color',o.color,[...VC_RAP,...VC_PRESETS].map(p=>[p.id,p.name])),
      crField('起始位置','inAt',o.inAt,0,95,1,'%'),crField('结束位置','outAt',o.outAt,5,100,1,'%'),
      crField('节拍起伏','lfo',o.lfo,0,100,1,'%'),crChoose('调制速度','rate',o.rate,[[.5,'每两拍一次'],[1,'每拍一次'],[2,'每拍两次'],[4,'每拍四次']]));
    const name=vcName(VC_RAP.some(p=>p.id===o.color)?vcRapPreset(o.color):vcPreset(o.color));
    main='<div class="crMorph"><b>'+(o.reverse?name:'原声')+'</b><i></i><b>'+(o.reverse?'原声':name)+'</b></div><button class="chip" id="crReverse">交换起点与终点</button>';
    hint='新轨在选段内从一种音色渐变到另一种，节拍起伏用 LFO 调制音量。可在时间线上单独静音原轨。';
  }
  controls.push(crField('副轨音量','volume',Math.round(s.volume*100),5,100,1,'%'));
  panel.innerHTML='<div class="crDesign">'+main+'</div><div class="crParams">'+controls.join('')+'</div>';
  for(const slider of all('[data-cr-value]',panel))rangeFill(slider);
  $('crHint').textContent=hint;
  crGraph(s);crEnabled(s);
  crStatus(s,rows.length?'已识别 '+rows.length+' 句 · 选段 '+s.raw.duration.toFixed(2)+' 秒 · 只写入新轨':'未找到清晰人声，请调整时间范围。',rows.length?'':'error');
}
async function crBuild(s){
  if(!crLive(s)||s.busy)return null;
  if(s.result)return s.result;
  const token=++s.ticket,abort=s.signal=new AbortController();
  s.busy=true;crEnabled(s);crStatus(s,'正在准备选段…');
  try{
    if(s.source!==arrangedBuffer(s.t)||s.offset!==s.t.offset)throw Error('音轨已更改，请重新选择选段。');
    const layers=await crRender(s,abort.signal,v=>{
      if(crLive(s)&&token===s.ticket)crStatus(s,'正在准备副轨 · '+Math.round(100*v)+'%');
    });
    if(!crLive(s)||abort.signal.aborted||token!==s.ticket)return null;
    s.result=layers;
    crStatus(s,'已准备 '+layers.length+' 轨 · '+layers.reduce((n,t)=>n+t.regions.length,0)+' 个片段');
    return layers;
  }catch(err){
    if(crLive(s)&&token===s.ticket)crStatus(s,err.name==='AbortError'?'已停止处理。':err.message,'error');
    return null;
  }finally{
    if(crLive(s)&&token===s.ticket){s.busy=false;crEnabled(s)}
  }
}
function crAudioNode(buf,level,pan,at,loop,offset=0){
  const src=ac.createBufferSource(),gain=ac.createGain();
  src.buffer=buf;src.loop=loop;src.connect(gain);
  let panner;
  if(pan){panner=ac.createStereoPanner();panner.pan.value=clamp(pan/100,-1,1);gain.connect(panner);panner.connect(bus)}
  else gain.connect(bus);
  gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(level,at+.006);
  src.onended=()=>{src.disconnect();gain.disconnect();panner?.disconnect()};
  src.start(at,offset);return {src,gain};
}
async function crListen(s){
  if(s.playing){crStop(s);return}
  const id=++s.playId;
  try{
    const layers=await crBuild(s);if(!layers||!crLive(s)||id!==s.playId)return;
    await ensureMonitorOutput();
    if(!crLive(s)||s.playId!==id)return;
    const entries=layers.map(t=>[vfCopyInterval(arrangedBuffer(t),s.start-t.offset,s.raw.duration),t.volume,t.pan]);
    if($('crWithDry').checked)entries.push([s.raw,clamp(s.t.volume,.1,1),s.t.pan]);
    if($('crWithBed').checked){
      for(const t of vfBedTracks().filter(t=>trackIntersects(t,s.start,s.end)))entries.push([vfCopyInterval(arrangedBuffer(t),s.start-t.offset,s.raw.duration),t.volume*.56,t.pan]);
    }
    // Conservative peak budget for the actual layers, independent of the
    // user's master monitor and the eventual project faders.
    let peak=0;
    for(const [b,g,pan] of entries){
      let p=0;
      for(let c=0;c<b.numberOfChannels;c++){
        const x=b.getChannelData(c);
        for(let j=0;j<x.length;j++)p=Math.max(p,Math.abs(x[j]));
      }
      peak+=p*g*(pan?Math.SQRT2:1);
    }
    const scale=Math.min(.84,.93/(peak+.00001)),at=ac.currentTime+.045;
    for(const [b,g,pan] of entries)s.nodes.push(crAudioNode(b,g*scale,pan,at,true));
    s.playing=true;
    $('crListen').innerHTML=icon('stop')+'停止试听';$('crCursor').hidden=false;
    const frame=()=>{
      if(!crLive(s)||!s.playing||id!==s.playId)return;
      const pos=Math.max(0,ac.currentTime-at)%s.raw.duration;
      $('crCursor').style.left=(pos/s.raw.duration*100)+'%';
      if(s.mode==='pads'){
        const step=Math.floor((beatIndex(s.start+pos)-beatIndex(s.start))*s.options.division);
        for(const el of all('[data-cr-step]'))el.classList.toggle('current',+el.dataset.crStep===step);
      }
      s.raf=requestAnimationFrame(frame);
    };
    frame();
    crStatus(s,state.muted||!state.level?'总监听已静音。':'正在循环试听选段 · 使用副轨原始音量比例，不含混音效果。');
  }catch(e){if(crLive(s)&&s.playId===id){crStop(s);crStatus(s,e.message,'error')}}
}
async function crApply(s){
  if(!crLive(s)||s.busy||state.busy||state.recording)return;
  crStop(s);
  const layers=await crBuild(s);if(!layers||!crLive(s)||state.recording||state.busy)return;
  if(arrangedBuffer(s.t)!==s.source||s.offset!==s.t.offset){crStatus(s,'音轨已改变，请重新选择选段。','error');return}
  const made=layers.map(l=>Object.assign(track(l.name,l.role,l.buffer,l.volume,false,l.offset),{
    regions:l.regions.map(c=>({...c})),color:l.color,pan:l.pan,solo:!!s.t.solo,singer:s.t.singer||'',profile:'dry'
  }));
  const label='创意编排 · '+crModes[s.mode];
  historyAction(label,()=>{
    let after=s.t;
    for(const t of made){insertLane(t,after);after=t}
    room.liveDirty=room.trackDirty=true;
  });
  creativeDetach();closePanel();refreshVoice();paintTrackSummary();
  if(room.active){refreshRoom();revealLane(made[0])}
  toast(label+' · 已新增 '+made.length+' 轨，可撤回');
}
async function crHit(s,index,velocity=1){
  if(!crLive(s)||s.mode!=='pads'||!s.scan.pads[index])return;
  const p=s.scan.pads[index],audio=crSlice(s.raw,p.start,p.end,s.options.transpose);
  if(s.capture){
    crEdit(s,()=>{
      s.pad=index;s.steps[s.write]={pad:index,velocity};
      const usable=s.steps.filter((_,k)=>beatTime(beatIndex(s.start)+k/s.options.division)<s.end-.03).length;
      s.write=(s.write+1)%Math.max(1,usable);
    });
  }else{
    s.pad=index;
    for(const el of all('[data-cr-pad]'))el.setAttribute('aria-pressed',String(+el.dataset.crPad===index));
    const times=all('[data-cr-at]');
    for(const el of times)el.value=(s.start+p[el.dataset.crAt]).toFixed(3);
    crGraph(s);
  }
  const el=$('crBody').querySelector('[data-cr-pad="'+index+'"]');
  el?.classList.add('hit');setTimeout(()=>el?.classList.remove('hit'),125);
  try{
    await ensureMonitorOutput();
    if(!crLive(s)||s.mode!=='pads')return;
    if(s.padNodes.size>=6){const first=s.padNodes.values().next().value;vfReleaseNodes([first],ac.currentTime,.004);s.padNodes.delete(first)}
    const node=crAudioNode(audio,.52*velocity,0,ac.currentTime+.005,false);
    s.padNodes.add(node);node.src.addEventListener('ended',()=>s.padNodes.delete(node),{once:true});
  }catch(e){crStatus(s,e.message,'error')}
}
function creativeMidi(note,velocity,now=performance.now()){
  const s=creativeSession;
  if(!crLive(s)||!Number.isInteger(note)||note<0||note>127)return false;
  if(s.mode==='tail'&&s.learn){
    const learn=s.learn;
    if(velocity>0&&learn.note==null){
      learn.note=note;learn.start=now;crStatus(s,'正在测量按键时值，松开后应用到当前尾字。');
    }else if(!velocity&&learn.note===note){
      const ms=clamp(Math.round(now-learn.start),30,4000);
      s.learn=null;
      crEdit(s,()=>{learn.row.gateMs=ms});crPaint(s);
      crStatus(s,'已学习 '+ms+' ms · 回弹长度不超过原切片、拍格和剩余空隙。');
    }
    return true;
  }
  if(s.mode!=='pads'||note<36||note>67||(note-36)%12>=8)return false;
  if(velocity>0)crHit(s,(note-36)%12,clamp(velocity>1?velocity/127:velocity,.02,1));
  return true;
}
function crArm(s){
  const row=s.scan.spans[s.selected];if(!row||row.until-row.reply<.2)return;
  const range=rangeWithinSong(s.start+row.reply,s.start+row.until);if(!range)return;
  creativeDetach();closePanel();
  if(!room.active)recordPanel(range[0]);
  room.captureTrack=null;
  $('takeRole').value='Ad-lib';$('takeRole').dispatchEvent(new Event('change',{bubbles:true}));
  useRange(range);toast('已定位 Ad-lib 空隙 · 点录音开始补录');
}
function crChooseRange(s,t,start,end){
  try{crLoad(s,t,start,end)}
  catch(e){
    if(!s.raw){
      try{crLoad(s,t,Math.max(0,t.offset),Math.min(state.duration,t.offset+trackDuration(t)+1.8))}
      catch{creativeDetach();closePanel();toast(e.message);return}
    }
    if(s.raw){
      $('crStart').value=s.start.toFixed(3);$('crEnd').value=s.end.toFixed(3);$('crTrack').value=String(s.t.id);
    }
    crStatus(s,e.message,'error');
  }
}
function crBind(s,takes){
  const root=$('creativeStudio'),body=$('crBody');
  $('crTrack').onchange=e=>crChooseRange(s,takes.find(t=>t.id===+e.target.value));
  $('crRangeUse').onclick=()=>crChooseRange(s,s.t,$('crStart').valueAsNumber,$('crEnd').valueAsNumber);
  $('crRangeHere').onclick=()=>crChooseRange(s,s.t,clamp(state.time,s.t.offset,Math.max(s.t.offset,s.t.offset+trackDuration(s.t)-.2)));
  $('crListen').onclick=()=>crListen(s);$('crApply').onclick=()=>crApply(s);
  $('crAbort').onclick=()=>{crInvalidate(s);crStatus(s,'已停止处理，音轨保持原样。')};
  $('crUndo').onclick=()=>crUndo(s);$('crRedo').onclick=()=>crUndo(s,true);
  $('crBack').onclick=()=>{creativeDetach();openVoiceColor(s.t,s.origin)};
  $('crLab45').onclick=()=>{if(!s.busy)openLab45(s.t)};
  for(const id of ['crWithDry','crWithBed'])$(id).onchange=()=>{if(s.playing){crStop(s);crListen(s)}};
  for(const b of all('[data-cr-mode]',root))b.onclick=()=>crEdit(s,()=>{
    if(s.mode===b.dataset.crMode)return;
    s.mode=b.dataset.crMode;s.capture=false;
    if(s.mode==='pads')s.options.division=4;
    if(s.mode==='morph')$('crWithDry').checked=false;
    else $('crWithDry').checked=true;
  });
  $('crWave').onclick=e=>{
    if(!s.scan||!['tail','reply','pads'].includes(s.mode))return;
    const box=$('crWave').getBoundingClientRect(),t=clamp((e.clientX-box.left)/box.width,0,1)*s.raw.duration;
    const list=s.mode==='pads'?s.scan.pads:s.scan.spans;
    if(!list.length)return;
    const index=list.reduce((best,r,i)=>Math.abs(r.start-t)<Math.abs(list[best].start-t)?i:best,0);
    if(s.mode==='pads')s.pad=index;else s.selected=index;
    crPaint(s);
  };
  body.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    const d=b.dataset;
    if(d.crPhrase!=null){s.selected=+d.crPhrase;crPaint(s);return}
    if(d.crPad!=null){crHit(s,+d.crPad);return}
    if(d.crStep!=null){
      const i=+d.crStep;
      crEdit(s,()=>{s.steps[i]=s.steps[i]?.pad===s.pad?null:{pad:s.pad,velocity:1};s.write=(i+1)%16});return;
    }
    if(d.crInterval!=null)crEdit(s,()=>{s.options.interval=+d.crInterval});
    if(b.id==='crOnly')crEdit(s,()=>s.scan.spans.forEach((r,i)=>{r.on=i===s.selected}));
    if(b.id==='crReverse')crEdit(s,()=>{s.options.reverse=!s.options.reverse});
    if(b.id==='crArm')crArm(s);
    if(b.id==='crLearn'){
      s.learn=s.learn?null:{row:crSource(s)};crPaint(s);
      if(s.learn)crStatus(s,'等待 MIDI 按键。请先在录音台连接键盘，按住一个键后松开。');
    }
    if(b.id==='crClearSteps')crEdit(s,()=>{s.steps.fill(null);s.write=0});
    if(b.id==='crCapture'){s.capture=!s.capture;crPaint(s)}
  };
  body.oninput=e=>{
    const k=e.target.dataset.crValue;if(!k)return;
    rangeFill(e.target);
    const out=e.target.nextElementSibling;out.textContent=e.target.value+out.textContent.replace(/^[-+.\d]+/,'');
  };
  body.onchange=e=>{
    const el=e.target,d=el.dataset,o=s.options,r=crSource(s);
    if(el.id==='crCueOn')crEdit(s,()=>{r.on=el.checked});
    if(el.id==='crGateMs'){
      const ms=el.valueAsNumber>0?clamp(Math.round(el.valueAsNumber),30,4000):0;
      s.learn=null;crEdit(s,()=>{r.gateMs=ms});crPaint(s);
    }
    if(el.id==='crChords')crEdit(s,()=>{o.chords=el.checked});
    if(d.crValue||d.crChoice){
      const k=d.crValue||d.crChoice;
      crEdit(s,()=>{
        if(k==='volume')s.volume=+el.value/100;
        else o[k]=typeof o[k]==='number'?+el.value:el.value;
        if(k==='root'||k==='scale')o.follow=false;
        if(k==='inAt')o.outAt=Math.max(o.inAt+5,o.outAt);
        if(k==='outAt')o.inAt=Math.min(o.inAt,o.outAt-5);
      });
    }
    if(d.crAt&&r){
      const n=el.valueAsNumber-s.start,k=d.crAt;
      if(!Number.isFinite(n)){crPaint(s);return}
      crEdit(s,()=>{
        if(k==='start')r.start=clamp(n,0,Math.max(0,r.end-.025));
        if(k==='end')r.end=clamp(n,r.start+.025,r.until??s.raw.duration);
        if(r.until!=null)r.reply=clamp(k==='reply'?n:r.reply,r.end,r.until);
      });
      el.value=(s.start+r[k]).toFixed(3);
    }
  };
  document.addEventListener('keydown',e=>{
    if(!crLive(s)||e.isComposing||e.target.matches('input,select,textarea')||e.repeat)return;
    const key=e.key.toUpperCase();
    if((e.ctrlKey||e.metaKey)&&['Z','Y'].includes(key)){e.preventDefault();e.stopPropagation();crUndo(s,key==='Y'||e.shiftKey);return}
    if(e.metaKey||e.ctrlKey||e.altKey)return;
    const slot=crPadKeys.indexOf(key);
    if(s.mode==='pads'&&slot>=0&&key.length===1){e.preventDefault();e.stopPropagation();crHit(s,slot)}
    if(key===' '&&!e.target.matches('button')){e.preventDefault();e.stopPropagation();crListen(s)}
  },{capture:true,signal:s.events.signal});
}
function openCreative41(t=null,options={}){
  if(state.recording||state.busy)return false;
  const takes=state.tracks.filter(vfIsTake);
  if(!takes.length){openVoiceColor();return false}
  pause();stopVoiceAudition();
  t=takes.includes(t)?t:takes.find(x=>x.id===room.selectedClip?.track)||takes.find(x=>!x.mute)||takes[0];
  modal('人声创意编排','<section id="creativeStudio"><div class="crTop"><select id="crTrack" aria-label="人声轨">'+
    takes.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join('')+'</select><span id="crRange"></span>'+
    '<div class="crRow"><button class="chip" id="crUndo" aria-label="撤回编排调整">'+icon('undo')+'</button><button class="chip" id="crRedo" aria-label="重做编排调整">'+icon('redo')+'</button><button id="crLab45" class="chip">效果实验室</button><button id="crBack" class="chip">音色转换</button></div></div>'+
    '<nav class="crModes" aria-label="创意效果">'+Object.entries(crModes).map(([k,name])=>'<button data-cr-mode="'+k+'">'+name+'</button>').join('')+'</nav>'+
    '<div class="crScope"><span>选段 / 秒</span><input id="crStart" aria-label="选段开始秒" type="number" min="0" step=".01"><span>至</span><input id="crEnd" aria-label="选段结束秒" type="number" min="0" step=".01">'+
    '<button id="crRangeUse" class="chip">更新选段</button><button id="crRangeHere" class="chip">从播放头开始</button><small>每次最长 32 秒</small></div>'+
    '<div class="crWaveBox"><div id="crWave"></div><i id="crCursor" hidden></i></div><p id="crHint"></p><div id="crBody"></div>'+
    '<div class="crFooter"><div class="crStatusLine"><span role="status" id="crStatus"></span><button id="crAbort" class="link" hidden>停止处理</button></div>'+
    '<div class="crBottom"><button id="crListen" class="secondary" disabled>'+icon('play')+'试听选段</button><label><input id="crWithDry" type="checkbox" checked> 带原声</label>'+
    '<label><input id="crWithBed" type="checkbox" '+(vfBedTracks().length?'':'disabled')+'> 带伴奏</label><button id="crApply" class="primary" disabled>新增一轨</button></div></div></section>',true);
  const num=(v,a,b,def)=>Number.isFinite(v)?clamp(Math.round(v),a,b):def;
  const mode=Object.hasOwn(crModes,options.mode)?options.mode:'tail';
  const s=creativeSession={t,mode,origin:options.origin||'room',ticket:0,playId:0,nodes:[],events:new AbortController(),padNodes:new Set(),
    past:[],future:[],volume:.48,options:{division:num(options.division,1,4,mode==='pads'?4:2),repeats:num(options.repeats,1,6,3),shift:num(options.shift,-5,5,-1),decay:4,
    replyShift:-3,interval:2,delay:19,detune:9,width:64,transpose:0,color:'alien',inAt:10,outAt:90,lfo:22,rate:1,reverse:false}};
  $('crWithDry').checked=mode!=='morph';
  crBind(s,takes);crChooseRange(s,t,options.start,options.end);return true;
}
