// Shared draft inspector. Routing is keyed to track identity, independent of
// display order. Monitor focus is never part of a scene, project or bounce.

// Level-match only the control-room path. Reduce the louder variant to
// the quieter variant. No master trim, limiter or printed sample is changed.
function monitorCompare64(){
  const s=mix40Session;
  const db=s?.match64&&!s.focus64?s.match64[s.preview?'b':'a']:0;
  if(bus._compare64!==db){
    bus.gain.setTargetAtTime(dbGain(db),ac.currentTime,.013);
    bus._compare64=db;
  }
  const focus=!!s?.focus64;
  if(bus._focus64!==focus){
    bus._focus64=focus;
    if(state.playing){
      const solo=activeSolo();
      for(const t of state.tracks)if(t.gain&&!autoGroup64(t))t.gain.gain.setTargetAtTime(monitorGain62(t,solo),ac.currentTime,.009);
    }
  }
}
async function matchCompare64(s){
  if(s.busy||state.fxBypass)return;
  if(s.match64){
    s.match64=null;s.message='已恢复工程和草稿的实际响度。';
    mix40Paint();monitorCompare64();return;
  }
  const owner=projects.session,rev=owner?.rev,session=state.tracks,token=++s.ticket;
  const validate=()=>{
    if(s!==mix40Session||token!==s.ticket)throw new DOMException('停止比较','AbortError');
    if(owner!==projects.session||owner?.rev!==rev||session!==state.tracks||state.recording)throw Error('工程已改变，请重新比较。');
  };
  if(state.playing||playPending)pause();
  s.busy=true;s.focus64='';s.message='正在测量工程与草稿的全曲响度…';
  $('mix40Progress').value=0;mix40Paint();monitorCompare64();
  const cfg=mix40Safe(state.fx?.mix40||{on:false}),draft=mix40Safe(s.draft,true);
  const available=state.tracks.filter(t=>!t.guide&&trackFrames(t)),solo=available.some(t=>t.solo);
  const tracks=available.filter(t=>!t.mute&&(!solo||t.solo)&&(t.volume>0||hasPre64(t,cfg)||hasPre64(t,draft)));
  try{
    if(!tracks.length)throw Error('请打开一条有信号的正式音轨。');
    for(const t of tracks){await prepareTrackAudio(t);validate()}
    const measure=async(c,i)=>mix40Measure(c,tracks,async f=>{
      validate();$('mix40Progress').value=(i+f)/2;
      $('mix40Status').textContent='测量 '+(i?'B 草稿':'A 工程')+' · '+Math.round(f*100)+'%';await analysisYield();
    },validate);
    const before=await measure(cfg,0),after=await measure(draft,1);
    validate();
    const diff=before.loudness-after.loudness;
    s.match64={a:Math.min(0,-diff),b:Math.min(0,diff)};
    s.result={before,after};s.preview=true;
    s.message='已匹配全曲响度。只在监听时降低较响的一版，表中保留 A、B 原始测量结果。';
  }catch(e){if(e.name!=='AbortError')s.message=e.message}
  finally{if(mix40Session===s&&token===s.ticket){s.busy=false;mix40Paint();mix40Sync()}}
}

function draft64(raw,reset=false){
  const cfg=mix40Safe(raw);
  cfg.routes64=new Map(state.tracks.filter(autoGroup64).map(t=>[t.id,safeRoute64(reset?null:t.route64)]));
  return cfg;
}
const panes64={buses:'分组与母带',routes:'路由矩阵',returns:'空间返回',tone:'分组均衡'};
const accents64={lead:'#95d4fc',harmony:'#c8afff',adlib:'#ffad81',bed:'#76dfc1',verb:'#8ed5ee',echo:'#c5afff'};
const eqSpec64=[['body','厚度 · 230 Hz',-9,9,.1,' dB'],['presence','清晰 · 3.2 kHz',-9,9,.1,' dB'],['air','空气 · 9.5 kHz',-9,9,.1,' dB'],['pan','声像',-100,100,1,'']];
function focusButton64(key){
  const name=mix40Names[key]||returnNames64[key];
  return '<button data-focus64="'+key+'" title="只监听'+name+(mix40Names[key]?'分组直达声':'返回声')+'，不会写入工程" aria-label="独听'+name+'">S</button>';
}
function control64(key,field,label,lo,hi,step,unit,extra=''){
  return '<label class="b40Control '+extra+'"><span>'+label+'</span><output></output><input type="range" min="'+lo+'" max="'+hi+'" step="'+step+'" data-link64="'+key+'" data-param64="'+field+'" data-unit="'+unit+'" aria-label="'+label+'"></label>';
}
function routeRow64(t,i){
  const id=t.id,key=autoGroup64(t);
  if(!key)return '';
  const send=k=>'<div class="b64-send">'+control64(id,k,returnNames64[k],0,100,1,'%')+
    '<button data-link64="'+id+'" data-flag64="'+k+'Pre" title="推子前取自轨道效果之后、音量与声像自动化之前。推子后跟随轨道音量与声像。"></button></div>';
  return '<article class="b64-route" data-track64="'+id+'" aria-label="'+esc(t.name)+'">'+
    '<div class="b64-source"><small>'+String(i+1).padStart(2,'0')+'</small><div><strong title="'+esc(t.name)+'">'+esc(t.name)+'</strong>'+
    '<div class="b40Bar"><i data-trackmeter64="'+id+'"></i></div></div></div>'+
    '<label class="b64-select"><small>输出到</small><select data-link64="'+id+'" data-select64="group" aria-label="'+esc(t.name)+' 输出总线"><option value="">自动 · '+mix40Names[key]+'</option>'+
    mix40Keys.map(k=>'<option value="'+k+'">'+mix40Names[k]+'</option>').join('')+'</select></label>'+
    '<div class="b64-send">'+control64(id,'trim','电平修整',-24,12,.1,' dB')+'<button class="b64-polar" data-link64="'+id+'" data-flag64="flip" title="两声道同时反转极性" aria-label="反转极性">Ø</button></div>'+
    send('verb')+send('echo')+'</article>';
}
function returnRow64(k){
  const verb=k==='verb',items=verb?Object.entries(spaces64).map(([id,[name,time]])=>[id,name+' · '+time+' s']):Object.keys(divisions64).map(id=>[id,id+({'1/8D':' 附点','1/8T':' 三连音'}[id]||'')]);
  const control=(...args)=>control64(k,...args);
  return '<article class="b64-return" style="--accent:'+accents64[k]+'"><div class="b40StripTop"><strong>'+ (verb?'A　空间混响':'B　节拍延迟')+'</strong><div class="b64-actions">'+focusButton64(k)+'<button data-link64="'+k+'" data-flag64="mute" aria-label="静音'+returnNames64[k]+'返回">M</button></div></div>'+
    '<div class="b40Bar"><i data-b40-meter="'+k+'"></i></div><div class="b64-fxface">'+
    '<svg viewBox="0 0 300 76" role="img" aria-label="'+(verb?'预延迟与衰减示意':'四次回声的时间与衰减示意')+'" id="face64'+k+'"></svg>'+
    '<label class="b64-select"><small>'+(verb?'声场类型':'节拍细分')+'</small><select data-link64="'+k+'" data-select64="'+(verb?'space':'sync')+'" aria-label="'+(verb?'声场类型':'节拍细分')+'">'+items.map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join('')+'</select></label></div>'+
    '<div class="b64-return-grid">'+control('level','返回电平',-36,12,.1,' dB')+control('duck','主唱避让',0,100,1,'%')+
    (verb?control('pre','预延迟',0,180,1,' ms'):control('feedback','重复衰减系数',0,85,1,'%'))+
    (verb?control('pan','返回声像',-100,100,1,''):control('spread','左右交替',0,100,1,'%'))+
    control('hp','低切',30,900,5,' Hz')+control('lp','高切',1400,18000,100,' Hz')+
    (!verb?control('pan','返回声像',-100,100,1,''):'')+'</div></article>';
}
function desk64Markup(){
  return '<div class="b64-header"><nav class="b64-tabs" aria-label="混音信号路径">'+
    Object.entries(panes64).map(([k,label])=>'<button data-page64="'+k+'">'+label+'</button>').join('')+'</nav>'+
    '<div class="b64-tools"><button class="b64-solo" id="focusOff64" hidden></button><button id="mono64" title="切换耳机与扬声器的单声道监听，不影响导出">单声道</button></div></div>'+
    '<div class="b64-monitor"><span>MASTER</span><div class="b64-lr">'+['L','R'].map(k=>'<div><small>'+k+'</small><b><i id="lr64'+k+'"></i></b><output id="db64'+k+'">−∞</output></div>').join('')+
    '</div><button id="hold64" title="清空峰值保持，单位 dBFS">峰值 —</button><div class="b64-phase"><span>相位相关</span><b><i id="phasePos64"></i></b><output id="phase64">—</output></div></div>'+
    '<div data-pane64="routes" hidden><p class="b64-note">每轨可单独改派总线。两路发送与分组发送相加。推子前保留静音与独听，推子后跟随轨道电平和声像。参考轨与导音独立监听。</p>'+
    '<div class="b64-routes">'+(state.tracks.map(routeRow64).join('')||'<p class="b64-note">请先添加正式音轨。</p>')+'</div></div>'+
    '<div data-pane64="returns" hidden><p class="b64-note">所有轨道共享两路纯湿声返回。提高主唱避让，咬字时效果声会自动收低，停顿时再浮现。S 只监听这一路返回。</p>'+
    '<div class="b64-returns">'+returnRow64('verb')+returnRow64('echo')+'</div></div>'+
    '<div data-pane64="tone" hidden><p class="b64-note">均衡与声像位于分组并行压缩和饱和之前。图中显示实际滤波频率响应。双击滑块可归零。</p><div class="b40Strips">'+
    mix40Keys.map(k=>'<article class="b40Strip" data-strip="'+k+'"><div class="b40StripTop"><strong>'+mix40Names[k]+'</strong>'+focusButton64(k)+'</div>'+
      '<svg class="b64-eq" id="eq64'+k+'" viewBox="0 0 240 92" aria-label="'+mix40Names[k]+'均衡曲线"></svg>'+
      eqSpec64.map(spec=>mix40Slider(k,spec)).join('')+'</article>').join('')+'</div></div>';
}
function eqPlot64(s,k){
  const group=s.draft.groups[k],el=$('eq64'+k);
  const signature=[group.body,group.presence,group.air].join('/');
  if(el.dataset.curve===signature)return;
  el.dataset.curve=signature;
  const nodes=s.filters64??=['lowshelf','peaking','highshelf'].map((type,i)=>{
    const n=ac.createBiquadFilter();n.type=type;n.frequency.value=[230,3200,9500][i];n.Q.value=i===1?.84:.71;return n;
  });
  const hz=Float32Array.from({length:121},(_,i)=>20*1000**(i/120)),sum=new Float32Array(121),mag=new Float32Array(121),phase=new Float32Array(121);
  nodes.forEach((n,i)=>{
    n.gain.value=group[eqSpec64[i][0]];n.getFrequencyResponse(hz,mag,phase);
    for(let j=0;j<sum.length;j++)sum[j]+=20*Math.log10(Math.max(1e-5,mag[j]));
  });
  const path=Array.from(sum,(v,i)=>(i?'L':'M')+i*2+' '+clamp(42-3.2*v,1,77).toFixed(2)).join('');
  el.innerHTML='<path class="b64-grid" d="M0 42H240M56 0V76M136 0V76M216 0V76M0 13H240M0 71H240"/>'+
    '<path fill="currentColor" opacity=".12" d="'+path+'L240 42H0Z"/><path d="'+path+'" stroke="currentColor" stroke-width="2" fill="none"/>'+
    '<text x="45" y="88">100</text><text x="130" y="88">1k</text><text x="207" y="88">10k</text>';
}
function returnPlot64(s,k){
  const a=s.draft.aux[k],verb=k==='verb',el=$('face64'+k),sig=verb?[a.space,a.pre].join():[a.sync,a.feedback,a.spread].join();
  if(el.dataset.curve===sig)return;
  el.dataset.curve=sig;
  let lines='';
  const at=verb?8+a.pre*.24:5,scale=verb?spaces64[a.space][1]:divisions64[a.sync];
  for(let i=0;i<(verb?72:4);i++){
    const x=at+(verb?3.4*i:69*(i+1)*scale);
    const amp=verb?Math.exp(-i/(6+scale*5))*(.55+.45*Math.abs(Math.sin(i*6.94+1))):Math.pow(a.feedback/100,i);
    const balance=verb?0:(i%2?-1:1)*a.spread/160;
    lines+='<path d="M'+x+' '+(38-33*amp*(1-balance))+'V'+(38+33*amp*(1+balance))+'" stroke-width="'+(verb?1.8:5)+'"/>';
  }
  el.innerHTML='<path class="b64-grid" d="M0 38H300M75 5V71M150 5V71M225 5V71"/><g stroke="currentColor" stroke-linecap="round">'+lines+'</g>';
}
function field64(s,el){const key=el.dataset.link64;return s.draft.aux[key]||s.draft.routes64?.get(+key)}
function bindDesk64(s,change){
  const host=$('mix40Studio');
  s.routeRows64=new Map(all('[data-track64]',host).map(row=>[+row.dataset.track64,row]));
  s.fields64=all('[data-link64]',host);
  s.bars64=all('[data-trackmeter64]',host);
  s.nonempty64=new Set(state.tracks.filter(t=>autoGroup64(t)&&trackFrames(t)).map(t=>t.id));
  $('match64').onclick=()=>matchCompare64(s);
  s.peak64=0;s.lr64=[new Float32Array(4096),new Float32Array(4096)];s.trackBuf64=new Float32Array(512);
  for(const b of all('[data-page64]',host))b.onclick=()=>{s.page64=b.dataset.page64;paintDesk64(s)};
  for(const el of s.fields64){
    const {param64:p,flag64:f,select64:sel}=el.dataset;
    const edit=()=>{
      const v=field64(s,el);if(s.busy||!s.draft.on||!v)return;
      if(p)v[p]=+el.value;
      if(f)v[f]=!v[f];
      if(sel)v[sel]=el.value;
      change();
    };
    if(p)el.oninput=edit;else if(f)el.onclick=edit;else el.onchange=edit;
  }
  for(const el of all('input[type=range]',host))el.ondblclick=()=>{
    if(el.disabled)return;
    const {b40Key:k,b40Group:g,param64:p,link64:id}=el.dataset;
    const defaults=mix40Safe(null);
    el.value=k?(defaults.groups[g]||defaults)[k]:(defaults.aux[id]||safeRoute64())[p];
    el.dispatchEvent(new Event('input'));
  };
  const solo=k=>{
    if(s.busy)return;
    s.focus64=s.focus64===k?'':k;
    if(s.focus64&&!state.fx?.mix40?.on)s.preview=true;
    mix40Paint();mix40Sync();
  };
  for(const b of all('[data-focus64]',host))b.onclick=()=>solo(b.dataset.focus64);
  $('focusOff64').onclick=()=>solo('');
  $('hold64').onclick=()=>{s.peak64=0;s.idle64=false};
  $('mono64').onclick=()=>{setMonitorMono(!monitorMonoMode);paintDesk64(s)};
}
function label64(k,v,unit){
  if(k==='pan')return v?(v>0?'右 ':'左 ')+Math.abs(v):'居中';
  return (v>0&&unit===' dB'?'+':'')+v+unit;
}
function paintDesk64(s){
  const host=$('mix40Studio'),cfg=s.draft,blocked=s.busy||!cfg.on;
  for(const el of all('[data-pane64]',host))el.hidden=el.dataset.pane64!==s.page64;
  mix40Graphs.get(ac)?.matrix.trackMeters(s.page64==='routes');
  for(const b of all('[data-page64]',host))b.setAttribute('aria-pressed',b.dataset.page64===s.page64);
  $('mono64').setAttribute('aria-pressed',monitorMonoMode);
  const match=$('match64');match.disabled=s.busy||state.fxBypass;
  match.setAttribute('aria-pressed',!!s.match64);
  match.textContent=s.match64?(s.focus64?'等响暂挂':'等响 · '+s.match64[s.preview?'b':'a'].toFixed(1)+' dB'):'等响对比';
  const off=$('focusOff64');off.hidden=!s.focus64;
  if(s.focus64)off.textContent='退出独听 · '+(mix40Names[s.focus64]||returnNames64[s.focus64]);
  for(const b of all('[data-focus64]',host)){
    b.disabled=blocked||state.fxBypass;b.setAttribute('aria-pressed',b.dataset.focus64===s.focus64);
  }
  const counts={lead:0,harmony:0,adlib:0,bed:0};
  for(const t of state.tracks){
    const k=mix40Group(t,cfg);if(!k)continue;
    if(s.nonempty64.has(t.id))counts[k]++;
    const row=s.routeRows64.get(t.id);
    if(row&&row.dataset.group!==k){row.style.setProperty('--accent',accents64[k]);row.dataset.group=k}
  }
  for(const k of mix40Keys){
    const el=host.querySelector('[data-b64-count="'+k+'"]');
    if(el)el.textContent=counts[k]+' 轨';
    if(s.page64==='tone')eqPlot64(s,k);
  }
  if(s.page64==='returns')for(const k of ['verb','echo'])returnPlot64(s,k);
  for(const el of s.fields64){
    const obj=field64(s,el);if(el.disabled!==(blocked||!obj))el.disabled=blocked||!obj;if(!obj)continue;
    const {param64:p,flag64:f,select64:sel,unit}=el.dataset;
    if(p){
      const v=obj[p];
      if(+el.value!==v)el.value=v;
      if(el._paint64!==v){el._paint64=v;rangeFill(el);el.previousElementSibling.textContent=label64(p,v,unit)}
    }
    if(f&&el._paint64!==!!obj[f]){
      el._paint64=!!obj[f];el.setAttribute('aria-pressed',!!obj[f]);
      if(f.endsWith('Pre'))el.textContent=obj[f]?'推子前':'推子后';
    }
    if(sel&&el.value!==obj[sel])el.value=obj[sel];
  }
}
function meterDesk64(s,graph){
  const playing=state.playing,meters=graph?.matrix?.levelMeters,lr=s.lr64;
  let l=0,r=0,c=0;
  for(let i=0;i<2;i++){
    const data=lr[i],channel=i?'R':'L';
    let peak=0;
    if(playing){
      const a=meters?.[i?'right':'left']||(i?masterRight:masterLeft);
      a.getFloatTimeDomainData(data);
      for(let j=0;j<data.length;j++){
        const v=data[j];peak=Math.max(peak,Math.abs(v));
        if(i){r+=v*v;c+=v*lr[0][j]}else l+=v*v;
      }
    }
    s.peak64=Math.max(s.peak64,peak);
    const db=20*Math.log10(peak);
    $('lr64'+channel).style.transform='scaleX('+clamp((db+60)/60,0,1)+')';
    $('db64'+channel).textContent=db>-90?db.toFixed(1):'−∞';
  }
  $('hold64').textContent='峰值 '+(s.peak64>1e-5?(20*Math.log10(s.peak64)).toFixed(1):'—');
  $('hold64').classList.toggle('b64-hot',s.peak64>=1);
  const corr=l*r>1e-14?clamp(c/Math.sqrt(l*r),-1,1):null;
  $('phase64').textContent=corr==null?'—':corr.toFixed(2);
  $('phase64').classList.toggle('b64-hot',corr!=null&&corr<0);
  $('phasePos64').style.left=50+50*(corr||0)+'%';
  if(s.page64==='routes')for(const bar of s.bars64){
    const meter=meters?.[bar.dataset.trackmeter64];let peak=0;
    if(playing&&meter)for(const a of meter){a.getFloatTimeDomainData(s.trackBuf64);for(const x of s.trackBuf64)peak=Math.max(peak,Math.abs(x))}
    bar.style.transform='scaleX('+clamp((20*Math.log10(peak)+54)/54,0,1)+')';
  }
}
