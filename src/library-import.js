// Use the separated vocal, not the mastered mix, for dynamics and tone.
// Performer names are credits. A timbre change is a suggestion, not identification.
function confirmStemKey65(r,data,k){
  // Verified user fields never participate in an automatic rewrite. The
  // native estimate uses separated bass, so keep it as independent evidence.
  const previous=data.key,auto=r.automatic;
  data.key=null;
  if(r.fields.key&&!Object.hasOwn(auto,'key'))return;
  const conflicts=previous?.key&&previous.keyConfidence>=.6&&k&&
    (autoToneRoot(previous.key)!==k.root||previous.scale!==k.scale);
  if(k?.reliable&&(!conflicts||k.gap>.2)){
    data.key={key:keyRootNames[k.root],scale:k.scale,keyConfidence:analysisRound(k.confidence)};
  }else if(k?.segments.length||conflicts||k&&r.fields.key&&k.gap>.07&&
      (autoToneRoot(r.fields.key)!==k.root||r.fields.scale!==k.scale)){
    for(const field of ['key','scale','keyConfidence'])if(Object.hasOwn(auto,field)){
      delete auto[field];delete r.fields[field];
    }
  }
}
function ingestArrange(r,data){
  const f=r.fields,env=data.envelope,auto=r.automatic;
  const assign=(k,v)=>{if(!Object.hasOwn(f,k)||Object.hasOwn(auto,k)){auto[k]=v;f[k]=v}};
  if(data.bpm){
    assign('bpm',data.bpm);
    if(auto.analysis)auto.analysis.take='按 '+f.bpm+' BPM 跟拍，按段确认换气和叠唱位置。';
  }
  if(data.key&&(!f.key||Object.hasOwn(auto,'key')))for(const [k,v] of Object.entries(data.key))assign(k,v);
  if(f.bpm&&data.bpm&&data.starts.length){
    assign('offset',data.offset);
    assign('score',{step:4,repeat:false,starts:data.starts,chords:data.chords,notes:{high:[],low:[]}});
  }
  const median=(list,def)=>list.length?list.slice().sort((a,b)=>a-b)[Math.floor(list.length/2)]:def;
  const gate=Math.max(-57,median(env.map(x=>x[0]),-27)-14);
  const active=env.filter(x=>x[0]>gate);
  if(!active.length)return;
  const center=median(active.map(x=>x[2]),-17),level=median(active.map(x=>x[0]),-24);
  const candidate=(f.sections?.length?f.sections:[{start:0,name:'全曲'}]).map(s=>({...s}));
  const starts=candidate.map(s=>s.start);
  const metrics=candidate.map((s,i)=>{
    const block=env.slice(Math.floor(s.start),Math.ceil(starts[i+1]??r.duration)),sung=block.filter(x=>x[0]>gate);
    return {tone:median(sung.map(x=>x[2]),center),level:median(sung.map(x=>x[0]),level),
      density:sung.length/Math.max(1,block.length),bed:median(block.map(x=>x[1]),-24),count:sung.length};
  });
  const credits=[...new Set((f.artist||'').split(/\s*(?:\/|、|&|,|，|\bfeat\.?|\bft\.?)\s*/i).map(s=>s.trim()).filter(Boolean))].slice(0,4);
  const pick=(artist,bright,hook)=>{
    const matches=profiles.filter(p=>artist&&p.artist.toLowerCase()===artist.toLowerCase());
    const pool=matches.length?matches:profiles.filter(p=>!p.id.startsWith('album_')).slice(0,32);
    const fit=p=>Math.abs(p.hp-clamp(82+(bright+17)*2,62,108))/24+
      Math.abs(p.comp.ratio-(hook?2.85:f.bpm>124?3.9:3.25))+
      Math.abs(p.reverb.seconds-(hook?1.65:f.bpm>124?.65:1.1))*.85;
    return pool.sort((a,b)=>fit(a)-fit(b))[0]?.id||profiles[0]?.id;
  };
  for(const m of String(f.title||r.fallback).matchAll(/\b(?:feat|ft)\.?\s*([^()\[\]·]+?)(?=\s*(?:\(|\)|\[|\]|$))/gi)){
    for(const name of m[1].split(/\s*(?:\/|&|,|，|、)\s*/)){
      if(name.trim()&&credits.length<4&&!credits.some(n=>n.toLowerCase()===name.trim().toLowerCase()))credits.push(name.trim());
    }
  }
  const first=metrics.find(x=>x.count>=4)?.tone??center;
  const contrast=metrics.filter(x=>x.count>=5).sort((a,b)=>Math.abs(b.tone-first)-Math.abs(a.tone-first))[0]?.tone??first;
  const players=(credits.length?credits:['主唱']).map((name,i)=>({
    id:'ABCD'[i],name,base:i===0&&voiceById(f.presetId)&&!auto.presetId?f.presetId:pick(name,i?contrast:first,false),chorus:pick(name,i?contrast:first,true)
  }));
  const rows=candidate.map((s,i)=>{
    const m=metrics[i],kind=m.density<.18&&i===0?'intro':m.density<.18&&i===candidate.length-1?'outro':
      m.density>.52&&m.level>level+.8&&m.bed>-28?'chorus':'verse';
    const second=players.length===2&&Math.abs(first-contrast)>4&&m.count>=5&&Math.abs(m.tone-first)>Math.abs(m.tone-contrast)+1.5;
    const singer=second?'B':'A',v=vocalMacro(kind);
    v.tone=analysisRound(clamp(v.tone+(m.tone-center)*.27,-2.8,2.8),1);
    v.control=analysisRound(clamp(v.control+(m.level-level)*.2,-2.4,2.4),1);
    v.space=analysisRound(clamp(v.space+(m.density<.46?1.2:-.5),-5,4),1);
    v.echo=analysisRound(v.echo+(m.density>.8?-1.5:.5),1);
    const name=(i+1)+' · '+vocalKinds[kind]+'候选'+(players.length>1?' · '+singer:'');
    s.name=name;
    return {start:s.start,kind,name,singer,...v};
  });
  if(!rows.length||rows[0].start!==0)return;
  const plan=safeVocalPlan({version:1,enabled:true,players,inputs:{mono:'',left:'A',right:players.length>1?'B':''},rows,
    note:'根据本机分轨估算段落及混音。歌手来自文件标签，分唱仅供参考，请在分段混音中确认。'},r.duration,null);
  if(!plan)return;
  assign('vocalPlan',plan);assign('presetId',players[0].base);assign('sections',candidate);
  const a=f.analysis||{};
  assign('analysis',{...a,angle:[a.angle,f.score?data.chords.filter(x=>x!=='—').length+' 小节和弦估计':'节拍待确认'].filter(Boolean).join(' · '),
    mix:'按参考人声的明亮度、强弱和演唱密度拟合 '+rows.length+' 段。'+(players.length>1?'歌手分段待确认。':'')+(a.mix||'')});
}
const ingestStageNames={analyze:'等待分析',separate:'等待分轨',words:'四轨已保存 · 待转写',commit:'等待写入'};
function ingestLanding(){
  return '<div class="ingestLanding"><button id="ingestOpen" class="primary">'+icon('upload')+'批量导入</button>'+
    '<div><strong id="ingestSummary">本机处理</strong><small id="ingestSub">拖入多首歌曲，完成后自动入库</small></div></div>';
}
function ingestDetail(song){
  const split=song.tracks.length===4;
  return '<div class="singlePicker"><button class="chip" id="analyzeSingle">分析补全</button>'+
    '<button class="chip" id="rebuildSingle">'+(split?'重新分轨分析':'重新分析 / 分轨')+'</button>'+
    '<small>个人单曲 · '+(song.analysis?'已分析':'待分析')+' · '+(split?'伴奏已开启，参考人声与八度导音默认静音':'单轨原音')+'</small></div>'+
    (split?'<p class="hint">分段、分唱和和弦为估计，可在分段混音中调整。'+(song.lyricStatus==='draft'?'本机转写未经校对，请逐句确认。':'')+'</p>':'');
}
function ingestRebuild(r){
  if(!r)return;
  if(ingest.jobs.some(j=>j.target===r.id&&['queued','paused','failed'].includes(j.status))){ingestPanel();return}
  ingestPanel(r);
}
function ingestDrop(area,receive){
  for(const type of ['dragenter','dragover','dragleave','drop'])area.addEventListener(type,e=>{
    if(!Array.from(e.dataTransfer?.types||[]).includes('Files'))return;
    e.preventDefault();e.stopPropagation();
    if(type==='dragleave'&&area.contains(e.relatedTarget))return;
    area.classList.toggle('dragging',type==='dragenter'||type==='dragover');
    if(type==='drop')receive(Array.from(e.dataTransfer.files));
  });
}
function bindIngestLanding(){
  $('ingestOpen').onclick=()=>ingestPanel();
  ingestDrop(document.querySelector('.libAlbumLanding'),files=>ingestPanel(null,files));
  ingestPaint();
}
function ingestPanel(target=null,files=[]){
  const {split,words}=ingest.caps,known=!!target?.stems;
  const help=split?'分离伴奏和参考人声，生成高低八度导音。':'需在 Windows 桌面版配置本机分轨引擎。';
  const chosen=target?[target.file]:files;
  modal(target?'重新分析歌曲':'批量导入曲库','<div id="ingestPanel"><div class="ingestLayout"><section class="ingestSetup">'+
    '<h3>'+(target?'更新这首歌':'选择处理方式')+'</h3>'+
    '<label class="ingestOption"><input type="radio" name="ingestMode" value="split" '+(split?'checked':'disabled')+'><span><b>智能分轨</b><small>'+help+'</small></span></label>'+
    '<label class="ingestOption"><input type="radio" name="ingestMode" value="quick" '+(known?'disabled':!split?'checked':'')+'><span><b>单轨分析</b><small>保留原音，读取封面、速度、调式与能量段。</small></span></label>'+
    '<label class="ingestWords"><input id="ingestWords" type="checkbox" '+(split&&words&&!target?.song.lyrics?'checked':'disabled')+'>缺歌词时本机转写草稿</label>'+
    (!words?'<small class="ingestMuted">本机未配置转写模型，仍可使用内嵌或自备歌词。</small>':'')+
    (target?'<div class="ingestTarget"><b>'+esc(target.song.title)+'</b><small>保留原文件、手动资料、已校对歌词和已有项目。重新分析只更新曲库。</small></div>':
    '<label class="ingestDrop" id="ingestDrop">'+icon('upload')+'<b>拖入音频或点击选择</b><small>FLAC · MP3 · WAV · M4A 等，可多选</small>'+
      '<input type="file" id="ingestFiles" multiple accept="'+audioAccept+'"></label>')+
    '<button id="ingestStart" class="primary"></button><small class="ingestMuted">每首上限 512 MB，分轨最长 10 分钟。相同文件自动跳过，同名录音保留不同版本。</small></section>'+
    '<section class="ingestQueue"><header><h3>导入队列 <span id="ingestCount"></span></h3><button class="link" id="ingestClear">清除已完成</button></header>'+
    '<div id="ingestList"></div><div id="ingestTotals" role="status"></div></section></div>'+errBox+
    '<div class="foot"><button class="link" id="ingestBack">返回曲库</button><span>关闭面板后继续处理，退出软件后下次从已完成的阶段接续。</span><button class="secondary" id="ingestClose">后台处理</button></div></div>',true);
  const list=$('ingestList'),start=$('ingestStart'),box=$('ingestWords');
  let selection=chosen;
  const mode=()=>document.querySelector('input[name="ingestMode"]:checked')?.value;
  const display=()=>{
    start.disabled=!selection.length||!mode();start.textContent=target?'开始更新':selection.length?'加入队列 · '+selection.length+' 首':'请先选择音频';
    if(!target&&selection.length){
      const drop=$('ingestDrop');drop.querySelector('b').textContent=selection.length===1?selection[0].name:'已选 '+selection.length+' 首';
      drop.querySelector('small').textContent='共 '+(selection.reduce((n,f)=>n+f.size,0)/1048576).toFixed(1)+' MB · 点击重新选择';
    }
    box.disabled=!words||mode()!=='split'||!!target?.song.lyrics;
  };
  for(const input of all('input[name="ingestMode"]'))input.onchange=display;
  if(!target){
    const set=files=>{selection=files;display()};
    $('ingestFiles').onchange=e=>{set(Array.from(e.target.files));e.target.value=''};
    ingestDrop($('ingestDrop'),set);
  }
  start.onclick=async()=>{
    if(start.disabled)return;
    const batch=selection,options={mode:mode(),words:!box.disabled&&box.checked,target:target?.id,revision:target?.revision};
    start.disabled=true;start.textContent='正在保存源文件…';
    try{
      await ingestEnqueue(batch,options);
      if(!list.isConnected)return;
      if(target){ingestPanel();return}
      selection=[];$('ingestDrop').querySelector('b').textContent='继续添加歌曲';$('ingestDrop').querySelector('small').textContent='拖入音频或点击选择';
    }catch(e){if(list.isConnected)$('err').textContent=e.message;else toast(e.message)}
    finally{if(list.isConnected)display()}
  };
  $('ingestBack').onclick=()=>target?libraryPanel(target.id):libraryAlbumPanel();
  $('ingestClose').onclick=()=>$('panel').close();
  $('ingestClear').onclick=async()=>{
    const done=ingest.jobs.filter(j=>['done','duplicate'].includes(j.status));
    try{
      await ingestTx(['queue'],s=>{for(const j of done)s('queue').delete(j.id)});
      await ingestNotify();
    }catch(e){toast(e.message)}
  };
  list.onclick=async e=>{
    const button=e.target.closest('[data-action]');if(!button)return;
    button.disabled=true;
    try{await ingestControl(button.closest('[data-task]').dataset.task,button.dataset.action)}
    catch(e){if(e.name!=='AbortError')toast(e.message)}
    finally{button.disabled=false}
  };
  display();ingestPaint();
}
function ingestPaint(){
  const {jobs,live}=ingest;
  const count=status=>jobs.filter(j=>j.status===status).length;
  const active=count('queued'),failed=count('failed'),paused=count('paused'),done=count('done'),skipped=count('duplicate');
  if($('ingestSummary')){
    $('ingestSummary').textContent=active?'后台处理中 · '+active+' 首':failed||paused?(failed+paused)+' 项待处理':jobs.length?'查看导入记录':ingest.caps.split?'本机智能分轨':'本机分析';
    $('ingestSub').textContent=live?live.label+' · '+live.percent+'%':'可拖入多首歌曲，完成后自动入库';
  }
  const list=$('ingestList');if(!list?.isConnected)return;
  $('ingestCount').textContent=active||paused||failed?'· '+(active+paused+failed):'';
  $('ingestClear').disabled=!(done+skipped);
  $('ingestTotals').textContent='已入库 '+done+'　跳过 '+skipped+'　暂停 '+paused+'　失败 '+failed;
  const button=(op,label)=>'<button class="chip" data-action="'+op+'">'+label+'</button>';
  const order={queued:0,failed:1,paused:2,done:3,duplicate:3};
  const sorted=[...jobs].sort((a,b)=>order[a.status]-order[b.status]||(order[a.status]===3?b.created-a.created:a.created-b.created));
  const html=sorted.map(j=>{
    const running=live?.id===j.id&&j.status==='queued',complete=['done','duplicate'].includes(j.status);
    let text=j.status==='done'?(j.updated?'已更新':'已入库')+' · '+j.tracks+' 轨'+(j.device==='cuda'?' · GPU':'')+(j.draft?' · 歌词待核对':''):
      j.status==='duplicate'?'已跳过 · 文件内容相同':j.status==='failed'?j.error:j.status==='paused'?'已暂停 · '+ingestStageNames[j.stage]:
      running?live.label+' · '+live.percent+'%':ingestStageNames[j.stage];
    const actions=complete?button('open','查看'):button(j.status==='queued'?'pause':'resume',j.status==='queued'?'暂停':j.status==='failed'?'重试':'继续')+
      (j.status==='failed'&&j.stage==='words'?button('skip','先用四轨'):j.status==='failed'&&j.stage==='separate'&&!singleRecords.get(j.target)?.stems?button('skip','改用单轨'):'')+button('cancel','取消');
    return '<article data-task="'+esc(j.id)+'" data-status="'+j.status+'"><div><b title="'+esc(j.name)+'">'+esc(j.title||j.name)+'</b><small>'+esc(text)+'</small>'+
      (running?'<progress max="100" value="'+live.percent+'"></progress>':'')+'</div><aside>'+actions+'</aside></article>';
  }).join('')||'<div class="ingestEmpty">'+icon('albums')+'<b>还没有导入任务</b><small>选择歌曲并加入队列，可在这里查看进度。</small></div>';
  if(list._last!==html){
    const focus=list.contains(document.activeElement)?[document.activeElement.closest('[data-task]')?.dataset.task,document.activeElement.dataset.action]:null;
    list.innerHTML=html;list._last=html;
    if(focus)list.querySelector('[data-task="'+CSS.escape(focus[0])+'"] [data-action="'+CSS.escape(focus[1])+'"]')?.focus({preventScroll:true});
  }
}
