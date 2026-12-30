// Arrangement editor. One isolated draft per track, with its own undo stack.
// Only Apply hands a rendered clip and immutable score to the project.
let composer68=null;
function scoreStop68(s){
  if(!s)return;
  s.ticket++;s.starting=false;cancelAnimationFrame(s.raf);s.playing=false;
  for(const n of s.nodes){try{n.src.stop();n.src.disconnect();n.gain.disconnect()}catch{}}
  s.nodes.clear();s.held.clear();s.voices.clear();s.pedal=false;s.recording=false;
  if(s===composer68&&$('sqPlay')){$('sqPlay').textContent='▶  循环试听';$('sqRec').setAttribute('aria-pressed','false');$('sqCursor').hidden=true}
}
function scoreClose68(){
  const s=composer68;if(!s)return;
  scoreStop68(s);s.abort.abort();s.load++;composer68=null;
}
function scoreMidi68(note,v,cc=false){
  const s=composer68;if(!s||!$('panel').open||!$('score68')||s.busy)return false;
  if(cc){
    s.pedal=v>=64;
    if(!s.pedal)for(const [p,m] of s.held)if(m.off)s.release(p);
    return true;
  }
  if(!Number.isInteger(note)||note<0||note>127||v<0||v>127)return false;
  if(v===0){if(s.pedal&&s.held.has(note))s.held.get(note).off=true;else s.release(note);return true}
  if(s.x.kind==='drums'&&!scoreKit.some(a=>a[0]===note))return true;
  s.hit(note,v);return true;
}
function scoreEditor68(target=null,kind=null){
  if(state.recording||room.editDrag||state.busy||projects.loading)return;
  pause();scoreClose68();
  if(!state.tracks.includes(target)||!target?.score68)target=null;
  const options=(data)=>Object.entries(data).map(([v,name])=>'<option value="'+v+'">'+esc(name)+'</option>').join('');
  const item=(label,key,min,max,step=1)=>'<label>'+label+'<input type="number" data-sq="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
  const range=(label,key,min,max,unit)=>'<label class="sqSlider">'+label+'<input type="range" data-sq="'+key+'" min="'+min+'" max="'+max+'"><output data-unit="'+unit+'"></output></label>';
  const tabs=state.tracks.filter(t=>t.score68);
  modal('编曲工作台','<div id="score68"><div class="sqToolbar">'+
    '<select id="sqTarget" aria-label="编曲轨"><option value="">＋ 新建乐器轨</option>'+tabs.map(t=>'<option value="'+t.id+'">'+esc(t.name)+'</option>').join('')+'</select>'+
    '<span id="sqTempo"></span><button id="sqPlay">▶  循环试听</button><button id="sqRec" aria-pressed="false" title="录入 MIDI 键盘或电脑键盘，空白工程也可以录入">●  录入</button>'+
    '<label><input id="sqBed" type="checkbox">带伴奏</label><label><input id="sqClick" type="checkbox" checked>节拍</label><span class="sqSpacer"></span>'+
    '<button id="sqUndo" title="撤回 Ctrl+Z">↶ 撤回</button><button id="sqRedo" title="重做 Ctrl+Y">↷</button></div>'+
    '<div class="sqBody"><aside><h4>音源</h4><select id="sqVoice" aria-label="虚拟乐器">'+options(scoreVoices)+'</select>'+
    '<div id="sqSampler" hidden><button id="sqLoad">选择本地采样</button><input hidden id="sqFile" type="file" accept="audio/*,.flac,.wav,.mp3">'+
    '<select id="sqTake" aria-label="从音轨取样"><option value="">从当前音轨取样…</option>'+state.tracks.filter(t=>trackFrames(t)).map(t=>'<option value="'+t.id+'">'+esc(t.name)+'</option>').join('')+'</select>'+
    '<canvas id="sqWave" width="450" height="110" aria-label="采样波形和裁剪区间"></canvas><small id="sqSampleInfo"></small>'+
    range('起点','trimStart',0,999,'‰')+range('终点','trimEnd',1,1000,'‰')+item('原音 MIDI','root',0,127)+
    '<div class="sqFlex"><label><input type="checkbox" data-sq="reverse">反向</label><label><input type="checkbox" data-sq="loop">循环</label></div></div>'+
    '<div id="sqEnv">'+range('起音','attack',0,1200,'ms')+range('释放','release',5,2400,'ms')+'</div>'+range('明亮度','brightness',0,100,'%')+
    '<h4>片段</h4><div class="sqFlex">'+item('小节','bars',1,16)+item('重复','repeat',1,8)+'</div>'+range('摇摆','swing',0,75,'%')+
    '<label>起点 / 秒<input id="sqAt" type="number" step=".001" min="0" max="3599.999"></label>'+
    '<div class="sqFlex"><button id="sqZero">归零</button><button id="sqHead">播放头</button><button id="sqBeat">对拍</button></div>'+
    '<h4>演奏输入</h4><button id="sqMidi">连接 MIDI 键盘</button><small id="sqPort"></small>'+
    '<small>A W S E D F T G Y H U J K<br>Z / X  切换八度</small><h4>MIDI 文件</h4>'+
    '<label>起始小节<input id="sqImportBar" type="number" min="1" max="100000" value="1"></label>'+
    '<div class="sqFlex"><button id="sqImport">导入 .mid</button><button id="sqExport">导出 .mid</button></div><input hidden id="sqMid" type="file" accept=".mid,.midi,audio/midi"></aside>'+
    '<section class="sqDesk"><div class="sqTools"><select id="sqGrid" aria-label="网格精度">'+options(scoreSteps)+'</select>'+
    '<button id="sqSnap" aria-pressed="true">吸附</button><button id="sqQuant">量化</button><button id="sqDuplicate">复制</button><button id="sqRemove">删除</button>'+
    '<button id="sqDown">−12</button><button id="sqUp">+12</button><button id="sqLess" aria-label="缩小网格">−</button><button id="sqMore" aria-label="放大网格">＋</button><button id="sqClear">清空</button></div>'+
    '<div id="sqScroll"><div id="sqSurface"><div id="sqRuler"></div><div id="sqRoll"><div id="sqKeys"></div><div id="sqPaper"></div></div><div id="sqCursor" hidden></div></div></div>'+
    '<div class="sqDynamics"><div><strong id="sqSelected">力度</strong><label><input type="range" id="sqVelocity" min="1" max="127" value="96"><output id="sqVel">96</output></label></div><div id="sqVScroll"><div id="sqVelocityBars"></div></div></div>'+
    '<small class="sqGuide" id="sqHelp"></small></section></div>'+
    '<footer><output id="sqNote" role="status"></output><button id="sqNew">另存为新轨</button><button class="primary" id="sqApply">加入时间线</button></footer></div>',true);
  const s=composer68={target,owner:projects.session,x:target?scoreValidate(target.score68):scoreDefault(kind||'keys'),sample:target?.scoreSample68||null,
    at:target?Math.max(0,target.offset):Math.max(0,Math.min(state.time,state.duration-.01)),abort:new AbortController(),nodes:new Set(),voices:new Map(),held:new Map(),
    selected:new Set(),past:[],future:[],ticket:0,load:0,zoom:1,velocity:96,oct:4,snap:true,dirty:false};
  const live=()=>composer68===s&&s.owner===projects.session&&$('panel').open&&!!$('score68');
  const tip=(msg,error=false)=>{if(live()){$('sqNote').textContent=msg;$('sqNote').classList.toggle('sqError',error)}};
  const guard=fn=>async(...args)=>{try{await fn(...args)}catch(e){if(live())tip(e.message||'编曲操作失败。',true)}};
  const drums=()=>s.x.kind==='drums',length=()=>scoreBar*s.x.bars;
  const pitches=()=>drums()?scoreKit.map(d=>d[0]):Array.from({length:128},(_,i)=>127-i);
  const rowHeight=()=>drums()?39:22;
  const scroll=$('sqScroll'),paper=$('sqPaper'),keys=$('sqKeys'),surface=$('sqSurface');
  const selected=()=>s.x.notes.filter((n,i)=>s.selected.has(i));
  const snap=t=>s.snap?Math.round(t/s.x.grid)*s.x.grid:Math.round(t);
  const snapshot=()=>({x:scoreValidate(s.x),sample:s.sample,at:s.at,sel:[...s.selected]});
  const restore=o=>{s.x=o.x;s.sample=o.sample;s.at=o.at;s.selected=new Set(o.sel)};
  const push=before=>{s.past.push(before);if(s.past.length>48)s.past.shift();s.future=[];s.dirty=true};
  function change(fn,centre=false){
    if(s.busy||s.drag)return;
    scoreStop68(s);const old=snapshot();
    try{fn();s.x=scoreValidate(s.x);push(old);draw(centre)}
    catch(e){restore(old);draw();tip(e.message,true)}
  }
  function undo(redo=false){
    if(s.busy||s.drag)return;
    const a=redo?s.future:s.past,b=redo?s.past:s.future;
    if(!a.length)return;scoreStop68(s);b.push(snapshot());restore(a.pop());draw(true);
  }
  function wave(){
    if(s.x.kind!=='sample')return;
    const c=$('sqWave'),g=c.getContext('2d'),w=c.width,h=c.height;g.clearRect(0,0,w,h);
    $('sqSampleInfo').textContent=s.sample?(s.sample.duration*s.x.trimStart/1000).toFixed(3)+' – '+(s.sample.duration*s.x.trimEnd/1000).toFixed(3)+' s':'本地音频，最长 30 秒';
    if(!s.sample)return;
    if(s.waveSource!==s.sample){
      s.waveSource=s.sample;s.envelope=new Float32Array(w);
      for(let j=0;j<s.sample.numberOfChannels;j++){
        const a=s.sample.getChannelData(j);
        for(let i=0;i<a.length;i++){let k=Math.floor(i*w/a.length);s.envelope[k]=Math.max(s.envelope[k],Math.abs(a[i]))}
      }
    }
    for(let i=0;i<w;i++){
      const amp=Math.max(1,Math.min(1,s.envelope[i])*h*.48);
      g.fillStyle=i>=w*s.x.trimStart/1000&&i<w*s.x.trimEnd/1000?'#95d7ff':'#3b4a5e';g.fillRect(i,h/2-amp,1,2*amp);
    }
  }
  function paintNotes(){
    const rows=pitches(),height=rowHeight(),span=length(),frag=document.createDocumentFragment(),vfrag=document.createDocumentFragment();
    for(const [i,n] of s.x.notes.entries()){
      const y=drums()?rows.indexOf(n.p):127-n.p;if(y<0)continue;
      const b=document.createElement('div');b.dataset.sqn=i;b.className='sqEvent'+(s.selected.has(i)?' chosen':'');
      const name=drums()?scoreKit[y][1]:midiName(n.p);
      b.title=name+' · 力度 '+n.v;b.textContent=drums()?'':name;
      b.style.cssText='left:'+n.t/span*100+'%;top:'+(y*height+1)+'px;height:'+(height-2)+'px;width:calc('+Math.min(n.d,drums()?s.x.grid:span)/span*100+'% - 1px);--vel:'+(n.v/127).toFixed(3);
      if(!drums()){const handle=document.createElement('i');handle.dataset.resize68='1';b.append(handle)}
      frag.append(b);
      const bar=document.createElement('i');bar.dataset.velocity68=i;bar.classList.toggle('chosen',s.selected.has(i));
      bar.style.cssText='left:'+n.t/span*100+'%;height:'+n.v/127*100+'%';vfrag.append(bar);
    }
    paper.replaceChildren(frag);$('sqVelocityBars').replaceChildren(vfrag);
    const a=selected();if(a.length)s.velocity=a[0].v;
    $('sqSelected').textContent=a.length?'已选 '+a.length:'力度';$('sqVelocity').value=s.velocity;$('sqVel').textContent=s.velocity;
    $('sqUndo').disabled=!s.past.length;$('sqRedo').disabled=!s.future.length;
    $('sqNew').hidden=!s.target;$('sqApply').disabled=!!s.target&&!scoreWritable(s.target);
    $('sqApply').textContent=s.target?'更新原轨':'加入时间线';
    if(!s.recording)tip(s.target&&!scoreWritable(s.target)?'原轨已有剪辑或被锁定，可另存为新轨。':s.x.notes.length+' 个音符　·　'+s.x.bars*s.x.repeat+' 小节　·　'+(beatTime(beatIndex(s.at)+4*s.x.bars*s.x.repeat)-s.at).toFixed(2)+' 秒');
  }
  function draw(centre=false){
    if(!live())return;
    $('sqVoice').value=s.x.kind;$('sqGrid').value=s.x.grid;$('sqTarget').value=s.target?.id||'';
    $('sqAt').value=+s.at.toFixed(4);$('sqTempo').textContent=bpmAt(s.at).toFixed(1)+' BPM  ·  4/4';
    $('sqSampler').hidden=s.x.kind!=='sample';$('sqEnv').hidden=drums();
    $('sqUp').disabled=$('sqDown').disabled=drums();
    for(const el of $('score68').querySelectorAll('[data-sq]')){
      if(el.type==='checkbox')el.checked=s.x[el.dataset.sq];else el.value=s.x[el.dataset.sq];
      if(el.type==='range')el.nextElementSibling.textContent=el.value+el.nextElementSibling.dataset.unit;
    }
    $('sqHelp').textContent=drums()?'点击步格添加或取消鼓点，拖动下方力度柱调整重音。':'点空格写入，拖动移位或拉右边改长度。Shift 多选，Alt 拖动复制，右键删除。';
    $('sqPort').textContent=midiState.input?.name||'键盘未连接';wave();
    const rows=pitches(),height=rowHeight(),w=Math.max(320,scroll.clientWidth-86,Math.round(38*s.zoom*length()/s.x.grid));
    s.width=w;surface.style.width=(w+80)+'px';$('sqVelocityBars').style.width=w+'px';$('sqVScroll').scrollLeft=scroll.scrollLeft;
    $('sqRoll').style.height=rows.length*height+'px';surface.style.setProperty('--cell',w*s.x.grid/length()+'px');
    surface.style.setProperty('--beat',w*scorePPQ/length()+'px');surface.style.setProperty('--bar',w*scoreBar/length()+'px');
    surface.style.setProperty('--row',height+'px');
    $('sqRuler').innerHTML=Array.from({length:s.x.bars*4},(_,i)=>'<b style="left:'+i*w/(s.x.bars*4)+'px">'+(Math.floor(i/4)+1)+'.'+(i%4+1)+'</b>').join('');
    keys.innerHTML=rows.map((p,i)=>'<button data-pitch68="'+p+'" class="'+(drums()?'drum':[1,3,6,8,10].includes(p%12)?'black':p%12===0?'root':'')+'">'+(drums()?scoreKit[i][1]:midiName(p))+'</button>').join('');
    if(centre){
      const n=s.x.notes[0];scroll.scrollTop=drums()?0:Math.max(0,(127-(n?.p??60))*height-scroll.clientHeight/2+42);
      scroll.scrollLeft=n?Math.max(0,n.t/length()*w-65):0;
    }
    paintNotes();
  }
  const cell=e=>{
    const r=paper.getBoundingClientRect(),rows=pitches(),y=clamp(Math.floor((e.clientY-r.top)/rowHeight()),0,rows.length-1);
    return {p:rows[y],t:clamp((e.clientX-r.left)/r.width*length(),0,length()-1)};
  };
  function remove(){if(s.selected.size)change(()=>{s.x.notes=s.x.notes.filter((n,i)=>!s.selected.has(i));s.selected.clear()})}
  function duplicate(){
    const a=selected();if(!a.length)return;
    const d=Math.ceil((Math.max(...a.map(n=>n.t+n.d))-Math.min(...a.map(n=>n.t)))/s.x.grid)*s.x.grid;
    change(()=>{s.selected.clear();for(const n of a){s.selected.add(s.x.notes.length);s.x.notes.push({...n,t:n.t+d})}});
  }
  paper.oncontextmenu=e=>e.preventDefault();
  paper.onpointerdown=e=>{
    if(s.drag||s.busy||s.recording||!e.isPrimary||![0,2].includes(e.button))return;
    e.preventDefault();const pos=cell(e),box=e.target.closest('[data-sqn]'),id=box?+box.dataset.sqn:-1;
    if(id>=0&&(e.button===2||drums()&&!e.shiftKey&&!e.altKey)){s.selected=new Set([id]);remove();return}
    if(e.button!==0)return;
    if(e.shiftKey&&id>=0){s.selected.has(id)?s.selected.delete(id):s.selected.add(id);paintNotes();return}
    scoreStop68(s);const old=snapshot();
    if(id<0){
      if(s.x.notes.length>=scoreLimit)return tip('单片段最多 2048 个音符。',true);
      const t=s.snap?Math.floor(pos.t/s.x.grid)*s.x.grid:Math.floor(pos.t);
      const n={t,p:pos.p,v:s.velocity,d:Math.min(s.x.grid,length()-t)};
      s.selected=new Set([s.x.notes.length]);s.x.notes.push(n);
    }else{
      if(!s.selected.has(id))s.selected=new Set([id]);
      if(e.altKey){
        const a=selected();if(a.length+s.x.notes.length>scoreLimit)return;
        s.selected.clear();for(const n of a){s.selected.add(s.x.notes.length);s.x.notes.push({...n})}
      }
    }
    const origin=selected().map(n=>({...n})),indices=[...s.selected].sort((a,b)=>a-b);
    s.drag={old,pos,origin,indices,resize:id<0||!!e.target.dataset.resize68||!!e.target.closest('[data-resize68]'),changed:id<0||e.altKey,pointer:e.pointerId};
    paper.setPointerCapture(e.pointerId);paintNotes();
  };
  paper.onpointermove=e=>{
    const g=s.drag;if(!g||g.pointer!==e.pointerId||g.velocity!=null)return;
    const p=cell(e),a=g.origin,dx=snap(p.t-g.pos.t),dy=p.p-g.pos.p;
    if(!dx&&!dy&&!g.moved)return;
    g.changed=g.moved=true;
    const dt=clamp(dx,-Math.min(...a.map(n=>n.t)),length()-Math.max(...a.map(n=>n.t+n.d)));
    const dp=clamp(dy,-Math.min(...a.map(n=>n.p)),127-Math.max(...a.map(n=>n.p)));
    a.forEach((n,i)=>{
      const dest=s.x.notes[g.indices[i]];
      if(g.resize){if(!drums())dest.d=clamp(n.d+dx,s.snap?s.x.grid:1,Math.max(s.snap?s.x.grid:1,length()-n.t));dest.d=Math.min(dest.d,length()-n.t)}
      else{dest.t=n.t+dt;dest.p=drums()?p.p:n.p+dp}
    });
    paintNotes();
  };
  function endDrag(cancel=false){
    const g=s.drag;if(!g)return;s.drag=null;
    if(cancel)restore(g.old);else if(g.changed)push(g.old);
    paintNotes();
  }
  const velocity=$('sqVelocityBars');
  velocity.onpointerdown=e=>{
    if(s.busy||s.drag||s.recording||e.button!==0||!e.isPrimary)return;
    const i=e.target.dataset.velocity68;if(i==null)return;
    scoreStop68(s);s.drag={old:snapshot(),velocity:+i,pointer:e.pointerId};s.selected=new Set([+i]);
    velocity.setPointerCapture(e.pointerId);
  };
  velocity.onpointermove=e=>{
    if(!s.drag||s.drag.velocity==null||s.drag.pointer!==e.pointerId)return;
    const rect=velocity.getBoundingClientRect();
    s.x.notes[s.drag.velocity].v=clamp(Math.round((rect.bottom-e.clientY)/rect.height*127),1,127);
    s.drag.changed=true;paintNotes();
  };
  for(const el of [paper,velocity]){
    el.onpointerup=()=>endDrag();el.onlostpointercapture=el.onpointercancel=()=>endDrag(true);
  }
  scroll.onscroll=()=>{$('sqVScroll').scrollLeft=scroll.scrollLeft};
  function copySample(input,at=0,span=input.duration){
    if(!input||!Number.isFinite(span)||span<=0||span>30.001||input.numberOfChannels>2)throw Error('请截取 30 秒内的单声道或立体声采样。');
    const start=Math.round(at*input.sampleRate),frames=Math.min(input.length-start,Math.round(span*input.sampleRate));
    if(start<0||frames<4)throw Error('此处没有可用采样。');
    const b=ac.createBuffer(input.numberOfChannels,frames,input.sampleRate);
    for(let i=0;i<b.numberOfChannels;i++)b.copyToChannel(input.getChannelData(i).subarray(start,start+frames),i);
    change(()=>{s.sample=b;s.x.trimStart=0;s.x.trimEnd=1000});
  }
  $('sqLoad').onclick=()=>$('sqFile').click();
  $('sqFile').onchange=guard(async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    if(f.size>32*1024*1024)throw Error('采样文件上限 32 MiB。');
    const id=++s.load;tip('正在读取采样…');const b=await decode(f);
    if(live()&&s.load===id&&s.x.kind==='sample')copySample(b);
  });
  $('sqTake').onchange=guard(e=>{
    const t=state.tracks.find(t=>t.id===+e.target.value);e.target.value='';if(!t)return;
    s.load++;const b=arrangedBuffer(t),range=room.range;
    const a=Math.max(0,(range?.[0]??t.offset)-t.offset),end=Math.min(b.duration,range?range[1]-t.offset:a+8);
    copySample(b,a,Math.min(30,end-a));
    tip(range?'已取选区内的采样，最长 30 秒。':'已取音轨开头最多 8 秒，可先在时间线框选其他位置。');
  });
  $('sqImport').onclick=()=>$('sqMid').click();
  $('sqMid').onchange=guard(async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    if(file.size>4194304)throw Error('MIDI 文件上限 4 MiB。');
    const id=++s.load,bytes=await file.arrayBuffer();if(!live()||id!==s.load)return;
    const data=midiRead68(new Uint8Array(bytes),+$('sqImportBar').value,drums());
    change(()=>{Object.assign(s.x,{notes:data.notes,bars:data.bars,swing:0,repeat:1});s.selected.clear()},true);
    tip('已导入 '+data.notes.length+' 个音符，沿用工程速度。'+(data.more?'只取 16 小节，可更改起始小节。':'')+(data.skip?'跳过 '+data.skip+' 个鼓组外音符。':''));
  });
  $('sqExport').onclick=guard(async()=>{
    if(!s.x.notes.length)throw Error('请先写入音符。');
    const ok=await download(midiWrite68(s.x,bpmAt(s.at)),(s.target?.name||scoreVoices[s.x.kind])+'.mid');
    if(ok)tip('已导出 MIDI，使用片段起点速度。');
  });
  $('sqMidi').onclick=guard(async()=>{await midiConnect();if(live())$('sqPort').textContent=midiState.input?.name||'未连接，检查设备或在录音台选择输入端口。'});
  $('sqVoice').onchange=e=>{
    const v=e.target.value;
    change(()=>{if((v==='drums')!==drums()){s.x.notes=[];s.selected.clear()}s.x.kind=v},true);
    if(!s.x.notes.length&&s.past.at(-1)?.x.notes.length)tip('已切换音高布局。原来的音符可用撤回恢复。');
  };
  $('sqTarget').onchange=e=>{
    const t=tabs.find(t=>t.id===+e.target.value)||null;
    if(s.dirty&&!confirm('切换会丢弃未写入时间线的编曲草稿。继续吗？')){e.target.value=s.target?.id||'';return}
    scoreEditor68(t);
  };
  for(const el of $('score68').querySelectorAll('[data-sq]')){
    const k=el.dataset.sq;
    if(el.type==='range')el.oninput=()=>{el.nextElementSibling.textContent=el.value+el.nextElementSibling.dataset.unit};
    el.onchange=()=>change(()=>{
      const v=el.type==='checkbox'?el.checked:+el.value;
      if(k==='bars'&&s.x.notes.some(n=>n.t+n.d>v*scoreBar))throw Error('缩短会截断已有音符，请先移动或删除末尾音符。');
      s.x[k]=v;
    });
  }
  function at(t){change(()=>{if(!Number.isFinite(t)||t<0||t>=3600)throw Error('起点无效。');s.at=t})}
  $('sqZero').onclick=()=>at(0);$('sqHead').onclick=()=>at(state.time);$('sqBeat').onclick=()=>at(Math.max(0,beatTime(Math.round(beatIndex(s.at)))));
  $('sqAt').onchange=e=>at(e.target.valueAsNumber);
  $('sqGrid').onchange=e=>change(()=>s.x.grid=+e.target.value);
  $('sqSnap').onclick=()=>{$('sqSnap').setAttribute('aria-pressed',String(s.snap=!s.snap))};
  $('sqLess').onclick=()=>{s.zoom=Math.max(.33,s.zoom/1.5);draw()};
  $('sqMore').onclick=()=>{s.zoom=Math.min(3,s.zoom*1.5);draw()};
  $('sqQuant').onclick=()=>change(()=>{
    for(const n of s.selected.size?selected():s.x.notes){
      n.t=clamp(Math.round(n.t/s.x.grid)*s.x.grid,0,length()-s.x.grid);
      n.d=Math.min(length()-n.t,Math.max(s.x.grid,Math.round(n.d/s.x.grid)*s.x.grid));
    }
  });
  $('sqRemove').onclick=remove;$('sqDuplicate').onclick=duplicate;
  $('sqUndo').onclick=()=>undo();$('sqRedo').onclick=()=>undo(true);
  $('sqClear').onclick=()=>change(()=>{s.x.notes=[];s.selected.clear()});
  $('sqVelocity').oninput=e=>{$('sqVel').textContent=e.target.value;s.velocity=+e.target.value};
  $('sqVelocity').onchange=e=>{const v=+e.target.value;if(s.selected.size)change(()=>{for(const n of selected())n.v=v})};
  for(const [id,delta] of [['sqDown',-12],['sqUp',12]])$(id).onclick=()=>change(()=>{
    for(const n of s.selected.size?selected():s.x.notes)n.p+=delta;
  },true);
  function ownNode(buffer,level,at,loop){
    const node=crAudioNode(buffer,level,0,at,loop);s.nodes.add(node);
    const end=node.src.onended;node.src.onended=()=>{s.nodes.delete(node);end?.()};return node;
  }
  async function play(record){
    if(s.recording||s.playing||s.starting){stop();return}
    if(s.busy||s.drag)return;
    scoreStop68(s);const id=s.ticket,valid=()=>live()&&s.ticket===id;
    s.starting=true;tip('正在准备循环…');
    try{
      if(!s.x.notes.length&&!record)throw Error('先添加音符，或点录入开始演奏。');
      const plan=scoreSchedule(s.x,s.at,true),duration=plan.frames/ac.sampleRate;
      if(s.x.kind==='sample'&&!s.sample)throw Error('请先选择声音采样。');
      const parts=[];
      if(s.x.notes.length)parts.push([await scoreRender(s.x,s.at,s.sample,{once:true,valid}),.78]);
      if(!valid())return;
      if($('sqBed').checked){
        const bed=state.tracks.filter(t=>t!==s.target&&t.role==='伴奏'&&audible(t)&&trackIntersects(t,s.at,s.at+duration));
        if(bed.length*duration>360)throw Error('同时试听的伴奏过多，请先静音部分轨道。');
        for(const t of bed)parts.push([vfCopyInterval(arrangedBuffer(t),s.at-t.offset,duration),t.volume*.55]);
      }
      if($('sqClick').checked){
        const b=ac.createBuffer(1,plan.frames,ac.sampleRate),a=b.getChannelData(0);
        for(let k=0;k<s.x.bars*4;k++){
          const first=Math.round((beatTime(beatIndex(s.at)+k)-s.at)*ac.sampleRate);
          for(let i=0;i<ac.sampleRate*.045&&first+i<a.length;i++)a[first+i]=.23*Math.sin(2*Math.PI*(k%4?1020:1450)*i/ac.sampleRate)*Math.exp(-i/(ac.sampleRate*.008));
        }
        parts.push([b,.7]);
      }
      await ensureMonitorOutput();if(!valid())return;
      s.start=ac.currentTime+.055;s.duration=duration;
      const scale=1/Math.max(1,parts.reduce((sum,row)=>sum+row[1],0));
      for(const [b,level] of parts)ownNode(b,level*scale,s.start,true);
      s.playing=true;s.recording=record;s.starting=false;
      $('sqPlay').textContent='■  停止';$('sqRec').setAttribute('aria-pressed',String(record));
      $('sqCursor').hidden=false;
      tip(record?'正在录入，松开按键写入音符。再次点击停止。':'循环试听当前片段 · 未经过轨道效果器');
      const frame=()=>{
        if(!valid()||!s.playing)return;
        const t=Math.max(0,ac.currentTime-s.start)%duration;
        const px=s.width*(beatIndex(s.at+t)-beatIndex(s.at))*scorePPQ/length();
        $('sqCursor').style.transform='translateX('+px+'px)';
        if(px<scroll.scrollLeft||px>scroll.scrollLeft+scroll.clientWidth-86)scroll.scrollLeft=Math.max(0,px-30);
        s.raf=requestAnimationFrame(frame);
      };frame();
    }catch(e){if(valid()){scoreStop68(s);tip(e.message,true)}}
    finally{if(live()&&s.ticket===id)s.starting=false}
  }
  function stop(){
    if(s.recording)for(const p of [...s.held.keys()])s.release(p);
    s.starting=false;scoreStop68(s);paintNotes();
  }
  s.release=p=>{
    const h=s.held.get(p);if(!h)return;s.held.delete(p);
    if(h.node&&!drums()){
      const a=h.node.gain.gain;a.cancelScheduledValues(ac.currentTime);a.setTargetAtTime(0,ac.currentTime,.014);
      try{h.node.src.stop(ac.currentTime+.09)}catch{}
    }
    if(!s.recording||s.x.notes.length>=scoreLimit)return;
    const tick=t=>(beatIndex(s.at+t)-beatIndex(s.at))*scorePPQ;
    const start=clamp(snap(tick(h.local)),0,length()-(s.snap?s.x.grid:1));
    const end=clamp(snap(tick(Math.min(s.duration,h.local+Math.max(0,ac.currentTime-h.time)))),start+1,length());
    push(snapshot());s.x.notes.push({p,t:start,v:h.v,d:Math.min(length()-start,drums()?s.x.grid:Math.max(s.snap?s.x.grid:12,end-start))});
    s.selected=new Set([s.x.notes.length-1]);paintNotes();
    tip('已录入 '+s.x.notes.length+' 个音符，停止后可量化或撤回。');
  };
  s.hit=guard(async(p,v)=>{
    if(s.busy||s.drag||s.starting||!live())return;
    if(s.held.has(p))s.release(p);
    const time=ac.currentTime,id=s.ticket,h={time,v,local:s.recording?Math.max(0,time-s.start)%s.duration:0};
    s.held.set(p,h);
    if(!s.playing)await ensureMonitorOutput();
    if(!live()||id!==s.ticket||s.held.get(p)!==h)return;
    const b=await scoreRender({...s.x,notes:[{p,t:0,d:120,v}]},0,s.sample,{hit:{p,v}});
    if(!live()||id!==s.ticket||s.held.get(p)!==h)return;
    h.node=ownNode(b,.54,ac.currentTime+.004,false);
  });
  keys.onpointerdown=e=>{
    const p=e.target.dataset.pitch68;if(p==null||e.button!==0)return;
    e.preventDefault();e.target.setPointerCapture(e.pointerId);s.hit(+p,s.velocity);
  };
  keys.onlostpointercapture=e=>{if(e.target.dataset.pitch68!=null)s.release(+e.target.dataset.pitch68)};
  $('sqRec').onclick=()=>play(true);$('sqPlay').onclick=()=>play(false);
  for(const id of ['sqClick','sqBed'])$(id).onchange=()=>{if(s.playing||s.starting)stop()};
  const pressed=new Map();
  function keyEvent(e){
    if(!live()||e.isComposing)return;
    const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
    if(e.type==='keyup'){
      if(pressed.has(e.code)){s.release(pressed.get(e.code));pressed.delete(e.code)}
      return;
    }
    if(e.target.closest('select,textarea,input:not([type=range]):not([type=checkbox])')&&!ctrl)return;
    const block=()=>{e.preventDefault();e.stopImmediatePropagation()};
    if(ctrl&&['z','y','a','d'].includes(k)){
      block();if(e.repeat)return;
      if(k==='a'){s.selected=new Set(s.x.notes.map((_,i)=>i));paintNotes()}
      else if(k==='d')duplicate();else undo(k==='y'||e.shiftKey);return;
    }
    if(ctrl||e.altKey)return;
    if(k==='escape'&&(s.drag||s.playing||s.starting)){block();if(s.drag)endDrag(true);else stop();return}
    if([' ','delete','backspace','z','x'].includes(k)){
      block();if(e.repeat)return;
      if(k===' ')play(false);else if(k==='z'||k==='x'){s.oct=clamp(s.oct+(k==='z'?-1:1),-1,8);tip('电脑键盘 · C'+s.oct)}
      else remove();return;
    }
    const i=(drums()?'asdfghjk':'awsedftgyhujk').indexOf(k);
    if(i>=0&&k.length===1){block();if(e.repeat)return;const p=drums()?scoreKit[i][0]:(s.oct+1)*12+i;pressed.set(e.code,p);s.hit(p,s.velocity)}
  }
  const listen={capture:true,signal:s.abort.signal};
  function guardClose(e){
    if(!live())return;
    if(s.drag){endDrag(true);e.preventDefault();e.stopImmediatePropagation();return}
    if(s.playing||s.starting)stop();
    if((s.dirty||s.busy)&&!confirm('编曲草稿尚未写入时间线。确定放弃并关闭？')){
      e.preventDefault();e.stopImmediatePropagation();
    }
  }
  $('close').addEventListener('click',guardClose,listen);
  $('panel').addEventListener('cancel',guardClose,listen);
  window.addEventListener('keydown',keyEvent,listen);window.addEventListener('keyup',keyEvent,listen);
  window.addEventListener('blur',()=>{if(s.drag)endDrag(true);for(const p of [...s.held.keys()])s.release(p);pressed.clear()},listen);
  async function apply(copy){
    if(s.busy||s.drag||!live())return;
    stop();const id=s.ticket,valid=()=>live()&&s.ticket===id;
    try{
      s.busy=true;$('score68').inert=true;tip('正在渲染乐器轨…');
      const x=scoreValidate(s.x),sample=s.sample,at=s.at,target=copy?null:s.target;
      const b=await scoreRender(x,at,sample,{valid});if(!valid())return;
      const t=scoreCommit(x,sample,b,at,target);
      scoreClose68();closePanel();if(room.active)revealLane(t);
      toast('已写入 '+t.name+'，可在编曲工作台继续编辑。');
    }catch(e){tip(e.message,true)}
    finally{if(live()){$('score68').inert=false;s.busy=false}}
  }
  $('sqNew').onclick=()=>apply(true);$('sqApply').onclick=()=>apply(false);
  draw(true);
}
