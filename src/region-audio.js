// A region owns edit metadata only. Keep the decoded PCM shared by clips,
// the clipboard and undo, even after its original track has been removed.
function pieceSource(t,c){return c.source||t.buffer}
function regionInputOK(input,sr){
  return input&&input.sampleRate===sr&&Number.isSafeInteger(input.length)&&input.length>0&&
    Number.isInteger(input.numberOfChannels)&&input.numberOfChannels>=1&&input.numberOfChannels<=32&&
    typeof input.getChannelData==='function';
}
function validatePieces(raw,buffer,duration,pitchCache=new WeakMap()){
  if(raw==null)return null;
  const sr=buffer.sampleRate,span=Math.ceil(duration*sr);
  if(!Array.isArray(raw)||raw.length>10000||!Number.isSafeInteger(span)||span<0||!Number.isFinite(sr)||sr<=0||
    !regionInputOK(buffer,sr))throw Error('片段数据不完整。');
  const ids=new Set();
  let longest=buffer.length;
  const list=Array.from(raw,part=>{
    if(!part||typeof part!=='object')throw Error('片段数据不完整。');
    const {id,at,from,frames}=part,input=part.source??buffer;
    if(!regionInputOK(input,sr)||![id,at,from,frames].every(Number.isSafeInteger)||
      id<1||id>2**31||ids.has(id)||at<0||from<0||frames<1||from>input.length-frames||
      at>0xffffffff-frames)throw Error('片段超出音源范围。');
    ids.add(id);longest=Math.max(longest,input.length);
    const c={id,at,from,frames};
    if(input!==buffer)c.source=input;
    if(part.videoMap46!=null){
      const m=part.videoMap46;
      if(!regionInputOK(m.source,sr)||![m.from,m.to].every(n=>Number.isFinite(n)&&n>=0&&n<=m.source.length)||m.from===m.to)
        throw Error('片段的录像时间映射无效。');
      c.videoMap46={source:m.source,from:m.from,to:m.to};
    }
    if(part.gainDb!=null){
      if(!Number.isFinite(part.gainDb))throw Error('片段增益无效。');
      c.gainDb=Math.max(-48,Math.min(18,part.gainDb));
    }
    for(const key of ['fadeIn','fadeOut','fadeInSkip','fadeOutSkip'])if(part[key]!=null){
      if(!Number.isSafeInteger(part[key])||part[key]<0)throw Error('片段淡化时长无效。');
      // A split may start part-way through a fade longer than this child.
      c[key]=Math.min(input.length,part[key]);
    }
    for(const key of ['fadeInCurve','fadeOutCurve']){
      if(part[key]==='power'||part[key]==='smooth')c[key]=part[key];
    }
    if(Array.isArray(part.pitchEdits)){
      let edits=pitchCache.get(part.pitchEdits);
      if(!edits){
        edits=npSafeEdits(part.pitchEdits,input.length);
        if(part.pitchRef!=null&&edits.length!==part.pitchEdits.length)throw Error('音高数据不完整。');
        pitchCache.set(part.pitchEdits,edits);
      }
      if(edits.length)c.pitchEdits=edits;
    }
    if(Array.isArray(part.pitchCuts)){
      let cuts=pitchCache.get(part.pitchCuts);
      if(!cuts){cuts=npSafeCuts(part.pitchCuts,input.length);pitchCache.set(part.pitchCuts,cuts)}
      if(cuts.length)c.pitchCuts=cuts;
    }
    if(typeof part.reverse==='boolean')c.reverse=part.reverse;
    if(typeof part.label==='string')c.label=Array.from(part.label.slice(0,64).replace(/[\u0000-\u001f\u007f]/g,'').trim()).slice(0,32).join('');
    if(typeof part.color==='string'&&/^#(?:8edfd2|90bfff|c4a6ff|ff92af|ffbf76|c4f454)$/i.test(part.color))c.color=part.color.toLowerCase();
    return c;
  });
  // The first clip can start before zero and the last one can ring past
  // the song. A one-frame blank lane is not a bound on either overhang.
  if(list.some(c=>c.at+c.frames>span+2*longest))throw Error('片段超出时间线范围。');
  if(list.length&&!list.some(c=>c.at===0))throw Error('片段起点错误。');
  return list;
}
function regionLevel(c){
  return Number.isFinite(c.gainDb)?10**(Math.max(-48,Math.min(18,c.gainDb))/20):1;
}
// A complementary pair sums to unity in linear and S modes. With two
// uncorrelated takes, power mode preserves the sum of squared gains.
function regionFadeShape(fraction,shape){
  if(shape==='power')return Math.sin(fraction*Math.PI/2);
  if(shape==='smooth')return fraction*fraction*(3-2*fraction);
  return fraction;
}
// Manual fades follow the displayed clip, including when played backwards.
// Callers drawing a waveform can use the same envelope as the PCM renderer.
function regionGain(c,j,level=regionLevel(c)){
  if(!(j>=0&&j<c.frames))return 0;
  const head=j+(c.fadeInSkip||0),tail=c.frames-1-j+(c.fadeOutSkip||0);
  if(head<c.fadeIn)level*=regionFadeShape(head/c.fadeIn,c.fadeInCurve);
  if(tail<c.fadeOut)level*=regionFadeShape(tail/c.fadeOut,c.fadeOutCurve);
  return level;
}
function regionArrangementMatches(cached,t,source){
  if(cached?.parts!==t.regions||cached.source!==source||cached.take!==t.buffer||cached.plan?.length!==t.regions.length)return false;
  // Most edits replace the array. Also catch live gain / fade edits in place.
  return cached.plan.every(p=>{
    const c=t.regions[p.index];
    return c&&p.source===c.source&&p.at===c.at&&p.from===c.from&&p.frames===c.frames&&
      p.gainDb===c.gainDb&&p.reverse===c.reverse&&p.fadeIn===c.fadeIn&&p.fadeOut===c.fadeOut&&
      p.fadeInSkip===c.fadeInSkip&&p.fadeOutSkip===c.fadeOutSkip&&
      p.fadeInCurve===c.fadeInCurve&&p.fadeOutCurve===c.fadeOutCurve;
  });
}
// Rejoin aligned slices for rendering only. A cut inside a manual fade keeps
// its phase, and even a very short child retains the original 2 ms edge ramp.
function regionRenderRuns(plan,fade){
  const joins=new Map(),runs=[];
  const phase=(n,offset,shape)=>offset<n?n+'/'+offset+'/'+(shape||'linear'):'';
  for(const p of plan){
    const {input,at,from,frames,reverse,level,fadeIn,fadeOut}=p;
    let ends=joins.get(input);
    if(!ends){ends=new Map();joins.set(input,ends)}
    const enter=reverse?from+frames:from,leave=reverse?from:from+frames;
    const tag=(reverse?'-':'+')+level+':';
    const key=(j,pos)=>tag+(at+j)+':'+pos+':'+phase(fadeIn,j+(p.fadeInSkip||0),p.fadeInCurve)+':'+phase(fadeOut,frames-j+(p.fadeOutSkip||0),p.fadeOutCurve);
    // Consume each end once so stacked copies cannot share a single join.
    let run=ends.get(key(0,enter))?.pop();
    if(run){
      run.frames+=frames;
      if(reverse)run.from=from;
      run.fadeOut=fadeOut;run.fadeOutSkip=p.fadeOutSkip;run.fadeOutCurve=p.fadeOutCurve;
    }else{
      run={...p};runs.push(run);
    }
    const end=key(frames,leave);
    if(!ends.has(end))ends.set(end,[]);
    ends.get(end).push(run);
  }
  for(const r of runs){
    const ramp=Math.min(fade,Math.floor(r.frames/3));
    const low=r.from>0,high=r.from+r.frames<r.input.length;
    r.left=(r.reverse?high:low)&&(!r.fadeIn||r.fadeInSkip)?ramp:0;
    r.right=(r.reverse?low:high)&&(!r.fadeOut||r.fadeOutSkip)?ramp:0;
  }
  return runs;
}
function regionMixEdge(p,samples,output,start,step,lo,hi){
  const {at,frames,level,left,right}=p;
  for(let j=lo;j<hi;j++){
    let gain=regionGain(p,j,level);
    if(j<left)gain*=(j+1)/(left+1);
    if(frames-j<=right)gain*=(frames-j)/(right+1);
    output[at+j]+=samples[start+step*j]*gain;
  }
}
function arrangedBuffer(t,source=t.buffer){
  if(!t.regions){
    if(t._arrangement)t._arrangement=null;
    if(t._pitchedArrangement)t._pitchedArrangement=null;
    return source;
  }
  // An unprocessed waveform or a dry export must not evict the corrected
  // arrangement that a downstream color render is keyed to.
  const cacheKey=source===t.buffer?'_arrangement':'_pitchedArrangement';
  if(regionArrangementMatches(t[cacheKey],t,source))return t[cacheKey].buffer;
  const sr=t.buffer.sampleRate,fade=Math.max(1,Math.round(.002*sr));
  if(!regionInputOK(source,sr))throw Error('片段采样率不一致。');
  let length=0,channels=source.numberOfChannels;
  const plan=t.regions.map((c,index)=>{
    const original=pieceSource(t,c),input=original===t.buffer?source:original;
    const {at,from,frames,gainDb,reverse,fadeIn,fadeOut,fadeInSkip,fadeOutSkip,fadeInCurve,fadeOutCurve}=c;
    if(!regionInputOK(input,sr)||![at,from,frames].every(Number.isSafeInteger)||at<0||from<0||frames<1||
      from>input.length-frames||at>0xffffffff-frames)throw Error('片段超出音源范围。');
    length=Math.max(length,at+frames);channels=Math.max(channels,input.numberOfChannels);
    return {index,source:c.source,input,at,from,frames,gainDb,reverse,fadeIn,fadeOut,fadeInSkip,fadeOutSkip,fadeInCurve,fadeOutCurve,level:regionLevel(c)};
  }).sort((a,b)=>a.at-b.at);
  const first=plan[0]?.input;
  let buffer;
  // Splits, labels and colours do not require a copy. This also works for a
  // whole foreign take moved to a blank lane, or a pitch-corrected original.
  if(first&&channels===first.numberOfChannels&&length===first.length&&plan.every((p,i)=>
    p.input===first&&p.at===p.from&&p.at===(i?plan[i-1].at+plan[i-1].frames:0)&&
    !p.reverse&&p.level===1&&!p.fadeIn&&!p.fadeOut)){
    buffer=first;
  }else{
    buffer=ac.createBuffer(channels,Math.max(1,length),sr);
    const runs=regionRenderRuns(plan,fade);
    for(let ch=0;ch<channels;ch++){
      const output=buffer.getChannelData(ch);
      let edge=0;
      for(const p of runs){
        const {input,at,from,frames,reverse,level,left,right}=p;
        // Upmix mono to L/R. Preserve every discrete channel in wider files.
        const channel=input.numberOfChannels===1&&ch===1?0:ch;
        if(channel>=input.numberOfChannels)continue;
        const samples=input.getChannelData(channel);
        const start=reverse?from+frames-1:from,step=reverse?-1:1;
        // Only evaluate envelopes on their support. In particular, changing
        // gain on a long take should cost one multiply per sample, not a
        // complete fade evaluation. Never overwrite an overlapping voice.
        const flatStart=Math.min(frames,Math.max(left,(p.fadeIn||0)-(p.fadeInSkip||0)));
        const flatEnd=Math.max(flatStart,frames-Math.max(right,(p.fadeOut||0)-(p.fadeOutSkip||0)));
        if(flatStart)regionMixEdge(p,samples,output,start,step,0,flatStart);
        if(flatStart<flatEnd){
          const copyAt=!reverse&&level===1?Math.min(flatEnd,Math.max(flatStart,edge-at)):flatEnd;
          for(let j=flatStart;j<copyAt;j++)output[at+j]+=samples[start+step*j]*level;
          if(copyAt<flatEnd)output.set(samples.subarray(from+copyAt,from+flatEnd),at+copyAt);
        }
        if(flatEnd<frames)regionMixEdge(p,samples,output,start,step,flatEnd,frames);
        edge=Math.max(edge,at+frames);
      }
    }
  }
  t[cacheKey]={parts:t.regions,source,take:t.buffer,plan,buffer};
  return buffer;
}
