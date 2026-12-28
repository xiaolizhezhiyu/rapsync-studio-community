// A track can use its own rack or follow the shared vocal settings. Legacy
// templates stay intact until the user explicitly edits the converted chain.
function followsVoiceRack(t){
  return voiceEligible(t)&&!t.profile&&!t.singer&&t.pluginChain==null&&!t.rack;
}
function rackForTrack(t){
  return t.rack||(followsVoiceRack(t)?state.fx.rack:null)||null;
}
function rackAudible(r){
  return !!r&&(r.output!==0||r.mix>0&&r.devices.some(d=>d.enabled));
}
function hasTrackFX(t){
  if(vfEnabled(t)||t.polish?.on&&vpActive(t))return true;
  const r=rackForTrack(t);
  return r?!t.fxBypass&&!state.fxBypass&&rackAudible(r):!!profileFor(t);
}
function rackLabel(t=null){
  const rack=t?rackForTrack(t):state.fx.rack;
  return rack?.name||vocalRouteName(t||{role:'主唱'});
}
function rackStartingPoint(t){
  const current=t?rackForTrack(t):state.fx.rack;
  if(current)return safeRack(current);
  const {p,fx,row}=vocalRackSnapshot(t||{role:'主唱'});
  const chain=rackFromProfile(p||vfUnstyled(t),fx,{...t,role:t?.role||'主唱',bpm:state.bpm,vocalRow:row});
  if(row&&p)chain.name=rackPresetName(p.artist+' · '+vocalKinds[row.kind]+' · '+p.style);
  return chain;
}
function syncRackSound(t,structure=false){
  if(state.playing){
    for(const track of state.tracks){
      if(t?track!==t:!followsVoiceRack(track))continue;
      const rack=rackForTrack(track),graph=track._source?._rackGraph;
      if(!structure&&rack&&graph&&!state.fxBypass&&!track.fxBypass&&graph.update(rack,state.bpm,state.rate))continue;
      refreshTrackSound(track);
    }
  }
  if(rackSession?.preview)updateRackPreview(structure);
}
function rackPreviewTrack(){
  const s=rackSession;
  return state.tracks.find(t=>t.id===s?.previewId)||null;
}
function rackPreviewSources(t){
  const options=state.tracks.filter(track=>trackFrames(track)>0);
  const active=options.find(x=>voiceEligible(x)&&audible(x)&&trackIntersects(x,state.time,state.time+3));
  return t&&options.includes(t)?t:active||options.find(x=>voiceEligible(x)&&!x.mute)||options.find(voiceEligible)||
    options.find(x=>x.guide&&x.role==='主唱')||options[0];
}
// If the playhead is in silence, find an active phrase near it. This reads
// the edited take, so removed material can never appear in the audition.
function rackLoopBounds(t,buffer){
  const sr=buffer.sampleRate,a=buffer.getChannelData(0),b=buffer.numberOfChannels>1?buffer.getChannelData(1):null;
  // An even number of beats keeps repeated phrases on the same slicer step.
  const spanMax=Math.min(8,buffer.duration),cycle=120/clamp(state.bpm||96,30,300);
  const span=spanMax>=cycle?Math.floor(spanMax/cycle+1e-8)*cycle:spanMax;
  const song=librarySongs().find(o=>o.id===state.libraryId);
  const hook=t.guide?librarySections(song||{}).find(hookAt)?.start:null;
  let base=clamp(state.time-t.offset,0,Math.max(0,buffer.duration-span));
  const active=start=>{
    const end=Math.min(a.length,Math.floor((start+Math.min(span,1.75))*sr));
    for(let i=Math.max(0,Math.floor(start*sr));i<end;i+=59)
      if(Math.abs(a[i])>.012||b&&Math.abs(b[i])>.012)return true;
    return false;
  };
  if(!active(base)){
    if(hook!=null&&active(hook-t.offset))base=hook-t.offset;
    else for(let start=0;start<buffer.duration;start+=1.5)if(active(start)){base=start;break}
  }
  base=clamp(base,0,Math.max(0,buffer.duration-span));
  return [base,Math.min(buffer.duration,base+span)];
}
function rackBypassed(s){
  return !!(state.fxBypass||s?.track?.fxBypass);
}
function rackPreviewBranch(s,preview,fade){
  const volume=ac.createGain(),now=ac.currentTime,source=preview.source;
  let graph=null;
  if(!s.trial&&rackBypassed(s))source.connect(volume);
  else{
    const when=Math.max(preview.when,now);
    const duration=preview.bounds[1]-preview.bounds[0];
    const songStart=preview.offset+preview.bounds[0]+(when-preview.when)%duration;
    graph=rackBuildGraph(ac,source,volume,s.trial?.rack||s.working,state.bpm,1,{when,songStart,fitTrack:!s.trial&&s.track&&vfEnabled(s.track)&&vfHasFront(s.track.voiceFit)?s.track:null,beatOffset:state.beatOffset});
  }
  volume.gain.setValueAtTime(0,now);volume.gain.linearRampToValueAtTime(1,now+fade);volume.connect(preview.master);
  return {volume,graph};
}
function releaseRackBranch(preview,branch){
  if(!branch)return;
  if(branch.graph)branch.graph.dispose();
  else try{preview.source.disconnect(branch.volume)}catch{}
  branch.volume.disconnect();
}
function updateRackPreview(structure){
  const s=rackSession,p=s?.preview;if(!p)return;
  if(!structure&&!rackBypassed(s)&&p.branch.graph?.update(s.working,state.bpm,1))return;
  if(!structure&&rackBypassed(s)&&!p.branch.graph)return;
  const old=p.branch,now=ac.currentTime;
  p.branch=rackPreviewBranch(s,p,.018);
  old.volume.gain.cancelScheduledValues(now);old.volume.gain.setTargetAtTime(0,now,.005);
  setTimeout(()=>releaseRackBranch(p,old),60);
}
function stopRackPreview(){
  const s=rackSession;if(!s)return;
  s.ticket++;s.starting=false;
  const p=s.preview;s.preview=null;
  if(p){
    const now=ac.currentTime;p.master.gain.cancelScheduledValues(now);p.master.gain.setTargetAtTime(0,now,.004);
    try{p.source.stop(now+.022)}catch{}
    setTimeout(()=>{releaseRackBranch(p,p.branch);p.source.disconnect();p.master.disconnect()},50);
  }
  paintRackPlayback();
}
async function startRackPreview(){
  const s=rackSession,t=rackPreviewTrack();
  if(!s||!t||!trackFrames(t))return rackNotice('这条轨道没有可供试听的片段。');
  stopVoiceAudition();stopRackPreview();pause();
  const ticket=++s.ticket;s.starting=true;paintRackPlayback();
  try{
    await Promise.all([ensureMonitorOutput(),prepareTrackAudio(t)]);
    if(s!==rackSession||ticket!==s.ticket||!$('panel').open)return;
    const buffer=bufferForTrack(t),bounds=rackLoopBounds(t,buffer);
    const source=ac.createBufferSource(),master=ac.createGain();
    source.buffer=buffer;source.loop=true;[source.loopStart,source.loopEnd]=bounds;
    master.gain.value=.84;master.connect(bus);
    const p=s.preview={source,master,bounds,offset:t.offset,when:ac.currentTime+.012};p.branch=rackPreviewBranch(s,p,.012);
    source.start(p.when,bounds[0]);
  }catch(e){
    if(s===rackSession&&ticket===s.ticket){stopRackPreview();rackNotice(e.message||'无法开始试听，请检查监听设备。',true)}
  }finally{if(s===rackSession&&ticket===s.ticket){s.starting=false;paintRackPlayback()}}
}
// Read-only side connections. No analyser, UI animation or extra latency
// in the audio path when the mixer is closed.
function rackMeterTap(node,fft=512){
  const meter=ac.createAnalyser();meter.fftSize=fft;meter.smoothingTimeConstant=.72;
  meter.minDecibels=-90;meter.maxDecibels=-15;
  node.connect(meter);
  const samples=new Float32Array(fft);
  return {meter,peak(){
    meter.getFloatTimeDomainData(samples);let peak=0;
    for(let i=0;i<samples.length;i++)peak=Math.max(peak,Math.abs(samples[i]));
    return peak>0?20*Math.log10(peak):-96;
  },destroy(){try{node.disconnect(meter)}catch{}meter.disconnect()}};
}
function watchRackLevels(s){
  const split=ac.createChannelSplitter(2),left=ac.createGain(),right=ac.createGain();
  bus.connect(split);split.connect(left,0);split.connect(right,1);
  const l=rackMeterTap(left),r=rackMeterTap(right),viz=rackMeterTap(bus,2048);
  const bins=new Uint8Array(viz.meter.frequencyBinCount);
  let frame=0,last=0,hold=-96,peakAt=0,live=false,lDb=-96,rDb=-96;
  const run=now=>{
    frame=0;if(s!==rackSession)return;
    const playing=!!(s.preview||state.playing);
    if(playing)frame=requestAnimationFrame(run);
    if(playing&&now-last<40||document.hidden)return;
    last=now;
    if(playing||live){
      lDb=playing?Math.max(l.peak(),lDb-3):-96;rDb=playing?Math.max(r.peak(),rDb-3):-96;
      const db=Math.max(lDb,rDb);
      if(db>=hold||now-peakAt>760||!playing){hold=db;peakAt=now}
      $('rackPeakL').style.setProperty('--db',clamp((lDb+54)/54,0,1)*100+'%');
      $('rackPeakR').style.setProperty('--db',clamp((rDb+54)/54,0,1)*100+'%');
      $('rackPeak').textContent=hold<=-80?'−∞':hold.toFixed(1);
      $('rackPeak').classList.toggle('hot',hold>-.2);
      if(playing)viz.meter.getByteFrequencyData(bins);
      s.spectrum=playing?bins:null;
      if(s.visual&&s.selected)s.visual.draw(s.selected,s.spectrum);
      live=playing;
    }
    if(s.projectPlaying!==!!(state.playing||playPending))paintRackPlayback();
  };
  s.wakeLevels=()=>{
    if(!frame&&(s.preview||state.playing||live))frame=requestAnimationFrame(run);
  };
  s.wakeLevels();
  s.unwatch=()=>{
    s.wakeLevels=null;cancelAnimationFrame(frame);l.destroy();r.destroy();viz.destroy();
    try{bus.disconnect(split)}catch{}split.disconnect();left.disconnect();right.disconnect();
  };
}
let stopMixMeters=null,wakeMixMeters=null;
function watchMixLevels(){
  if(stopMixMeters)stopMixMeters();
  const taps=new Map();
  let frame=0,last=0;
  function tick(now){
    frame=state.playing?requestAnimationFrame(tick):0;
    if(state.playing&&now-last<60||document.hidden)return;
    last=now;
    const bank=$('stripBank'),vertical=bank&&!bank.hidden;
    const rows=all('.mxMeter',vertical?bank:$('tracks'));
    for(const [t,tap] of taps)if(!state.playing||tap.node!==t.gain||!state.tracks.includes(t)){tap.meter.destroy();taps.delete(t)}
    for(const [i,el] of rows.entries()){
      const t=state.tracks[i];let tap=taps.get(t);
      if(state.playing&&t?.gain&&!tap){
        tap={node:t.gain,meter:rackMeterTap(t.gain),db:-90};taps.set(t,tap);
      }
      const db=tap&&state.playing?Math.max(tap.meter.peak(),tap.db-4):-90;
      if(tap)tap.db=db;
      if(vertical){
        const label=el.closest('.mxStrip').querySelector('.stripPeak'),value=db<=-60?'−∞':db.toFixed(1);
        if(label.value!==value)label.value=value;
        label.classList.toggle('clip',db>=0);
      }
      const value=clamp((db+50)/50,0,1)*100+'%';
      if(el.style.getPropertyValue('--db')!==value)el.style.setProperty('--db',value);
    }
  }
  wakeMixMeters=()=>{if(!frame&&(state.playing||taps.size))frame=requestAnimationFrame(tick)};
  wakeMixMeters();
  stopMixMeters=()=>{
    cancelAnimationFrame(frame);for(const tap of taps.values())tap.meter.destroy();
    taps.clear();stopMixMeters=wakeMixMeters=null;
  };
}
