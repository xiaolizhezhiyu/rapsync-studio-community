// Noise floor measurement on the source, before effects and fader.
// Analyze channels independently, so phase cancellation cannot erase a word.
async function scanQuiet63(t,c,active){
  const b=pieceSource(t,c),sr=b.sampleRate,hop=Math.max(1,Math.round(sr*.005));
  const pcm=Array.from({length:b.numberOfChannels},(_,i)=>b.getChannelData(i));
  const peaks=new Float32Array(Math.ceil(c.frames/hop)),rms=new Float32Array(peaks.length);
  let last=performance.now();
  for(let j=0;j<peaks.length;j++){
    const a=hop*j,end=Math.min(c.frames,a+hop),begin=c.from+(c.reverse?c.frames-end:a);
    let max=0,power=0;
    for(const ch of pcm){
      let sum=0;
      for(let i=begin;i<begin+end-a;i++){
        const v=ch[i];sum+=v*v;max=Math.max(max,Math.abs(v));
      }
      power=Math.max(power,sum/(end-a));
    }
    peaks[j]=max;rms[j]=Math.sqrt(power);
    if(!(j%256)&&performance.now()-last>11){
      await new Promise(ok=>setTimeout(ok,0));if(!active())return null;last=performance.now();
    }
  }
  return {peaks,rms,sr,hop,frames:c.frames};
}
function quietWindows63(scan,db,minimum,margin){
  const {sr,hop,peaks,rms,frames}=scan,level=10**(db/20);
  const spans=[],pad=Math.round(margin*sr/1000);
  let from=-1;
  for(let i=0;i<=rms.length;i++){
    // Short transients can be much louder than the RMS of their window.
    if(i<rms.length&&rms[i]<level&&peaks[i]<level*3.5){
      if(from<0)from=i*hop;continue;
    }
    if(from<0)continue;
    const end=Math.min(frames,i*hop);
    const a=from+(from>0?pad:0),b=end-(end<frames?pad:0);
    if(end-from>=minimum*sr/1000&&b-a>=sr*.01)spans.push({a,b,remove:true});
    from=-1;
  }
  return spans;
}
function keepAudio63(c,windows,fade,startId){
  let at=0,id=startId;
  const out=[];
  function keep(end){
    if(end<=at)return;
    const piece=regionSlice(c,at,end);
    if(out.length)piece.id=id++;
    const width=Math.min(fade,Math.floor(piece.frames/3));
    if(at>0&&width&&!piece.fadeIn){piece.fadeIn=width;delete piece.fadeInSkip}
    if(end<c.frames&&width&&!piece.fadeOut){piece.fadeOut=width;delete piece.fadeOutSkip}
    out.push(piece);
  }
  for(const w of windows)if(w.remove){keep(w.a);at=w.b}
  keep(c.frames);return out;
}
async function openSilence63(){
  const chosen=getClipSelection();if(!chosen?.c||editLocked(chosen.t))return;
  const {t,c}=chosen,sr=t.buffer.sampleRate,project=projects.session,parts=t.regions;
  pause();closeClipMenu();
  const params=[['threshold','静音阈值',-75,-18,-47,'dBFS'],['minimum','最短停顿',40,1200,180,'ms'],
    ['margin','保留字头和尾音',0,200,38,'ms'],['fade','切口淡化',0,30,5,'ms']];
  modal('去静音','<section id="strip63"><div class="s63-stats"><strong>'+esc(c.label||t.name)+'</strong><span id="silenceCount63">分析干声中…</span></div>'+
    '<div class="s63-plot"><canvas id="silenceWave63" aria-label="点击红色停顿可保留或移除该段"></canvas><div class="s63-keys"><small>浅绿 · 保留　　浅红 · 移除　　点击色块切换</small><small>'+timeText(pieceStart(t,c))+' – '+timeText(pieceEnd(t,c))+'</small></div></div>'+
    '<div class="s63-levels">'+params.map(([id,name,min,max,value,unit])=>'<label>'+name+'<output id="val63'+id+'">'+value+' '+unit+'</output><input type="range" id="sil63'+id+'" min="'+min+'" max="'+max+'" value="'+value+'"></label>').join('')+'</div>'+
    '<div id="silenceList63"></div><p class="hint" id="silenceNote63">根据原始音量检测。只移除选中的安静区间，人声保留在原来的时间位置。应用前请检查轻声和换气。</p>'+
    '<div class="s63-foot"><button class="chip" id="quietReset63">恢复推荐</button><button class="secondary" id="quietCancel63">取消</button><button class="primary" id="quietApply63" disabled>应用剪辑</button></div></section>',true);
  const host=$('strip63'),canvas=$('silenceWave63'),apply=$('quietApply63');
  const active=()=>host.isConnected&&$('panel').open&&project===projects.session&&state.tracks.includes(t)&&t.regions===parts;
  const num=id=>+$('sil63'+id).value;
  let scan,windows=[],kept=[],protectedSpans=[],raf=0;
  function plot(){
    if(!active()||!scan)return;
    const dpr=Math.min(2,devicePixelRatio||1),w=canvas.width=Math.max(2,Math.round(canvas.clientWidth*dpr)),h=canvas.height=Math.max(2,Math.round(canvas.clientHeight*dpr));
    const g=canvas.getContext('2d'),x=frame=>w*frame/c.frames;
    g.fillStyle='#111b23';g.fillRect(0,0,w,h);
    g.fillStyle='#a2f1cc';const n=scan.peaks.length;
    for(let i=0;i<w;i++){
      let peak=0;
      for(let f=Math.floor(i*n/w);f<Math.ceil((i+1)*n/w)&&f<n;f++)peak=Math.max(scan.peaks[f],peak);
      const amp=Math.max(1,Math.min(1,Math.sqrt(peak)*1.23)*h*.45);g.fillRect(i,h/2-amp,1,2*amp);
    }
    for(const win of windows){
      g.fillStyle=win.remove?'#e5858170':'#87e5ca23';g.fillRect(x(win.a),0,Math.max(1,x(win.b)-x(win.a)),h);
      g.fillStyle=win.remove?'#ff9e94':'#8dd4bf';g.fillRect(x(win.a),h-4,Math.max(1,x(win.b)-x(win.a)),4);
    }
  }
  function render(){
    if(!active()||!scan)return;
    const removals=windows.filter(w=>w.remove),cut=removals.reduce((n,w)=>n+w.b-w.a,0);
    kept=keepAudio63(c,windows,Math.round(num('fade')*sr/1000),nextPieceNumber(trackPieces(t)));
    const bad=!kept.length||!cut||kept.length+trackPieces(t).length>10001;
    $('silenceCount63').textContent=!kept.length?'整段低于阈值，请降低阈值':!cut?'没有选中要移除的停顿':
     bad?'片段过多，请增加最短停顿':removals.length+' 处 · 移除 '+(cut/sr).toFixed(2)+' 秒 · 保留 '+kept.length+' 段';
    apply.disabled=bad;
    const list=$('silenceList63'),top=list.scrollTop;
    list.innerHTML=windows.slice(0,300).map((v,i)=>'<button class="sil63-item" data-quiet63="'+i+'" aria-pressed="'+v.remove+'">'+
      (v.remove?'移除 ':'保留 ')+timeText(pieceStart(t,c)+v.a/sr)+' · '+((v.b-v.a)/sr).toFixed(2)+'s</button>').join('')+
      (windows.length>300?'<small>其余区间可在上方波形切换。</small>':'');
    list.scrollTop=top;plot();
  }
  function refresh(){
    if(!scan||!active())return;
    windows=quietWindows63(scan,num('threshold'),num('minimum'),num('margin'));
    // Changing a threshold can split or merge candidates. A breath explicitly
    // kept by the singer must stay protected even if it disappears temporarily.
    let i=0;
    for(const win of windows){
      while(i<protectedSpans.length&&protectedSpans[i].b<=win.a)i++;
      if(i<protectedSpans.length&&protectedSpans[i].a<win.b)win.remove=false;
    }
    render();
  }
  function toggle(v){
    if(!v)return;
    v.remove=!v.remove;
    if(!v.remove){
      protectedSpans.push({a:v.a,b:v.b});protectedSpans.sort((x,y)=>x.a-y.a);
    }else{
      protectedSpans=protectedSpans.flatMap(p=>{
        if(p.b<=v.a||p.a>=v.b)return [p];
        const pieces=[];
        if(p.a<v.a)pieces.push({a:p.a,b:v.a});
        if(p.b>v.b)pieces.push({a:v.b,b:p.b});
        return pieces;
      });
    }
    render();
  }
  canvas.onclick=e=>{const rect=canvas.getBoundingClientRect(),at=(e.clientX-rect.left)*c.frames/rect.width;toggle(windows.find(v=>at>=v.a&&at<v.b))};
  $('silenceList63').onclick=e=>{const b=e.target.closest('[data-quiet63]');if(b)toggle(windows[+b.dataset.quiet63])};
  $('quietCancel63').onclick=closePanel;
  $('quietReset63').onclick=()=>{protectedSpans=[];for(const [id,,,v,unit] of params){$('sil63'+id).value=v;$('val63'+id).value=v+' '+unit}refresh()};
  for(const [id,,,,unit] of params)$('sil63'+id).oninput=()=>{
    $('val63'+id).value=num(id)+' '+unit;
    if(id==='fade')render();else refresh();
  };
  apply.onclick=()=>{
    if(!active()||apply.disabled||state.recording||state.busy||editLocked(t))return;
    try{
      const map=new Map([[t,trackPieces(t).flatMap(p=>p.id===c.id?kept:[p])]]);
      possible63(map);closePanel();apply63('移除静音区间',map,kept.map(p=>({t,c:p})));
      toast('已保留 '+kept.length+' 个片段 · 原音源未改动');
    }catch(err){if(active())$('silenceNote63').textContent=err.message;else toast(err.message)}
  };
  const ro=new ResizeObserver(()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(plot)});ro.observe(canvas);
  $('panel').addEventListener('close',()=>{ro.disconnect();cancelAnimationFrame(raf)},{once:true});
  try{scan=await scanQuiet63(t,c,active);refresh()}
  catch(err){if(active())$('silenceNote63').textContent=err.message}
}
