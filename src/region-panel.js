// The envelope editor works on a draft. Audition and cancellation leave
// the original immutable, while Apply records one undoable transaction.
function regionPanel(t,c){
  if(!c||editLocked(t)||state.busy||state.recording)return;
  pause();closeClipMenu();
  const source=pieceSource(t,c),sr=source.sampleRate,span=c.frames/sr;
  const draft={...c},start=pieceStart(t,c),clipName=c.label||t.name;
  let player=null,raf=0,seekAt=0,ticket=0,previewStart=0;
  const colors=['',...laneColors];
  modal('片段工具','<section id="regionPanel">'+
    '<div class="rgHeading"><input id="regionName" aria-label="片段名称" maxlength="32" placeholder="'+esc(t.name)+'" value="'+esc(c.label||'')+'"><div class="rgPalette">'+
    colors.map((v,i)=>'<button data-rg-color="'+v+'" aria-label="'+['跟随轨道','青绿','蓝色','紫色','玫红','琥珀','草绿'][i]+'" style="--swatch:'+(v||clipColor(t))+'">'+(i?'':'↺')+'</button>').join('')+'</div></div>'+
    '<div class="rgCanvas"><canvas id="regionWave" aria-label="片段波形，单击定位"></canvas><button class="rgHandle" data-rg-handle="fadeIn" aria-label="拖动调整淡入"></button><button class="rgHandle" data-rg-handle="fadeOut" aria-label="拖动调整淡出"></button><i id="regionHead"></i></div>'+
    '<div class="rgTime"><span>00:00.00</span><small>拖动波形上方两个手柄调淡入、淡出</small><span>'+timeText(span)+'</span></div>'+
    '<div class="rgKnobs">'+[['gainDb','片段增益',-48,18,.1],['fadeIn','淡入时长',0,span,.001],['fadeOut','淡出时长',0,span,.001]].map(([id,name,min,max,step])=>
    '<label><span>'+name+'<output id="rgNum_'+id+'"></output></span><input type="range" aria-label="'+name+'" id="rg_'+id+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')+'</div>'+
    '<div class="rgOptions"><label>起点（秒）<input type="number" step=".001" id="regionStart" value="'+roundTime(start)+'"></label>'+
    '<button id="regionReverse" class="chip">↤ 反向</button><button id="regionReset" class="link">恢复原声</button></div>'+
    '<div id="rgMessage" role="status"></div><div class="rgFoot"><button id="regionPreview" class="chip">'+icon('play')+'试听片段</button>'+
    '<button id="regionCancel" class="secondary">取消</button><button id="regionApply" class="primary">应用</button></div></section>');
  const wave=$('regionWave'),head=$('regionHead'),preview=$('regionPreview'),controls=$('regionPanel');
  const stop=()=>{
    ticket++;cancelAnimationFrame(raf);
    if(player){player.onended=null;try{player.stop()}catch{}player.disconnect();player=null}
    preview.innerHTML=icon('play')+'试听片段';head.style.left=(seekAt*100)+'%';
  };
  const draw=()=>{
    const ctx=canvasContext(wave);if(!ctx)return;
    const {c:g,w,h}=ctx,env=envelope(source),color=draft.color||clipColor(t);
    const y=h/2,max=h*.38,step=c.frames/w;
    const values=new Float32Array(Math.ceil(w)+1);
    for(let i=0;i<w;i++){
      const j=Math.min(c.frames-1,Math.floor(i*step)),k=draft.reverse?c.frames-1-j:j;
      const a=Math.max(0,Math.floor((c.from+k-(draft.reverse?step:0))/peakBlock)),b=Math.min(env.hi.length-1,Math.floor((c.from+k+(draft.reverse?0:step))/peakBlock));
      let peak=0;
      for(let p=a;p<=b;p++)peak=Math.max(peak,env.hi[p],-env.lo[p]);
      values[i]=Math.min(1,peak*env.scale*regionGain(draft,j));
    }
    g.strokeStyle='#ffffff0f';g.lineWidth=1;
    for(let i=1;i<16;i++){g.beginPath();g.moveTo(i*w/16,0);g.lineTo(i*w/16,h);g.stroke()}
    g.fillStyle=color;for(let i=0;i<w;i+=2){const a=Math.max(.5,values[i]*max);g.fillRect(i,y-a,1.5,2*a)}
    g.strokeStyle='#f4fffae0';g.lineWidth=1.5;g.beginPath();
    const base=10**((draft.gainDb||0)/20);
    for(let i=0;i<=w;i++){const v=regionGain(draft,Math.min(c.frames-1,Math.floor(i*step)))/base;g.lineTo(i,h-6-v*(h-18))}
    g.stroke();
    for(const b of controls.querySelectorAll('[data-rg-handle]')){
      const key=b.dataset.rgHandle,n=Math.max(0,(draft[key]||0)-(draft[key+'Skip']||0))/c.frames;
      b.style.left=clamp((key==='fadeIn'?n:1-n)*100,1.5,98.5)+'%';
    }
  };
  const paint=()=>{
    for(const b of controls.querySelectorAll('[data-rg-color]'))b.setAttribute('aria-pressed',String(b.dataset.rgColor===(draft.color||'')));
    for(const key of ['gainDb','fadeIn','fadeOut']){
      const ctrl=$('rg_'+key),v=key==='gainDb'?(draft[key]||0):Math.max(0,(draft[key]||0)-(draft[key+'Skip']||0))/sr;
      ctrl.value=v;rangeFill(ctrl);$('rgNum_'+key).textContent=key==='gainDb'?(v>0?'+':'')+v.toFixed(1)+' dB':v<1?Math.round(v*1000)+' ms':v.toFixed(2)+' s';
    }
    $('regionReverse').setAttribute('aria-pressed',String(!!draft.reverse));draw();
  };
  for(const b of controls.querySelectorAll('[data-rg-color]'))b.onclick=()=>{draft.color=b.dataset.rgColor;paint()};
  for(const key of ['gainDb','fadeIn','fadeOut']){
    const el=$('rg_'+key);
    el.oninput=()=>{
      stop();draft[key]=key==='gainDb'?+el.value:Math.min(c.frames,Math.round(+el.value*sr));
      delete draft[key+'Skip'];paint();
    };
    el.ondblclick=()=>{el.value=0;el.oninput()};
  }
  for(const b of controls.querySelectorAll('[data-rg-handle]')){
    const k=b.dataset.rgHandle;
    b.onpointerdown=e=>{e.preventDefault();stop();b.setPointerCapture(e.pointerId)};
    b.onpointermove=e=>{
      if(!b.hasPointerCapture(e.pointerId))return;
      const r=wave.getBoundingClientRect(),v=clamp((e.clientX-r.left)/r.width,0,1);
      draft[k]=Math.round(c.frames*(k==='fadeIn'?v:1-v));delete draft[k+'Skip'];paint();
    };
    b.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();const el=$('rg_'+k);
      el.value=+el.value+((e.key==='ArrowLeft')===(k==='fadeIn')?-1:1)*(e.shiftKey?.1:.01);el.oninput();
    };
  }
  wave.onclick=e=>{const rect=wave.getBoundingClientRect();seekAt=clamp((e.clientX-rect.left)/rect.width,0,.999);stop()};
  $('regionReverse').onclick=()=>{stop();draft.reverse=!draft.reverse;paint()};
  $('regionReset').onclick=()=>{stop();for(const k of ['gainDb','fadeIn','fadeOut','fadeInSkip','fadeOutSkip','fadeInCurve','fadeOutCurve','reverse'])delete draft[k];paint()};
  preview.onclick=async()=>{
    if(player){stop();return}
    const id=++ticket;
    try{
      await ensureMonitorOutput();
      if(ticket!==id||!controls.isConnected)return;
      const temp={...t,regions:[{...draft,at:0}],_arrangement:null},src=ac.createBufferSource();
      src.buffer=arrangedBuffer(temp);player=src;src.connect(bus);
      previewStart=ac.currentTime;src.onended=stop;src.start(0,seekAt*span);preview.innerHTML=icon('stop')+'停止';
      const step=()=>{if(!player)return;head.style.left=clamp(100*(seekAt+(ac.currentTime-previewStart)/span),0,100)+'%';raf=requestAnimationFrame(step)};step();
    }catch(e){stop();$('rgMessage').textContent=e.message}
  };
  $('regionCancel').onclick=()=>{stop();closePanel()};
  $('regionApply').onclick=()=>{
    const at=$('regionStart').value===String(roundTime(start))?start:Number($('regionStart').value);
    if(!$('regionStart').value||!Number.isFinite(at)||at>=state.duration||at+span<=0){$('rgMessage').textContent='请把片段放在工程时间范围内。';return}
    stop();const name=$('regionName').value.trim();
    if(name)draft.label=name;else delete draft.label;
    if(!draft.color)delete draft.color;
    draft.at=Math.round((at-t.offset)*sr);
    historyAction('调整片段',()=>{
      replacePieces(t,trackPieces(t).map(p=>p.id===c.id?draft:p));
      selectPiece(t,draft);clipEditDone(t);
    });
    closePanel();toast('已应用 · '+(name||clipName));
  };
  const size=new ResizeObserver(draw);size.observe(wave);
  $('panel').addEventListener('close',()=>{size.disconnect();stop()},{once:true});
  paint();
}
