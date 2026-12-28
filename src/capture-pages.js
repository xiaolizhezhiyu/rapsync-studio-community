// The recording journal owns the committed prefix, the recorder owns the
// suffix. Drop an exact prefix only after its strict IDB transaction completed.
// If persistence stalls or fails, uncommitted samples stay in memory.
function releaseCommittedCapture(t,r,index,page,frames){
  if(t.finishing||t.rescueFailed||!t.chunks||!page.length||r.noRelease)return;
  const hot=r.hot??=[];
  if(index!==(r.evictedPages||0)+hot.length){r.noRelease=true;return}
  hot.push({frames,count:page.length,first:page[0].a,last:page.at(-1).a});
  r.hotFrames=(r.hotFrames||0)+frames;
  while(r.hotFrames>8*r.info.rate&&hot.length>1){
    const p=hot[0];
    if(t.chunks[0]?.a!==p.first||t.chunks[p.count-1]?.a!==p.last){
      // A legacy or externally supplied take may have a different queue.
      // Leave it intact. Never evict over a hole or an unknown packet.
      hot.length=0;r.noRelease=true;return;
    }
    hot.shift();t.chunks.splice(0,p.count);r.hotFrames-=p.frames;
    r.evictedFrames=(r.evictedFrames||0)+p.frames;
    r.evictedPages=(r.evictedPages||0)+1;
    if(r.evictedPages===1&&state.recording===t)paintLocalStatus();
  }
}
function copyCaptureBlock(dest,chunk,delta){
  if(!chunk)return 0;
  const start=Math.max(0,delta),skip=Math.max(0,-delta);
  const count=Math.min(chunk.length-skip,dest.length-start);
  if(count<=0)return 0;
  dest.set(chunk.subarray(skip,skip+count),start);
  return count;
}
async function readCapturePages(id,count,consume,progress){
  if(typeof id!=='string'||!id||!Number.isSafeInteger(count)||count<1)throw Error('录音草稿索引无效，已保留草稿。');
  let frames=0;
  for(let at=0;at<count;at+=8){
    const end=Math.min(at+8,count);
    const range=IDBKeyRange.bound([id,at],[id,end-1]);
    const pages=await rescueTransaction(false,(_,store)=>store.getAll(range));
    if(pages.length!==end-at)throw Error('录音数据不完整，已保留草稿。');
    for(const packets of pages){
      if(!Array.isArray(packets)||!packets.length)throw Error('录音分段为空，已保留草稿。');
      for(const data of packets){
        if(!Number.isSafeInteger(data?.frame)||!(data.a instanceof Float32Array)||!data.a.length||
          (data.b!=null&&!(data.b instanceof Float32Array)))throw Error('录音分段格式错误，已保留草稿。');
        frames+=data.a.length;consume(data);
      }
    }
    progress?.(end,count);
  }
  return frames;
}
// Build exactly one final buffer per source channel. Page references expire
// after each read. Only timestamps and lengths are retained for gap detection.
async function materializeCapture(t,length,rate,progress,recovering=false){
  if(!Number.isSafeInteger(rate)||rate<8000||rate>384000||
     !Number.isSafeInteger(length)||length<1||length>3600*rate||
     !Number.isSafeInteger(t.startFrame)||!Number.isSafeInteger(t.captureShift||0)||
     !Array.isArray(t.roles)||t.roles.length<1||t.roles.length>2)throw Error('录音长度或声道配置无效，已保留草稿。');
  const pages=recovering?t.count:(t.rescue?.evictedPages||0);
  if(!recovering&&!pages){
    return {buffers:t.roles.map((_,i)=>assembleDry(t,length,i,rate)),
      reports:t.roles.map((_,i)=>captureReport(t,length,i,rate))};
  }
  const from=t.startFrame+(t.captureShift||0);
  const buffers=t.roles.map(()=>ac.createBuffer(1,length,rate));
  const dest=buffers.map(b=>b.getChannelData(0)),written=[0,0],spans=[];
  const put=data=>{
    const delta=data.frame-from;
    written[0]+=copyCaptureBlock(dest[0],data.a,delta);
    if(dest[1])written[1]+=copyCaptureBlock(dest[1],data.b,delta);
    spans.push({frame:data.frame,a:{length:data.a.length},b:data.b?{length:data.b.length}:null});
  };
  const frames=await readCapturePages(recovering?t.id:t.rescue.id,pages,put,progress);
  if(!recovering){
    if(frames!==t.rescue.evictedFrames)throw Error('录音分段长度不一致，已保留草稿。');
    for(const data of t.chunks)put(data);
  }
  if(!written[0])throw Error('没有收到第 1 路麦克风音频，请检查输入。');
  if(buffers.length===2&&!written[1]){
    if(!recovering)throw Error('没有收到第 2 路麦克风音频，请检查输入。');
    buffers.pop();
  }
  const summary={startFrame:t.startFrame,captureShift:t.captureShift,ioStart:t.ioStart,ioEnd:t.ioEnd,chunks:spans};
  return {buffers,reports:buffers.map((_,i)=>captureReport(summary,length,i,rate))};
}
