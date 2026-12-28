// The editable session stores original decoded PCM, independent of mix and trim.
const textEncoder=new TextEncoder();
const roundTime=t=>Math.round(t*1000)/1000;
// Audio buffers are immutable project sources. Cache their normalized 24-bit
// container between project saves, while assigning a fresh blob index per file.
const projectAudioCache=new WeakMap();
const pendingProjectAudio=new WeakMap();
function validateProjectAudio(audio){
  if(!audio||!Number.isSafeInteger(audio.length)||!Number.isFinite(audio.sampleRate)||
      !Number.isInteger(audio.numberOfChannels)||audio.numberOfChannels<1||typeof audio.getChannelData!=='function')
    throw Error('工程里有无效的音频源。');
}
function projectAudioRecord(audio){
  validateProjectAudio(audio);
  let cached=projectAudioCache.get(audio);
  if(cached)return cached;
  let scale=1;
  for(let ch=0;ch<audio.numberOfChannels;ch++){
    const data=audio.getChannelData(ch);
    for(let i=0;i<data.length;i++)scale=Math.max(scale,Math.abs(data[i]));
  }
  cached={blob:makeWav(audio,audio.length,0,1/scale),scale};
  projectAudioCache.set(audio,cached);
  return cached;
}
// Encode long sources in bounded slices. The synchronous export and the
// background project writer use the exact same 24-bit interleaver.
function makeWav(audio,frames=audio.length,offset=0,gain=1){
  return new Blob([...wavChunks(audio,frames,offset,gain)],{type:'audio/wav'});
}
function* wavChunks(audio,frames,offset,gain,block=262144){
  const channels=audio.numberOfChannels,sr=audio.sampleRate,bytes=3*channels;
  const start=Math.round(offset*sr);
  const header=new ArrayBuffer(44),h=new DataView(header);
  function str(i,s){for(const c of s)h.setUint8(i++,c.charCodeAt(0))}
  str(0,'RIFF');h.setUint32(4,frames*bytes+36,true);str(8,'WAVEfmt ');h.setUint32(16,16,true);
  h.setUint16(20,1,true);h.setUint16(22,channels,true);h.setUint32(24,sr,true);
  h.setUint32(28,sr*bytes,true);h.setUint16(32,bytes,true);h.setUint16(34,24,true);str(36,'data');h.setUint32(40,frames*bytes,true);
  yield header;
  const data=Array.from({length:channels},(_,i)=>audio.getChannelData(i));
  for(let first=0;first<frames;first+=block){
    const n=Math.min(frames-first,block),pcm=new Uint8Array(n*bytes);
    const end=Math.min(n,start+audio.length-first);
    let k=Math.max(0,start-first)*bytes;
    for(let i=Math.max(0,start-first);i<end;i++){
      for(let ch=0;ch<channels;ch++){
        const v=Math.round(clamp(data[ch][first+i-start]*gain,-1,1)*8388607);
        pcm[k++]=v;pcm[k++]=v>>8;pcm[k++]=v>>16;
      }
    }
    yield pcm;
  }
}
function yieldProjectWriter(){
  // scheduler.yield() continuations can repeatedly outrank ordinary
  // timers in WebView2. Put a real event-loop turn between encoding slices.
  return delayTask();
}
async function encodeProjectSource(audio){
  const block=Math.max(4096,Math.floor(131072/audio.numberOfChannels));
  let scale=1,deadline=performance.now()+4;
  for(let ch=0;ch<audio.numberOfChannels;ch++){
    const data=audio.getChannelData(ch);
    for(let start=0;start<data.length;start+=block){
      const end=Math.min(start+block,data.length);
      for(let i=start;i<end;i++)scale=Math.max(scale,Math.abs(data[i]));
      if(performance.now()>=deadline){await yieldProjectWriter();deadline=performance.now()+4}
    }
  }
  const chunks=[];
  for(const part of wavChunks(audio,audio.length,0,1/scale,block)){
    chunks.push(new Blob([part]));
    if(performance.now()>=deadline){await yieldProjectWriter();deadline=performance.now()+4}
  }
  // A synchronous preview might have populated this entry while we yielded.
  if(!projectAudioCache.has(audio))projectAudioCache.set(audio,{blob:new Blob(chunks,{type:'audio/wav'}),scale});
}
function prepareProjectSource(audio){
  validateProjectAudio(audio);
  if(projectAudioCache.has(audio))return;
  let work=pendingProjectAudio.get(audio);
  if(!work){
    work=encodeProjectSource(audio).finally(()=>pendingProjectAudio.delete(audio));
    pendingProjectAudio.set(audio,work);
  }
  return work;
}
async function mixAudio(start=0,end=state.duration,excludeGuides=false,report=null){
  const tracks=state.tracks.filter(t=>!excludeGuides||!t.guide);
  const solo=tracks.some(t=>trackFrames(t)&&t.solo),level=t=>!t.mute&&(!solo||t.solo)?t.volume:0;
  // Warm up dynamics and time-based returns before cropping a selected range.
  await Promise.all(tracks.filter(t=>level(t)).map(prepareTrackAudio));
  const frames=Math.max(1,Math.round((end-start)*48000)),first=Math.round(start*48000);
  let lead=mix40Lead(),alignment=1;
  if(first>0)for(const t of tracks){
    if(!level(t)||!hasTrackFX(t))continue;
    const rack=rackForTrack(t);
    if(!rack){lead=Math.max(lead,2.5,240/state.bpm+.25);continue}
    const {seconds}=rackRenderLead(rack,state.bpm);
    lead=Math.max(lead,2.5,seconds+.25);
    // The graph starts its modulators at the project phase. Align the render
    // boundary to the audio quantum so time-based processors agree on blocks.
    alignment=128;
  }
  const skip=lead?first-Math.max(0,Math.floor((first-Math.ceil(lead*48000))/alignment)*alignment):0;
  start=Math.max(0,(first-skip)/48000);
  if(!tracks.some(t=>level(t)>0&&trackIntersects(t,start,end)))throw Error('这个区间没有可听音轨，请检查混音或时间范围。');
  const ctx=new OfflineAudioContext(2,frames+skip,48000),graphs=[];
  let rendered;
  try{
    for(const t of tracks){
      if(!level(t)||!trackIntersects(t,start,end))continue;
      const source=ctx.createBufferSource();source.buffer=bufferForTrack(t);
      const gain=ctx.createGain();gain.gain.value=level(t);
      const graph=voiceChain(ctx,source,gain,t,Math.max(0,t.offset-start),Math.max(start,t.offset),1,tracks.filter(x=>level(x)>0));
      if(graph)graphs.push(graph);
      connectTrack(ctx,gain,mix40Destination(ctx,ctx.destination,t),t,Math.max(0,t.offset-start),Math.max(start,t.offset));
      source.start(Math.max(0,t.offset-start),Math.max(0,start-t.offset));
    }
    rendered=await ctx.startRendering();
  }finally{for(const graph of graphs)graph.dispose()}
  const mix=skip?ctx.createBuffer(2,frames,48000):rendered;
  if(skip)for(let i=0;i<2;i++)mix.copyToChannel(rendered.getChannelData(i).subarray(skip),i);
  let high=0;
  for(let i=0;i<2;i++){const a=mix.getChannelData(i);for(let j=0;j<a.length;j++)high=Math.max(high,Math.abs(a[j]))}
  if(report){report.rawPeak=high;report.attenuation=high>.97?20*Math.log10(high/.97):0}
  if(high>.97)for(let i=0;i<2;i++){const a=mix.getChannelData(i);for(let j=0;j<a.length;j++)a[j]*=.97/high}
  return mix;
}
const delayTask=()=>new Promise(resolve=>setTimeout(resolve,0));
const crcTable=Array.from({length:256},(_,k)=>{
  let v=k;for(let j=0;j<8;j++)v=(v>>>1)^((v&1)?0xedb88320:0);
  return v>>>0;
});
async function storeZip(entries){
  const chunks=[],directory=[];let ptr=0,dirSize=0;
  for(const [filename,blob] of entries){
    const name=textEncoder.encode(filename);
    if(ptr+blob.size+1024>0xffffffff)throw Error('分轨包超过 4 GB，请缩短音源或减少轨道。');
    let crc=-1;
    for(let pos=0;pos<blob.size;pos+=4194304){
      const data=new Uint8Array(await blob.slice(pos,pos+4194304).arrayBuffer());
      for(let i=0;i<data.length;i++)crc=(crc>>>8)^crcTable[(crc^data[i])&255];
    }
    const local=new Uint8Array(30+name.length),v=new DataView(local.buffer);
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,2048,true);v.setUint16(12,33,true);
    v.setUint32(14,~crc,true);v.setUint32(18,blob.size,true);v.setUint32(22,blob.size,true);v.setUint16(26,name.length,true);local.set(name,30);
    const dir=new Uint8Array(46+name.length),d=new DataView(dir.buffer);
    d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);dir.set(local.subarray(4,30),6);d.setUint32(42,ptr,true);dir.set(name,46);
    chunks.push(local,blob);directory.push(dir);ptr+=local.length+blob.size;dirSize+=dir.length;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,entries.length,true);end.setUint16(10,entries.length,true);
  end.setUint32(12,dirSize,true);end.setUint32(16,ptr,true);
  return new Blob([...chunks,...directory,end.buffer],{type:'application/zip'});
}
async function exportStems(){
  const files=[],skipped=[],headroom=[];
  for(const [i,t] of state.tracks.entries()){
    if(!trackFrames(t)){
      skipped.push(t.name);
      continue;
    }
    $('stems').textContent='写入 '+(i+1)+' / '+state.tracks.length;
    await delayTask();
    const name=pad(i+1)+'_'+t.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,70)+'.wav';
    const audio=arrangedBuffer(t);
    let peak=1;
    for(let ch=0;ch<audio.numberOfChannels;ch++){
      const pcm=audio.getChannelData(ch);
      for(let i=0;i<pcm.length;i++)peak=Math.max(peak,Math.abs(pcm[i]));
    }
    if(peak>1)headroom.push(name+'  −'+(20*Math.log10(peak)).toFixed(2)+' dB');
    files.push([name,makeWav(audio,Math.round(state.duration*48000),t.offset,1/peak)]);
  }
  const skippedNote=skipped.length?'\n未写入 WAV 的无片段音轨（工程中仍保留）：'+skipped.join('、')+'。':'';
  files.push(['歌词.lrc',new Blob([toLRC(state.groups)])],['工程说明.txt',new Blob(['歌曲 '+state.title+'\n'+state.bpm+' BPM · 48 kHz / 24 bit PCM\n所有轨道都从 00:00 开始，已应用剪辑、片段增益、淡化和时间偏移。请关闭宿主自动拉伸并将各轨放到项目起点。\n分轨保留独立原声，未应用预设、音量、静音和独听。'+skippedNote+(headroom.length?'\n以下轨道为避免削波已整体衰减：\n'+headroom.join('\n'):'')])]);
  const mixNotes={title:state.title,bpm:state.bpm,beatOffset:state.beatOffset,tempoMap:state.tempoMap,profile:state.mixProfile,vocalPlan:state.vocalPlan,adjustments:state.fx,bypass:state.fxBypass,
    tracks:state.tracks.map(t=>({name:t.name,role:t.role,volume:t.volume,pan:t.pan,mute:t.mute,solo:t.solo,guide:!!t.guide,blank:!!t.blank,color:t.color||null,profile:profileFor(t)?.id||null,selectedProfile:t.profile||state.mixProfile,voiceFit:vfSafeFit(t.voiceFit),polish:vpSafe(t.polish)||undefined,voiceColor:vcSafe(t.voiceColor),singer:t.singer||null,fxBypass:!!t.fxBypass,pluginChain:fxChainFor(t),rack:rackForTrack(t),autoTone:t.autoTone,pitchEdits:t.regions?.filter(c=>c.pitchEdits?.length).map(c=>({id:c.id,at:c.at,from:c.from,frames:c.frames,reverse:!!c.reverse,edits:c.pitchEdits}))||[],latencyMs:t.latencyMs||0})),
    profiles:mixNoteProfiles()};
  files.push(['人声预设.json',new Blob([JSON.stringify(mixNotes,null,2)])]);
  $('stems').textContent='打包中…';
  await download(await storeZip(files),state.title+'_'+state.bpm+'BPM_分轨.zip');
}
// Build a project container without downloading or touching the visible UI.
// A timeline split shares the original pitch map so extending either child's
// trim can reveal earlier edits. Store each note and revision once, even when
// a single word was changed after a long take was cut into many pieces.
function storePitchMaps(tracks,metadata){
  const parts=tracks.flatMap(t=>t.regions||[]).filter(c=>c.pitchEdits?.length||c.pitchCuts?.length);
  if(parts.length<2)return;
  const notes=[],maps=[],known=new Map(),versions=new Map(),byList=new WeakMap();
  for(const c of parts){
    const list=c.pitchEdits||[];
    let ids=byList.get(list);
    if(!ids){
      ids=list.map(e=>{
        const key=JSON.stringify(e);
        if(!known.has(key)){known.set(key,notes.length);notes.push(e)}
        return known.get(key);
      });
      byList.set(list,ids);
    }
    const data=[ids,c.pitchCuts||[]],key=JSON.stringify(data);
    if(!versions.has(key)){versions.set(key,maps.length);maps.push(data)}
    c.pitchRef=versions.get(key);delete c.pitchEdits;delete c.pitchCuts;
  }
  metadata.pitchBank={notes,maps};
}
function projectPitchReader(info){
  const bank=info.pitchBank,cache=new Map();
  return (c,input)=>{
    if(!Object.hasOwn(c,'pitchRef'))return;
    const id=c.pitchRef;
    if(!Number.isSafeInteger(id)||id<0||!Array.isArray(bank?.notes)||!Array.isArray(bank.maps)||id>=bank.maps.length)throw Error();
    const key=id+'/'+input.length,prev=cache.get(key);
    if(prev){Object.assign(c,prev);return}
    const raw=bank.maps[id];
    if(!Array.isArray(raw)||!Array.isArray(raw[0])||!Array.isArray(raw[1])||raw[0].length>NP_MAX_EDITS||raw[1].length>NP_MAX_EDITS)throw Error();
    const edits=raw[0].map(index=>{
      if(!Number.isSafeInteger(index)||index<0||index>=bank.notes.length)throw Error();
      return bank.notes[index];
    });
    const fields={pitchEdits:edits,pitchCuts:raw[1].slice()};
    cache.set(key,fields);Object.assign(c,fields);
  };
}
// Snapshot references before the asynchronous encoding loop so a concurrent
// timeline edit cannot change the data being packaged halfway through.
async function projectBlob(){
  const sourceTracks=state.tracks.slice(),index=new Map(sourceTracks.map((t,i)=>[t,i]));
  // Removed takes remain available in recording history. Only the first
  // sourceTracks.length tracks participate in the live mix.
  const allTracks=sourceTracks.slice();
  for(const take of state.takes){
    if(!index.has(take.track)){index.set(take.track,allTracks.length);allTracks.push(take.track)}
  }
  const tracks=allTracks.map(historyTrack);
  const projectPhoto=state.photo,currentClip=state.clip?{...state.clip}:null;
  const clipTrack=currentClip?index.get(currentClip.track):-1;
  const takes=state.takes.map(t=>({...t,track:index.get(t.track),latencyMs:t.latencyMs??t.track.latencyMs??0}));
  const latencyCalibration=projectLatencyCalibration(),session=projects.session;
  const metadata={title:state.title,artist:state.artist,bpm:state.bpm,demo:state.demo,raw:state.raw,time:roundTime(current()),duration:state.duration,freeTimeline:state.freeTimeline===true,
    captureTrack:sourceTracks.findIndex(t=>t.id===room.captureTrack),
    sceneTrackIds:state.mixScenes?.length?allTracks.map(t=>t.id):undefined,
    selectedClip:room.selectedClip?{track:sourceTracks.findIndex(t=>t.id===room.selectedClip.track),id:room.selectedClip.id,autoTake:room.selectedClip.autoTake===true||undefined}:null,
    filter:state.filter,libraryId:state.libraryId,mixScenes:historyClone(state.mixScenes),beatOffset:state.beatOffset,tempoMap:state.tempoMap,mixProfile:state.mixProfile,vocalPlan:historyClone(state.vocalPlan),
    fx:historyClone(state.fx),fxBypass:state.fxBypass,key:state.key,scale:state.scale,keySource:state.keySource,keyConfidence:state.keyConfidence,
    projectTags:projectTags(session.meta?.tags??session.tags),projectFavorite:!!(session.meta?.favorite??session.favorite),
    deviceConfig:projectDeviceConfig(),latencyCalibration,calibrations:projectCalibrations(latencyCalibration),
    region:state.lastRegion?.slice()||null,punch:room.range?.slice()||null,crop:historyClone(state.crop)};
  if(!Number.isFinite(metadata.duration)||metadata.duration<=0||metadata.duration>3600)throw Error('工程时长超出可保存范围。');
  const items=[],storeBlob=blob=>{if(!blob)return null;const i=items.length;items.push(blob);return i};
  const audioIndex=new WeakMap(),audioScales=[];
  const storeAudio=audio=>{
    if(!audio||typeof audio!=='object')throw Error('工程里有无效的音频源。');
    const prior=audioIndex.get(audio);if(prior!=null)return prior;
    const rec=projectAudioRecord(audio),data=storeBlob(rec.blob),idx=data;
    audioIndex.set(audio,idx);audioScales[idx]=rec.scale;return idx;
  };
  let crossSource=false;
  const serialized=[];
  // The snapshot above is immutable. Reused clips and concurrent take saves
  // share encoding, but each file still assigns its own stable blob indices.
  let deadline=performance.now()+4;
  for(const t of tracks){
    if(performance.now()>=deadline){await yieldProjectWriter();deadline=performance.now()+4}
    await prepareProjectSource(t.buffer);
    for(const c of t.regions||[]){
      if(c.source&&!projectAudioCache.has(c.source))await prepareProjectSource(c.source);
      if(c.videoMap46&&!projectAudioCache.has(c.videoMap46.source))await prepareProjectSource(c.videoMap46.source);
    }
    const data=storeAudio(t.buffer),parts=t.regions==null?null:t.regions.map(c=>{
      const out={...c},source=c?.source;
      if(source!=null){
        if(source===t.buffer)delete out.source;
        else{out.source=storeAudio(source);crossSource=true}
      }
      if(c.videoMap46){
        out.videoMap46={...c.videoMap46,source:storeAudio(c.videoMap46.source)};
        crossSource=true;
      }
      return out;
    });
    serialized.push({name:t.name,role:t.role,ccMap:safeCC42(t.ccMap),lab45:t.lab45||undefined,folder50:folderName50(t.folder50)||undefined,pluginPrint:safePrint42(t.pluginPrint),volume:t.volume,pan:t.pan,automation:safeAutomation(t.automation,metadata.duration)||undefined,autoTone:t.autoTone,macro:safeTrackMacro(t.macro),fxBypass:!!t.fxBypass,pluginChain:t.pluginChain?.slice()??null,rack:t.rack??null,comp:safeComp(t.comp),latencyMs:t.latencyMs||0,smartAlignOffset:timingResidual61(t)||undefined,fitFollowsTrack:t.fitFollowsTrack===true||undefined,bypassVoiceTools:t.bypassVoiceTools===true||undefined,mute:t.mute,solo:t.solo,master:!!t.master,blank:!!t.blank,color:t.color||null,profile:t.profile,singer:t.singer,voiceFit:vfSafeFit(t.voiceFit),polish:vpSafe(t.polish)||undefined,voiceColor:vcSafe(t.voiceColor),guide:!!t.guide,offset:t.offset,regions:parts,clipOrigin:t.clipOrigin??null,locked:t.locked,scale:audioScales[data]||1,data});
  }
  storePitchMaps(serialized,metadata);
  metadata.tracks=serialized.slice(0,sourceTracks.length);
  if(allTracks.length>sourceTracks.length)metadata.takeTracks=serialized.slice(sourceTracks.length);
  const edited=!!metadata.takeTracks||crossSource||metadata.freeTimeline||tracks.some(t=>t.blank||t.regions?.some(c=>c.reverse||c.gainDb||c.fadeIn||c.fadeOut));
  metadata.v=edited?2:1;
  if(edited)metadata.audioScales=audioScales;
  metadata.photo=storeBlob(projectPhoto);
  if(currentClip)metadata.clip={data:storeBlob(currentClip.blob),start:currentClip.start,mirror:currentClip.mirror,track:clipTrack};
  metadata.takes=takes.map(t=>({track:t.track,video:t.video&&currentClip?.blob===t.video?metadata.clip?.data:storeBlob(t.video),
    serial:t.serial,batch:t.batch,route:t.route,channel:t.channel,cameraInfo:projectText(t.cameraInfo,240),videoLead:t.videoLead||0,videoMirror:t.videoMirror!==false,createdAt:t.createdAt||null,
    captureReport:safeCaptureReport(t.captureReport),device:t.device||null,latencyMs:t.latencyMs,devices:t.devices||null,calibration:t.calibration||null,mix:t.mix||null}));
  metadata.sizes=items.map(b=>[b.size,b.type]);
  return packProject(metadata,items);
}
const projectParts=new WeakMap();
function packProject(metadata,items){
  const json=textEncoder.encode(JSON.stringify(metadata)),head=new Uint8Array(12);
  if(json.length>8e6)throw Error('工程信息超过 8 MB，请将录音分成几个项目后保存。');
  head.set(textEncoder.encode('RAPSYNC1'));new DataView(head.buffer).setUint32(8,json.length,true);
  const header=new Blob([head,json]),blob=new Blob([header,...items],{type:'application/x-hepai-project'});
  // Keep original blob identities across saves, even when the header grows.
  projectParts.set(blob,[header,...items]);
  return blob;
}
// Tags and stars can change without re-encoding a multi-track session.
// Refresh just the header on export so a portable copy carries current labels.
async function labeledProjectBlob(blob,entry){
  const n=new DataView(await blob.slice(8,12).arrayBuffer()).getUint32(0,true);
  if(n>8e6||12+n>blob.size||await blob.slice(0,8).text()!=='RAPSYNC1')throw Error('无法读取工程信息。');
  const info=JSON.parse(await blob.slice(12,12+n).text());
  info.projectTags=projectTags(entry.tags);info.projectFavorite=!!entry.favorite;
  // Preserve per-asset block boundaries for copies made from the library.
  let pos=12+n;
  const items=info.sizes.map(([size,type])=>{
    if(!Number.isSafeInteger(size)||size<0||size>blob.size-pos)throw Error('工程素材不完整。');
    const item=blob.slice(pos,pos+size,type);pos+=size;return item;
  });
  if(pos!==blob.size)throw Error('工程素材不完整。');
  return packProject(info,items);
}
async function saveProject(){
  const blob=await projectBlob();
  if(await download(blob,state.title+'.rapsync')===false)return false;
  state.unsavedTakes=false;if(typeof room!=='undefined')room.trackDirty=false;
  return true;
}
async function openProject(f){await flushLocalProject();return historyAction('打开工程',()=>openProjectRaw(f))}
async function openProjectRaw(f){
  const data=await readProjectData(f);
  await flushLocalProject();
  return applyProjectData(data);
}
async function readProjectData(f){
  let info,tracks=[],blobs=[],version=1;
  try{
    if(await f.slice(0,8).text()!=='RAPSYNC1')throw Error();
    const n=new DataView(await f.slice(8,12).arrayBuffer()).getUint32(0,true);
    if(n>8e6)throw Error();
    info=JSON.parse(await f.slice(12,12+n).text());let ptr=12+n;
    version=info.v===2?2:info.v===1?1:0;
    if(!version||!Array.isArray(info.tracks)||!info.tracks.length||typeof info.title!=='string'||typeof info.raw!=='string'||!Number.isFinite(info.duration)||info.duration<(info.freeTimeline?1:1/60)||info.duration>3600||!Number.isFinite(info.bpm)||info.bpm<30||info.bpm>300)throw Error();
    if(version===2&&!Array.isArray(info.audioScales))throw Error();
    for(const [size,type] of info.sizes){
      if(!Number.isSafeInteger(size)||size<0||ptr+size>f.size)throw Error();
      blobs.push(f.slice(ptr,ptr+size,type));ptr+=size;
    }
    if(ptr!==f.size)throw Error();
    const decoded=new Map();
    const readAudio=(index,legacyScale=1)=>{
      if(!Number.isSafeInteger(index)||index<0||index>=blobs.length||!blobs[index]?.size)throw Error();
      // Cache the promise itself before starting another concurrent region.
      if(!decoded.has(index))decoded.set(index,(async()=>{
        const audio=await decode(blobs[index]);
        const rawScale=version===2?info.audioScales[index]:legacyScale;
        const scale=Number.isFinite(rawScale)&&rawScale>=1&&rawScale<=64?rawScale:1;
        if(scale>1)for(let ch=0;ch<audio.numberOfChannels;ch++){
          const a=audio.getChannelData(ch);for(let j=0;j<a.length;j++)a[j]*=scale;
        }
        return audio;
      })());
      return decoded.get(index);
    };
    if(info.takeTracks!=null&&!Array.isArray(info.takeTracks))throw Error();
    const loadPitch=projectPitchReader(info),pitchCache=new WeakMap();
    const full=[...info.tracks,...(info.takeTracks||[])];
    for(const t of full){
      if(typeof t.name!=='string'||typeof t.role!=='string'||!Number.isFinite(t.volume)||!Number.isFinite(t.offset))throw Error();
      const buffer=await readAudio(t.data,t.scale),tr=track(t.name,t.role,buffer,clamp(t.volume,0,1.5),!!t.mute,t.offset);
      tr.solo=!!t.solo;tr.master=!!t.master;tr.blank=!!t.blank;tr.color=typeof t.color==='string'?t.color:null;tr.guide=!!t.guide;tr.pan=Number.isFinite(t.pan)?clamp(t.pan,-100,100):0;
      let rawRegions=t.regions;
      if(rawRegions!=null){
        if(!Array.isArray(rawRegions)||rawRegions.length>10000)throw Error();
        rawRegions=await Promise.all(rawRegions.map(async c=>{
          if(!c||typeof c!=='object')throw Error();
          const out={...c};
          if(Object.hasOwn(out,'source')){
            if(version!==2||!Number.isSafeInteger(out.source))throw Error();
            out.source=await readAudio(out.source);
          }
          if(out.videoMap46!=null){
            if(version!==2||!Number.isSafeInteger(out.videoMap46.source))throw Error();
            out.videoMap46={...out.videoMap46,source:await readAudio(out.videoMap46.source)};
          }
          loadPitch(out,out.source||buffer);
          return out;
        }));
      }
      tr.regions=validatePieces(rawRegions,tr.buffer,info.duration,pitchCache);
      tr.automation=safeAutomation(t.automation,info.duration);
      if(typeof t.locked==='boolean')tr.locked=t.locked;
      if(tr.regions)tr.clipOrigin=Number.isFinite(t.clipOrigin)?t.clipOrigin:tr.offset;
      tr.autoTone={...autoToneDefaults(),midiOrigin:tr.clipOrigin??tr.offset,...(t.autoTone||{})};
      tr.rack=safeRack(t.rack);tr.comp=safeComp(t.comp);if(t.rack!=null&&!tr.rack)throw Error();
      tr.ccMap=safeCC42(t.ccMap);tr.lab45=t.lab45?labSafe45(t.lab45):null;tr.folder50=folderName50(t.folder50);tr.pluginPrint=safePrint42(t.pluginPrint);tr.fxBypass=!!t.fxBypass;tr.macro=safeTrackMacro(t.macro);tr.pluginChain=Array.isArray(t.pluginChain)?fxChainFor(t):null;
      tr.latencyMs=Number.isFinite(t.latencyMs)?clamp(t.latencyMs,-250,1000):0;
      if(Number.isFinite(t.smartAlignOffset)&&Math.abs(t.smartAlignOffset)<=3600)tr.smartAlignOffset=t.smartAlignOffset;
      tr.fitFollowsTrack=t.fitFollowsTrack===true;tr.bypassVoiceTools=t.bypassVoiceTools===true;
      tr.singer=t.singer;tr.polish=voiceEligible(tr)?vpSafe(t.polish):null;tr.voiceColor=voiceEligible(tr)?vcSafe(t.voiceColor):null;tr.voiceFit=voiceEligible(tr)?vfSafeFit(t.voiceFit):null;
      tr.profile=t.profile==='dry'?'dry':voiceById(t.profile)?.id||'';tracks.push(tr);
    }
    if(!info.freeTimeline&&!tracks[0].blank&&Math.abs(tracks[0].buffer.duration-info.duration)>.1)throw Error();
    if(info.fx?.rack!=null&&!safeRack(info.fx.rack))throw Error();
    parseLyrics(info.raw,info.duration);
    if(info.photo!=null&&!blobs[info.photo])throw Error();
    if(info.clip!=null&&!blobs[info.clip.data])throw Error();
    if(info.takes!=null&&(!Array.isArray(info.takes)||info.takes.some(t=>!t||!Number.isSafeInteger(t.track)||!tracks[t.track]||
       t.video!=null&&(!Number.isSafeInteger(t.video)||!blobs[t.video]))))throw Error();
    return {info,tracks:tracks.slice(0,info.tracks.length),allTracks:tracks,blobs};
  }catch{throw Error('工程文件不完整或格式不兼容，原工程已保留。')}
}
async function applyProjectData({info,tracks,allTracks,blobs},replaceId=null){
  newSession('open',replaceId);
  setSong({title:info.title,artist:String(info.artist),bpm:info.bpm,raw:info.raw,tracks,freeTimeline:info.freeTimeline===true,
    libraryId:librarySongs().find(s=>s.id===info.libraryId&&Math.abs(s.duration-info.duration)<.1&&s.title===info.title)?.id||null,
    tempoMap:info.tempoMap,beatOffset:Number.isFinite(info.beatOffset)?clamp(info.beatOffset,0,info.duration):0,
    mixProfile:info.mixProfile,mixScenes:projectMixScenes(info,allTracks),vocalPlan:info.vocalPlan,fx:safeFX(info.fx),fxBypass:!!info.fxBypass,demo:!!info.demo,duration:info.duration,time:clamp(Number(info.time)||0,0,info.duration),
    key:typeof info.key==='string'?info.key:null,scale:info.scale==='minor'?'minor':info.scale==='major'?'major':null,keySource:info.keySource||'manual',keyConfidence:Number(info.keyConfidence)||0});
  await restoreProjectRuntime(info);
  if(!state.key)detectSongKey().catch(()=>{});
  const arm=Number.isSafeInteger(info.captureTrack)?tracks[info.captureTrack]:
    info.freeTimeline&&tracks.length===1?tracks[0]:null;
  if(arm?.blank&&!trackFrames(arm)&&!editLocked(arm))room.captureTrack=arm.id;
  const selected=Number.isSafeInteger(info.selectedClip?.track)?tracks[info.selectedClip.track]:null;
  if(selected){
    const id=info.selectedClip.id;
    room.selectedClip={track:selected.id,id:trackPieces(selected).some(c=>c.id===id)?id:null};
  }
  state.filter=info.filter;showLyrics();
  if(Array.isArray(info.takes))state.takes=info.takes.map(t=>({
    track:allTracks[t.track],video:t.video==null?null:blobs[t.video],
    serial:Number.isSafeInteger(t.serial)&&t.serial>0?t.serial:undefined,
    batch:Number.isSafeInteger(t.batch)&&t.batch>0?t.batch:undefined,
    cameraInfo:projectText(t.cameraInfo,240),videoMirror:t.videoMirror!==false,videoLead:Number.isFinite(t.videoLead)?clamp(t.videoLead,0,3):0,
    route:['left','right','pair'].includes(t.route)?t.route:'mono',channel:t.channel===1?1:0,
    createdAt:Number.isFinite(t.createdAt)&&t.createdAt>0?t.createdAt:null,device:projectText(t.device,200),
    latencyMs:Number.isFinite(t.latencyMs)?clamp(t.latencyMs,-250,1000):allTracks[t.track].latencyMs,
    captureReport:safeCaptureReport(t.captureReport),devices:safeProjectDevices(t.devices),calibration:safeProjectCalibration(t.calibration),
    mix:safeTakeMix(t.mix,info.duration)
  }));
  // Older files cannot tell an explicit first-lane click from automatic batch focus.
  // Restore batch focus only when the saved selection still owns the newest take.
  if(selected&&info.selectedClip.autoTake===true&&room.selectedClip.id!=null&&
     state.takes.find(k=>tracks.includes(k.track))?.track===selected)room.selectedClip.autoTake=true;
  $('takesBtn').classList.toggle('ready',state.takes.length>0);
  if(Array.isArray(info.region)&&info.region.length===2&&info.region.every(Number.isFinite))state.lastRegion=info.region;
  if(Array.isArray(info.punch)&&info.punch.length===2&&info.punch.every(Number.isFinite)&&info.punch[0]>=0&&info.punch[1]<=state.duration&&info.punch[1]-info.punch[0]>=.2)room.range=info.punch;
  if(info.crop)state.crop={x:clamp(+info.crop.x||0,0,100),y:clamp(+info.crop.y||0,0,100),zoom:clamp(+info.crop.zoom||100,100,190)};
  try{
    if(info.photo!=null)await useMedia(blobs[info.photo]);
    else applyAlbumCover();
    if(info.clip)await useMedia(blobs[info.clip.data],Number(info.clip.start)||0,!!info.clip.mirror,allTracks[info.clip.track]);
  }catch{projects.session.routeNotice=[projects.session.routeNotice,'附带画面无法载入，录音和混音已保留。'].filter(Boolean).join(' ')}
  $('panel').close();toast('工程已打开 · '+tracks.length+' 条音轨');
}
