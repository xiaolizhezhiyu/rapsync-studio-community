const MB=Mediabunny;
function cover(c,image,x,y,w,h,mirror=false){
  const sw=image.videoWidth||image.naturalWidth||image.width,sh=image.videoHeight||image.naturalHeight||image.height;
  if(!sw||!sh)return;
  const crop=state.crop||{x:50,y:42,zoom:100};
  const factor=Math.max(w/sw,h/sh)*(crop.zoom||100)/100;
  c.save();c.translate(x+(mirror?w:0),y);if(mirror)c.scale(-1,1);
  c.drawImage(image,(sw-w/factor)*(mirror?100-crop.x:crop.x)/100,(sh-h/factor)*crop.y/100,w/factor,h/factor,0,0,w,h);c.restore();
}
function barShape(c,x,y,w,h){c.beginPath();c.roundRect(x,y,w,h,w*.5);c.fill()}
function paintFilm(canvas,t,opt,frame=null){
  const vertical=opt.vertical;
  const W=vertical?1080:1920,H=vertical?1920:1080;
  const c=canvas.getContext('2d',{alpha:false});
  c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
  c.globalAlpha=1;c.fillStyle='#0c0d0f';c.fillRect(0,0,W,H);
  const w=vertical?1080:834,h=vertical?1090:1080;
  cover(c,frame||$('portrait'),0,0,w,h,frame&&state.clip?.mirror);
  const g=c.createLinearGradient(0,h*.54,0,h);
  g.addColorStop(0,'#0c0d0f00');g.addColorStop(.72,vertical?'#0c0d0f9a':'#0c0d0f55');g.addColorStop(1,vertical?'#0c0d0f':'#07080ae8');
  c.fillStyle=g;c.fillRect(0,0,w,h);
  if(!vertical){
    const blend=c.createLinearGradient(w*.82,0,w,0);blend.addColorStop(0,'#0c0d0f00');blend.addColorStop(1,'#0c0d0f');
    c.fillStyle=blend;c.fillRect(w*.82,0,w*.18+1,h);
  }
  const font=(size,weight=700)=>{c.font=weight+' '+size+'px "Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif'};
  c.textBaseline='middle';c.textAlign='left';
  if(opt.title){
    const y=vertical?907:941;
    c.fillStyle='#c2fc52';
    for(let j=0;j<5;j++){
      const height=12+Math.abs(Math.sin((t*state.bpm/60*2+j*.27)*Math.PI))*30;
      barShape(c,72+10*j,y-height/2,6,height);
    }
    font(vertical?52:54,800);c.fillStyle='#fff';c.fillText(state.title,145,y,w-232);
  }
  const list=opt.groups,idx=lineAt(t,list);
  const now=list[idx],next=list[idx+1];
  const leadTime=now&&next?Math.min(.27,(next.time-now.time)*.45):.23;
  const phase=next?clamp(1-(next.time-t)/leadTime,0,1):0;
  const pos=idx+phase*phase*(3-2*phase);
  const gap=vertical?131:136,center=vertical?1340:529,tx=vertical?90:950;
  const maxWidth=W-tx-(vertical?115:110);
  c.save();c.beginPath();c.rect(vertical?0:858,vertical?1020:0,vertical?W:W-858,H);c.clip();
  for(let i=Math.max(0,idx-5);i<=Math.min(idx+5,list.length-1);i++){
    const d=i-pos,dist=Math.abs(d),y=center+d*gap;
    if(y<(vertical?1020:24)||y>H-(vertical?115:24))continue;
    const line=list[i],lead=line.parts[0],active=i===idx,other=line.parts.slice(1);
    const prominence=Math.max(0,1-dist);
    const opacity=active?1:clamp(.67-.128*dist,0,.69)*clamp((vertical?2.9:4.1)-dist,0,1);
    const size=(vertical?49:47)+prominence*(vertical?13:15);
    const currentColor=color(lead.role);
    const yMain=y-(other.length?21:0);
    font(size,active?850:700);c.globalAlpha=opacity;c.fillStyle=active?currentColor:'#f2f2f5';
    c.fillText(lead.text,tx,yMain,maxWidth);
    if(active){
      for(let k=0;k<4;k++){
        const height=12+(k===1?35:24)*Math.abs(Math.sin(7*t+k*.9));
        barShape(c,tx-52+10*k,yMain-height/2,6,height);
      }
    }
    if(other.length){
      font(34,650);let x=tx;
      const widths=other.map(p=>c.measureText(p.text).width+32);
      const factor=Math.min(1,maxWidth/widths.reduce((a,b)=>a+b,0));
      for(let k=0;k<other.length;k++){
        const part=other[k];c.fillStyle=color(part.role);
        c.fillText(part.text,x,y+39,Math.max(1,(widths[k]-18)*factor));x+=widths[k]*factor;
      }
    }
  }
  c.restore();
  c.globalAlpha=1;
}
function videoOptions(){
  const vertical=$('layout').value==='vertical',hd=+$('quality').value;
  const start=+$('from').value,end=+$('until').value;
  return {vertical,width:vertical?hd:hd*16/9,height:vertical?hd*16/9:hd,start,end,title:$('filmTitle').checked,groups:$('hideWords')?.checked?[]:$('filmRoles').checked?state.shown:state.groups};
}
function paintPreview(){
  const canvas=$('filmPreview');if(!canvas)return;
  const opt=videoOptions();
  canvas.width=opt.vertical?360:640;canvas.height=opt.vertical?640:360;
  const cursor=$('filmCursor'),at=cursor?+cursor.value:(state.time>=opt.start&&state.time<opt.end?state.time:opt.start);
  const t=clamp(at,0,Math.max(0,state.duration-.001));
  if(cursor){
    const percent=n=>(clamp(n/Math.max(.001,state.duration),0,1)*100)+'%';
    cursor.style.setProperty('--in',percent(opt.start));cursor.style.setProperty('--out',percent(Math.max(opt.start,opt.end)));
    $('filmClock').value=stamp(at).slice(1,-1);cursor.setAttribute('aria-valuetext',$('filmClock').value);
    $('filmStartMark').disabled=state.busy||at>=opt.end;
    $('filmEndMark').disabled=state.busy||at<=opt.start;
    $('filmJumpIn').textContent=stamp(opt.start).slice(1,-1);$('filmJumpOut').textContent=stamp(opt.end).slice(1,-1);
  }
  const v=$('clip'),clip=state.clip,local=clipVideoTime(clip,t),inside=local!=null;
  if(inside&&Math.abs(v.currentTime-local)>.06){
    v.onseeked=()=>{v.onseeked=null;if($('filmPreview'))paintPreview()};
    v.currentTime=local;
  }
  const video=inside&&v.readyState>=2?v:null;
  paintFilm(canvas,t,opt,video);
  $('filmSize').textContent=opt.width+' × '+opt.height+' · 30 fps · '+Math.max(0,opt.end-opt.start).toFixed(1)+' 秒';
}
function exportPanel(confirmed=false){
  if(confirmed!==true&&typeof live47!=='undefined'&&live47)return showLiveExport47();
  pause();
  const region=state.lastRegion;
  const selected=room.active&&room.range?.[1]>room.range?.[0]?room.range.slice():null;
  const max=roundTime(state.duration);
  modal('导出作品','<div class="stack filmExport"><div class="filmOptions"><div class="filmWatch"><div class="previewWrap"><canvas id="filmPreview" aria-label="视频构图预览"></canvas></div>'+
    '<div class="filmScan"><div class="between"><span>'+icon('clock')+'画面预览</span><output id="filmClock" for="filmCursor"></output></div>'+
    '<input id="filmCursor" type="range" min="0" max="'+max+'" step=".01" aria-label="预览视频位置">'+
    '<div class="between"><div><button id="filmStartMark" class="chip" title="把当前预览位置设为起点">设为起点</button><button id="filmJumpIn" class="link" title="预览起点"></button></div>'+
    '<div><button id="filmJumpOut" class="link" title="预览终点"></button><button id="filmEndMark" class="chip" title="把当前预览位置设为终点">设为终点</button></div></div></div></div>'+
    '<div class="stack filmSettings"><div class="filmName">'+icon('video')+'<b>'+esc(state.title)+'</b><span>'+state.tracks.length+' 轨</span></div><div class="row"><label class="field flex">画幅<select id="layout"><option value="wide">横屏 16:9</option><option value="vertical">竖屏 9:16</option></select></label><label class="field flex">清晰度<select id="quality"><option value="1080">1080p</option><option value="720">720p</option></select></label></div>'+
    '<label class="field">导出范围<select id="region">'+(region?'<option value="last">最近录制的片段</option>':'')+(selected?'<option value="selected">时间线选区</option>':'')+'<option value="all">整首歌曲</option><option value="here">从当前位置到结尾</option><option value="custom">自定义片段</option></select></label>'+
    '<div class="row"><label class="field flex">开始（秒）<input type="number" id="from" step="0.01" min="0" max="'+max+'" value="'+(region?.[0]||0)+'"></label><label class="field flex">结束（秒）<input type="number" id="until" step="0.01" min="0" max="'+max+'" value="'+(region?.[1]||max)+'"></label></div>'+
    '<div class="row wrapRow"><label class="inline hint"><input type="checkbox" id="filmTitle" checked>显示歌名</label><label class="inline hint"><input type="checkbox" id="hideWords">隐藏歌词与提示</label>'+(state.filter?'<label class="inline hint"><input type="checkbox" id="filmRoles" checked>仅当前声部歌词</label>':'<input type="checkbox" id="filmRoles" hidden>')+'</div>'+
    (state.tracks.some(t=>t.guide)?'<div class="row wrapRow"><label class="inline hint"><input type="checkbox" id="excludeGuides" '+(state.tracks.some(voiceEligible)?'checked':'')+'>混音与视频排除导唱、导音</label></div>':'')+'</div></div>'+
    '<details id="delivery66"><summary>成品音质 · 48 kHz 立体声</summary><div class="row wrapRow">'+
    '<label class="field flex">峰值保护<select id="limit66"><option value="linked">局部限幅 · 沿用工程</option>'+
    (mix40SideConfig(null)?.on?'<option value="clean">透明母带 · 替代软削波</option>':'')+
    '<option value="trim">整体衰减 · 保留动态</option></select></label>'+
    '<label class="field flex">混音 WAV<select id="depth66"><option value="24">24 位 PCM · 三角抖动</option><option value="32">32 位浮点 · 后期制作</option></select></label></div>'+
    '<p class="hint">峰值保护用于混音 WAV 和 MP4 编码前的音频。沿用母带上限，未启用母带时为 −1 dBTP。原始录音与分轨不受影响。</p></details>'+
    '<details id="cropTools" ><summary>调整画面取景</summary><div class="row wrapRow"><label>缩放<input id="cropZoom" type="range" min="100" max="190"></label><label>左右<input id="cropX" type="range" min="0" max="100"></label><label>上下<input id="cropY" type="range" min="0" max="100"></label><button class="chip" id="cropReset">复位</button></div></details>'+
    '<div class="stack" style="gap:5px"><strong id="filmSize"></strong><p class="hint">MP4 · H.264 + AAC，使用原速和当前混音，不包含操作界面。'+(state.cam?'摄像头正在预览，请先录制以使用相机画面。':state.clip?'人像视频以外的区间使用照片。':'使用当前封面或照片。')+'</p></div>'+
    '<div id="renderStatus" hidden><progress id="renderProgress" max="1" value="0"></progress><div class="between"><small id="progressText">准备中…</small><button class="link" id="abortRender">取消导出</button></div></div><div id="exportPreflight" class="exportPreflight" role="status" hidden></div>'+errBox+
    '<div class="foot" id="exportActions"><button id="preflight" class="chip" title="检查削波、响度和相位">导出前检查</button><button id="stems" class="chip" title="整首分轨打包，含静音轨，按偏移对齐到零点">分轨 ZIP</button><button id="busZip64" class="chip" title="导出选区的分组直达声、独立湿声和母带对照，48 kHz / 32 位浮点">总线 ZIP</button><button id="audioOnly" class="chip" title="导出选中范围的混音">混音 WAV</button><button id="render" class="primary" style="margin-left:auto">'+icon('download')+'导出 MP4</button></div><small>分轨 ZIP 保留全曲干声。总线 ZIP 按所选范围导出处理后的分组、独立效果返回与母带对照，排除导唱和导入的成品。</small></div>',true);
  const cursor=$('filmCursor');
  if(!region&&selected){$('from').value=selected[0];$('until').value=selected[1]}
  cursor.value=state.time>=+$('from').value&&state.time<+$('until').value?roundTime(state.time):+$('from').value;
  cursor.oninput=paintPreview;
  const clearCheck=()=>{$('exportPreflight').hidden=true;if($('err'))$('err').textContent=''};
  for(const id of ['from','until','region','excludeGuides','limit66','depth66'])$(id)?.addEventListener('input',clearCheck);
  const mark=id=>{if(state.busy)return;clearCheck();$(id).value=cursor.value;$('region').value='custom';paintPreview()};
  $('filmStartMark').onclick=()=>mark('from');$('filmEndMark').onclick=()=>mark('until');
  $('filmJumpIn').onclick=()=>{cursor.value=$('from').value||0;paintPreview()};
  $('filmJumpOut').onclick=()=>{cursor.value=$('until').value||max;paintPreview()};
  $('region').onchange=e=>{
    clearCheck();
    const r=e.target.value;
    if(r==='custom')return;
    const bounds=r==='last'?region:r==='selected'?selected:null;
    $('from').value=bounds?bounds[0]:r==='here'?roundTime(state.time):0;
    $('until').value=bounds?bounds[1]:max;cursor.value=$('from').value;paintPreview();
  };
  for(const f of ['layout','quality','from','until','filmTitle','filmRoles'])$(f).oninput=()=>{if(['from','until'].includes(f)){$('region').value='custom';if($(f).value)cursor.value=$(f).value}paintPreview()};
  if($('hideWords'))$('hideWords').onchange=paintPreview;
  const defaults={x:50,y:42,zoom:100};
  state.crop={...defaults,...state.crop};
  const cropInputs={x:$('cropX'),y:$('cropY'),zoom:$('cropZoom')};
  const refreshCrop=()=>{
    for(const [key,el] of Object.entries(cropInputs)){
      el.value=state.crop[key];rangeFill(el);
      el.oninput=()=>{state.crop[key]=+el.value;rangeFill(el);paintPreview()};
    }
    paintPreview();
  };
  $('cropReset').onclick=()=>{state.crop={...defaults};refreshCrop()};
  $('panel').addEventListener('close',()=>{$('clip').onseeked=null;syncClip()},{once:true});
  refreshCrop();
  $('preflight').onclick=()=>action($('preflight'),runExportPreflight,'检查中…');
  $('stems').onclick=()=>action($('stems'),exportStems);
  $('busZip64').onclick=()=>action($('busZip64'),exportBuses64,'渲染中…');
  $('audioOnly').onclick=()=>action($('audioOnly'),async()=>{
    const {start,end}=checkRange(),float=$('depth66').value==='32';
    const audio=await mixAudio(start,end,!!$('excludeGuides')?.checked,null,$('limit66').value);
    await download(await deliveryWav66(audio,float),state.title+(float?'_混音_32f.wav':'_混音.wav'));
  });
  $('render').onclick=()=>action($('render'),renderFilm,'正在导出…');
}
function checkRange(){
  const opt=videoOptions();
  if(!$('from').value||!$('until').value||opt.start<0||opt.end<=opt.start||opt.end>state.duration+.001)throw Error('请选择有效的时间范围，结束时间须在歌曲时长内。');
  opt.end=Math.min(opt.end,state.duration);return opt;
}
async function runExportPreflight(){
  const box=$('exportPreflight');
  if(!box)return;
  box.hidden=true;
  const {start,end}=checkRange(),exclude=!!$('excludeGuides')?.checked,report={};
  const tracks=state.tracks.filter(t=>!exclude||!t.guide),solo=tracks.some(t=>trackFrames(t)&&t.solo);
  const enabled=tracks.filter(t=>!t.mute&&(t.volume>0||hasPre64(t,mix40SideConfig(null)))&&(!solo||t.solo));
  const empty=enabled.filter(t=>!trackFrames(t)),warnings=[];
  box.hidden=false;box.className='exportPreflight';box.textContent='正在合成所选范围…';
  let audio,readout;
  try{
    audio=await mixAudio(start,end,exclude,report,$('limit66').value);
    readout=await listeningMeter.inspect(audio,async fraction=>{
      box.textContent='正在检查真峰值和响度 · '+Math.floor(fraction*100)+'%';await delayTask();
    });
  }catch(e){
    box.className='exportPreflight warning';
    box.textContent='检查未完成 · '+(e.message||'请检查导出范围和音轨。');
    return;
  }
  const {peakDb,loudness,correlation,side,silent,short}=readout;
  if(empty.length)warnings.push('有 '+empty.length+' 条空轨不会发声，包括「'+empty.slice(0,3).map(t=>t.name).join('」「')+'」。');
  if(silent)warnings.push('当前范围没有可听声音。请检查选区、静音和独听设置。');
  if(side)warnings.push('只有'+side+'声道有声音，请核对输入通道和声像。');
  if(report.attenuation>.01)warnings.push('处理前真峰值 '+report.rawTruePeakDb.toFixed(1)+' dBTP，'+
    (report.mode==='trim'?'整体自动衰减 ':'局部自动衰减最多 ')+report.attenuation.toFixed(1)+' dB。'+
    (report.mode!=='trim'?'衰减超过 0.1 dB 的时长约 '+report.limitedSeconds.toFixed(2)+' 秒。':''));
  if(peakDb>-.3)warnings.push('真峰值接近或超过 0 dBTP，建议降低高电平轨道的音量。');
  if(loudness>-8)warnings.push('响度较高，建议确认强拍和人声是否保留了足够的动态。');
  if(!silent&&loudness<-28)warnings.push('响度较低，请检查人声和伴奏的整体电平。');
  if(correlation!=null&&correlation<.2)warnings.push('左右相位相关度较低，建议切到单声道检查低频和人声。');
  const metric=(label,value)=>'<div><small>'+label+'</small><b>'+value+'</b></div>';
  const shown=(value,unit)=>Number.isFinite(value)?value.toFixed(1)+' '+unit:'−∞';
  box.className='exportPreflight '+(warnings.length?'warning':'good');
  box.innerHTML='<div class="between wrapRow"><strong>导出检查 · '+(warnings.length?'需要留意':'通过')+'</strong><small>'+stamp(start).slice(1,-1)+' – '+stamp(end).slice(1,-1)+(exclude?' · 已排除导唱':'')+'</small></div>'+
    '<div class="preflightMeters">'+metric('真峰值',shown(peakDb,'dBTP'))+metric(short?'片段响度估算':'综合响度',shown(loudness,'LUFS'))+
    metric('相位相关度',side?'仅'+side+'声道':correlation==null?'—':(correlation>=0?'+':'')+correlation.toFixed(2))+'</div>'+
    (warnings.length?'<ul>'+warnings.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'<small>所选范围未发现明显过载、响度或相位问题。</small>');
  box.scrollIntoView({block:'nearest'});
  return {...readout,...report,warnings};
}
async function videoReader(clip,opt,count,fps){
  if(!clip||!videoInRange(clip,opt.start,opt.end))return null;
  const input=new MB.Input({source:new MB.BlobSource(clip.blob),formats:MB.ALL_FORMATS});
  try{
    const v=await input.getPrimaryVideoTrack();
    if(!v||!await v.canDecode())throw Error();
    const sink=new MB.CanvasSink(v,{poolSize:3,width:opt.vertical?opt.width:Math.round(opt.width*.45)});
    const first=await v.getFirstTimestamp();
    function* timestamps(){
      for(let i=0;i<count;i++){const local=clipVideoTime(clip,opt.start+i/fps);if(local!=null)yield local+first}
    }
    const iter=sink.canvasesAtTimestamps(timestamps());
    return {async next(t){
      if(clipVideoTime(clip,t)==null)return null;
      return (await iter.next()).value?.canvas||null;
    },async close(){try{await iter.return()}finally{input.dispose()}}};
  }catch{input.dispose();throw Error('无法解码人像视频。请重新录制，或更换为 H.264 视频。')}
}
async function filmBitrate66(){
  // Windows Media Foundation only exposes a subset of AAC-LC bitrates.
  // Ask the current WebCodecs backend before opening the output muxer.
  for(const bitrate of [256000,192000,160000,128000,96000]){
    try{
      const result=await AudioEncoder.isConfigSupported({
        codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2,bitrate
      });
      if(result.supported)return bitrate;
    }catch{/* Some backends reject unsupported profiles instead of returning false. */}
  }
  throw Error('当前设备不支持 48 kHz 立体声 AAC 编码，请先导出混音 WAV。');
}
async function renderFilm(){
  const opt=checkRange(),fps=30,duration=opt.end-opt.start,count=Math.ceil(duration*fps-.00001);
  if(!window.VideoEncoder||!window.AudioEncoder)throw Error('当前浏览器缺少视频编码功能，请用这台电脑上的 Edge 或 Chrome 打开。');
  const status=$('renderStatus'),progress=$('renderProgress'),text=$('progressText'),cancel=$('abortRender');
  let stopped=false,output,reader,success=false;
  cancel.disabled=false;cancel.onclick=()=>{stopped=true;cancel.textContent='正在取消…'};
  status.hidden=false;progress.value=0;text.textContent='正在合成音频…';status.scrollIntoView({block:'nearest'});
  const assertRunning=()=>{if(stopped)throw Error('已取消导出。')};
  try{
    const audio=await mixAudio(opt.start,opt.end,!!$('excludeGuides')?.checked,null,$('limit66').value);assertRunning();
    const cv=document.createElement('canvas');cv.width=opt.width;cv.height=opt.height;
    const target=new MB.BufferTarget();
    output=new MB.Output({format:new MB.Mp4OutputFormat({fastStart:'in-memory'}),target});
    const videoSrc=new MB.CanvasSource(cv,{codec:'avc',bitrate:Math.min(opt.width,opt.height)===1080?7500000:4200000,keyFrameInterval:2});
    const bitrate=await filmBitrate66();assertRunning();
    const audioSrc=new MB.AudioBufferSource({codec:'aac',bitrate});
    output.addVideoTrack(videoSrc,{frameRate:fps});output.addAudioTrack(audioSrc);
    reader=await videoReader(state.clip,opt,count,fps);
    await output.start();
    let audioError=null;
    const audioTask=audioSrc.add(audio).then(()=>audioSrc.close()).catch(e=>{audioError=e});
    for(let i=0;i<count;i++){
      assertRunning();if(audioError)throw audioError;
      const t=opt.start+i/fps;
      const img=reader?await reader.next(t):null;
      paintFilm(cv,t,opt,img);
      await videoSrc.add(i/fps,Math.min(1/fps,duration-i/fps));
      if(i%8===0||i===count-1){
        progress.value=(i+1)/count;
        text.textContent='正在生成视频 · '+Math.floor(progress.value*100)+'%';
        await delayTask();
      }
    }
    videoSrc.close();await audioTask;if(audioError)throw audioError;
    assertRunning();text.textContent='正在封装 MP4…';await output.finalize();assertRunning();
    const file=new Blob([target.buffer],{type:'video/mp4'});success=true;
    showFilm(file,opt);
  }catch(e){
    if(stopped||/区间|人像视频/.test(e.message))throw e;
    console.error(e);throw Error('视频生成失败。请尝试 720p 或使用新版 Edge、Chrome。'+e.message);
  }finally{
    if(!success&&output&&['started','pending'].includes(output.state))await output.cancel().catch(()=>{});
    if(reader)await reader.close().catch(()=>{});
    status.hidden=true;cancel.textContent='取消导出';
  }
}
function showFilm(blob,opt){
  const url=URL.createObjectURL(blob);
  const fileName=state.title+'_'+(opt.vertical?'竖屏':'横屏')+'.mp4';
  modal('视频已生成','<div class="stack"><video playsinline controls id="resultVideo"></video><p class="hint">'+opt.width+' × '+opt.height+' · MP4 · '+(blob.size/1048576).toFixed(1)+' MB</p><div class="foot"><button id="again" class="secondary">重新设置</button><a id="saveFilm" class="primary">'+icon('download')+'保存视频</a></div></div>',true);
  $('resultVideo').src=url;
  $('panel').addEventListener('close',()=>setTimeout(()=>URL.revokeObjectURL(url),60000),{once:true});
  $('again').onclick=exportPanel;
  $('saveFilm').href=url;
  if(nativeDesktop)$('saveFilm').onclick=e=>{e.preventDefault();download(blob,fileName)};
  $('saveFilm').download=fileName.replace(/[\\/:*?"<>|]/g,'_');
}
$('exportBtn').onclick=exportPanel;
