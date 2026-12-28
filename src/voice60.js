// Shared audition transport with the diagnostic panel. Switching tracks,
// pages or projects invalidates all pending analysis and releases previews.
function voice60Label(n,unit='',digits=1){return Number.isFinite(n)?n.toFixed(digits)+unit:'—'}
function voice60Note(n){return Number.isFinite(n)?keyRootNames[(Math.round(n)%12+12)%12]+(Math.floor(Math.round(n)/12)-1):'—'}
function v60Row(title,value){return '<div><small>'+title+'</small><strong>'+value+'</strong></div>'}
function v60Status(s,msg,bad=false){if(vocal49Valid(s))vocal49Message(msg,bad)}
function v60Levels(p){
  if(!p?.samples.length)return '<div class="v60Blank"><b>从一段干声开始</b><p>选一条自己录的独唱，或在录音台试唱。先用平常的音量，再试试轻声和副歌。</p></div>';
  const rows=p.samples,traits=rows.map(x=>x.data),median=k=>v60Average(rows,k),one=k=>v60Average(traits,k);
  const curve=VF_CENTERS.map((_,i)=>vfQuantile(traits.map(x=>x.curve[i]),.5));
  return '<div class="v60Plot">'+vocal49Plot({curve})+'</div><div class="v60Numbers">'+
    v60Row('常用音域',voice60Note(median('lo'))+' – '+voice60Note(median('hi')))+
    v60Row('动态范围',voice60Label(one('range'),' dB'))+v60Row('低中频重心',voice60Label(one('center'),' Hz',0))+
    v60Row('稳音偏移',voice60Label(median('offset'),' 音分',0))+'</div>';
}
function v60Head(s){
  const p=s.person,rows=p?.samples||[],types=new Set(rows.map(x=>x.kind));
  return '<div class="v60Head"><div><div class="v60Kicker">PERSONAL VOICE　/　06</div><h3>'+esc(p?.name||'建立个人档案')+'</h3>'+
    '<p>'+(p?(p.enabled?'正在使用':'已暂停')+'　·　'+rows.length+' 个样本　·　'+types.size+' 种唱法':'只在本机保存特征和偏好，档案中不存音频。')+'</p></div>'+
    '<div class="v60Graph">'+v60Levels(p)+'</div></div>';
}
function v60Nav(s){
  const p=s.person,db=v60Store(),takes=state.tracks.filter(vfIsTake);
  return '<div class="v60Toolbar"><div class="v49Listen">'+[['mix','个性化混音'],['study','学习声音'],['prefs','偏好与设备']].map(([id,name])=>
    '<button class="chip" data-v60-page="'+id+'" aria-pressed="'+(id===s.page60)+'" '+(!p&&id!=='study'?'disabled':'')+'>'+name+'</button>').join('')+'</div>'+
    '<select aria-label="个人档案" id="v60Person"><option value="">＋ 新档案</option>'+db.people.map(x=>'<option value="'+x.id+'" '+(p?.id===x.id?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select>'+
    '<select id="v60Track" aria-label="人声轨" '+(!takes.length?'disabled':'')+'>'+(takes.map(t=>'<option value="'+t.id+'" '+(t===s.t?'selected':'')+'>'+esc(t.name)+'</option>').join('')||'<option>暂无独立人声</option>')+'</select></div>';
}
function v60SafeClick(s,fn){return async()=>{
  if(!vocal49Valid(s)||s.working)return;
  try{await fn()}catch(err){v60Status(s,err.message||'无法完成这项操作。',true)}
}}
function v60Study(s){
  const p=s.person,device=v60Device(s.t),selection=vfSelection();
  $('v60Body').innerHTML='<div class="v60Columns"><section class="v60Card"><h4>采集干声</h4>'+
    (!p?'<label>档案名称<input id="v60Name" type="text" maxlength="24" value="我的声音'+(v60Store().people.length?' '+(v60Store().people.length+1):'')+'"></label>':'')+
    '<div class="v60Modes">'+Object.entries(V60_KINDS).map(([id,label],i)=>'<button class="chip" data-v60-kind="'+id+'" aria-pressed="'+(i===0)+'">'+label+'</button>').join('')+'</div>'+
    '<p id="v60Advice"></p><div class="v60Actions"><button class="secondary" id="v60Trial">'+icon('mic')+(room.active?'录 15 秒试唱':'去录音台')+'</button>'+
    '<button class="chip" id="v60Import">'+icon('upload')+'选本机干声</button><input type="file" accept="audio/*,.flac,.wav,.m4a,.mp3" hidden id="v60File"></div>'+
    '<p id="v60Source">'+(s.t?'当前轨道 · '+esc(s.t.name)+'　/　'+esc(device.label):'请录制或选择一条人声。')+'</p>'+
    (selection&&s.t?'<label><input type="checkbox" id="v60Select"> 仅学习时间线选区</label>':'')+'</section>'+
    '<section class="v60Card"><h4>学习记录</h4><div class="v60List">'+
    (p?.samples.length?p.samples.slice(0,5).map(x=>'<div><b>'+V60_KINDS[x.kind]+'</b><span>'+esc(x.label)+'</span><strong>'+x.data.active.toFixed(1)+' s</strong></div>').join(''):
    '<p>建议录制 5 至 15 秒，包含强弱变化、换气和拖音。换麦后补录同一种唱法，方便比较设备差异。</p>')+
    '</div><p>每人保留最近 12 段的统计值。删除档案不会改动录音和已经应用的混音。</p>'+
    '<label><input type="checkbox" id="v60Confirm"> 这是我的独立干声，同意将分析数据保存在本机</label>'+
    '<button class="primary" id="v60Learn" disabled>'+(p?'加入这段样本':'分析并建立档案')+'</button></section></div>';
  const advice={speech:'按平时的速度说唱，留出自然停顿。',melody:'唱有音高起伏的一句，保留滑音和颤音。',soft:'用轻声唱一句，避免离麦克风太近。',power:'用副歌力度演唱，留意不要让输入过载。'};
  let kind='speech',file=null;
  for(const el of all('[data-v60-kind]'))el.onclick=()=>{
    kind=el.dataset.v60Kind;
    for(const x of all('[data-v60-kind]'))x.setAttribute('aria-pressed',String(x===el));
    $('v60Advice').textContent=advice[kind];
  };
  $('v60Advice').textContent=advice[kind];
  const ready=()=>$('v60Learn').disabled=s.working||!$('v60Confirm').checked||!(s.t||file);
  $('v60Confirm').onchange=ready;
  $('v60Import').onclick=()=>$('v60File').click();
  $('v60File').onchange=()=>{
    file=$('v60File').files[0]||null;
    $('v60Source').textContent=file?'本机干声 · '+file.name+'　/　不绑定设备':s.t?s.t.name:'请选择干声。';
    if($('v60Select'))$('v60Select').disabled=!!file;
    $('v60Confirm').checked=false;ready();
  };
  $('v60Trial').onclick=v60SafeClick(s,()=>{
    if(!state.tracks.length)throw Error('请先新建空白工程或打开曲库中的歌曲。');
    const active=room.active,trial={profile60:true,id:p?.id||'',kind,name:$('v60Name')?.value};
    vocal49Detach();closePanel();
    if(!active){recordPanel(state.time);toast('确认输入后，点「我的声音」里的「录 15 秒试唱」。');return}
    beginTake([],trial);
  });
  $('v60Learn').onclick=v60SafeClick(s,async()=>{
    const name=$('v60Name')?.value,confirmed=$('v60Confirm').checked,scope=!file&&$('v60Select')?.checked?selection:null;
    const style=kind,source=file;
    s.working=true;ready();v60Status(s,'正在本机测量音域、咬字和动态…');
    const valid=()=>vocal49Valid(s);
    try{
      let t=s.t;
      if(source){
        if(source.size>64*1024*1024)throw Error('请选 64 MB 以内的短干声。');
        const buf=await ac.decodeAudioData(await source.arrayBuffer());
        if(!valid())return;
        t={buffer:buf,role:'主唱',name:'本机干声',offset:0,_vfFile:true};
      }
      const sample=await v60Sample(t,style,valid,scope);
      if(!valid())return;
      if(source!==file||style!==kind||!$('v60Confirm').checked)throw Error('采集选择有变化，请再试一次。');
      const saved=v60SaveSample(name,p?.id,sample,confirmed);
      openVoice60(s.t,saved.enabled&&s.t&&!source?'mix':'study',false,'已学习 '+sample.data.active.toFixed(1)+' 秒有效人声。');
    }finally{if(valid()){s.working=false;ready()}}
  });
}
function v60AfterTrial(t,trial){
  const current=v60Current();
  const create=!trial.id||trial.id!==current?.id;
  openVoice60(t,'study',create);
  if(!$('voice60'))return;
  if(create&&trial.name&&$('v60Name'))$('v60Name').value=trial.name;
  for(const el of all('[data-v60-kind]'))if(el.dataset.v60Kind===trial.kind)el.click();
}
function v60PrefsUI(s){
  const p=s.person,rows=p.samples,devices=new Map();
  for(const x of rows){
    if(!devices.has(x.key))devices.set(x.key,[]);
    devices.get(x.key).push(x);
  }
  $('v60Body').innerHTML='<div class="v60Columns"><section class="v60Card"><h4>个人偏好</h4>'+
    '<div class="v60Preferences">'+vocal49Sliders(V60_PREFS,p.prefs,true)+'</div>'+
    '<label><input id="v60On" type="checkbox" '+(p.enabled?'checked':'')+'> 启用档案</label>'+
    '<label><input id="v60Auto" type="checkbox" '+(p.auto?'checked':'')+'> 新录音自动适配</label>'+
    '<label><input id="v60Follow" type="checkbox" '+(p.learn?'checked':'')+'> 从手动调整中学习</label>'+
    '<small>同一麦克风匹配多人档案时，暂停自动适配和学习。请在智能混音中手动勾选本次使用的档案。</small>'+
    '<p>自动适配和偏好学习只用于已建档设备的输入 1。学习已提交的快速宏、效果链和修音调整，不读取客串声部。</p>'+
    '<button class="primary" id="v60SavePrefs">保存偏好</button></section>'+
    '<section class="v60Card"><h4>设备与环境</h4><div class="v60List">'+
    [...devices.values()].map(list=>'<div><b>'+esc(list[0].label)+'</b><span>'+list.length+' 段</span><strong>'+voice60Label(v60Average(list,'noise'),' dBFS')+'</strong></div>').join('')+
    '</div><p>静音处估计的底噪仅供参考。未知来源仅用于个人统计，不会绑定当前麦克风。</p>'+
    '<div class="v60Numbers">'+v60Row('齿音相对能量',voice60Label(v60Average(rows.map(x=>x.data),'ess'),' dB'))+
    v60Row('起音偏移估计',voice60Label(v60Average(rows,'timing'),' ms',0))+v60Row('手动学习',p.changes+' 次')+
    v60Row('滑音帧占比',voice60Label(v60Average(rows,'glide')==null?null:100*v60Average(rows,'glide'),'%'))+'</div>'+
    '<p>起音偏移只在节拍稳定时提供估计，不移动片段。最多能撤销最近 6 次学习或偏好修改。</p>'+
    '<div class="v60Actions"><button class="chip" id="v60Undo" '+(!p.history.length?'disabled':'')+'>撤销'+esc(p.history[0]?.action||'学习')+'</button>'+
    '<button class="chip" id="v60Reset">重置偏好</button><button class="chip" id="v60Forget">删除档案</button></div>'+
    '<button class="link" id="v60Old">管理旧版麦克风档案</button></section></div>';
  vocal49Bind(V60_PREFS,null,true);
  const repaint=msg=>openVoice60(s.t,'prefs',false,msg);
  $('v60SavePrefs').onclick=v60SafeClick(s,()=>{
    v60Edit(p.id,'偏好修改',x=>{x.prefs=v60Prefs(vocal49Read(V60_PREFS));x.enabled=$('v60On').checked;x.auto=$('v60Auto').checked;x.learn=$('v60Follow').checked});
    repaint('已更新本机偏好，工程保持原样。');
  });
  $('v60Undo').onclick=v60SafeClick(s,()=>{
    v60Edit(p.id,'',x=>{if(x.history.length)Object.assign(x,v60State(x.history.shift()))});repaint('已撤销上一次学习或偏好修改。');
  });
  $('v60Reset').onclick=v60SafeClick(s,()=>{
    v60Edit(p.id,'重置',x=>{x.prefs=v60Prefs();x.dials=v60Dials();x.changes=0});repaint('已恢复默认值。');
  });
  $('v60Forget').onclick=v60SafeClick(s,()=>{
    if(!$('v60Forget').dataset.yes){$('v60Forget').dataset.yes='1';$('v60Forget').textContent='确认删除';return}
    const db=v60Store();db.people=db.people.filter(x=>x.id!==p.id);db.active='';v60Write(db);
    openVoice60(s.t,'study',true,'档案及其学习历史已删除。');
  });
  $('v60Old').onclick=()=>openVocal49(s.t,'profile');
}
function v60MixUI(s){
  const p=s.person,t=s.t;
  if(!t||!p?.enabled){
    $('v60Body').innerHTML='<div class="v60Card"><h4>'+(!p?.enabled?'档案已暂停':'还没有独立人声')+'</h4><p>'+(!p?.enabled?'在「偏好与设备」重新启用后，可以继续生成方案。':'录音后在这里对比原混音与个人方案，也可以继续添加样本。')+'</p><button class="primary" id="v60Next">'+(!p?.enabled?'查看偏好':'去录音台')+'</button></div>';
    $('v60Next').onclick=()=>{if(!p?.enabled)return openVoice60(t,'prefs');closePanel();if(!room.active)recordPanel(state.time)};
    return;
  }
  const canTone=t.autoTone?.enabled&&!t.autoTone.localOnly&&!hasPitchEdits(t)&&t.autoTone.mode!=='midi'&&!t.autoTone.events?.length;
  const engine=v60Context(p,t),scope=vfSelection(),bed=vfBedTracks().length>0;
  $('v60Body').innerHTML='<div class="v60Work"><section class="v60Card"><div class="v60Title"><h4>处理方向</h4><button id="v60SaveDials" class="link">记为默认</button></div>'+
    '<div class="v60Title"><span>参考唱法</span><select id="v60Kind" aria-label="参考唱法"><option value="">自动 · 声部与段落</option>'+
    [...new Set(p.samples.map(x=>x.kind))].map(k=>'<option value="'+k+'">'+V60_KINDS[k]+'</option>').join('')+'</select></div>'+
    '<div class="v60Dials">'+vocal49Sliders(V60_DIALS,p.dials)+'</div>'+
    '<label><input id="v60Tune" type="checkbox" '+(canTone?'checked':'disabled')+'> '+(canTone?'同时适配 Auto Tune':'保留当前修音设置')+'</label></section>'+
    '<section class="v60Card"><div class="v60Title"><h4>方案参数</h4><select id="v60Scope" aria-label="适配范围"><option value="all">整轨 · 保留分段</option>'+
    (scope?'<option value="selection">仅时间线选区</option>':'')+(t.voiceFit?.ranges||[]).map((r,i)=>'<option value="'+i+'">'+mmss(r.start)+' – '+mmss(r.end)+'</option>').join('')+'</select></div>'+
    '<p>'+esc(rackLabel(t))+'　·　'+esc(t.role)+'　·　'+(engine.same?'已匹配录音设备':'仅采用个人特征')+'</p>'+
    '<div id="v60Measures" class="v60Numbers"></div><p id="v60Review"></p></section></div>'+
    '<footer class="v49Row"><div class="v49Listen"><button class="chip" id="v49a" aria-pressed="false" disabled>A 原混音</button><button class="chip" id="v49b" aria-pressed="true" disabled>B 个人方案</button></div>'+
    '<button class="chip" id="v49Play" aria-pressed="false" disabled>循环试听</button><label><input type="checkbox" id="v60Bed" '+(bed?'checked':'disabled')+'> 伴奏</label>'+
    '<small id="v60Match"></small><button class="primary" id="v60Apply" disabled>应用到本轨</button></footer>';
  const read=()=>v60Dials(vocal49Read(V60_DIALS)),valid=()=>vocal49Valid(s);
  const schedule=(delay=210)=>{
    clearTimeout(s.timer);const ticket=++s.ticket;
    vocal49Stop(s);s.starting=false;s.result=null;
    for(const id of ['v49Play','v49a','v49b','v60Apply'])$(id).disabled=true;
    $('v60Measures').replaceChildren();$('v60Review').textContent='';$('v60Match').textContent='';
    const current=()=>vocal49Valid(s,ticket);
    v60Status(s,'正在测量干声和同段伴奏…');
    s.timer=setTimeout(async()=>{
      if(!current())return;
      try{
        const area=$('v60Scope').value,bounds=area==='all'?null:area==='selection'?scope:t.voiceFit?.ranges?.[+area];
        const original=t.voiceFit,raw=arrangedBuffer(t),tone=t.autoTone;
        const window60=vocal49Window(t,bounds);
        const plan={...v60Context(p,t,v60Device(t),true,window60.start+window60.duration/2,$('v60Kind').value),dials:read()};
        const proposed=!bounds&&canTone&&$('v60Tune').checked?v60Tone(tone,plan):null;
        const result=await vocal49Analyze(t,{engine:plan,window60,tone:proposed,memo:s.memo??={},bounds,preview:true,withBed:$('v60Bed').checked,
          validate:current,progress:m=>{if(current())v60Status(s,m)}});
        if(!current())return;
        const f=bounds?vfAtTime(result.fit,bounds.start):result.fit,front=vfFrontAt(result.fit,bounds?.start??result.window.start,t);
        if(!f||!front)throw Error('选段中没有可用的人声，请重新选择。');
        s.result={...result,proposed,original,raw,tone};
        $('v60Measures').innerHTML=v60Row('低中频',vfSigned(front.body)+' dB')+v60Row('空气感',vfSigned(front.air)+' dB')+
          v60Row('压缩阈值',vfSigned(front.threshold)+' dB')+v60Row('混响发送',vfSigned(front.space)+' dB');
        $('v60Review').textContent='动态 '+result.diagnosis.dynamic.toFixed(1)+' → '+result.diagnosis.afterDynamic.toFixed(1)+' dB　·　峰值 '+result.diagnosis.blendPeak.toFixed(1)+' dBFS'+
          (proposed?'　·　修音力度 '+proposed.strength+'%，颤音保留 '+proposed.vibrato+'%':'');
        $('v60Match').textContent='等响 '+result.preview.target.toFixed(1)+' LUFS';
        $('v60Apply').textContent=bounds?'应用到选段':'应用到本轨';
        for(const id of ['v49Play','v49a','v49b','v60Apply'])$(id).disabled=false;
        v60Status(s,mmss(result.window.start)+' – '+mmss(result.window.end)+'　'+(result.diagnosis.blendPeak>-.1?'峰值较高，建议降低音轨电平。':'已复检，切换 A / B 对比听感。'),result.diagnosis.blendPeak>-.1);
      }catch(err){if(current())v60Status(s,err.message,true)}
    },delay);
  };
  vocal49Bind(V60_DIALS,()=>schedule());
  $('v60Kind').onchange=$('v60Bed').onchange=$('v60Tune').onchange=()=>schedule(0);
  $('v60Scope').onchange=()=>{
    const scoped=$('v60Scope').value!=='all';
    $('v60Tune').disabled=!canTone||scoped;
    $('v60Tune').checked=!!canTone&&!scoped;schedule(0);
  };
  $('v60SaveDials').onclick=v60SafeClick(s,()=>{
    v60Edit(p.id,'默认设置',x=>{x.dials=read()});v60Status(s,'已保存个人默认值，不会改动现有工程。');
  });
  $('v49Play').onclick=()=>vocal49Play(s);
  for(const k of ['a','b'])$('v49'+k).onclick=()=>vocal49Switch(s,k);
  $('v60Apply').onclick=v60SafeClick(s,()=>{
    const r=s.result;
    if(!valid()||!r||t.voiceFit!==r.original||arrangedBuffer(t)!==r.raw||t.autoTone!==r.tone)throw Error('轨道发生了变化，请重新分析。');
    const fit=vfSafeFit(r.fit);if(!fit)throw Error('方案无效，保留原混音。');
    vocal49Stop(s);
    historyAction('应用个性化人声',()=>{
      t.voiceFit=fit;if(r.proposed)t.autoTone=r.proposed;
      room.trackDirty=true;if(state.takes.some(k=>k.track===t))state.unsavedTakes=true;
    });
    if(r.proposed)autoToneChanged(t);
    refreshVoice();if(room.active)refreshRoom();
    closePanel();toast('已应用个人方案，可以撤回。');
  });
  schedule(0);
}
function openVoice60(t,page='',create=false,notice=''){
  if(state.recording||state.busy||projects.loading)return;
  pause();stopVoiceAudition();
  const db=v60Store(),p=create?null:v60Current(db);
  const candidates=state.tracks.filter(vfIsTake);
  t=candidates.includes(t)?t:candidates.find(x=>x.id===room.selectedClip?.track)||room.last?.find(x=>candidates.includes(x))||candidates.find(x=>!x.mute)||candidates[0]||null;
  const target=p?.samples.length?(page||'mix'):'study';
  modal('我的声音','<section id="vocal49Studio"><div id="voice60"></div></section>',true);
  const s=vocal49Session={t,person:p,page:'personal',page60:target,ticket:0,playTicket:0,key:'b',working:false};
  $('voice60').innerHTML=v60Nav(s)+v60Head(s)+'<div id="v60Body"></div><p role="status" id="v49Message"></p>';
  $('v60Track').onchange=()=>openVoice60(state.tracks.find(x=>x.id===+$('v60Track').value),target,!p);
  $('v60Person').onchange=v60SafeClick(s,()=>{
    const next=$('v60Person').value;
    if(next){const fresh=v60Store();fresh.active=next;v60Write(fresh)}
    openVoice60(t,next?'mix':'study',!next);
  });
  for(const b of all('[data-v60-page]'))b.onclick=()=>openVoice60(t,b.dataset.v60Page,!p);
  if(target==='study')v60Study(s);else if(target==='prefs')v60PrefsUI(s);else v60MixUI(s);
  if(notice)v60Status(s,notice);
}
$('railVoice60').onclick=()=>openVoice60();
$('roomVoice60').onclick=()=>openVoice60();
