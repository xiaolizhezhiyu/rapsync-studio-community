// Manual corrections belong to a clip and use the original source's sample
// clock. Timeline placement, trim, reversal and paste never rewrite the PCM.
const NP_MIN=24,NP_MAX=96,NP_MAX_EDITS=4096;
const npClampNote=n=>clamp(n,NP_MIN,NP_MAX);
const npRound=n=>Math.round(n*1000)/1000;
const npMidi=hz=>69+12*Math.log2(hz/440);
const npHz=n=>440*2**((n-69)/12);
function npSafeEdits(raw,frames){
  if(!Array.isArray(raw))return [];
  const result=[];let previous=0,budget=65536;
  for(const e of raw.slice(0,NP_MAX_EDITS)){
    if(!e||!['dry','note','line'].includes(e.kind)||!Number.isSafeInteger(e.a)||!Number.isSafeInteger(e.b)||e.a<previous||e.b>frames||e.b<=e.a)continue;
    const x={a:e.a,b:e.b};
    if(e.kind==='dry')x.kind='dry';
    else{
      if(!Number.isFinite(e.note)||!Number.isFinite(e.base))continue;
      const val=(k,lo,hi,d)=>Number.isFinite(e[k])?clamp(e[k],lo,hi):d;
      Object.assign(x,{kind:'note',note:npRound(npClampNote(e.note)),base:npRound(clamp(e.base,20,100)),
        amount:val('amount',0,100,95),keep:val('keep',0,100,55),glide:val('glide',0,180,38)});
      if(['linear','early','late'].includes(e.ease44))x.ease44=e.ease44;
      if(Array.isArray(e.line)&&budget>1){
        const line=[];let prev=-1;
        for(const p of e.line.slice(0,Math.min(1024,budget))){
          if(!Array.isArray(p)||!Number.isSafeInteger(p[0])||p[0]<=prev||p[0]<e.a||p[0]>e.b||!Number.isFinite(p[1]))continue;
          line.push([p[0],npRound(npClampNote(p[1]))]);prev=p[0];
        }
        if(line.length>=2){x.kind='line';x.line=line;budget-=line.length}
      }
    }
    result.push(x);previous=e.b;
  }
  return result;
}
function npSafeCuts(raw,frames){
  if(!Array.isArray(raw))return [];
  return [...new Set(raw.slice(0,NP_MAX_EDITS).filter(x=>Number.isSafeInteger(x)&&x>0&&x<frames))].sort((a,b)=>a-b);
}
function npLineAt(line,at){
  if(at<=line[0][0])return line[0][1];
  if(at>=line.at(-1)[0])return line.at(-1)[1];
  let i=0,j=line.length-1;
  while(j-i>1){const k=(i+j)>>1;if(line[k][0]<=at)i=k;else j=k}
  const [a,x]=line[i],[b,y]=line[j];
  return x+(y-x)*(at-a)/(b-a);
}
function npSliceEdit(e,a,b){
  if(a===e.a&&b===e.b)return e;
  const copy={...e,a,b};
  if(e.line)copy.line=[[a,npLineAt(e.line,a)],...e.line.filter(p=>p[0]>a&&p[0]<b),[b,npLineAt(e.line,b)]];
  return copy;
}
function npIntersect(edits,a,b){
  const out=[];
  if(!edits?.length)return out;
  let lo=0,hi=edits.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(edits[mid].b<=a)lo=mid+1;else hi=mid}
  for(let i=lo;i<edits.length;i++){
    const e=edits[i];if(e.a>=b)break;
    out.push(npSliceEdit(e,Math.max(a,e.a),Math.min(b,e.b)));
  }
  return out;
}
function npReplace(edits,a,b,value){
  const out=[];
  for(const e of edits){
    if(e.a>=b||e.b<=a){out.push(e);continue}
    if(e.a<a)out.push(npSliceEdit(e,e.a,a));
    if(e.b>b)out.push(npSliceEdit(e,b,e.b));
  }
  if(value)out.push(value);
  return out.sort((x,y)=>x.a-y.a);
}
function npRemap(e,fn){
  const x=fn(e.a),y=fn(e.b),next={...e,a:Math.min(x,y),b:Math.max(x,y)};
  if(e.line)next.line=e.line.map(([f,n])=>[fn(f),n]).sort((a,b)=>a[0]-b[0]);
  return next;
}
function npToLocal(c,frame){return c.reverse?c.from+c.frames-frame:frame-c.from}
function npToSource(c,frame){return c.reverse?c.from+c.frames-frame:c.from+frame}
function npLocalEdits(c){
  return npIntersect(c.pitchEdits,c.from,c.from+c.frames).map(e=>npRemap(e,x=>npToLocal(c,x))).sort((a,b)=>a.a-b.a);
}
function npLocalCuts(c){
  return (c.pitchCuts||[]).map(x=>npToLocal(c,x)).filter(x=>x>0&&x<c.frames).sort((a,b)=>a-b);
}
function npWritePiece(c,edits,cuts){
  const out={...c};
  const outside=npReplace(c.pitchEdits||[],c.from,c.from+c.frames,null);
  const next=outside.concat(edits.map(e=>npRemap(e,x=>npToSource(c,x)))).sort((a,b)=>a.a-b.a);
  const marks=(c.pitchCuts||[]).filter(x=>x<c.from||x>c.from+c.frames).concat(cuts.map(x=>npToSource(c,x))).sort((a,b)=>a-b);
  if(next.length>NP_MAX_EDITS||marks.length>NP_MAX_EDITS||next.reduce((n,e)=>n+(e.line?.length||0),0)>65536)throw Error('这个片段的修音点太多，请先分割片段再继续。');
  if(next.length)out.pitchEdits=npSafeEdits(next,Math.max(c.from+c.frames,next.at(-1).b));else delete out.pitchEdits;
  if(marks.length)out.pitchCuts=marks;else delete out.pitchCuts;
  return out;
}
function npEditKey(t){
  if(!hasPitchEdits(t))return '';
  // Arrays are immutable across the undo stack. Cache the full key only while
  // the arrangement is identical; a cropped or duplicated piece gets a new key.
  if(t._npRegions===t.regions&&t._npEditKey)return t._npEditKey;
  t._npRegions=t.regions;
  return t._npEditKey=JSON.stringify(t.regions.map(c=>[c.id,c.at,c.from,c.frames,!!c.reverse,c.pitchEdits?npIntersect(c.pitchEdits,c.from,c.from+c.frames):null]));
}
function npMiddle(values){
  if(!values.length)return 0;
  values.sort((a,b)=>a-b);const n=values.length;
  return n&1?values[n>>1]:(values[(n>>1)-1]+values[n>>1])*.5;
}
function npPitchStats(analysis,a,b){
  const {pitch,hop}=analysis,values=[];
  const first=Math.max(0,Math.ceil(a/hop-.5)),end=Math.min(pitch.length,Math.ceil(b/hop-.5));
  for(let i=first;i<end;i++)if(pitch[i])values.push(npMidi(pitch[i]));
  const base=npMiddle(values);
  return {base:npRound(base),voiced:values.length,span:values.length?values[Math.floor((values.length-1)*.9)]-values[Math.floor((values.length-1)*.1)]:0};
}
// Pitch islands are split on sustained changes, using two-sided medians so a
// short scoop or ordinary vibrato does not turn into dozens of tiny notes.
function npDetect(analysis,length,sr){
  const {pitch,hop}=analysis,count=pitch.length;
  const midi=Float32Array.from(pitch,h=>h?npMidi(h):0),smoothed=new Float32Array(count);
  const radius=Math.max(1,Math.round(.012*sr/hop)),min=Math.max(4,Math.round(.055*sr/hop));
  for(let i=0;i<count;i++){
    if(!midi[i])continue;
    const vals=[];
    for(let j=Math.max(0,i-radius);j<=Math.min(count-1,i+radius);j++)if(midi[j])vals.push(midi[j]);
    smoothed[i]=npMiddle(vals);
  }
  const notes=[];
  const add=(a,b)=>{
    if(b-a<min)return;
    const stop=Math.min(length,b*hop),begin=a*hop;
    const stat=npPitchStats(analysis,begin,stop);
    if(stat.voiced<Math.ceil(min*.75)||stat.base<NP_MIN-2||stat.base>NP_MAX+2)return;
    notes.push({a:begin,b:stop,...stat});
  };
  const reach=Math.max(4,Math.round(.045*sr/hop)),gap=Math.max(2,Math.floor(.022*sr/hop));
  for(let i=0;i<count;){
    if(!smoothed[i]){i++;continue}
    const start=i;let last=i;
    while(++i<count){
      if(smoothed[i])last=i;
      if(i-last>gap)break;
    }
    const end=last+1;
    let mark=start;
    for(let j=start+min;j<=end-min;j++){
      if(!smoothed[j])continue;
      const left=[],right=[];
      for(let q=0;q<reach;q++){
        const a=smoothed[j-1-q],b=smoothed[j+q];
        if(a)left.push(a);if(b)right.push(b);
      }
      if(left.length<reach*.55||right.length<reach*.55)continue;
      const before=npMiddle(left),after=npMiddle(right),d=Math.abs(after-before);
      if(d<.70)continue;
      const dist=Math.abs(smoothed[j]-after),prior=smoothed[j-1]||before;
      if(dist>Math.abs(smoothed[j]-before)||Math.abs(prior-before)>Math.abs(prior-after))continue;
      const head=[],tail=[];
      for(let q=0;q<min;q++){
        if(smoothed[j-min+q])head.push(smoothed[j-min+q]);
        if(smoothed[j+q])tail.push(smoothed[j+q]);
      }
      if(Math.abs(npMiddle(head)-npMiddle(tail))<.77)continue;
      add(mark,j);mark=j;j+=min-1;
    }
    add(mark,end);
  }
  return notes;
}
function npNoteRows(analysis,detected,edits,cuts){
  const notes=[];let id=0;
  const push=(a,b,edit=null,original=null)=>{
    if(b<=a)return;
    const stat=original&&original.a===a&&original.b===b?original:npPitchStats(analysis,a,b);
    if(!stat.voiced&&!edit)return;
    if(!edit&&b-a<analysis.hop*3)return;
    notes.push({a,b,id:id++,base:stat.base||edit?.base||60,span:stat.span||0,edit});
  };
  let index=0,cut=0;
  for(const n of detected){
    let a=n.a;
    while(index<edits.length&&edits[index].b<=a)index++;
    while(cut<cuts.length&&cuts[cut]<=a)cut++;
    const raw=(start,end)=>{
      let x=start;
      while(cut<cuts.length&&cuts[cut]<end){const p=cuts[cut++];if(p>x){push(x,p);x=p}}
      push(x,end,null,n);
    };
    for(let j=index;j<edits.length&&edits[j].a<n.b;j++){
      const e=edits[j];if(e.a>a)raw(a,e.a);a=Math.max(a,e.b);
    }
    if(a<n.b)raw(a,n.b);
  }
  for(const e of edits)push(e.a,e.b,e);
  return notes.sort((a,b)=>a.a-b.a);
}
function npCurve(analysis,sr,cfg,edits){
  const {pitch,hop}=analysis;
  const useAuto=!!(cfg.enabled&&!cfg.localOnly&&cfg.strength>0);
  const target=useAuto?toneTargetCurve(analysis,sr,cfg.guard44?{...cfg,guard44:0}:cfg):pitch.slice();
  const active=useAuto?pitch.slice():new Float32Array(pitch.length);
  let changed=useAuto;
  for(const e of edits){
    const first=Math.max(0,Math.ceil(e.a/hop-.5)),last=Math.min(pitch.length,Math.ceil(e.b/hop-.5));
    const ramp=Math.min((e.b-e.a)*.42,Math.max(0,e.glide||0)*sr/1000);
    for(let i=first;i<last;i++){
      const hz=pitch[i];if(!hz)continue;
      if(e.kind==='dry'||!e.amount){target[i]=hz;active[i]=0;continue}
      const frame=(i+.5)*hop,raw=npMidi(hz);
      const guide=e.line?npLineAt(e.line,frame):e.note;
      const desired=guide+(raw-e.base)*(e.keep/100);
      const edge=ramp?clamp(Math.min(frame-e.a,e.b-frame)/ramp,0,1):1;
      const smooth=e.ease44==='linear'?edge:e.ease44==='early'?1-(1-edge)**3:e.ease44==='late'?edge**3:edge*edge*(3-2*edge);
      const corrected=raw+clamp(desired-raw,-12,12)*(e.amount/100);
      target[i]=npHz(npMidi(target[i])*(1-smooth)+corrected*smooth);
      active[i]=hz;changed=true;
    }
  }
  if(cfg.guard44)toneGuard44(target,analysis,cfg);
  return {target,active,changed,useAuto};
}
async function npRenderClip(buffer,analysis,cfg,edits){
  const {target,active,changed,useAuto}=npCurve(analysis,buffer.sampleRate,cfg,edits);
  if(!changed)return buffer;
  const out=await toneSynthesize(buffer,{pitch:active,hop:analysis.hop,friction:analysis.friction},target,cfg);
  // 5 ms detector blocks may straddle an edit by a few samples. Preserve the
  // exact original outside manual selections, including consonants and gaps.
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const raw=buffer.getChannelData(ch),wet=out.getChannelData(ch);
    let pos=0;
    for(const e of edits){
      if(!useAuto&&e.a>pos)wet.set(raw.subarray(pos,e.a),pos);
      if(e.kind==='dry'||e.amount===0)wet.set(raw.subarray(e.a,e.b),e.a);
      pos=e.b;
    }
    if(!useAuto&&pos<raw.length)wet.set(raw.subarray(pos),pos);
  }
  return out;
}
function npClipAudio(t,c){
  const raw=pieceSource(t,c);
  if(!c.reverse&&!c.from&&c.frames===raw.length)return raw;
  const b=ac.createBuffer(raw.numberOfChannels,c.frames,raw.sampleRate);
  for(let ch=0;ch<raw.numberOfChannels;ch++){
    const a=raw.getChannelData(ch).subarray(c.from,c.from+c.frames);
    b.copyToChannel(a,ch);if(c.reverse)b.getChannelData(ch).reverse();
  }
  return b;
}
function npClipConfig(t,c,config=autoToneConfig(t)){
  const mapped=!!(c.reverse||pieceSource(t,c)!==t.buffer);
  const sourceStart=c.from/t.buffer.sampleRate,songStart=t.offset+c.at/t.buffer.sampleRate;
  const keyOrigin=mapped?songStart:(t.clipOrigin??t.offset)+sourceStart;
  const midiOrigin=mapped?songStart:config.midiOrigin+sourceStart;
  return {...config,keyOrigin,midiOrigin,chordOrigin44:songStart,events:config.events.filter(e=>Number.isFinite(e?.time)).map(e=>({...e,time:e.time-midiOrigin}))};
}
function npRuns(t){
  const runs=[],tails=new Map();
  for(const c of [...trackPieces(t)].sort((a,b)=>a.at-b.at)){
    const raw=pieceSource(t,c),enter=c.reverse?c.from+c.frames:c.from,leave=c.reverse?c.from:c.from+c.frames;
    if(!tails.has(raw))tails.set(raw,new Map());
    const index=tails.get(raw),key=(a,b)=>a+'/'+b+'/'+!!c.reverse;
    let run=index.get(key(c.at,enter))?.pop();
    if(run){
      run.parts.push(c);run.frames+=c.frames;
      if(c.reverse)run.from=c.from;
    }else{
      run={source:raw,from:c.from,frames:c.frames,at:c.at,reverse:c.reverse,parts:[c]};
      runs.push(run);
    }
    const last=key(c.at+c.frames,leave);
    if(!index.has(last))index.set(last,[]);index.get(last).push(run);
  }
  return runs;
}
function npRunEdits(run){
  const list=[];
  for(const c of run.parts)for(const e of npLocalEdits(c)){
    const item=npRemap(e,x=>x+c.at-run.at),prior=list.at(-1);
    // Rejoin an unchanged note across a timeline split. Its transition ramp
    // belongs to the note's outer edges, never the new clip boundary.
    const joined=prior&&item.a===c.at-run.at&&prior.b===item.a&&prior.kind===item.kind&&
      ['base','note','amount','keep','glide','ease44'].every(k=>prior[k]===item[k])&&
      (!prior.line||Math.abs(prior.line.at(-1)[1]-item.line[0][1])<.002);
    if(!joined)list.push(item);
    else{
      prior.b=item.b;
      if(prior.line)prior.line=prior.line.concat(item.line.slice(1));
    }
  }
  return list;
}
async function npRenderTrack(t,config=autoToneConfig(t),stale=()=>false){
  const replacements=new Map(),runs=npRuns(t);
  for(const run of runs){
    if(stale())return null;
    const edits=npRunEdits(run);
    if(!edits.length&&(config.localOnly||!config.strength))continue;
    const raw=npClipAudio(t,run),analysis=await toneAnalysis(raw);
    if(stale())return null;
    let rendered=await npRenderClip(raw,analysis,npClipConfig(t,run,config),edits);
    if(stale())return null;
    if(rendered===raw)continue;
    const left=Number(run.reverse?run.from+run.frames<run.source.length:run.from>0);
    const right=Number(run.reverse?run.from>0:run.from+run.frames<run.source.length);
    // Keep the arrangement mixer's original edge-ramp rules after cropping.
    if(left||right){
      const padded=ac.createBuffer(rendered.numberOfChannels,rendered.length+left+right,rendered.sampleRate);
      for(let ch=0;ch<rendered.numberOfChannels;ch++)padded.copyToChannel(rendered.getChannelData(ch),ch,left);
      rendered=padded;
    }
    for(const c of run.parts)replacements.set(c,{...c,source:rendered,from:left+c.at-run.at,reverse:false});
  }
  if(!replacements.size)return arrangedBuffer(t);
  return arrangedBuffer({...t,_arrangement:null,regions:t.regions.map(c=>replacements.get(c)||c)});
}
