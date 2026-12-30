// Device choices belong to the session. Opening an older project must never
// rewrite the calibration of another device or start a microphone.
function projectText(value,max=100){
  return typeof value==='string'?value.replace(/[\x00-\x1f\x7f-\x9f]/g,' ').trim().slice(0,max).replace(/[\uD800-\uDBFF]$/,''):'';
}
function projectTags(input){
  const tags=[],seen=new Set();
  for(const v of Array.isArray(input)?input:[]){
    const tag=projectText(v,40),key=tag.normalize('NFKC').toLowerCase();
    if(tag&&!seen.has(key)){tags.push(tag);seen.add(key)}
    if(tags.length===20)break;
  }
  return tags;
}
function safeProjectCalibration(raw){
  if(typeof raw?.key!=='string'||raw.key.length>4096||!Number.isFinite(raw.ms)||raw.ms< -250||raw.ms>1000)return null;
  let tuple;
  try{tuple=JSON.parse(raw.key)}catch{return null}
  if(!Array.isArray(tuple)||tuple.length!==5||!['wasapi','asio','browser'].includes(tuple[0])||
      !['mono','pair','left','right'].includes(tuple[3])||!Number.isFinite(tuple[4]))return null;
  return {key:raw.key,label:projectText(raw.label,500),ms:Math.round(raw.ms),
    method:['manual','auto','clap'].includes(raw.method)?raw.method:'manual',unset:raw.unset===true,...timingInfo61(raw)};
}
function projectLatencyCalibration(){
  const route=latencyRoute(),profile=latencyProfile(route);
  return safeProjectCalibration({...timingInfo61(profile),key:route.key,label:route.label,ms:profile?.ms??0,method:profile?.method,unset:!profile});
}
function projectCalibrations(current){
  const saved=projects.session.calibrations||[];
  return current?[current,...saved.filter(p=>p.key!==current.key)].slice(0,40):saved.slice(0,40);
}
function safeProjectDevices(cfg){
  if(!cfg||typeof cfg!=='object')return null;
  const tone=toneRecordId;
  const pair=(v,f)=>Array.isArray(v)?v.slice(0,2).map(f):[];
  return {
    backend:['wasapi','asio','browser'].includes(cfg.backend)?cfg.backend:'',
    mic:projectText(cfg.mic,512),micLabel:projectText(cfg.micLabel,200),
    micRoute:['pair','left','right'].includes(cfg.micRoute)?cfg.micRoute:'mono',
    output:projectText(cfg.output,512),outputLabel:projectText(cfg.outputLabel,200),outputManual:!!cfg.outputManual,
    midi:projectText(cfg.midi,512),midiLabel:projectText(cfg.midiLabel,200),
    sampleRate:Number.isFinite(cfg.sampleRate)?cfg.sampleRate:48000,
    tone:tone(cfg.tone),armTone:pair(cfg.armTone,v=>v==null?null:tone(v)),armBypass:pair(cfg.armBypass,Boolean),harmony:safeHarmonySettings(cfg.harmony),
    role:projectText(cfg.role,80),roleB:projectText(cfg.roleB,80),
    count:['0','4','8','lead','-3'].includes(cfg.count)?cfg.count:'4'
  };
}
function projectDeviceConfig(capturing=false){
  const list=room.audioDevices||[],session=projects.session;
  const mic=$('micDevice').value,output=room.outputDevice||'';
  const label=(kind,id)=>list.find(d=>d.kind===kind&&d.deviceId===(id||'default'))?.label||'';
  // A project remembers preferences, while a completed take describes the
  // devices actually opened, including Bluetooth profile switches.
  const old=capturing?null:session.deviceConfig;
  const input=capturing&&room.mic,endpoint=!capturing?null:nativeDesktop?(windowsSound.ready()?windowsSound.lastOutput:null):
    (input?.ready&&!webRoute.blocked?webRoute.active:null);
  const inputId=input?.device?.actualId||input?.device?.deviceId||input?.track?.getSettings?.().deviceId||mic;
  const outputId=endpoint?.actualId||endpoint?.deviceId||output;
  const cfg=safeProjectDevices({
    backend:nativeDesktop?(outputId.startsWith('asio:')?'asio':'wasapi'):'browser',mic:inputId,output:outputId,outputManual:room.outputManual,
    micLabel:input?.device?.label||input?.track?.label||label('audioinput',mic)||(capturing?'系统默认麦克风':''),
    outputLabel:endpoint?.label||label('audiooutput',output)||room.outputLabel||(capturing?'系统默认输出':''),
    micRoute:$('micRoute').value,sampleRate:ac.sampleRate,
    midi:midiState.input?.id||old?.midi||'',midiLabel:midiState.input?.name||old?.midiLabel||'',
    tone:room.recordTone,armTone:room.armTone,armBypass:room.armBypass,harmony:room.harmony,
    role:$('takeRole').value,roleB:$('takeRoleB').value,count:$('countMode').value
  });
  // An offline headset remains the preferred route through unrelated edits.
  if(old&&session.missingInput){cfg.mic=old.mic;cfg.micLabel=old.micLabel;cfg.micRoute=old.micRoute}
  if(old&&session.missingOutput){cfg.output=old.output;cfg.outputLabel=old.outputLabel;cfg.outputManual=old.outputManual}
  return cfg;
}
function projectSettingsChanged(label,part=''){
  const session=projects.session;
  if(projects.loading||editHistory.restoring||!state.tracks.length)return;
  if(part==='input')session.missingInput=false;
  if(part==='output')session.missingOutput=false;
  if(!session.missingInput&&!session.missingOutput)session.routeNotice='';
  if(part==='midi'&&session.deviceConfig){
    session.deviceConfig.midi=midiState.input?.id||'';
    session.deviceConfig.midiLabel=midiState.input?.name||'';
  }
  session.deviceConfig=projectDeviceConfig();
  if(session.meta||session.saving)projectChanged(label);
}
function applyProjectArming(cfg){
  if(!cfg)return;
  const set=(id,value)=>{if(value&&[...$(id).options].some(o=>o.value===value))$(id).value=value};
  set('micRoute',projects.session.missingInput?'mono':cfg.micRoute);
  set('countMode',cfg.count);
  set('takeRole',cfg.role);set('takeRoleB',cfg.roleB);
  if(cfg.roleB)room.autoRoleB=null;
  room.recordTone=cfg.tone;room.armTone=cfg.armTone.slice();room.armBypass=cfg.armBypass.slice();
  room.harmony=safeHarmonySettings(cfg.harmony);
}
function preferredProjectMidi(ports){
  const cfg=projects.session.deviceConfig;
  if(!cfg?.midi)return ports[0];
  return ports.find(p=>p.id===cfg.midi&&(!cfg.midiLabel||p.name===cfg.midiLabel))||
    (cfg.midiLabel&&ports.filter(p=>p.name===cfg.midiLabel).length===1?ports.find(p=>p.name===cfg.midiLabel):null);
}
async function restoreProjectRuntime(info){
  const session=projects.session;
  session.tags=projectTags(info.projectTags);session.favorite=!!info.projectFavorite;
  const cfg=session.deviceConfig=safeProjectDevices(info.deviceConfig);
  const data=[info.latencyCalibration,...(Array.isArray(info.calibrations)?info.calibrations.slice(0,40):[])];
  const seen=new Set();
  session.calibrations=data.map(safeProjectCalibration).filter(p=>{
    if(!p||seen.has(p.key))return false;
    seen.add(p.key);return true;
  }).slice(0,40);
  if(!cfg)return;
  let list=room.audioDevices||[];
  if(cfg.mic||cfg.output||nativeDesktop){
    try{list=await refreshInputs(false)||list}catch{}
  }
  if(session!==projects.session)return;
  const available=(kind,id)=>!id||list.some(d=>d.kind===kind&&d.deviceId===id&&deviceLive(d));
  session.missingInput=!available('audioinput',cfg.mic);
  session.missingOutput=!available('audiooutput',cfg.output);
  if(!session.missingInput){
    fillDevicePicker($('micDevice'),list,'audioinput',cfg.mic,cfg.micLabel);
  }
  if(!session.missingOutput){
    // Native playback opens the selected endpoint on demand. Only change an
    // existing browser sink here if it can be selected without a prompt.
    if(!nativeDesktop&&(webRoute.blocked||cfg.output!==(room.outputDevice||'')||cfg.output!==webRoute.id)){
      try{await browserOutput(cfg.output)}catch{session.missingOutput=true}
    }
    if(!session.missingOutput){
      room.outputDevice=cfg.output;room.outputLabel=cfg.outputLabel;room.outputManual=cfg.outputManual;
      fillDevicePicker($('outputDevice'),list,'audiooutput',cfg.output,cfg.outputLabel);
    }
  }
  if(session.missingInput&&!available('audioinput',$('micDevice').value))$('micDevice').value='';
  const waiting=pendingProjectOutput();
  if(waiting){
    // A missing saved headset is a pending choice. Do not open the speakers
    // on project load. The user can explicitly select default output.
    room.outputDevice='';room.outputLabel='';room.outputManual=false;
    if(!nativeDesktop)blockBrowserOutput();
    fillDevicePicker($('outputDevice'),list,'audiooutput',waiting.output,waiting.outputLabel);
  }else if(session.missingOutput&&!available('audiooutput',room.outputDevice)){
    room.outputDevice='';room.outputLabel='';room.outputManual=false;
    if(!nativeDesktop)try{await browserOutput('')}catch{}
  }
  // A saved MIDI port is a preference. Opening a file does not grant access
  // to hardware. Reuse an already-authorized port when it is available.
  if(cfg.midi){
    const ports=nativeDesktop?midiState.ports||[]:Array.from(midiState.access?.inputs.values()||[]);
    const preferred=preferredProjectMidi(ports);
    if(preferred&&preferred.id!==midiState.input?.id)await midiBind(preferred.id);
    if(midiState.input?.id!==preferred?.id&&midiState.input)midiDisconnect();
  }
  applyProjectArming(cfg);paintAudioRoute();paintLatency();
  const missing=[session.missingInput?'麦克风':'',session.missingOutput?'输出设备':''].filter(Boolean);
  session.routeNotice=waiting?'原'+missing.join('和')+'未连接，监听已暂停。请连接原设备，或在录音台选择其他输出。':
    missing.length?'原'+missing.join('和')+'未连接，暂用可用设备。录音前请检查输入和输出。':'';
}
function projectMixSummary(){
  if(state.fxBypass)return '全曲旁通';
  const rack=state.fx?.rack||state.tracks.find(t=>t.rack&&!t.fxBypass)?.rack;
  if(rack)return projectText(rack.name||'自定义效果链',100);
  if(state.vocalPlan?.enabled)return '分段混音';
  const p=voiceById(state.mixProfile)||voiceById(state.tracks.find(t=>t.profile)?.profile);
  return p?projectText([p.artist,p.style].filter(Boolean).join(' · '),100):state.tracks.some(vfEnabled)?'智能混音':'原声';
}
function projectTakeMix(tr,ch,tone=recordingTone(ch)){
  // Keep the recipe in effect when the take was captured, even if the
  // track is moved out of the mix or a personal rack is later overwritten.
  const rack=rackForTrack(tr),voice=profileFor(tr,tr.offset);
  const name=state.fxBypass||tr.fxBypass?'效果已旁通':rack?(rack.name||'自定义效果链'):
    voice?[voice.artist,voice.style].filter(Boolean).join(' · '):'原声';
  return {name:projectText(name),profile:state.mixProfile,trackProfile:tr.profile||'',
    singer:tr.singer||'',voiceFit:vfSafeFit(tr.voiceFit),voiceColor:vcSafe(tr.voiceColor),bypass:!!state.fxBypass,trackBypass:!!tr.fxBypass,
    fx:safeFX(state.fx),route64:storedRoute64(tr.route64),macro:trackMacro(tr),polish:vpSafe(tr.polish),rack:safeRack(tr.rack),chain:tr.pluginChain?.slice()||null,
    tone,vocalPlan:historyClone(state.vocalPlan)};
}

function safeTakeMix(m,duration){
  if(!m||typeof m!=='object')return null;
  return {name:projectText(m.name),profile:voiceById(m.profile)?.id||null,
    trackProfile:m.trackProfile==='dry'?'dry':voiceById(m.trackProfile)?.id||'',
    singer:projectText(m.singer,10),voiceFit:vfSafeFit(m.voiceFit),voiceColor:vcSafe(m.voiceColor),bypass:!!m.bypass,trackBypass:!!m.trackBypass,
    fx:safeFX(m.fx),route64:storedRoute64(m.route64),macro:safeTrackMacro(m.macro),polish:vpSafe(m.polish),rack:safeRack(m.rack),chain:Array.isArray(m.chain)?fxChainFor({pluginChain:m.chain}):null,
    tone:toneRecordId(m.tone),
    vocalPlan:safeVocalPlan(m.vocalPlan,duration,null)};
}
