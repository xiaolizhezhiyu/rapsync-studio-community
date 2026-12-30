// No general JS evaluator or path access. Both the native host and this
// dispatcher check permission. A session token is valid for one grant only.
const mcpLocal={ticket:0,requested:'off',mode:'off',session:'',owner:null,exe:'',pid:0,imports:new Map(),next:0,log:[],lastEdit:null};
const mcpRoles=['主唱','和声','Ad-lib','伴奏'];
const mcpNames={hepai_mix_overview:'查看制作设置',hepai_mix_propose:'预览混音调整',hepai_mix_apply:'应用混音调整',hepai_mix_bus:'调整分组总线',hepai_creative_draft:'打开编排草稿',hepai_library_list:'查询个人单曲',hepai_library_analyze:'分析曲库单曲',
  hepai_library_complete:'补全曲库单曲',hepai_library_import:'单曲入库',hepai_status:'查看工程',hepai_list_imports:'查看临时素材',hepai_analyze_import:'分析素材',
  hepai_vocal_diagnose:'诊断人声',hepai_assistant_plan:'预览制作计划',hepai_assistant_apply:'确认制作计划',
  hepai_analyze_track:'分析音轨',hepai_set_track:'调整混音',hepai_add_track:'新增音轨',hepai_seek:'定位播放头',hepai_undo:'撤回 AI 编辑'};
function mcpGrant(mode){
  clearTimeout(mcpLocal.scoreTimer70);mcpLocal.scorePlan70=null;proposal42=null;clearTimeout(mcpLocal.expire48);mcpLocal.plan48=null;mcpLocal.scan48=(mcpLocal.scan48||0)+1;
  singlePreviews.clear();mcpLocal.mode=mode;mcpLocal.owner=projects.session;mcpLocal.lastEdit=null;
  mcpLocal.session=mode==='off'?'':crypto.randomUUID();
  document.body.dataset.mcp=mode;
  for(const id of ['projectsBtn','roomProjects'])$(id).title='我的项目'+({read:' · MCP 只读',edit:' · MCP 可编辑',off:''}[mode]);
  paintMcp();
}
function mcpSetMode(mode){
  mcpGrant('off');
  if(!nativeDesktop)return;
  mcpLocal.requested=mode;
  window.chrome.webview.postMessage({rapMcp:'mode',mode,ticket:++mcpLocal.ticket});
}
function mcpLeaveProject(){
  if(mcpLocal.mode!=='off'||mcpLocal.requested!=='off')mcpSetMode('off');
  mcpLocal.imports.clear();mcpLocal.log=[];mcpLocal.lastEdit=null;
}
function mcpTrackInfo(t){
  return {trackId:t.id,instrument:scoreSummary70(t),name:String(t.name).slice(0,120),role:String(t.role).slice(0,50),guide:!!t.guide,
    durationSec:analysisRound(trackDuration(t),3),offset:analysisRound(t.offset,3),volume:analysisRound(t.volume,3),pan:t.pan,
    mute:!!t.mute,solo:!!t.solo,fxBypass:!!t.fxBypass,polish:t.polish?.on?t.polish.mode:'off',locked:!!t.locked};
}
function mcpAvailable(){
  if(state.busy||state.recording||projects.loading||room.editDrag||editHistory.pending||editHistory.restoring)
    throw Error('正在录音、加载或编辑，请稍后重试。');
}
function mcpCanEdit(){
  mcpAvailable();
  if(state.playing||playPending)throw Error('请先暂停播放再编辑。');
  if($('panel').open&&!$('analysisStudio'))throw Error('请先完成当前窗口的操作。');
}
function mcpRepaint(){
  room.trackDirty=true;updateGains();paintSong();refreshRoom();renderMixerStrips();renderIfOpen();analysisOptions();
}
function mcpMarkEdit(){
  mcpLocal.lastEdit={entry:editHistory.past.at(-1),revision:projects.session.rev};
}
function mcpAdd(entry,buffer,role,offset,ai){
  mcpCanEdit();
  if(!mcpRoles.includes(role)||!Number.isFinite(offset)||offset<0||offset>3600||!state.freeTimeline&&offset>=state.duration)
    throw Error('请选择有效的声部和起点。');
  if(mcpLocal.imports.get(entry.id)!==entry)throw Error('素材已移出，请重新选择。');
  const t=track(entry.name,role,buffer,.85,false,offset);
  let clipped=false;
  historyAction((ai?'AI · ':'')+'加入音轨',()=>{
    clipped=extendForSources([t]);insertLane(t,state.tracks.at(-1));
  });
  if(ai)mcpMarkEdit();
  mcpLocal.imports.delete(entry.id);
  mcpRepaint();
  toast(clipped?'已添加，超出固定时间线的部分不会播放。':'已添加音轨 · '+entry.name);
  return {track:mcpTrackInfo(t),clipped};
}
async function mcpExecute(tool,args){
  const grant=mcpLocal.session,edit=['hepai_midi_apply','hepai_assistant_apply','hepai_mix_apply','hepai_mix_bus','hepai_creative_draft','hepai_library_import','hepai_library_complete','hepai_add_track','hepai_set_track','hepai_seek','hepai_undo'].includes(tool);
  const verify=()=>{
    if(!grant||grant!==mcpLocal.session||mcpLocal.owner!==projects.session||mcpLocal.mode==='off')throw Error('当前工程未授权，请在合拍里重新开启接口。');
    if(edit&&mcpLocal.mode!=='edit')throw Error('当前为只读，请在合拍里允许编辑。');
  };
  verify();
  if(!Object.hasOwn(mcpNames,tool)||!args||typeof args!=='object'||Array.isArray(args))throw Error('未知工具或无效请求。');
  function fields(...allowed){
    if(Object.keys(args).some(k=>!allowed.includes(k)))throw Error('请求包含不支持的字段。');
  }
  if(tool==='hepai_status'){
    fields();
    return {session:grant,mode:mcpLocal.mode,project:String(projects.session.meta?.name||state.title).slice(0,120),
      bpm:state.bpm,key:state.key,scale:state.scale,durationSec:analysisRound(state.duration,3),positionSec:analysisRound(current(),3),
      playing:!!state.playing,recording:!!state.recording,busy:!!state.busy,fxBypass:!!state.fxBypass,
      tracks:state.tracks.map(mcpTrackInfo)};
  }
  if(tool==='hepai_list_imports'){
    fields();return {imports:[...mcpLocal.imports.values()].map(e=>({importId:e.id,name:e.name,bytes:e.file.size}))};
  }
  mcpAvailable();
  if(tool.startsWith('hepai_library_')){
    if(edit&&args.session!==grant)throw Error('请重新查询工程和授权状态。');
    if(edit&&(state.playing||playPending||$('panel').open&&!$('analysisStudio')&&!$('libGrid')&&!$('singleReview')))throw Error('请先暂停播放并完成当前操作。');
    return singleTool(tool,args,fields,verify);
  }
  if(tool!=='hepai_analyze_import'&&args.session!==grant)throw Error('工程或授权已变化，请先调用 hepai_status。');
  if(edit)mcpCanEdit();
  if(tool.startsWith('hepai_midi_')||tool==='hepai_engine_status'||tool==='hepai_arrangement')return scoreTool70(tool,args,fields,verify);
  if(tool.startsWith('hepai_assistant_')||tool==='hepai_vocal_diagnose')return assistantMcp48(tool,args,fields,verify);
  if(tool.startsWith('hepai_mix_')||tool==='hepai_creative_draft')return producerMcp42(tool,args,fields,verify);
  if(tool==='hepai_analyze_import'||tool==='hepai_add_track'){
    if(edit)fields('session','importId','role','offset');else fields('importId');
    const entry=mcpLocal.imports.get(args.importId);
    if(!entry)throw Error('请在音频分析面板选择要处理的本机文件。');
    const buffer=await analysisDecode(entry.file);verify();
    if(edit)return mcpAdd(entry,buffer,args.role,args.offset===undefined?0:args.offset,true);
    const report=await analyzeAudio(buffer);verify();
    if(mcpLocal.imports.get(entry.id)!==entry)throw Error('素材已移出。');
    return {importId:entry.id,...report};
  }
  if(tool==='hepai_seek'){
    fields('session','seconds');
    if(!Number.isFinite(args.seconds)||args.seconds<0||args.seconds>state.duration)throw Error('位置超出时间线。');
    seek(args.seconds);return {positionSec:state.time};
  }
  if(tool==='hepai_undo'){
    fields('session');
    const prev=mcpLocal.lastEdit;
    if(!prev||prev.entry!==editHistory.past.at(-1)||prev.revision!==projects.session.rev)
      throw Error('没有可安全撤回的 AI 操作，已保留手动编辑。');
    historyUndo();mcpLocal.lastEdit=null;mcpRepaint();return {undone:true};
  }
  const t=state.tracks.find(row=>row.id===args.trackId);
  if(!t)throw Error('找不到音轨，请刷新工程状态。');
  if(tool==='hepai_analyze_track'){
    fields('session','trackId');
    if(!trackFrames(t))throw Error('这是一条空轨。');
    const buffer=arrangedBuffer(t),report=await analyzeAudio(buffer);verify();
    if(!state.tracks.includes(t)||arrangedBuffer(t)!==buffer)throw Error('分析期间音轨已变化，请重新分析。');
    return {trackId:t.id,source:'edited-dry',...report};
  }
  fields('session','trackId','volume','pan','mute','solo','fxBypass','polish');
  if(t.locked)throw Error('请先解锁音轨。');
  const change={};
  for(const k of ['mute','solo','fxBypass'])if(Object.hasOwn(args,k)){
    if(typeof args[k]!=='boolean')throw Error('开关必须是布尔值。');
    change[k]=args[k];
  }
  for(const [k,min,max] of [['volume',0,1.5],['pan',-100,100]])if(Object.hasOwn(args,k)){
    if(!Number.isFinite(args[k])||args[k]<min||args[k]>max)throw Error('请检查音量或声像范围。');
    change[k]=args[k];
  }
  if(Object.hasOwn(args,'polish')){
    if(!voiceEligible(t)||typeof args.polish!=='string'||args.polish!=='off'&&!Object.hasOwn(vpStyles,args.polish))
      throw Error('请选择合适的人声音轨和精修风格。');
    change.polish=args.polish==='off'?(t.polish?{...t.polish,on:false}:null):vpPreset(args.polish);
  }
  if(!Object.keys(change).length)throw Error('未提供要调整的参数。');
  historyAction('AI · 调整音轨',()=>Object.assign(t,change));mcpMarkEdit();mcpRepaint();
  return {track:mcpTrackInfo(t)};
}
if(nativeDesktop){
  window.chrome.webview.addEventListener('message',async event=>{
    const d=event.data;if(!d?.rapMcp)return;
    if(d.rapMcp==='ready'){
      mcpLocal.exe=d.exe;mcpLocal.pid=d.pid;
      if((d.ticket||0)!==mcpLocal.ticket)return;
      mcpLocal.requested=d.mode;mcpGrant(d.mode);if(d.error)toast(d.error);return;
    }
    if(d.rapMcp!=='call')return;
    let data,error=false;
    try{data=await mcpExecute(d.tool,d.args)}
    catch(e){error=true;data={message:e.message||'操作未完成。'}}
    const label=mcpNames[d.tool]||'请求';
    mcpLocal.log.unshift(new Date().toLocaleTimeString('zh-CN',{hour12:false})+'　'+label+(error?' · 未执行':' · 成功'));
    mcpLocal.log.length=Math.min(5,mcpLocal.log.length);paintMcp();
    window.chrome.webview.postMessage({rapMcp:'result',seq:d.seq,data,error});
  });
  window.chrome.webview.postMessage({rapMcp:'query'});
}

function paintMcp(){
  const area=$('mcpControls');if(!area)return;
  area.querySelectorAll('[data-grant]').forEach(b=>{
    b.setAttribute('aria-pressed',String(b.dataset.grant===mcpLocal.mode));
    b.disabled=!nativeDesktop||!mcpLocal.exe;
  });
  $('mcpScope').textContent=!nativeDesktop?'桌面版可连接 AI。当前版本支持本地分析。':
    ({off:'接口已关闭。开启后，本机同一 Windows 账户下的客户端可以连接。',
      read:'只读中 · 可查看工程、个人单曲、临时素材名，读取音符和引擎状态，诊断人声、预览制作及编曲计划。',
      edit:'允许编辑 · 可加轨、写入预览的编曲、调整混音、确认制作计划、定位和补全个人曲库。'}[mcpLocal.mode]);
  $('mcpLog').textContent=mcpLocal.log.join('\n')||'暂无调用记录';
  $('mcpConfig').hidden=!mcpLocal.exe;
  if(mcpLocal.exe){
    $('mcpJson').value=JSON.stringify({mcpServers:{hepai:{command:mcpLocal.exe,args:['--mcp']}}},null,2);
    $('mcpCmd').value="codex mcp add hepai -- '"+mcpLocal.exe.replaceAll("'","''")+"' --mcp";
  }
}
function analysisOptions(value){
  const menu=$('analysisSource');if(!menu)return;
  const prior=value||menu.value;
  menu.replaceChildren();
  for(const e of mcpLocal.imports.values())menu.add(new Option('素材 · '+e.name,'i'+e.id));
  for(const t of state.tracks)if(trackFrames(t))menu.add(new Option('音轨 · '+t.name,'t'+t.id));
  if([...menu.options].some(o=>o.value===prior))menu.value=prior;
  if(prior!==menu.value||!menu.value)menu.dispatchEvent(new Event('change'));
}
function analysisView(d){
  const metric=(label,num,unit)=>'<div><small>'+label+'</small><b>'+esc(num??'—')+'</b><span>'+unit+'</span></div>';
  const percent=v=>v==null?'未识别':'参考度 '+Math.round(v*100)+'%';
  return '<div class="anMetrics">'+metric('速度 · BPM',d.bpm,percent(d.beatConfidence))+
    metric('调式',analysisKeyText(d),percent(d.keyConfidence))+metric('综合响度',d.loudnessLUFS,'LUFS')+
    metric('真峰值',d.truePeakDbTP,'dBTP')+metric('声道',d.onlySide?'仅'+d.onlySide+'侧':d.channels===1?'单声道':'立体声',d.correlation==null?'':'相关度 '+d.correlation)+
    metric('首次有声',d.firstSoundSec,'秒 / 共 '+d.durationSec+' 秒')+'</div><div class="anHints">'+
    (d.hints.map(s=>'<div>'+esc(s)+'</div>').join('')||'未发现明显的峰值或声道问题。')+'</div>';
}
function analysisPanel(back){
  modal('音频分析 · MCP','<div id="analysisStudio"><section class="anSource">'+
    '<div class="anHead"><h3>本机分析</h3><span>剪辑后 · 效果前</span></div>'+
    '<label class="anDrop">'+icon('upload')+'<b>选择或拖入音频</b><span>仅暂存，确认后才加入时间线</span><input id="anFiles" type="file" multiple accept="'+audioAccept+'"></label>'+
    '<div class="anLine"><select id="analysisSource" aria-label="选择音频"></select><button class="chip" id="anRun">分析</button></div>'+
    '<div id="analysisReport" aria-live="polite"></div>'+
    '<div class="anLine" id="anActions" hidden><select id="anRole" aria-label="加入声部">'+mcpRoles.map(r=>'<option>'+r+'</option>').join('')+'</select>'+
    '<button class="chip" id="anRemove">移出素材</button><button class="chip" id="anStore">存入曲库</button><button class="primary" id="anAppend">加入音轨</button></div>'+
    '<small class="anNote">节拍和调式为估算，速度可能相差一倍。分析不会更改工程设置。</small></section>'+
    '<section id="mcpControls"><div class="anHead"><h3>AI 接口</h3><span>本机 MCP</span></div>'+
    '<div class="anModes"><button data-grant="off">关闭</button><button data-grant="read">只读</button><button data-grant="edit">允许编辑</button></div>'+
    '<p id="mcpScope" aria-live="polite"></p><p>接口不发送音频。连接的 AI 可以读取名称和分析数据。切换工程或退出后授权失效。</p>'+
    '<details id="mcpConfig" hidden><summary>连接 AI 客户端</summary><label>Codex · PowerShell<input id="mcpCmd" readonly></label>'+
    '<button class="link" id="mcpCopyCmd">复制命令</button><label>通用 MCP 配置<textarea id="mcpJson" rows="4" readonly></textarea></label>'+
    '<button class="link" id="mcpCopyJson">复制配置</button></details>'+
    '<h4>最近调用</h4><div id="mcpLog"></div></section></div><div class="foot">'+
    '<button id="anBack" class="link">返回项目</button><button id="anFinish" class="primary">完成</button></div>',true);
  const menu=$('analysisSource'),input=$('anFiles'),drop=input.parentElement,report=$('analysisReport'),run=$('anRun');
  const item=()=>menu.value.startsWith('i')?mcpLocal.imports.get(+menu.value.slice(1)):null;
  const lane=()=>menu.value.startsWith('t')?state.tracks.find(t=>t.id===+menu.value.slice(1)):null;
  let ticket=0;
  menu.onchange=()=>{
    ticket++;const entry=item();
    $('anActions').hidden=!entry;run.disabled=!menu.value;run.textContent='分析';
    if(entry){const role=inferStemRole(entry.name);$('anRole').value=mcpRoles.includes(role)?role:'主唱'}
    report.textContent=menu.value?'点击分析，查看速度、调式、响度和声道。':'请选择本机音频或先录制音轨。';
  };
  run.onclick=async()=>{
    const entry=item(),t=lane(),n=++ticket;
    report.textContent='正在本机分析…';run.disabled=true;
    try{
      mcpAvailable();
      if(!entry&&!t)throw Error('请先选择音频。');
      const buffer=entry?await analysisDecode(entry.file):arrangedBuffer(t),d=await analyzeAudio(buffer);
      if(n===ticket&&menu.isConnected)report.innerHTML=analysisView(d);
    }catch(e){if(n===ticket)report.textContent=e.message}
    finally{if(n===ticket)run.disabled=false}
  };
  function stage(files){
    let first='';
    for(const file of files){
      if(mcpLocal.imports.size>=16){toast('最多暂存 16 个文件。');break}
      if(!file.size||!(/^audio\//i.test(file.type)||/\.(mp3|wav|flac|aac|m4a|ogg|opus|webm|aiff?)$/i.test(file.name)))continue;
      const id=++mcpLocal.next;
      mcpLocal.imports.set(id,{id,name:base(file).slice(0,100)||'本地音频',file});first||='i'+id;
    }
    if(!first){report.textContent='请选择有效的音频，或先移出已有素材。';return}
    analysisOptions(first);menu.onchange();run.click();
  }
  input.onchange=()=>{stage([...input.files]);input.value=''};
  drop.ondragover=e=>{e.preventDefault();e.stopPropagation();drop.classList.add('drag')};
  drop.ondragleave=()=>drop.classList.remove('drag');
  drop.ondrop=e=>{e.preventDefault();e.stopPropagation();drop.classList.remove('drag');stage([...e.dataTransfer.files])};
  $('anRemove').onclick=()=>{const entry=item();if(entry){mcpLocal.imports.delete(entry.id);analysisOptions()}};
  $('anStore').onclick=async e=>{
    const entry=item(),button=e.currentTarget;if(!entry)return;
    button.disabled=true;
    try{
      const r=await singleCreate(entry.file,()=>{
        if(!menu.isConnected||!$('panel').open||item()!==entry)throw Error('素材已切换。');
      });
      mcpLocal.imports.delete(entry.id);analysisOptions();toast('已存入个人曲库 · '+r.song.title);
    }catch(err){report.textContent=err.message}finally{button.disabled=false}
  };
  $('anAppend').onclick=async e=>{
    const entry=item(),role=$('anRole').value,button=e.currentTarget;if(!entry)return;
    button.disabled=true;
    try{
      const buffer=await analysisDecode(entry.file);
      if(menu.isConnected&&$('panel').open&&item()===entry){
        const {track}=mcpAdd(entry,buffer,role,0,false);analysisOptions('t'+track.trackId);menu.onchange();run.click();
      }
    }catch(err){report.textContent=err.message}finally{button.disabled=false}
  };
  for(const b of $('mcpControls').querySelectorAll('[data-grant]'))b.onclick=()=>mcpSetMode(b.dataset.grant);
  for(const suffix of ['Cmd','Json'])$('mcpCopy'+suffix).onclick=async()=>{
    const field=$('mcp'+suffix);field.select();
    try{await navigator.clipboard.writeText(field.value);toast('已复制')}catch{toast('已选中，请按 Ctrl+C 复制')}
  };
  $('anBack').onclick=back||projectsPanel;$('anFinish').onclick=closePanel;
  analysisOptions();menu.onchange();paintMcp();
}
