const midiState={access:null,input:null,enabled:false,events:[],note:null,ready:false};
const midiName=n=>{
  const names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
  return names[n%12]+(Math.floor(n/12)-1);
};
function midiSetNote(note,velocity=0){
  midiState.note={note,velocity,at:performance.now()};
  if($('midiNote')){
    $('midiNote').textContent=velocity?midiName(note)+' · '+Math.round(velocity/127*100)+'%':'松键 · '+midiName(note);
    $('midiNote').classList.toggle('has-note',!!velocity);
  }
  if(room?.active)room.midiNote=note;
}
function midiMessage(e){
  const d=e.data||[],status=d[0]&0xf0,note=d[1],velocity=d[2]||0;
  if(typeof scoreMidi68==='function'&&$('score68')){
    if(status===0x90||status===0x80){scoreMidi68(note,status===0x80?0:velocity);return}
    if(status===0xb0&&note===64){scoreMidi68(note,velocity,true);return}
    if(status===0xb0)return;
  }
  if(status===0xb0&&Number.isInteger(note)&&midiCC42(d[0]&15,note,velocity))return;
  if((status===0x90||status===0x80)&&Number.isInteger(note)){
    const value=status===0x80?0:velocity;
    midiSetNote(note,value);
    if(typeof creativeMidi==='function'&&creativeMidi(note,value))return;
    if(vstMidi42(note,value))return;
    const time=state.recording&&!state.recording.finishing?clamp(state.recording.started?current():state.time,0,state.duration):null;
    if(time!=null)state.recording.midiEvents.push({time:roundTime(time),note,velocity:value});
    if(room?.active)roomTime();
  }
  // A MIDI keyboard remains useful as a transport surface while the room is open.
  if(status===0xb0&&d[1]===64&&d[2]>=64&&room?.active&&!state.recording)$('roomPlay').click();
}
function showMidiPort(input){
  midiState.input=input;
  $('midiConnect').setAttribute('aria-pressed',!!input);
  $('midiConnect').querySelector('span').textContent=input?'已连接':'MIDI';
  $('midiDevice').value=input?.id||'';
  if(!input)midiResetEvents();
}
async function windowsMidiScan(connect=false){
  const ticket=midiState.scan=(midiState.scan||0)+1;
  if(connect)$('midiConnect').querySelector('span').textContent='扫描中';
  try{
    const ports=await windowsSound.call('midiList');
    if(ticket!==midiState.scan)return;
    const sel=$('midiDevice'),previous=midiState.input;
    const current=ports.find(p=>p.id===previous?.id);
    midiState.ports=ports;
    sel.replaceChildren(new Option(ports.length?'选择键盘':'未发现 MIDI 输入',''));
    for(const port of ports)sel.add(new Option(port.name,port.id));
    sel.disabled=!ports.length||state.busy||!!state.recording;
    showMidiPort(current);
    if(previous&&!current)roomError('MIDI 输入已断开，已录制的音符仍然保留。');
    if(!connect)return;
    if(!ports.length){roomError('没有发现 MIDI 键盘。连接后再点 MIDI 刷新。');return}
    if(!current){
      const preferred=preferredProjectMidi(ports);
      if(!preferred)return roomError('项目中的 MIDI 键盘未连接，请手动选择其他键盘。');
      await windowsMidiBind(preferred.id);projectSettingsChanged('MIDI 输入','midi');
    }
    else toast('MIDI · '+current.name);
  }catch(e){showMidiPort(midiState.input);deviceError(e)}
}
async function windowsMidiBind(id){
  const input=midiState.ports?.find(p=>p.id===id);
  if(id&&!input)return;
  const ticket=midiState.binding=(midiState.binding||0)+1;
  try{
    await windowsSound.call('midiInput',id);
    if(ticket!==midiState.binding)return;
    showMidiPort(input);midiState.ready=!!input;
    if(input){roomError('');toast('MIDI 已连接 · '+input.name)}
  }catch(e){showMidiPort(midiState.input);deviceError(e)}
}
function windowsMidiEvent(message){
  if(message.midiEvent==='devices'){
    clearTimeout(midiState.recheck);
    midiState.recheck=setTimeout(()=>windowsMidiScan(false),300);
  }else if(message.port===midiState.input?.id&&(room.active||$('producer42')||$('creativeStudio')||$('rackStudio')||$('score68')))midiMessage(message);
}
function midiRefreshInputs(){
  if(!midiState.access)return;
  const sel=$('midiDevice');if(!sel)return;
  const current=sel.value,inputs=[...midiState.access.inputs.values()];
  sel.replaceChildren(new Option(inputs.length?'选择键盘':'未发现 MIDI 输入',''));
  for(const input of inputs)sel.add(new Option(input.name||'MIDI 输入',input.id));
  sel.disabled=!inputs.length;
  if(inputs.some(i=>i.id===current))sel.value=current;
  if(current&&sel.value===current)midiBind(current);
}
function midiBind(id){
  if(nativeDesktop)return windowsMidiBind(id);
  if(midiState.input)midiState.input.onmidimessage=null;
  midiState.input=midiState.access?.inputs.get(id)||null;
  if(midiState.input){midiState.input.onmidimessage=midiMessage;$('midiConnect').setAttribute('aria-pressed','true');$('midiConnect').querySelector('span').textContent='已连接'}
}
async function midiConnect(){
  if(nativeDesktop)return windowsMidiScan(true);
  if(!navigator.requestMIDIAccess){roomError('当前浏览器不支持 Web MIDI。请使用新版 Edge 或 Chrome。');return}
  if(midiState.access){
    const id=$('midiDevice').value;
    if(id){midiBind(id);return}
    midiRefreshInputs();return;
  }
  try{
    midiState.access=await navigator.requestMIDIAccess({sysex:false});
    midiState.ready=true;midiRefreshInputs();
    midiState.access.onstatechange=()=>{midiRefreshInputs();if(!midiState.access.inputs.size){$('midiConnect').setAttribute('aria-pressed','false');$('midiConnect').querySelector('span').textContent='MIDI'}};
    if(midiState.access.inputs.size){
      const preferred=preferredProjectMidi([...midiState.access.inputs.values()]);
      if(!preferred)return roomError('项目中的 MIDI 键盘未连接，请手动选择其他键盘。');
      $('midiDevice').value=preferred.id;midiBind(preferred.id);projectSettingsChanged('MIDI 输入','midi');
      toast('MIDI 键盘已连接 · 弹键测试音符');
    }else roomError('已开启 MIDI，但没有发现输入设备。请连接键盘后再点 MIDI。');
  }catch(e){roomError(e.name==='SecurityError'?'浏览器拒绝了 MIDI 访问。请用本机 Edge 或 Chrome。':'MIDI 连接失败，请检查键盘或 USB 连接。')}
}
function midiDisconnect(){
  if(nativeDesktop&&midiState.input)windowsSound.call('midiInput','').catch(deviceError);
  if(midiState.input)midiState.input.onmidimessage=null;
  midiState.input=null;
  if($('midiConnect')){$('midiConnect').setAttribute('aria-pressed','false');$('midiConnect').querySelector('span').textContent='MIDI'}
  if($('midiDevice'))$('midiDevice').replaceChildren(new Option('未连接键盘',''));
}
function midiResetEvents(){midiState.events=[];if($('midiNote')){$('midiNote').textContent='等待音符';$('midiNote').classList.remove('has-note')}}
