// In the artist browser default to the singer and form under the playhead.
// Explicit whole-song selection is kept separate from all per-singer edits.
function vocalTargetKey(row){return row?row.singer+'.'+(['chorus','bridge'].includes(row.kind)?row.kind:'base'):'all'}
function vocalTargetOptions(){
  const p=state.vocalPlan;if(!p)return '';
  return p.players.map(player=>'<optgroup label="'+esc(player.id+' · '+playerName(player))+'">'+
    [['base','基础音色'],['chorus','副歌'],['bridge','桥段']].map(([k,n])=>'<option value="'+player.id+'.'+k+'">'+
      esc(player.id+' · '+playerName(player)+' / '+n)+'</option>').join('')+'</optgroup>').join('')+
    '<option value="all">固定全曲 · 不分段</option>';
}
function vocalGuidePosition(){
  const plan=state.vocalPlan;
  if($('vocalEditor')){
    const row=vocalView.plan.rows[vocalView.index];
    if(row.kind==='intro')return {at:vocalView.plan.rows.find(r=>r.kind==='verse'||r.kind==='chorus')?.start??row.start};
    return {at:row.start,singer:vocalView.slot||row.singer};
  }
  const key=$('voiceTarget')?.value;
  if(plan&&key&&key!=='all'){
    const [singer,k]=key.split('.'),type=k==='base'?'verse':k;
    const now=vocalRowAt(state.time);
    const row=now.kind===type&&now.singer===singer?now:plan.rows.find(r=>r.singer===singer&&r.kind===type)||
      plan.rows.find(r=>r.kind===type)||plan.rows.find(r=>r.singer===singer&&r.kind!=='intro')||now;
    return {at:row.start,singer};
  }
  return {at:librarySections(librarySongs().find(s=>s.id===state.libraryId)||{}).find(hookAt)?.start??state.time};
}
function vocalIntent(row){
  if(row.kind==='intro')return '轻声进入';
  if(row.kind==='outro')return '保留尾音';
  if(row.double<=-3&&row.width<80)return row.control<0?'近讲 · 保留轻重':'短句 · 收紧字头';
  if(row.kind==='chorus')return row.width>=128?'宽叠 · 打开副歌':'加厚 · 保留中心';
  if(row.kind==='bridge')return row.space>0?'留白 · 延长尾音':'过渡 · 收住回声';
  return row.control>0?'贴拍 · 紧凑咬字':'近唱 · 保留呼吸';
}
let vocalView=null;
function vocalStamp(t){
  const cs=Math.round(t*100);
  return pad(Math.floor(cs/6000))+':'+pad(Math.floor(cs/100)%60)+'.'+pad(cs%100);
}
function vocalStatus(){
  return state.fxBypass?'已旁通':state.fx.rack?'全曲 DIY':state.vocalPlan?.enabled?'分段已开':'固定预设';
}
function vocalInputLabel(ch){
  const plan=state.vocalPlan;
  if(!plan?.enabled||state.fx.rack||state.fxBypass)return '';
  const slot=inputSinger(ch)||vocalRowAt(state.time)?.singer;
  return (plan.players.length>1?slot+' · ':'')+playerName(playerOf(slot));
}
function paintVocalPosition(frame=false){
  if(!room.active&&!$('panel').open)return;
  const plan=state.vocalPlan,time=state.time,idx=vocalRowIndex(time,plan);
  // The clock stays at display rate. Input labels only change on a route,
  // rack, role or section change. Structural renders always force a refresh.
  if(room.active&&!$('panel').open){
    const old=room.vocalLabels;
    if(frame&&old&&old.plan===plan&&old.idx===idx&&old.mix===state.mixProfile&&old.rack===state.fx.rack&&
      old.bypass===state.fxBypass&&old.enabled===plan?.enabled&&old.cues===room.cues)return;
    room.vocalLabels={plan,idx,mix:state.mixProfile,rack:state.fx.rack,bypass:state.fxBypass,enabled:plan?.enabled,cues:room.cues};
  }else room.vocalLabels=null;
  if($('vocalNow')&&vocalView){
    const model=vocalView.plan,live=vocalRowIndex(time,model),r=model.rows[live];
    $('vocalClock').textContent=vocalStamp(time);
    $('vocalCursor').style.left=(clamp(time/state.duration,0,1)*100)+'%';
    if($('vocalNow').dataset.index!==String(live)){
      $('vocalNow').dataset.index=String(live);
      $('vocalNow').textContent=vocalPartName(r,model)+' · '+vocalKinds[r.kind];
      for(const b of all('[data-vocal-row]'))b.classList.toggle('isPlaying',+b.dataset.vocalRow===live);
    }
    if(!$('vocalSeek').matches(':active'))$('vocalSeek').value=String(time);
    rangeFill($('vocalSeek'));
  }
  if($('mixVocalLabel')||$('roomProfile')&&room.active){
    const key=[plan?.enabled,idx,state.mixProfile,state.fxBypass,!!state.fx.rack].join('/');
    const live=state.fxBypass?'混音已旁通':rackLabel();
    const label=$('mixVocalLabel');
    if(label&&label.textContent!==live)label.textContent=live;
    if(room.active){
      const armed=armedRoles().map((_,ch)=>vocalInputLabel(ch));
      const text=armed.length===2&&armed.every(Boolean)?armed.join(' / '):
        inputSinger(0)&&!state.fxBypass?vocalRouteName(routeTrack(0)):live;
      if($('roomProfile').textContent!==text)$('roomProfile').textContent=$('roomProfile').title=text;
      for(const el of all('[data-arm-singer]')){
        const name=armed[+el.dataset.armSinger]||'';
        if(el.textContent!==name)el.textContent=name;
        if(el.hidden!==!name)el.hidden=!name;
      }
      const toggle=$('roomVocalPlan'),active=String(!!plan?.enabled&&!state.fx.rack&&!state.fxBypass);
      if(toggle&&toggle.dataset.active!==active)toggle.dataset.active=active;
    }
    if(label&&label.dataset.position!==key){
      label.dataset.position=key;
      for(const b of all('[data-track-route]')){
        const t=state.tracks[+b.dataset.trackRoute];if(t)b.textContent=rackLabel(t);
      }
    }
  }
}
function vocalEditor(back='mix'){
  if(state.recording||state.busy)return;
  stopVoiceAudition();
  const plan=state.vocalPlan||initialVocalPlan();
  vocalView={back,plan,index:vocalRowIndex(state.time,plan)};
  modal('分段混音','<div id="vocalEditor">'+
    '<div class="vpTop"><div class="vpTransport"><button id="previewMix" class="chip"></button><time id="vocalClock"></time><span id="vocalNow"></span></div>'+
    '<div class="vpActions"><button id="vocalReset" class="link">恢复编排</button><button id="vocalEnable" class="vpEnable"></button></div></div>'+
    '<section class="vpTimeline"><div id="vocalBars"></div><i id="vocalCursor"></i></section>'+
    '<div class="vpScrub"><time>00:00</time><input id="vocalSeek" aria-label="混音试听位置" type="range" min="0" step=".01" max="'+state.duration+'"><time>'+mmss(state.duration)+'</time></div>'+
    '<div class="vpColumns"><div class="vpParts"><div class="vpLine"><b>演唱顺序</b><button id="vocalSplit" class="link" title="在当前播放位置切分方案，保留原音轨">'+icon('plus')+'在光标处分段</button></div><div id="vocalRows"></div></div>'+
    '<div class="vpDetail"><div id="vocalPlayers"></div><section id="vocalFields"></section><details id="vocalRoutes"><summary>歌手名称、录音分配与演唱说明</summary><div id="vocalRouteOptions"></div></details></div></div>'+
    '<div class="vpFooter"><small id="vocalHint" role="status"></small><div class="row">'+
    (state.tracks.some(t=>t.guide&&t.role==='主唱')?'<button id="guidePreview" class="chip">试用导唱 8 秒</button>':'')+
    '<button id="vocalDone" class="primary">'+(back==='room'?'回到录音台':back==='voice'?'返回艺人预设':'返回混音')+'</button></div></div></div>',true);
  $('previewMix').onclick=()=>{stopVoiceAudition();toggle()};
  $('vocalSeek').oninput=e=>{stopVoiceAudition();rangeFill(e.target);seek(+e.target.value)};
  $('vocalSeek').onchange=()=>vocalSelect(vocalRowIndex(state.time,vocalView.plan),false);
  $('vocalDone').onclick=()=>{stopVoiceAudition();if(back==='room'){pause();closePanel();refreshRoom()}else if(back==='voice')voicePanel();else mixPanel()};
  if(back==='room'&&plan.players.length>1)$('vocalRoutes').open=true;
  if($('guidePreview')){
    $('guidePreview').onclick=()=>voiceAudition?stopVoiceAudition():startVoiceAudition();
    $('panel').addEventListener('close',stopVoiceAudition,{once:true});
  }
  $('vocalEnable').onclick=()=>changeVocalPlan('切换分段混音',plan=>{
    if(state.fx.rack||state.fxBypass||!plan.enabled){
      // Keep a reversible copy when the user explicitly switches away from the whole-song rack.
      if(state.fx.rack){plan.parkedRack=safeRack(state.fx.rack);delete state.fx.rack}
      plan.enabled=true;plan.legacy=false;state.fxBypass=false;
    }else{
      plan.enabled=false;
      if(plan.parkedRack){state.fx.rack=plan.parkedRack;delete plan.parkedRack}
    }
  },false);
  $('vocalReset').onclick=()=>changeVocalPlan('恢复分唱和段落编排',plan=>{
    const fresh=initialVocalPlan();fresh.enabled=plan.enabled;
    if(!activeVocalSong()?.vocalPlan)fresh.enabled=false;
    if(plan.parkedRack)fresh.parkedRack=plan.parkedRack;
    state.vocalPlan=vocalView.plan=fresh;
    vocalView.index=vocalRowIndex(state.time,fresh);vocalView.slot='';
    for(const t of state.tracks)t.singer=safeSinger(t.singer,fresh);
  },false);
  $('vocalSplit').onclick=()=>{
    const at=roundTime(current()),p=vocalView.plan,i=vocalRowIndex(at,p),next=p.rows[i+1]?.start??state.duration;
    if(p.rows.length>=128)return vocalFeedback('最多 128 段。');
    if(at-p.rows[i].start<.1||next-at<.1)return vocalFeedback('先拖动上方时间条，把光标放在段落中间。');
    changeVocalPlan('插入混音分段',plan=>{
      plan.rows.splice(i+1,0,{...historyClone(plan.rows[i]),name:'新分段',start:at});vocalView.index=i+1;vocalView.slot='';
    });
  };
  paintVocalEditor();paintPlay();
}
function revealVocalRow(){
  const list=$('vocalRows'),cur=list?.children[vocalView?.index];
  if(!cur||!list.clientWidth)return;
  if(list.scrollWidth>list.clientWidth)list.scrollLeft=Math.max(0,cur.offsetLeft-(list.clientWidth-cur.offsetWidth)/2);
  if(cur.offsetTop<list.scrollTop)list.scrollTop=cur.offsetTop;
  else if(cur.offsetTop+cur.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=cur.offsetTop+cur.offsetHeight-list.clientHeight;
}
window.addEventListener('resize',()=>{if($('vocalEditor'))requestAnimationFrame(revealVocalRow)});
function vocalFeedback(text){if($('vocalHint'))$('vocalHint').textContent=text}
function vocalSelect(i,locate=true){
  const view=vocalView;
  if(!view||!$('vocalEditor'))return;
  stopVoiceAudition();view.index=clamp(i,0,view.plan.rows.length-1);view.slot='';
  if(locate)seek(view.plan.rows[view.index].start);
  paintVocalEditor();
}
function restoreVocalEditor(){
  if(!vocalView||!$('vocalEditor'))return;
  stopVoiceAudition();vocalView.plan=state.vocalPlan||initialVocalPlan();
  vocalView.index=clamp(vocalView.index,0,vocalView.plan.rows.length-1);
  paintVocalEditor();paintPlay();
}
function changeVocalPlan(label,fn,activate=true){
  stopVoiceAudition();
  historyAction(label,()=>{
    state.vocalPlan=vocalView.plan;
    if(activate&&!state.fx.rack){state.vocalPlan.enabled=true;state.vocalPlan.legacy=false}
    fn(state.vocalPlan);room.trackDirty=true;
  });
  refreshVoice();paintVocalEditor();
}
function vocalOptions(plan,selected,auto=false){
  return (auto?'<option value="">自动跟随段落</option>':'')+
    plan.players.map(p=>'<option value="'+p.id+'" '+(p.id===selected?'selected':'')+'>'+p.id+' · '+esc(playerName(p))+'</option>').join('');
}
function vocalLeadOptions(plan,row){
  const single=vocalOptions(plan,row.together?'':row.singer);
  if(plan.players.length<2)return single;
  return single+'<optgroup label="合唱 · 单轨跟随领唱">'+plan.players.map(p=>
    '<option value="duet-'+p.id+'" '+(row.together&&row.singer===p.id?'selected':'')+'>合唱 · '+p.id+' 领唱</option>').join('')+'</optgroup>';
}
function vocalPresets(selected,inherit=''){
  return (inherit?'<option value="">'+esc(inherit)+'</option>':'')+
    profiles.map(p=>'<option value="'+p.id+'" '+(p.id===selected?'selected':'')+'>'+esc(p.artist+' · '+p.style)+'</option>').join('');
}
function vocalValue(k,n){
  const unit=vocalControls[k][4];return (n>0&&unit!=='%'?'+':'')+Number(n.toFixed(2))+' '+unit;
}
function paintVocalEditor(){
  if(!$('vocalEditor')||!vocalView)return;
  const {index:i,plan}=vocalView,{rows,players}=plan,row=rows[i];
  const next=rows[i+1]?.start??state.duration,dual=players.length>1;
  const enabled=plan.enabled&&!state.fx.rack&&!state.fxBypass;
  const top=$('panelContent').scrollTop,list=$('vocalRows'),scroll=list.scrollTop;
  $('vocalEnable').textContent=state.fx.rack?'从 DIY 切回分段':state.fxBypass?'恢复分段效果':enabled?(plan.parkedRack?'分段已开 · 切回 DIY':'分段已开'):'开启分段';
  $('vocalEnable').setAttribute('aria-pressed',String(enabled));
  $('vocalEnable').title=enabled?'关闭自动分段，保留设置':'启用按歌手和段落混音';
  $('vocalNow').removeAttribute('data-index');
  $('vocalBars').innerHTML=rows.map((r,j)=>{
    const length=(rows[j+1]?.start??state.duration)-r.start;
    const text=vocalStamp(r.start)+'  '+vocalPartName(r,plan)+' · '+r.name;
    return '<button data-jump-vocal="'+j+'" data-person="'+r.singer+'" data-kind="'+r.kind+'" data-duet="'+!!r.together+'" style="flex:'+length+' 1 0" title="'+esc(text)+'" aria-label="'+esc(text)+'" aria-pressed="'+(i===j)+'"><span>'+esc(r.together?'合唱':vocalKinds[r.kind])+'</span></button>';
  }).join('');
  list.innerHTML=rows.map((r,j)=>'<button data-vocal-row="'+j+'" data-person="'+r.singer+'" aria-pressed="'+(i===j)+'" title="'+esc(r.name)+'">'+
    '<time>'+vocalStamp(r.start)+'</time><i>'+r.singer+'</i><span><b>'+esc(r.name)+'</b><small>'+esc(vocalPartName(r,plan))+' · '+vocalKinds[r.kind]+'</small></span></button>').join('');
  for(const b of all('[data-vocal-row]'))b.onclick=()=>vocalSelect(+b.dataset.vocalRow);
  for(const b of all('[data-jump-vocal]'))b.onclick=()=>vocalSelect(+b.dataset.jumpVocal);
  list.scrollTop=scroll;
  $('vocalPlayers').innerHTML='<div class="vpLine"><b>歌手音色</b><small>副歌与桥段自动调节，也可换预设</small></div>'+
    players.map(p=>'<div class="vpPerformer" data-person="'+p.id+'"><i>'+p.id+'</i>'+
    [['base','基础预设'],['chorus','副歌预设'],['bridge','桥段预设']].map(([k,label])=>'<label>'+label+'<select aria-label="歌手 '+p.id+' '+label+'" data-performer="'+p.id+'" data-recipe="'+k+'">'+vocalPresets(p[k],k==='base'?'':k==='chorus'?'自动 · 副歌变化':'自动 · 桥段变化')+'</select></label>').join('')+'</div>').join('')+
    (players.length<4?'<button id="vocalSecond" class="link">'+icon('plus')+'添加第'+'一二三四'[players.length]+'位歌手</button>':'');
  for(const el of all('[data-performer]'))el.onchange=()=>changeVocalPlan('修改歌手音色',()=>{playerOf(el.dataset.performer,plan)[el.dataset.recipe]=el.value});
  if($('vocalSecond'))$('vocalSecond').onclick=()=>changeVocalPlan('添加歌手',p=>{
    const id='ABCD'[players.length];
    if(!id)return;
    const alt=profiles.find(x=>!players.some(y=>y.base===x.id))||profiles[0];
    if(!alt)return;
    if(players.length>=2){
      for(const r of p.rows){
        if(!r.voices){
          const other=players.find(y=>y.id!==r.singer);
          r.voices={[other.id]:r.other||vocalAmounts(r)};
          delete r.other;
        }
        r.voices[id]=vocalAmounts(r);
      }
    }else{p.inputs.left='A';p.inputs.right='B'}
    p.players.push({id,name:'歌手 '+id,base:alt.id,chorus:'',bridge:''});
  });
  const slot=safeSinger(vocalView.slot,plan)||row.singer,values=vocalValues(row,slot);
  const recipe=vocalRecipe(row,slot,plan,true);
  const heard=voiceById(values.specific)||recipe,stats=heard.measured;
  const ref=heard.measureScope?'<details class="vpReference"><summary>'+esc(heard.reference)+' · '+esc(heard.measureScope)+' · '+esc(heard.style)+'</summary><p>'+esc(heard.note)+'</p>'+
    (stats?'<p>参考人声动态 '+stats.rangeDB.toFixed(1)+' dB，侧声相对中央 '+stats.sideToMidDB.toFixed(1)+' dB，齿音集中在约 '+(stats.sibilantHz/1000).toFixed(2)+' kHz。</p>':'')+
    '<p>均衡 '+heard.eq.map(([hz,db])=>hz+' Hz '+(db>0?'+':'')+db+' dB').join(' · ')+'。压缩起音 '+heard.comp.attack+' ms，释放 '+heard.comp.release+' ms，混响 '+heard.reverb.seconds+' 秒。</p></details>':'';
  const tab=dual?'<div class="vpSingerTabs" role="group" aria-label="本段微调对象">'+players.map(p=>'<button data-adjust-singer="'+p.id+'" data-person="'+p.id+'" aria-pressed="'+(slot===p.id)+'" title="只调整 '+esc(playerName(p))+' 在本段的声音">'+p.id+' · '+esc(playerName(p))+(p.id===row.singer?'（主）':'')+'</button>').join('')+'</div>':'';
  const specific='<label class="vpOneOff">本段预设<select id="vocalOneOff" aria-label="仅本段使用的预设">'+vocalPresets(values.specific,'跟随 · '+recipe.artist+' · '+recipe.style)+'</select></label>';
  $('vocalFields').innerHTML='<div class="vpLine"><div class="vpHeading"><strong>'+esc(row.name)+'</strong><span class="vpIntent">'+esc(vocalIntent({...row,...values}))+'</span><small>'+vocalStamp(row.start)+' – '+vocalStamp(next)+'</small></div>'+
    '<button id="vocalMerge" class="link" '+(i?'':'disabled')+' title="只移除混音分界，不剪音轨">合并到前段</button></div>'+
    '<div class="vpAssignment"><label>起点（秒）<input id="vocalStart" type="number" step=".001" value="'+roundTime(row.start)+'" '+(i?'':'disabled')+'></label>'+
    '<label>演唱人<select id="vocalSinger">'+vocalLeadOptions(plan,row)+'</select></label>'+
    '<label>段落类型<select id="vocalKind">'+Object.entries(vocalKinds).map(([id,n])=>'<option value="'+id+'" '+(id===row.kind?'selected':'')+'>'+n+'</option>').join('')+'</select></label></div>'+
    '<div class="vpAdjust">'+tab+specific+'</div>'+ref+
    '<div class="vpRecipe"><span>'+esc(dual?slot===row.singer?'本段主唱与 '+slot+' 轨':'只调锁定 '+slot+' 的轨道':'仅调整本段')+'</span><button id="vocalFlat" class="link">微调归零</button><button id="vocalCopy" class="link" title="只复制七项调节，不改人选或起点">复制到其他'+vocalKinds[row.kind]+'</button></div>'+
    '<div class="vpSliders">'+Object.entries(vocalControls).map(([k,[label,min,max,,unit]])=>'<label><span>'+label+'<output id="vpVal_'+k+'">'+vocalValue(k,values[k])+'</output></span><input aria-label="本段'+label+'" type="range" data-vocal-control="'+k+'" min="'+min+'" max="'+max+'" step="'+(unit==='%'?1:.05)+'" value="'+values[k]+'"></label>').join('')+'</div>';
  for(const b of all('[data-adjust-singer]'))b.onclick=()=>{stopVoiceAudition();vocalView.slot=b.dataset.adjustSinger;paintVocalEditor()};
  $('vocalSinger').onchange=e=>changeVocalPlan('更改本段演唱人',()=>{
    const id=e.target.value;
    if(id.startsWith('duet-'))row.together=true;else delete row.together;
    assignVocalSinger(row,id.at(-1),plan);vocalView.slot='';
  });
  $('vocalOneOff').onchange=e=>changeVocalPlan('指定本段人声预设',()=>{
    const mine=splitVocalValues(row,slot,plan);if(e.target.value)mine.specific=e.target.value;else delete mine.specific;
  });
  $('vocalStart').onchange=e=>{
    const n=Number(e.target.value);
    if(!i||!e.target.value||!Number.isFinite(n)||n<rows[i-1].start+.1||n>next-.1){
      e.target.value=roundTime(row.start);return vocalFeedback('起点要在相邻分段之间，至少相隔 0.1 秒。');
    }
    changeVocalPlan('调整混音切换点',()=>{row.start=roundTime(n)});seek(row.start);
  };
  $('vocalKind').onchange=e=>changeVocalPlan('切换段落方案',()=>{
    const kind=e.target.value;
    const matched=activeVocalSong()?.vocalPlan?.rows.find(r=>Math.abs(r.start-row.start)<.01&&r.kind===kind);
    row.kind=kind;if(row.name==='新分段'||Object.values(vocalKinds).includes(row.name))row.name=vocalKinds[kind];
    const source=matched||vocalMacro(kind);
    for(const person of players){
      const target=splitVocalValues(row,person.id,plan);
      const settings=matched?vocalValues(matched,person.id):source;
      Object.assign(target,vocalAmounts(settings));
    }
  });
  $('vocalMerge').onclick=()=>{if(i)changeVocalPlan('合并混音分段',p=>{p.rows.splice(i,1);vocalView.index=i-1;vocalView.slot=''})};
  $('vocalFlat').onclick=()=>changeVocalPlan('清除本段调节',()=>{const mine=splitVocalValues(row,slot,plan);for(const [k,spec] of Object.entries(vocalControls))mine[k]=spec[3]});
  const similar=rows.filter(r=>r!==row&&r.kind===row.kind);
  $('vocalCopy').disabled=!similar.length;
  $('vocalCopy').title='复制七项调节到同一歌手的另外 '+similar.length+' 段'+vocalKinds[row.kind];
  $('vocalCopy').onclick=()=>changeVocalPlan('复制同一歌手的段落调节',()=>{
    const amounts=vocalAmounts(vocalValues(row,slot));
    for(const r of similar)Object.assign(splitVocalValues(r,slot,plan),amounts);
  });
  for(const el of all('[data-vocal-control]')){
    const k=el.dataset.vocalControl;rangeFill(el);
    el.style.setProperty('--vp-zero',((vocalControls[k][3]-Number(el.min))/(Number(el.max)-Number(el.min))*100)+'%');
    el.oninput=()=>{
      if(!editHistory.pending)historyBegin('调整本段'+vocalControls[k][0]);
      state.vocalPlan=plan;
      if(!state.fx.rack){plan.enabled=true;plan.legacy=false}
      splitVocalValues(row,slot,plan)[k]=+el.value;rangeFill(el);$('vpVal_'+k).textContent=vocalValue(k,+el.value);
    };
    el.onchange=()=>{historyCommit();room.trackDirty=true;refreshVoice();syncVocalToggle();document.querySelector('.vpIntent').textContent=vocalIntent({...row,...vocalValues(row,slot)})};
    el.ondblclick=()=>{el.value=vocalControls[k][3];el.oninput();el.onchange()};
  }
  $('vocalRouteOptions').innerHTML='<div class="vpNames">'+players.map(p=>'<label>'+p.id+' · 演唱人名称<input type="text" data-singer-name="'+p.id+'" maxlength="32" value="'+esc(playerName(p))+'"></label>').join('')+'</div><div class="vpInputs">'+[['mono','单轨录音'],['left','并录输入 1'],['right','并录输入 2']].map(([key,label])=>'<label>'+label+'<select data-vocal-input="'+key+'">'+vocalOptions(plan,plan.inputs[key],true)+'</select></label>').join('')+'</div>'+
    '<p>'+esc(plan.note)+'</p><p>自动按歌曲时间换人，最多可分配四位歌手。合唱请分轨录制，在各自的人声轨上指定歌手。双输入可同时录两轨。分段效果用于回听和混音，原始录音保留干声。</p>';
  for(const el of all('[data-singer-name]'))el.onchange=()=>{
    const text=el.value.trim(),p=playerOf(el.dataset.singerName,plan);
    if(!text){el.value=playerName(p);return}
    changeVocalPlan('修改演唱人名称',()=>{p.name=text.slice(0,32)},false);
  };
  for(const el of all('[data-vocal-input]'))el.onchange=()=>changeVocalPlan('分配录音输入',p=>{p.inputs[el.dataset.vocalInput]=el.value});
  syncVocalToggle();paintVocalPosition();$('panelContent').scrollTop=top;revealVocalRow();
}
function syncVocalToggle(){
  const p=vocalView.plan;
  const live=p.enabled&&!state.fx.rack&&!state.fxBypass;
  if(live){$('vocalEnable').textContent=p.parkedRack?'分段已开 · 切回 DIY':'分段已开';$('vocalEnable').setAttribute('aria-pressed','true')}
  vocalFeedback(state.fxBypass?'全曲处于旁通，点「恢复分段效果」生效。':state.fx.rack?'全曲 DIY 优先。切回分段会暂存效果链，关闭分段可恢复。':
    !p.enabled?'分段已关。开启后，未单独指定音色的人声轨会自动切换。':
    (p.note||'选择段落可定位。')+' 本轨 DIY、原声和固定预设优先。');
}
