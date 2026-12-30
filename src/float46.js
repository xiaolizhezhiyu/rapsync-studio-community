// The floating window is only a control surface. It receives no files,
// project paths, audio samples or executable content. This page owns the mix.
let floating46=null,floatSerial46=0;
function floatSuspended46(s){
  if(!s||s.session!==projects.session)return '工程已切换';
  if(state.recording)return '录音期间只读';
  if(state.busy||room.editDrag||editHistory.restoring||editHistory.pending&&editHistory.pending!==s.pending)return '正在编辑，暂时只读';
  return '';
}
function floatFinish46(s){
  if(!s)return;
  clearTimeout(s.commit);
  if(s.pending&&s.pending===editHistory.pending){
    if(s.session===projects.session)historyCommit();else historyCancel();
  }
  s.pending=null;s.gesture=null;
}
function floatPaint46(s,complete){
  if(room.active)setLaneMix();
  if(complete&&$('tracks'))renderTracks();
  room.trackDirty=true;
}
function floatSet46(s,m){
  if(s!==floating46||s.token!==m.token||s.session!==projects.session||!Number.isSafeInteger(m.id))return false;
  const t=s.byId.get(m.id),action=m.action;
  if(!t||!state.tracks.includes(t)||editLocked(t)||floatSuspended46(s))return false;
  const fader=action==='vol'||action==='pan';
  if(!fader&&action!=='mute'&&action!=='solo')return false;
  if(fader&&(!Number.isInteger(m.value)||m.value<(action==='pan'?-100:0)||m.value>(action==='pan'?100:150)))return false;
  if(!fader&&typeof m.checked!=='boolean')return false;
  const gesture=m.id+'/'+action;
  if(s.gesture!==gesture)floatFinish46(s);
  const key=action==='vol'?'volume':action,value=fader?(action==='vol'?m.value/100:m.value):m.checked;
  const final=!fader||m.final===true;
  if(t[key]!==value){
    if(!s.pending||s.pending!==editHistory.pending){
      historyBegin('浮动调音台 · '+({vol:'音量',pan:'声像',mute:'静音',solo:'独听'})[action]);
      s.pending=editHistory.pending;s.gesture=gesture;
      if(!s.pending)return false;
    }
    t[key]=value;
    if(!fader&&value)t[action==='mute'?'solo':'mute']=false;
    if(action==='pan'){
      const p=t.gain?._stripPan;
      if(t.gain?._automatedPan)t.gain._automatedPan();
      else if(t.pan&&p)p.pan.setTargetAtTime(t.pan/100,ac.currentTime,.009);
      else if(t.pan||p)refreshTrackSound(t);
    }else updateGains();
    floatPaint46(s,final);
  }else if(final&&s.pending)floatPaint46(s,true);
  if(final)floatFinish46(s);
  else if(s.pending){
    clearTimeout(s.commit);
    s.commit=setTimeout(()=>{if(s===floating46){floatFinish46(s);if($('tracks'))renderTracks()}},1300);
  }
  return true;
}
function floatCleanMeters46(s){
  for(const [t,tap] of s.taps)if(floating46!==s||!state.playing||t.gain!==tap.node||!state.tracks.includes(t)){
    try{tap.meter.destroy()}catch{}s.taps.delete(t);
  }
}
function floatLevel46(s,t){
  if(!state.playing||!t.gain)return -70;
  let tap=s.taps.get(t);
  if(!tap){
    try{tap={node:t.gain,meter:rackMeterTap(t.gain),db:-70};s.taps.set(t,tap)}catch{return -70}
  }
  return Math.round(clamp(tap.db=Math.max(tap.db-5,tap.meter.peak()),-70,6));
}
function floatSync46(s,show=false,force=false){
  if(s!==floating46)return;
  if(s.session!==projects.session||!state.tracks.length){closeFloat46();return}
  const reason=floatSuspended46(s);
  if(reason)floatFinish46(s);
  floatCleanMeters46(s);s.byId.clear();
  const tracks=state.tracks.map(t=>{
    if(!s.ids.has(t))s.ids.set(t,++s.nextId);
    const id=s.ids.get(t);s.byId.set(id,t);
    return {id,name:String(t.name||'音轨').slice(0,90),role:String(t.role||'').slice(0,28),
      vol:clamp(Math.round(t.volume*100),0,150),pan:clamp(Math.round(t.pan||0),-100,100),muted:!!t.mute,solo:!!t.solo,
      locked:editLocked(t),db:floatLevel46(s,t)};
  });
  const data={float46:show?'open':'sync',token:s.token,title:String(projects.session.meta?.name||state.title||'合拍').slice(0,100),reason,tracks};
  if(show&&typeof workspace68!=='undefined')data.display68=workspace68.target('mixer');
  const serialized=JSON.stringify(data);
  if(!force&&!show&&s.sent===serialized)return;
  s.sent=serialized;s.bridge.postMessage(data);
}
function closeFloat46(notify=true){
  const s=floating46;if(!s)return;
  floating46=null;clearTimeout(s.ready);clearInterval(s.poll);
  if(typeof workspace68!=='undefined')workspace68.sync();
  s.bridge.removeEventListener('message',s.receive);
  floatFinish46(s);floatCleanMeters46(s);s.byId.clear();
  if(notify)try{s.bridge.postMessage({float46:'close',token:s.token})}catch{}
}
function floatFallback46(){
  mixPanel();document.querySelector('[data-mix-view="console"]')?.click();
}
function openFloat46(){
  if(!state.tracks.length||state.busy||state.recording)return;
  const bridge=nativeDesktop&&window.chrome?.webview;
  if(!bridge){floatFallback46();return}
  if(floating46?.session===projects.session){floatSync46(floating46,true);return}
  closeFloat46();if($('panel')?.open)closePanel();
  const s=floating46={session:projects.session,token:Date.now().toString(36)+'-'+(++floatSerial46).toString(36),bridge,
    ids:new WeakMap(),nextId:0,byId:new Map(),taps:new Map(),ready:null,gesture:null,pending:null};
  const fallback=()=>{
    if(floating46!==s)return;
    closeFloat46();
    if(s.session===projects.session&&!state.busy&&!state.recording)floatFallback46();
  };
  s.receive=e=>{
    const m=e.data;
    if(s!==floating46||m?.floatMixer46!==true||m.token!==s.token)return;
    if(m.action==='closed'){closeFloat46(false);return}
    if(m.action==='ready'){clearTimeout(s.ready);return}
    if(m.action==='error'){fallback();return}
    if(m.action==='finish'){floatFinish46(s);return}
    const accepted=floatSet46(s,m);
    if(!accepted||m.final===true||m.action==='mute'||m.action==='solo')floatSync46(s,false,true);
  };
  try{
    bridge.addEventListener('message',s.receive);
    s.ready=setTimeout(fallback,3000);
    s.poll=setInterval(()=>{try{floatSync46(s)}catch{closeFloat46()}},90);
    floatSync46(s,true);
  }catch{fallback()}
}
if(typeof window!=='undefined')window.addEventListener('pagehide',()=>closeFloat46());
