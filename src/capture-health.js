// Diagnostic facts belong to one take, including when loop recording keeps the
// driver alive. Never count a silent sample as missing or infer input loss from
// a render underrun. No scanning, allocation or logging on the audio thread.
function captureDelta(before,after){
  if(!before||!after)return null;
  const input=!!before.input&&before.input===after.input;
  const output=!!before.output&&before.output===after.output;
  return {drops:input?(after.drops-before.drops)>>>0:0,
    gaps:input?(after.gaps-before.gaps)>>>0:0,xruns:output?(after.xruns-before.xruns)>>>0:0,
    inputChanged:before.input!==after.input,outputChanged:before.output!==after.output};
}
function captureReport(t,length,which,rate=ac.sampleRate){
  const from=t.startFrame+(t.captureShift||0);
  // Normal order is already chronological. A clock re-anchor can create
  // overlaps or out-of-order packets. Count the union once, without modifying
  // the packet order that assembleDry uses for overlapping samples.
  let chunks=t.chunks;
  if(chunks.some((v,i)=>i&&v.frame<chunks[i-1].frame))
    chunks=chunks.slice().sort((a,b)=>a.frame-b.frame);
  let tail=0,missing=0,first=null,longest=0;
  function gap(end){
    if(end<=tail)return;
    if(first===null)first=tail;
    missing+=end-tail;longest=Math.max(longest,end-tail);
  }
  for(const d of chunks){
    const samples=which?d.b:d.a;
    if(!samples?.length)continue;
    const start=d.frame-from,end=start+samples.length;
    if(end<=tail)continue;
    if(start>=length)break;
    gap(start);tail=Math.min(length,end);
    if(tail===length)break;
  }
  gap(length);
  return {rate,length,first,missing,longest,io:captureDelta(t.ioStart,t.ioEnd)};
}
// Inspect the final aligned dry PCM, never the cue mix. Yield intermittently
// on long recordings. Nothing is added to the real-time worklet.
function dryLevel62(pcm,from,to,stats){
  let {peak,squares,near,first}=stats;
  for(let i=from;i<to;i++){
    const x=pcm[i],a=Math.abs(x);
    if(!Number.isFinite(a))continue;
    if(a>peak)peak=a;
    squares+=x*x;
    if(a>=.999){if(first===null)first=i;near++}
  }
  Object.assign(stats,{peak,squares,near,first});
}
function finishLevel62(stats,length){
  const {peak,squares,near,first}=stats;
  return {peak,rms:Math.sqrt(squares/length),near,first};
}
function retroReport62(source,length,i,dry){
  const stats={peak:0,squares:0,near:0,first:null};
  dryLevel62(dry.getChannelData(0),0,length,stats);
  return {...captureReport(source,length,i,dry.sampleRate),level:finishLevel62(stats,length)};
}
async function checkDry62(audio){
  let yieldAt=performance.now()+12;
  for(const [ch,b] of audio.buffers.entries()){
    const pcm=b.getChannelData(0),stats={peak:0,squares:0,near:0,first:null};
    for(let i=0;i<pcm.length;i+=524288){
      dryLevel62(pcm,i,Math.min(pcm.length,i+524288),stats);
      if(i+524288<pcm.length&&performance.now()>yieldAt){
        await new Promise(ok=>setTimeout(ok,0));yieldAt=performance.now()+12;
      }
    }
    audio.reports[ch].level=finishLevel62(stats,pcm.length);
  }
}
function takeLevelNote62(reports){
  const warnings=[];
  for(const [i,r] of reports.entries()){
    if(!r?.level)continue;
    const {near,peak}=r.level,channel=reports.length>1?'输入 '+(i+1)+' ':'';
    if(near>=3)warnings.push(channel+'峰值接近满幅，建议调低输入增益，可在录音历史定位');
    else if(peak<.00032)warnings.push(channel+'几乎无声，请检查麦克风和通道选择');
    else if(peak<.008)warnings.push(channel+'输入偏轻，可适当靠近麦克风');
  }
  return warnings.join('。');
}
function safeCaptureReport(v){
  const valid=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
  if(!v||!valid(v.rate,384000)||v.rate<8000||!valid(v.length,v.rate*3600)||!v.length||
    !valid(v.missing,v.length)||!valid(v.longest,v.missing)||
    (v.missing?(!v.longest||!valid(v.first,v.length-v.missing)):v.first!==null))return;
  const io=v.io;
  if(io!=null&&(!['gaps','drops','xruns'].every(key=>valid(io[key],0xffffffff))||
    typeof io.inputChanged!=='boolean'||typeof io.outputChanged!=='boolean'))return;
  const lv=v.level;
  const level=lv&&Number.isFinite(lv.peak)&&lv.peak>=0&&lv.peak<=128&&Number.isFinite(lv.rms)&&lv.rms>=0&&lv.rms<=lv.peak+1e-6&&
    valid(lv.near,v.length)&&(lv.near?valid(lv.first,v.length-lv.near):lv.first===null)
    ?{peak:lv.peak,rms:lv.rms,near:lv.near,first:lv.first}:null;
  return {rate:v.rate,length:v.length,first:v.first,missing:v.missing,longest:v.longest,...(level?{level}:{}),
    io:io?{gaps:io.gaps,drops:io.drops,xruns:io.xruns,inputChanged:io.inputChanged,outputChanged:io.outputChanged}:null};
}
function takeHealthStatus(v){
  if(!v)return '';
  const io=v.io;
  if(v.missing>=v.rate*.005||io?.gaps||io?.drops||io?.inputChanged)return 'input';
  if(io?.xruns||io?.outputChanged)return 'monitor';
  return 'ok';
}
function takeHealthMarkup(take,index){
  const v=take.captureReport,status=takeHealthStatus(v);
  if(!status)return '';
  const bits=[],io=v.io,ms=n=>(n*1000/v.rate).toFixed(1)+' ms';
  if(v.missing){
    bits.push('未收到采样 '+ms(v.missing),'首处 '+timeText(v.first/v.rate));
    if(v.longest!==v.missing)bits.push('最长 '+ms(v.longest));
  }else if(status!=='ok')bits.push('干声采样覆盖完整');
  else bits.push(v.io?'未检测到采样缺口或设备中断':'未检测到采样缺口');
  if(io?.inputChanged)bits.push('录音设备连接变化');
  if(io?.gaps)bits.push('输入中断 '+io.gaps+' 次');
  if(io?.drops)bits.push('输入缓冲丢失 '+io.drops+' 帧');
  if(io?.outputChanged)bits.push('监听设备连接变化');
  if(io?.xruns)bits.push('监听欠载 '+io.xruns+' 次');
  const level=v.level,db=x=>x>1e-7?(20*Math.log10(x)).toFixed(1):'−∞';
  if(level){
    bits.push('峰值 '+db(level.peak)+' dBFS','平均 RMS '+db(level.rms)+' dBFS');
    if(level.near)bits.push('接近满幅 '+level.near+' 个采样，首处 '+timeText(level.first/v.rate));
    else if(level.peak<.00032)bits.push('几乎无声，请检查输入');
    else if(level.peak<.008)bits.push('输入偏轻');
  }
  const label=status==='input'?'建议回听':status==='monitor'?'检查监听':v.missing?'微小缺口':'录音连续';
  return '<div class="takeHealth" data-health="'+status+'"><b>'+label+'</b><span>'+esc(bits.join(' · '))+'</span>'+
    (level?.near?'<button class="chip" data-take-hot="'+index+'" title="移至首个接近满幅的位置前半秒，不会自动播放">定位峰值</button>':'')+
    (v.missing?'<button class="chip" data-take-gap="'+index+'" title="将干声播放器移至首个缺口前半秒，不会自动播放">定位缺口</button>':'')+'</div>';
}
function bindTakeHealth(takes){
  for(const button of all('[data-take-gap],[data-take-hot]')){
    const hot=button.dataset.takeHot;
    const v=takes[Number(hot??button.dataset.takeGap)]?.captureReport;
    const audio=button.closest('.take').querySelector('audio');
    button.onclick=()=>{
      if(!v||!audio)return;
      const at=Math.max(0,(hot!=null?v.level.first:v.first)/v.rate-.5);
      const seek=()=>{audio.currentTime=at;audio.focus()};
      if(audio.readyState>=1)seek();
      else{
        audio.onloadedmetadata=()=>{audio.onloadedmetadata=null;seek()};
        audio.preload='metadata';audio.load();
      }
    };
  }
}
