// The Windows executable uses the same mix graph as the HTML edition.
// Its clock is silent. This worklet sends the mix directly to WASAPI and
// receives dry samples back, without an audio stream on the UI thread.
const nativeDesktop=window.__rapsyncDesktop===true&&location.origin==='https://rapsync.local'&&!!window.chrome?.webview;
function nativeWorklet(){
  const capacity=32768,mask=capacity-1;
  class NativeIO extends AudioWorkletProcessor {
    constructor(){
      super();
      this.cue=[new CuePitch39(sampleRate),new CuePitch39(sampleRate)];
      this.cfg=[];this.monitorAt=null;
      this.port.onmessage=({data:d})=>{
        if(d.op==='attach'){
          this.h=new Int32Array(d.buffer,0,64);
          this.mix=new Float32Array(d.buffer,256,capacity*2);
          this.mic=new Float32Array(d.buffer,256+capacity*8,capacity*2);
          this.port.postMessage({op:'attached'});
        }else if(d.op==='begin'){
          this.session=d.session;this.route=d.route;this.next=undefined;
          this.cfg=[];this.monitorAt=null;this.cue.forEach(p=>p.reset());
          Atomics.store(this.h,27,0);Atomics.store(this.h,29,0);
          Atomics.store(this.h,9,Atomics.load(this.h,8));
        }else if(d.op==='tune'){
          this.cfg=d.settings;this.cue.forEach((p,i)=>{if(!this.cfg[i])p.reset()});
          if(!this.cfg.some(Boolean))this.monitorAt=null;
        }else if(d.op==='flush'){
          if(this.session===d.session){this.read(true);this.session=0}
          this.port.postMessage({op:'end',session:d.session});
        }
      };
    }
    read(force){
      const h=this.h;
      const inputSession=Atomics.load(h,10);
      if(inputSession&&inputSession!==this.session)return;
      let r=Atomics.load(h,9)>>>0,w=Atomics.load(h,8)>>>0,n=(w-r)>>>0;
      if(!this.session||n>capacity){Atomics.store(h,9,w);return}
      if(!n||(!force&&n<1440))return;
      const paired=this.route==='pair',a=new Float32Array(n),b=paired?new Float32Array(n):null;
      for(let i=0;i<n;i++){
        const j=((r+i)&mask)*2,l=this.mic[j],right=this.mic[j+1];
        a[i]=this.route==='mono'?(l+right)*.5:this.route==='right'?right:l;
        if(paired)b[i]=right;
      }
      Atomics.store(h,9,w);
      // Timestamp input against the frame actually being heard. Preserve
      // consecutive captures across render bursts and compensate the known
      // Windows + application queue, excluding unreported Bluetooth latency.
      const lag=Math.min(4800,Math.max(0,Atomics.load(h,19)));
      // Plug-in lookahead belongs to the backing anchor, never this clock.
      const measured=currentFrame-n-lag;
      if(this.next==null||Math.abs(measured-this.next)>2880)this.next=measured;
      const frame=this.next;this.next+=n;
      this.port.postMessage({op:'samples',session:this.session,frame,a,b},b?[a.buffer,b.buffer]:[a.buffer]);
    }
    process(inputs){
      const h=this.h;if(!h)return true;
      const a=inputs[0]?.[0],b=inputs[0]?.[1]||a,n=a?.length||128;
      if(Atomics.load(h,2)>0){
        const w=Atomics.load(h,0)>>>0,r=Atomics.load(h,1)>>>0;
        if(((w-r)>>>0)+n<=capacity){
          // Independent monitor cursor. IN_READ, transport and dry time stamps
          // remain governed by read() below. Never mix direct and tuned twice.
          const level=this.session&&this.session===Atomics.load(h,10)?Atomics.load(h,24)*.001:0;
          let available=0;
          if(level>0){
            const end=Atomics.load(h,8)>>>0;
            const packet=Math.max(n,Atomics.load(h,30)||480);
            const target=Math.max(packet,Math.min(960,2*packet));
            if(this.monitorAt==null){
              const fresh=(end-(Atomics.load(h,9)>>>0))>>>0;
              this.monitorAt=(end-Math.min(target,fresh))>>>0;
            }
            let count=(end-this.monitorAt)>>>0;
            // A late monitor callback should not play a growing backlog.
            // Larger ASIO packets need more room than small WASAPI periods.
            if(count>Math.max(1920,packet*2+n)){
              count=Math.min(count,target);this.monitorAt=(end-count)>>>0;
              Atomics.add(h,29,1);
            }
            Atomics.store(h,27,count);
            if(count>=n)available=n;
          }else if(this.monitorAt!=null){this.monitorAt=null;Atomics.store(h,27,0)}
          for(let i=0;i<n;i++){
            const j=((w+i)&mask)*2;
            let ml=0,mr=0;
            if(i<available){
              const k=((this.monitorAt+i)&mask)*2,l=this.mic[k],r=this.mic[k+1];
              const sample=this.route==='mono'?(l+r)*.5:this.route==='right'?r:l;
              ml=this.cue[0].tick(sample,this.cfg[0])*level;
              mr=this.route==='pair'?this.cue[1].tick(r,this.cfg[1])*level:ml;
            }
            this.mix[j]=(a?a[i]:0)+ml;this.mix[j+1]=(b?b[i]:0)+mr;
          }
          if(available)this.monitorAt=(this.monitorAt+available)>>>0;
          Atomics.store(h,0,w+n);
        }
      }
      if(this.session)this.read(false);
      else Atomics.store(h,9,Atomics.load(h,8));
      Atomics.add(h,23,1);
      return true;
    }
  }
  registerProcessor('rapsync-io',NativeIO);
}
const audioDelay=ms=>new Promise(ok=>setTimeout(ok,ms));
const headPattern=/air\s*pods|bluetooth|headphones?|headset|hands[- ]?free|耳机|耳麦|蓝牙|buds|耳機|耳麥|藍牙/i;
const handsPattern=/hands[- ]?free|ag audio|免提|免持|通话|通話/i;
const isHead=d=>!!d&&headPattern.test(d.label);
function deviceFamily(d){
  const s=(d?.label||'').normalize('NFKC').toLowerCase().replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i,'');
  const n=s.replace(/default|communications|默认|預設|通信|通訊|headphones?|stereo|hands[- ]?free|headset|microphone|speakers?|ag audio|bluetooth|耳机|耳機|蓝牙|藍牙|麦克风|麥克風|扬声器|喇叭|免提|免持|立体声|立體聲|通话|通話|耳麦|耳麥|[()（）\s_.·\-:：]/gi,'');
  return n.length>=3?n:'';
}
function sameHeadset(a,b){
  if(!isHead(a)||!isHead(b))return false;
  const s=deviceFamily(a),t=deviceFamily(b);
  if(s&&t&&s!==t)return false;
  return !!((s&&s===t)||(a.groupId&&a.groupId===b.groupId));
}
function headsetOutput(headset,list,call=false){
  if(!isHead(headset))return null;
  const matches=list.filter(d=>d.kind==='audiooutput'&&d.deviceId&&!['default','communications'].includes(d.deviceId)&&
    (d.status==null||d.status===1)&&sameHeadset(headset,d));
  // Two headsets can have the same retail name. Prefer the device container
  // we opened. An ambiguous replacement must not receive a private mix.
  const exact=matches.filter(d=>headset.groupId&&d.groupId===headset.groupId);
  const candidates=exact.length?exact:matches;
  if(!exact.length&&new Set(candidates.map(d=>d.groupId).filter(Boolean)).size>1)return;
  const profile=candidates.filter(d=>handsPattern.test(d.label)===call);
  const pool=profile.length?profile:candidates;
  return pool.find(d=>d.deviceId===headset.deviceId)||(pool.length===1?pool[0]:undefined);
}
function pairedOutput(input,list){return headsetOutput(input,list,true)}
function pendingProjectOutput(){
  const session=typeof projects!=='undefined'&&projects.session;
  const cfg=session?.missingOutput&&session.deviceConfig;
  return cfg?.output&&(cfg.outputManual||isHead({label:cfg.outputLabel}))?cfg:null;
}
function outputPreference(){return pendingProjectOutput()?.output||room.outputDevice||''}
// Keep the saved output independent from transient Bluetooth call profiles.
// On Windows 11 a single endpoint can handle both profiles. Other drivers
// temporarily replace Stereo with Hands-Free as soon as capture starts.
function routedEndpoint(requested,devices,capture){
  const available=devices.filter(d=>d.kind==='audiooutput'&&d.status===1);
  const current=available.find(d=>requested?d.deviceId===requested:d.systemDefault);
  if(!capture||capture.preference!==requested)return current;
  const {input,output,manual}=capture;
  if(isHead(input)&&(!manual||sameHeadset(input,output))){
    const pair=pairedOutput(input,available);
    if(pair)return pair;
    if(sameHeadset(input,output)||!manual)return;
  }
  if(isHead(output)){
    if(current?.deviceId===output.deviceId)return current;
    return headsetOutput(output,available,handsPattern.test(output.label));
  }
  return current;
}
function deviceError(error){
  const text=error?.message||String(error);
  if($('audioIssue'))$('audioIssue').textContent=text;
  else if(room.active)roomError(text);
  else toast(text);
}
class WindowsSound {
  constructor(){
    this.wv=window.chrome.webview;this.serial=0;this.jobs=new Map();
    this.deviceList=[];this.outputId='';this.outputSession=0;this.lastUse=0;
    this.pendingOutput=Promise.resolve();this.pulses=[];
    this.wv.addEventListener('message',e=>{
      const msg=e.data;
      if(msg?.midiEvent){windowsMidiEvent(msg);return}
      if(msg?.audioEvent==='devices'){this.changed();return}
      const job=this.jobs.get(msg?.reply);if(!job)return;
      this.jobs.delete(msg.reply);clearTimeout(job.timer);
      if(msg.error)job.reject(new Error(msg.error));else job.resolve(msg.value);
    });
    this.wv.addEventListener('sharedbufferreceived',e=>{
      if(!['file','worklet','status','projects'].includes(e.additionalData?.view))return;
      const buffer=e.getBuffer();
      if(e.additionalData?.view==='projects'){this.projectBuffer=new Uint8Array(buffer);return}
      if(e.additionalData?.view==='file'){this.fileBuffer=new Uint8Array(buffer);return}
      if(e.additionalData?.view==='status')this.h=new Int32Array(buffer,0,64);
      else this.ring=buffer;
    });
  }
  call(op,device=''){
    const seq=++this.serial;
    return new Promise((resolve,reject)=>{
      const timer=op==='saveBegin'?null:setTimeout(()=>{
        this.jobs.delete(seq);reject(new Error(op.startsWith('project')?'本机项目读写超时，未覆盖原工程。':op.startsWith('save')?'文件写入超时，请检查保存位置。':op.startsWith('midi')?'MIDI 设备响应超时，请检查键盘连接。':'Windows 音频设备响应超时，请重新连接设备并刷新。'));
      },op==='projectOpenVersion'||op==='projectRestore'?1560000:op.startsWith('save')||op.startsWith('project')?90000:op.startsWith('midi')?25000:14500);
      this.jobs.set(seq,{timer,resolve,reject});
      this.wv.postMessage({op,device,seq});
    });
  }
  async saveFile(blob,name){
    if(this.saving){fail('请等待上一个文件写入完成。');return false}
    this.saving=true;
    let open=false;
    try{
      if(!await this.call('saveBegin',name))return false;
      open=true;
      for(let i=0;i<100&&!this.fileBuffer;i++)await audioDelay(10);
      if(!this.fileBuffer)throw Error('文件缓冲区未连接，请重新保存。');
      for(let pos=0;pos<blob.size;pos+=this.fileBuffer.length){
        const bytes=new Uint8Array(await blob.slice(pos,pos+this.fileBuffer.length).arrayBuffer());
        this.fileBuffer.set(bytes);
        await this.call('saveData',String(bytes.length));
      }
      await this.call('saveEnd',String(blob.size));open=false;
      return true;
    }catch(e){
      if(open)await this.call('saveAbort').catch(()=>{});
      fail(e.message||'文件未能保存，请检查磁盘空间。');return false;
    }finally{this.saving=false}
  }
  read(i){return this.h?Atomics.load(this.h,i):0}
  counters(){
    // Shared::Index is also consumed by the ASIO worker. These are session
    // counters, not project totals. Do not compare tokens across devices.
    return {input:this.read(10),output:this.read(2),drops:this.read(18)>>>0,
      gaps:this.read(25)>>>0,xruns:this.read(6)>>>0};
  }
  monitorStats(){
    if(!this.ready()||!this.read(10))return null;
    const tuned=!!this.read(24);
    if(!tuned&&!this.read(20))return null;
    const asio=this.outputId?.startsWith('asio:');
    return {mode:tuned?'修音耳返':asio?'ASIO 直通':'原声耳返',
      frames:this.read(tuned?27:26)>>>0,skips:this.read(tuned?29:28)>>>0};
  }
  async attach(){
    if(!this.boot)this.boot=(async()=>{
      const body=CuePitch39.toString()+'\n('+nativeWorklet.toString()+')()';
      await Promise.all([this.call('hello'),ac.audioWorklet.addModule('data:text/javascript;charset=utf-8,'+encodeURIComponent(body))]);
      for(let i=0;i<100&&(!this.h||!this.ring);i++)await audioDelay(10);
      if(!this.h||!this.ring)throw Error('桌面音频缓冲区未连接，请重开合拍。');
      const node=this.node=new AudioWorkletNode(ac,'rapsync-io',{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:'explicit',outputChannelCount:[2]});
      node.onprocessorerror=()=>deviceError('音频处理已中断，请先保存工程，再重开合拍。');
      node.port.onmessage=({data})=>{
        if(data.op==='attached'){this.attached=true;return}
        const capture=this.capturing;
        if(!capture||data.session!==capture.session)return;
        if(data.op==='samples')capture.samples(data);
        if(data.op==='end')capture.flushed?.();
      };
      node.port.postMessage({op:'attach',buffer:this.ring},[this.ring]);this.ring=null;
      out.connect(node);node.connect(ac.destination);
      this.timer=setInterval(()=>this.health(),320);
    })();
    return this.boot;
  }
  async scan(){
    const list=await this.call('devices');
    this.deviceList=list.filter(d=>d.status===1||isHead(d));
    const active=this.deviceList.filter(d=>d.status===1);
    return [...active,...['audioinput','audiooutput'].flatMap(kind=>{
      const d=active.find(d=>d.kind===kind&&d.systemDefault);
      return d?[{...d,deviceId:'default',actualId:d.deviceId}]:[];
    })];
  }
  endpoint(kind,id='',active=true){
    return this.deviceList.find(d=>d.kind===kind&&(id?d.deviceId===id:d.systemDefault)&&(!active||d.status===1));
  }
  preference(){return previewAudio?.output??outputPreference()}
  target(id=this.preference()){
    const chosen=routedEndpoint(id,this.deviceList,this.captureRoute);
    // A headset can disappear before the default-device notification. Keep
    // active playback pinned while Windows is reporting built-in speakers.
    const old=this.lastOutput;
    if(!previewAudio&&!id&&this.outputSession&&!room.outputPromise&&isHead(old)&&
       old.deviceId!==chosen?.deviceId&&!sameHeadset(old,chosen))return;
    return chosen;
  }
  changed(){
    this.pulses.forEach(clearTimeout);
    this.pulses=[140,900,2300].map(ms=>setTimeout(()=>this.recheck().catch(deviceError),ms));
  }
  async recheck(){
    if(this.switching||room.pendingMic||this.stoppingInput){this.rescanPending=true;return}
    this.rescanPending=false;
    await refreshInputs();
    if(this.switching||room.pendingMic||this.stoppingInput){this.rescanPending=true;return}
    if(this.outputSession&&(!this.ready()||!this.matches()))await this.recover();
    else if(this.reconnect&&state.recording&&this.target())await this.recover();
    else if(!state.recording)this.reconnect=false;
  }
  monitor(){
    if(!this.h)return;
    const live=!previewAudio&&room.active&&room.mic?.ready&&room.micMonitor&&!state.muted;
    const gain=live?Math.round(clamp(state.level,0,1)*1000*(typeof cueLevel62==='function'?cueLevel62('mic'):1)):0,tuned=!!room.mic?.cueActive;
    Atomics.store(this.h,20,tuned?0:gain);
    Atomics.store(this.h,24,tuned?gain:0);
    Atomics.store(this.h,21,Math.max(0,['mono','left','right','pair'].indexOf($('micRoute').value)));
  }
  ready(){return !!this.outputSession&&this.read(2)===this.outputSession&&!this.read(3)}
  matches(){return this.ready()&&this.target()?.deviceId===this.outputId}
  async start(id=this.preference(),force=false){
    // Serialize endpoint switches. A delayed response can never override a
    // subsequent manual selection.
    const operation=this.pendingOutput.catch(()=>{}).then(async()=>{
      this.switching=true;
      try{
        await Promise.all([this.attach(),ac.resume()]);
        if(!this.deviceList.length)await refreshInputs();
        const chosen=this.target(id);
        if(!chosen)throw Error(id?'所选输出尚未连接。请连接后刷新，或在「音频设备」中改选输出。':'Windows 当前没有可用的默认输出。');
        if(!force&&this.ready()&&this.outputId===chosen.deviceId){this.lastUse=performance.now();return}
        this.outputSession=0;
        const session=await this.call('output',chosen.deviceId);
        this.outputSession=session;this.outputId=chosen.deviceId;this.lastOutput=chosen;this.reconnect=false;
        this.lastUse=performance.now();
        for(let i=0;i<160&&this.ready()&&this.read(14)<128;i++)await audioDelay(12);
        if(!this.ready()||this.read(14)<128){
          this.outputSession=0;await this.call('stopOutput');
          throw Error('输出设备没有接收音频。请检查连接后重新选择耳机。');
        }
        this.monitor();paintAudioRoute();
      }finally{this.switching=false}
    });
    this.pendingOutput=operation;
    return operation;
  }
  async stopOutput(){
    this.outputSession=0;this.outputId='';
    await this.call('stopOutput');paintAudioRoute();
  }
  async recover(){
    if(this.recovering||this.switching||this.stoppingInput||room.pendingMic)return;
    this.recovering=true;
    const old=this.lastOutput,preference=this.preference();
    try{
      for(const ms of [0,280,700]){
        if(ms)await audioDelay(ms);
        if(this.switching||room.pendingMic||this.stoppingInput||preference!==this.preference())return;
        await refreshInputs();
        if(this.switching||preference!==this.preference())return;
        const target=this.target();
        // Do not spill a private headphone mix to the PC speakers when
        // Windows silently changes its default after a disconnect.
        if(isHead(old)&&!sameHeadset(old,target)&&target?.deviceId!==old.deviceId)continue;
        if(target){
          try{await this.start(preference,true);paintAudioRoute();return}catch{}
        }
      }
      if(!previewAudio&&isHead(old)&&!room.outputDevice){
        // Pin the original choice, not the temporary hands-free endpoint.
        const saved=isHead(this.captureRoute?.output)?this.captureRoute.output:old;
        room.outputDevice=saved.deviceId;room.outputLabel=saved.label;room.outputManual=true;
        if(this.captureRoute)this.captureRoute={...this.captureRoute,preference:saved.deviceId,output:saved,manual:true};
      }
      this.reconnect=!!state.recording;
      this.retryAt=performance.now()+1600;
      await this.stopOutput();
      if(previewAudio)stopDevicePreview();
      if(!state.recording&&state.playing)pause();
      await refreshInputs();
      deviceError(state.recording?'监听输出已断开，干声仍在录制。请重新连接耳机。':'监听输出已断开，已暂停播放。请连接耳机或更换输出。');
    }finally{this.recovering=false}
  }
  health(){
    const now=performance.now(),mic=this.capturing;
    if(this.outputId?.startsWith('asio:')&&!this.switching&&!this.asioCheck){
      this.asioCheck=this.call('engineStatus').catch(()=>{}).finally(()=>{this.asioCheck=null});
    }
    // Some drivers deliver the last notification while the input is still
    // changing profile. Retry enumeration only while monitoring is lost.
    if(!state.recording)this.reconnect=false;
    if((this.rescanPending||(this.reconnect&&now>=this.retryAt))&&!this.pendingScan&&
       !this.switching&&!this.recovering&&!room.pendingMic&&!this.stoppingInput){
      this.retryAt=now+2000;
      this.pendingScan=this.recheck().catch(deviceError).finally(()=>{this.pendingScan=null});
    }
    if(mic&&!mic.closing&&mic.ready&&this.read(10)!==mic.session){
      mic.ready=false;
      const msg='录音输入已断开，已保留收到的声音。请重新连接麦克风。';
      if(previewAudio)stopDevicePreview();
      if(state.recording)finishTake(msg);
      else{releaseInput();roomTransport();deviceError(msg)}
    }
    if(this.outputSession&&!this.ready()&&!this.switching&&!this.recovering&&!room.pendingMic&&!this.stoppingInput){
      this.recover().catch(deviceError);
    }
    if(!this.ready()||this.switching)return;
    if(state.playing||state.recording||room.mic||voiceAudition||this.read(5)>0)this.lastUse=now;
    if(now-this.lastUse>12000&&!this.recovering)this.stopOutput().catch(deviceError);
  }
  async startMic(id,route,check){
    if(this.stoppingInput)await this.stoppingInput;
    await Promise.all([this.attach(),ac.resume(),refreshInputs()]);check();
    const chosen=this.endpoint('audioinput',id);
    if(!chosen)throw Error('所选麦克风未连接。请在「音频设备」中选择可用输入。');
    const preference=this.preference(),output=this.endpoint('audiooutput',preference);
    const switchProfile=sameHeadset(chosen,output);
    const routeInfo={input:chosen,output,preference,manual:!!previewAudio||room.outputManual};
    let session;
    try{
      this.captureRoute=routeInfo;
      if(switchProfile&&this.ready())await this.stopOutput();
      check();
      if(chosen.deviceId.startsWith('asio:')||output?.deviceId?.startsWith('asio:')){
        if(chosen.deviceId!==output?.deviceId)throw Error('使用 ASIO 时请为输入输出选择同一个驱动。');
        await this.start(preference);check();
      }else if(this.outputId?.startsWith('asio:'))await this.stopOutput();
      session=await this.call('input',chosen.deviceId);check();
      if((route==='pair'||route==='right')&&this.read(12)<2)throw Error('当前设备只提供一个输入通道，请选「单声道」或换双通道声卡。');
      // Opening a headset microphone can change the Windows endpoint. Resolve
      // the output only after capture is live, then confirm frames are drained.
      await refreshInputs();check();
      let failure;
      for(const wait of (isHead(chosen)||isHead(output))?[0,260,600,1100]:[0]){
        if(wait){await audioDelay(wait);await refreshInputs();check()}
        try{await this.start(preference,switchProfile);failure=null;break}catch(e){failure=e}
      }
      check();if(failure)throw failure;
      if(this.read(10)!==session)throw Error('麦克风连接已中断。');
      let received;
      const first=new Promise(ok=>received=ok);
      const mic={native:true,session,route,ready:false,channels:this.read(12),device:chosen,
        track:{readyState:'live',getSettings:()=>({deviceId:chosen.deviceId,channelCount:this.read(12)})},
        samples:data=>{received(true);handleInputSamples(mic,data)},
        close:()=>this.closeMic(mic)};
      this.capturing=room.mic=mic;
      this.node.port.postMessage({op:'begin',session,route});
      const ok=await Promise.race([first,audioDelay(4000).then(()=>false)]);check();
      if(!ok)throw Error('麦克风已打开，但 Windows 未送入音频。请检查输入设备。');
      mic.ready=true;room.pendingMic=false;this.monitor();paintAudioRoute();roomTransport();return mic;
    }catch(error){
      if(this.captureRoute===routeInfo)this.captureRoute=null;
      if(this.capturing?.session===session&&session)await this.closeMic(this.capturing);
      else if(session&&this.read(10)===session)await this.call('stopInput');
      throw error;
    }
  }
  closeMic(mic){
    if(mic.closing)return mic.closing;
    this.monitor();mic.track.readyState='ended';mic.ready=false;
    mic.closing=this.stoppingInput=(async()=>{
      try{
        if(state.recording?.started&&!state.recording.tailComplete&&state.recording.mic===mic)await audioDelay(clamp(Math.ceil(this.read(19)/48)+22,25,115));
        const done=new Promise(ok=>mic.flushed=ok);
        this.node.port.postMessage({op:'flush',session:mic.session});
        await Promise.race([done,audioDelay(360)]);
        if(this.capturing===mic){
          this.capturing=null;
          this.captureRoute=null;
          await this.call('stopInput');
        }
      }finally{
        this.stoppingInput=null;
        if(isHead(mic.device))this.changed();
      }
    })();
    return mic.closing;
  }
}
const windowsSound=nativeDesktop?new WindowsSound():null;
