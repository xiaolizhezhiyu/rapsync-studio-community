// One multichannel offline pass per block. The master meter and the stem
// writer share the exact same sources, sidechains, faders and post-FX taps.
function busWarm64(cfg,tracks){
  const tail=tail64(cfg);
  let warm=Math.max(3,tail);
  for(const t of tracks){
    if(!hasTrackFX(t))continue;
    const rack=rackForTrack(t);
    const seconds=rack?rackRenderLead(rack,state.bpm).seconds:240/state.bpm;
    warm=Math.max(warm,tail+Math.max(2.5,seconds+.25));
  }
  return warm;
}
async function busBlock64(cfg,tracks,keys,start,skip,frames,includeReturns,validate){
  const side=tracks.filter(t=>t.volume>0);
  const rate=48000,end=start+(skip+frames)/rate,channels=2*(1+keys.length+(includeReturns?2:0));
  const ctx=new OfflineAudioContext(channels,skip+frames,rate);
  const merge=ctx.createChannelMerger(channels),master=ctx.createGain(),graphs=[];
  master.channelCount=2;master.channelCountMode='explicit';
  merge.connect(ctx.destination);
  const tap=(input,index)=>{
    const split=ctx.createChannelSplitter(2);input.connect(split);
    split.connect(merge,0,index*2);split.connect(merge,1,index*2+1);
  };
  const graph=cfg.on?mix40Build(ctx,master,cfg,false,keys):null;
  const groups=graph?.inputs||{};
  tap(master,0);
  keys.forEach((k,i)=>{
    if(!graph){
      groups[k]=ctx.createGain();groups[k].channelCount=2;groups[k].channelCountMode='explicit';
      groups[k].connect(master);
    }
    tap(graph?graph.taps[k]:groups[k],i+1);
  });
  if(includeReturns)for(const [i,k] of ['verb','echo'].entries()){
    if(graph?.taps[k])tap(graph.taps[k],1+keys.length+i);
  }
  try{
    for(const t of tracks){
      if(!trackIntersects(t,start,end))continue;
      const src=ctx.createBufferSource(),gain=ctx.createGain(),when=Math.max(0,t.offset-start),songAt=Math.max(t.offset,start);
      src.buffer=bufferForTrack(t);gain.gain.value=t.volume;
      const v=wireTrack70(ctx,t,src,gain,{when,songAt,cfg,side,
        output:pre=>graph?graph.matrix.input(t,pre):groups[mix40Group(t,cfg)]||master});
      if(v)graphs.push(v);
      src.start(when,Math.max(0,start-t.offset));
    }
    const buffer=await ctx.startRendering();validate();return buffer;
  }finally{graph?.dispose();for(const g of graphs)g.dispose()}
}
// IEEE float WAV preserves summing headroom above 0 dBFS. A fact chunk
// describes the decoded frame count for readers of non-PCM WAV formats.
function floatHeader64(frames){
  const buf=new ArrayBuffer(56),v=new DataView(buf);
  function id(p,s){for(let j=0;j<s.length;j++)v.setUint8(p+j,s.charCodeAt(j))}
  id(0,'RIFF');v.setUint32(4,frames*8+48,true);id(8,'WAVEfmt ');
  v.setUint32(16,16,true);v.setUint16(20,3,true);v.setUint16(22,2,true);
  v.setUint32(24,48000,true);v.setUint32(28,384000,true);v.setUint16(32,8,true);v.setUint16(34,32,true);
  id(36,'fact');v.setUint32(40,4,true);v.setUint32(44,frames,true);
  id(48,'data');v.setUint32(52,frames*8,true);return buf;
}
async function renderStems64(start,end,progress=()=>{},validate=()=>{}){
  const rate=48000,first=Math.round(start*rate),total=Math.round((end-start)*rate);
  if(!Number.isFinite(first)||first<0||total<1||!Number.isSafeInteger(total)||end>state.duration+.00001)throw Error('请选择有效的导出范围。');
  const cfg=mix40Safe(state.fxBypass||!state.fx?.mix40?{on:false}:state.fx.mix40);
  const {routed:tracks}=planTracks70(state.tracks.filter(autoGroup64),cfg);
  const keys=mix40Keys.filter(k=>tracks.some(t=>mix40Group(t,cfg)===k));
  if(!keys.length)throw Error('请打开至少一条正式音轨。导音、参考轨与导入的成品不参与总线分轨。');
  const outs=['master',...keys,...(cfg.on?['verb','echo']:[])];
  if((total*8+256)*outs.length>0xffffffff-65536)throw Error('总线分轨将超过 4 GB，请缩短选区后分段导出。');
  for(const t of tracks){validate();await prepareTrackAudio(t)}
  const warm=busWarm64(cfg,tracks),block=rate*12;
  const chunks=outs.map(()=>[floatHeader64(total)]),peaks=outs.map(()=>0);
  for(let i=0;i<total;i+=block){
    validate();
    const n=Math.min(block,total-i),at=first+i;
    const skip=at-Math.max(0,Math.floor((at-warm*rate)/128)*128);
    const b=await busBlock64(cfg,tracks,keys,(at-skip)/rate,skip,n,true,validate);
    for(let p=0;p<outs.length;p++){
      const l=b.getChannelData(2*p),r=b.getChannelData(2*p+1);
      const out=new Float32Array(n*2);let peak=peaks[p];
      for(let j=0;j<n;j++){
        const a=l[skip+j],d=r[skip+j];
        out[2*j]=a;out[2*j+1]=d;peak=Math.max(peak,Math.abs(a),Math.abs(d));
      }
      if(!Number.isFinite(peak))throw Error('检测到无效采样，已停止写入。');
      peaks[p]=peak;chunks[p].push(new Blob([out]));
    }
    progress(.92*(i+n)/total);await delayTask();
  }
  validate();
  if(!peaks.some(v=>v>1e-8))throw Error('选区内所有总线都没有信号，请检查推子、静音和导出范围。');
  const names={master:'00 Master Reference',lead:'01 Lead',harmony:'02 Harmony',adlib:'03 Ad-lib',bed:'04 Backing',verb:'05 Reverb Return',echo:'06 Delay Return'};
  const files=outs.map((k,i)=>[names[k]+'.wav',new Blob(chunks[i],{type:'audio/wav'})]);
  const manifest={sampleRate:rate,format:'IEEE float 32 LE',startFrame:first,frames:total,
    buses:cfg,files:outs.map((k,i)=>({name:names[k]+'.wav',peak:peaks[i],reference:k==='master'})),
    routing:tracks.map(t=>({name:t.name,group:mix40Group(t,cfg),route:storedRoute64(t.route64)}))};
  files.push(['Routing.json',new Blob([JSON.stringify(manifest,null,2)])],['Readme.txt',new Blob([
    '合拍 · 总线分轨  /  48 kHz · Stereo · 32-bit float\r\n',
    '所有文件从选区起点对齐。00 是经过母带处理的对照文件，请勿与其他分轨叠加。\r\n',
    '01–04 为有输入的分组直达声，包含轨道与分组效果。05、06 是开启总线时单独输出的两路纯湿声。\r\n',
    '分组与返回位于母带宽度、压缩和限幅之前，相加后与母带对照可以不同。保留浮点余量，不逐轨归一化。\r\n',
    '不含导音、参考轨、导入的成品或耳机监听设置。请留出足够的尾音时间。'
  ])]);
  return {files,manifest};
}
async function exportBuses64(){
  const {start,end}=checkRange(),session=projects.session,rev=session?.rev;
  const status=$('renderStatus'),stop=$('abortRender'),before=stop.onclick;
  let cancelled=false;
  const check=()=>{if(cancelled||session!==projects.session||session?.rev!==rev)throw Error('已停止导出，工程未改动。')};
  const progress=n=>{$('renderProgress').value=n;$('progressText').textContent='总线分轨 · '+Math.round(n*100)+'%'};
  status.hidden=false;stop.disabled=false;stop.onclick=()=>{cancelled=true;stop.disabled=true};progress(0);
  try{
    const {files}=await renderStems64(start,end,progress,check);
    progress(.94);const zip=await storeZip(files,check);check();progress(1);
    await download(zip,state.title+'_总线分轨.zip');
  }finally{stop.onclick=before;status.hidden=true}
}
