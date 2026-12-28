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
function safeCaptureReport(v){
  const valid=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
  if(!v||!valid(v.rate,384000)||v.rate<8000||!valid(v.length,v.rate*3600)||!v.length||
    !valid(v.missing,v.length)||!valid(v.longest,v.missing)||
    (v.missing?(!v.longest||!valid(v.first,v.length-v.missing)):v.first!==null))return;
  const io=v.io;
  if(io!=null&&(!['gaps','drops','xruns'].every(key=>valid(io[key],0xffffffff))||
    typeof io.inputChanged!=='boolean'||typeof io.outputChanged!=='boolean'))return;
  return {rate:v.rate,length:v.length,first:v.first,missing:v.missing,longest:v.longest,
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
  const label=status==='input'?'建议回听':status==='monitor'?'检查监听':v.missing?'微小缺口':'录音连续';
  return '<div class="takeHealth" data-health="'+status+'"><b>'+label+'</b><span>'+esc(bits.join(' · '))+'</span>'+
    (v.missing?'<button class="chip" data-take-gap="'+index+'" title="将干声播放器移至首个缺口前半秒，不会自动播放">定位缺口</button>':'')+'</div>';
}
function bindTakeHealth(takes){
  for(const button of all('[data-take-gap]')){
    const v=takes[Number(button.dataset.takeGap)]?.captureReport;
    const audio=button.closest('.take').querySelector('audio');
    button.onclick=()=>{
      if(!v||!audio)return;
      const at=Math.max(0,v.first/v.rate-.5);
      const seek=()=>{audio.currentTime=at;audio.focus()};
      if(audio.readyState>=1)seek();
      else{
        audio.onloadedmetadata=()=>{audio.onloadedmetadata=null;seek()};
        audio.preload='metadata';audio.load();
      }
    };
  }
}
