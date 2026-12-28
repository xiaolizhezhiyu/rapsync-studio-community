// CC targets live on the track so reordering, project tabs and restores do
// not depend on process-local track IDs. Never bind MIDI to destructive actions.
const ccTargets42={volume:'音量',pan:'声像',mute:'静音',solo:'独听',fxBypass:'效果旁通',presence:'清晰度',body:'厚度',space:'空间',tight:'紧实度',
  'group.level':'分组音量','group.comp':'分组并行压缩','group.verb':'分组混响发送','group.echo':'分组延迟发送','group.drive':'分组饱和'};
function ccRack42(t,key){
  const match=/^rack\.(\d{1,2})\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(key);
  if(!match)return null;
  const d=t.rack?.devices[+match[1]],param=d?.type===match[2]?rackTypes[d.type]?.params.find(p=>p.key===match[3]):null;
  return param?{d,param,index:+match[1]}:null;
}
function safeCC42(data){
  if(!Array.isArray(data))return [];
  return data.filter(x=>x&&Number.isInteger(x.channel)&&x.channel>=0&&x.channel<=15&&Number.isInteger(x.cc)&&x.cc>=0&&x.cc<120&&
    typeof x.key==='string'&&(Object.hasOwn(ccTargets42,x.key)||/^rack\.\d{1,2}\.[\w-]{1,42}\.[\w-]{1,48}$/.test(x.key)))
    .slice(0,48).map(x=>({channel:x.channel,cc:x.cc,key:x.key,invert:!!x.invert}));
}
function ccTitle42(t,key){
  const spec=ccRack42(t,key);
  return ccTargets42[key]||(spec?rackTypes[spec.d.type].name+' · '+spec.param.label:'效果器已更换');
}
let ccStroke42=null;
function ccAssign42(t,map){
  const clean=safeCC42([map])[0];
  if(!clean||t.locked||!state.tracks.includes(t)||state.recording||state.busy)throw Error('请选择未锁定的轨道与有效控制器。');
  if(state.tracks.some(x=>x.locked&&x.ccMap?.some(c=>c.cc===map.cc&&c.channel===map.channel)))throw Error('该控制器已绑定锁定轨道。');
  if(!t.ccMap?.some(x=>x.key===map.key)&&(t.ccMap?.length||0)>=48)throw Error('每条轨道最多 48 项映射。');
  historyAction('绑定 MIDI 控制器',()=>{
    for(const x of state.tracks)if(x.ccMap?.length)x.ccMap=x.ccMap.filter(c=>!(c.cc===clean.cc&&c.channel===clean.channel)&&!(x===t&&c.key===clean.key));
    t.ccMap=[...(t.ccMap||[]),clean];
  });
}
function midiCC42(channel,cc,value){
  if(!Number.isInteger(cc)||cc<0||cc>=120)return false;
  if($('panel').open&&$('p42Learn')?.getAttribute('aria-pressed')==='true'){
    $('p42Number').value=cc;$('p42Channel').value=channel+1;
    $('p42Learn').setAttribute('aria-pressed','false');$('p42Learn').textContent='重新学习';
    $('p42Signal').textContent='已识别 CH '+(channel+1)+' · CC '+cc+'，点保存绑定。';return true;
  }
  const t=state.tracks.find(x=>x.ccMap?.some(c=>c.cc===cc&&c.channel===channel));
  if(!t)return false;
  const map=t.ccMap.find(c=>c.cc===cc&&c.channel===channel);
  if(t.locked||state.recording||state.busy||editHistory.pending||editHistory.restoring||projects.loading||room.editDrag||
    ($('panel').open&&!$('producer42')&&!$('rackStudio')&&!$('tracks')))return true;
  const ratio=clamp(map.invert?1-value/127:value/127,0,1),key=map.key,group=mix40Group(t),spec=ccRack42(t,key);
  if(key.startsWith('rack.')&&!spec||key.startsWith('group.')&&!group)return true;
  if($('panel').open&&$('rackStudio')&&rackSession?.gesture)return true;
  const now=performance.now(),last=editHistory.past.at(-1),same=ccStroke42&&ccStroke42.entry===last&&ccStroke42.t===t&&ccStroke42.key===key&&now-ccStroke42.at<440;
  const apply=()=>{
    if(key==='volume')t.volume=+(ratio*1.5).toFixed(3);
    else if(key==='pan')t.pan=Math.round(ratio*200-100);
    else if(['mute','solo','fxBypass'].includes(key))t[key]=ratio>=.5;
    else if(spec){
      const rack=safeRack(t.rack),param=spec.param;
      rack.devices[spec.index].params[param.key]=rackValue(param,ratio);t.rack=rack;
      if(rackSession?.track===t&&$('panel').open&&$('rackStudio')){
        const session=rackSession;
        session.working=safeRack(rack);session.selected=session.working.devices[session.index];paintRackValues();
      }
    }else if(key.startsWith('group.')){
      const f=key.slice(6),cfg=mix40Safe(state.fx.mix40);
      cfg.groups[group][f]=f==='level'?Math.round(360*ratio-240)/10:Math.round(100*ratio);
      cfg.on=true;cfg.post=0;mix40Set(cfg);
    }else t.macro={...trackMacro(t),[key]:Math.round(200*ratio-100)};
    room.trackDirty=true;room.liveDirty=true;
  };
  if(same){apply();projectChanged('MIDI · '+ccTitle42(t,key));checkFrozenTracks()}
  else historyAction('MIDI · '+ccTitle42(t,key),apply);
  ccStroke42={entry:editHistory.past.at(-1),t,key,at:now};
  if(spec)syncRackSound(t);
  else if(key!=='volume'&&key!=='mute'&&key!=='solo'&&!key.startsWith('group.')&&state.playing)refreshTrackSound(t);
  updateGains();
  if($('p42Signal'))$('p42Signal').textContent='CH '+(channel+1)+' · CC '+cc+'  →  '+t.name+' / '+ccTitle42(t,key)+' · '+value;
  // CC input changes parameters, never the lane structure. Keep the waveform
  // canvases, focus, selection, and punch point intact across knob gestures.
  if(key==='fxBypass'||spec)paintTrackSwitches(t);
  if(room.active&&['volume','mute','solo'].includes(key)&&!midiState.lanes42){
    midiState.lanes42=requestAnimationFrame(()=>{
      midiState.lanes42=0;
      if(room.active&&!room.editDrag)setLaneMix();
    });
  }
  clearTimeout(midiState.redraw42);
  if($('panel').open&&$('tracks')){
    const session=projects.session;
    midiState.redraw42=setTimeout(()=>{
      if(projects.session===session&&$('panel').open&&$('tracks'))renderIfOpen();
    },100);
  }
  return true;
}
function ccMarkup42(t){
  const controls=Object.entries(ccTargets42).filter(([k])=>!k.startsWith('group.')||mix40Group(t));
  for(const [i,d] of (t.rack?.devices||[]).entries()){
    const type=rackTypes[d.type];if(!type)continue;
    for(const p of type.params)controls.push(['rack.'+i+'.'+d.type+'.'+p.key,(i+1)+' · '+type.name+' / '+p.label]);
  }
  return '<div class="p42Cols"><section class="p42Block"><h3>控制器学习</h3>'+
    '<div class="p42Line"><button id="p42Connect" class="chip">连接 MIDI</button><span id="p42Port">'+esc(midiState.input?.name||'可手动设置通道和 CC')+'</span></div>'+
    '<label class="field">映射目标<select id="p42Target">'+controls.map(([k,v])=>'<option value="'+esc(k)+'">'+esc(v)+'</option>').join('')+'</select></label>'+
    '<div class="p42Line"><label class="field">通道<input id="p42Channel" type="number" value="1" min="1" max="16"></label>'+
    '<label class="field">CC 编号<input id="p42Number" type="number" value="7" min="0" max="119"></label><label><input type="checkbox" id="p42Invert"> 反向</label></div>'+
    '<div class="p42Line"><button class="secondary" id="p42Learn" aria-pressed="false">学习旋钮</button><button class="primary" id="p42Save">保存绑定</button></div>'+
    '<small id="p42Signal" aria-live="polite">点学习，再转动硬件旋钮。保存会替换同通道、同编号的旧绑定。</small></section>'+
    '<section class="p42Block"><h3>工程映射</h3><div id="p42Maps"></div><small>每轨最多 48 项。录音时暂停参数映射，保留 MIDI 音符记录。单轨 DIY 效果器的旋钮也可绑定。</small></section></div>';
}
function bindCC42(t){
  $('p42Connect').onclick=async()=>{await midiConnect();if($('p42Port'))$('p42Port').textContent=midiState.input?.name||'未检测到设备，请在录音台选择键盘'};
  $('p42Learn').onclick=e=>{const b=e.currentTarget,on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',on);b.textContent=on?'等待 CC · 取消':'学习旋钮'};
  const paint=()=>{
    const rows=state.tracks.flatMap(x=>safeCC42(x.ccMap).map((c,i)=>({x,c,i})));
    $('p42Maps').innerHTML=rows.map(({x,c},i)=>'<div class="p42Map"><div><b>'+esc(x.name)+' · '+esc(ccTitle42(x,c.key))+'</b><small>CH '+(c.channel+1)+' / CC '+c.cc+(c.invert?' · 反向':'')+'</small></div><button class="chip" data-cc-delete="'+i+'" '+(x.locked?'disabled':'')+'>解绑</button></div>').join('')||'<p class="hint">还没有绑定。试试把推子映射到主唱音量。</p>';
    for(const b of all('[data-cc-delete]'))b.onclick=()=>{const {x,i}=rows[+b.dataset.ccDelete];if(x.locked)return;historyAction('移除 MIDI 映射',()=>x.ccMap=x.ccMap.filter((_,j)=>i!==j));paint()};
  };
  $('p42Save').onclick=()=>{
    try{
      ccAssign42(t,{channel:$('p42Channel').valueAsNumber-1,cc:$('p42Number').valueAsNumber,key:$('p42Target').value,invert:$('p42Invert').checked});
      $('p42Learn').setAttribute('aria-pressed','false');$('p42Learn').textContent='学习旋钮';$('p42Signal').textContent='已绑定 · '+ccTitle42(t,$('p42Target').value);paint();
    }catch(e){$('p42Signal').textContent=e.message}
  };paint();
}
