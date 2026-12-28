// Voice identity is chosen by the performer. Never infer identity from a
// microphone, project, imported vocal or pitch. Only aggregate numbers persist.
const V60_KEY='voice60.local.v1',V60_KINDS={speech:'节奏说唱',melody:'旋律演唱',soft:'轻声 / 气声',power:'强声 / 副歌'};
const V60_DIALS=[['style','风格还原度',78],['fit','人声适配度',80],['protect','表现力保护',72]];
const V60_PREFS=[...V49_PREFS,['tune','修音力度']];
function v60Dials(raw){
  return Object.fromEntries(V60_DIALS.map(([k,,v])=>[k,Math.round(vfNum(raw?.[k],0,100,v))]));
}
function v60Prefs(raw){
  return Object.fromEntries(V60_PREFS.map(([k])=>[k,Math.round(vfNum(raw?.[k],-100,100))]));
}
function v60ReadSample(x){
  const data=vfReadProfile(x?.data);
  if(!data||!Object.hasOwn(V60_KINDS,x.kind)||typeof x.fingerprint!=='string'||!/^\d{1,10}-\d{1,10}$/.test(x.fingerprint))return null;
  const fields={lo:[0,112],hi:[0,112],offset:[-50,50],glide:[0,1],vibrato:[0,1],noise:[-120,0],crest:[0,60],articulation:[0,1],timing:[-250,250]};
  const values={};
  for(const [k,[a,b]] of Object.entries(fields))values[k]=Number.isFinite(x[k])?vfRound(clamp(x[k],a,b)):null;
  return {data,kind:x.kind,...values,fingerprint:x.fingerprint,key:projectText(x.key,512),label:projectText(x.label,120),time:vfNum(x.time,0,1e14)};
}
function v60State(raw){
  return {dials:v60Dials(raw?.dials),prefs:v60Prefs(raw?.prefs),
    samples:(Array.isArray(raw?.samples)?raw.samples:[]).slice(0,12).map(v60ReadSample).filter(Boolean),
    changes:Math.trunc(vfNum(raw?.changes,0,9999))};
}
function v60Store(){
  const raw=studioPreference(V60_KEY,null),people=[];
  for(const x of (Array.isArray(raw?.people)?raw.people:[]).slice(0,8)){
    if(!x||typeof x.id!=='string'||!/^[\da-z_-]{1,48}$/i.test(x.id)||people.some(p=>p.id===x.id))continue;
    const history=(Array.isArray(x.history)?x.history:[]).slice(0,6).map(h=>({...v60State(h),action:projectText(h?.action,48)}));
    people.push({id:x.id,name:projectText(x.name,24)||'我的声音',enabled:x.enabled===true,auto:x.auto===true,learn:x.learn===true,
      ...v60State(x),history});
  }
  return {people,active:people.some(x=>x.id===raw?.active)?raw.active:''};
}
function v60Write(db){
  if(!storeStudioPreference(V60_KEY,db))throw Error('本机存储不足，设置没有保存。');
}
function v60Current(db=v60Store()){return db.people.find(p=>p.id===db.active)||null}
function v60Edit(id,action,update){
  const db=v60Store(),p=db.people.find(x=>x.id===id);
  if(!p)throw Error('找不到这个档案，请重新打开。');
  const old=v60State(p);
  update(p);
  if(action&&JSON.stringify(old)!==JSON.stringify(v60State(p)))p.history=[{...old,action},...p.history].slice(0,6);
  v60Write(db);return p;
}
function v60SaveSample(name,id,sample,confirmed){
  if(!confirmed)throw Error('请确认选中的是自己的独立干声。');
  sample=v60ReadSample(sample);
  if(!sample||sample.data.active<1.5)throw Error('有效人声太短，请换一段至少有 1.5 秒演唱的录音。');
  const db=v60Store(),p=db.people.find(x=>x.id===id);
  if(id&&!p)throw Error('档案已变化，请重新选择。');
  if(!p){
    if(db.people.length>=8)throw Error('本机最多保存 8 份个人档案。');
    name=projectText(name,24);
    if(!name||db.people.some(x=>x.name===name))throw Error('请填写一个不同的档案名。');
    const person={id:newRackPresetId('v'),name,enabled:true,auto:false,learn:false,history:[],...v60State({samples:[sample]})};
    db.people.push(person);db.active=person.id;v60Write(db);return person;
  }
  if(p.samples.some(x=>x.fingerprint===sample.fingerprint))throw Error('这一段已学过，换一条录音或另选一个时间范围。');
  return v60Edit(id,'学习'+V60_KINDS[sample.kind],x=>{x.samples=[sample,...x.samples].slice(0,12)});
}
function v60Device(t){
  if(!t)return vocal49Mic();
  const take=state.takes.find(k=>k.track===t),d=take?.devices;
  if(!take||!d)return {key:'',label:'来源未标记'};
  const label=projectText(d.micLabel||take.device,120);
  const key=d.mic&&d.mic!=='default'?d.mic:label?'default/'+label:'';
  return {key:projectText(key,512),label:label||'未命名输入'};
}
function v60Group(t){
  return /ad.?lib|点缀|回应|应答/i.test(t?.role)?'ad':harmonyRole(t?.role)?'back':'lead';
}
// Estimate pitch habits on voiced cells. A pitch range here describes the
// recording, not the physiological limits of a singer.
async function v60Sample(t,kind,valid=()=>true,bounds=null){
  if(!vfIsTake(t)||!Object.hasOwn(V60_KINDS,kind))throw Error('请选择一条独立演唱录音。');
  const raw=arrangedBuffer(t),w=vfWindow(t,'auto',bounds?.start??state.time,bounds);
  const from=Math.max(0,w.start-t.offset),device=v60Device(t);
  const ok=()=>{if(!valid()||(!t._vfFile&&!state.tracks.includes(t))||arrangedBuffer(t)!==raw)throw Error('选段已变化，请重新分析。')};
  await toneYield();ok();
  const dry=vfDryTraits(raw,from,w.duration);
  if(dry.active<1.5||dry.steady||dry.loud< -50||dry.clipRatio>.005)throw Error('请换一段有咬字和强弱变化、没有明显削波的干声，有效演唱至少 1.5 秒。');
  const slice=vfCopyInterval(raw,from,w.duration),sr=slice.sampleRate;
  const m=vfMeter(slice),a=slice.getChannelData(0),b=slice.numberOfChannels>1?slice.getChannelData(1):a;
  let hash=2166136261,second=5381;
  for(let i=0;i<a.length;i+=17){
    hash=Math.imul(hash^Math.round(a[i]*32767),16777619);
    second=Math.imul(second,33)^Math.round(b[i]*32767);
  }
  const detect=toneDetector(sr),step=Math.round(sr*.015),confidence=new Float32Array(1),pitches=[],fine=[],slides=[],wiggles=[],beats=[];
  let last=null,delta=null,deadline=toneClock()+8,noisy=0,voiced=0;
  for(let i=0;i<a.length;i+=step){
    const j=Math.floor(i/m.step);
    if(m.powers[j]<=m.gate){last=delta=null;continue}
    let la=0,lb=0;
    for(let n=i;n<Math.min(a.length,i+step);n+=6){la+=a[n]**2;lb+=b[n]**2}
    const hz=detect(lb>la?b:a,i,confidence,0);
    voiced++;
    if(hz&&confidence[0]>.76){
      const note=69+12*Math.log2(hz/440);
      pitches.push(note);
      if(last!=null){
        const d=note-last;
        if(Math.abs(d)<.13)fine.push((note-Math.round(note))*100);
        if(delta!=null&&Math.abs(d)<1.8&&Math.abs(delta)<1.8){
          slides.push(+(Math.abs(d+delta)>.47&&d*delta>0));
          wiggles.push(+(Math.abs(d)>.035&&Math.abs(d)<.32&&Math.abs(delta)<.32));
        }
        delta=d;
      }
      last=note;
    }else{last=delta=null;noisy++}
    if(toneClock()>deadline){await toneYield();ok();deadline=toneClock()+8}
  }
  // Estimate onset position only on a reliable beat grid, never move clips.
  for(let i=2;i<m.powers.length;i++)if(m.powers[i]>m.gate*3&&Math.max(m.powers[i-1],m.powers[i-2])<m.gate){
    const at=w.start+i*m.step/sr,beat=60/bpmAt(at),zero=clockAt(at)?.anchor??state.beatOffset;
    const phase=(at-zero)/(beat/2);
    if(Number.isFinite(phase))beats.push((phase-Math.round(phase))*beat*500);
  }
  const quiet=m.powers.filter(p=>p<=m.gate&&p>1e-11);
  const mid=vfQuantile(beats,.5),rhythm=beats.length>=5&&vfQuantile(beats.map(x=>Math.abs(x-mid)),.5)<44;
  const q=(a,k,min=20)=>a.length>=min?vfQuantile(a,k):null;
  const mean=a=>a.length>=20?a.reduce((s,n)=>s+n,0)/a.length:null;
  ok();
  return v60ReadSample({data:vfProfileData(dry),kind,...device,time:Date.now(),fingerprint:(hash>>>0)+'-'+(second>>>0),
    lo:q(pitches,.1),hi:q(pitches,.9),offset:q(fine,.5),glide:mean(slides),vibrato:mean(wiggles),
    articulation:voiced?noisy/voiced:null,crest:vfDb(dry.peak**2)-dry.loud,
    noise:quiet.length>=4?vfDb(vfQuantile(quiet,.5)):null,timing:rhythm&&!t._vfFile?mid:null});
}
function v60Average(rows,key,fallback=null){
  const values=rows.map(x=>x[key]).filter(Number.isFinite);
  return values.length?vfQuantile(values,.5):fallback;
}
function v60Context(p,t,device=v60Device(t),manual=false,at=t.offset||0,choice=''){
  if(!p?.enabled||!p.samples.length)return null;
  const same=device.key?p.samples.filter(x=>x.key===device.key):[];
  const group=v60Group(t),forced=Object.hasOwn(V60_KINDS,choice);
  const kind=forced?choice:group==='back'?'soft':group==='ad'?'speech':state.vocalPlan?.enabled&&vocalRowAt(at)?.kind==='chorus'?'power':'';
  const suited=p.samples.filter(x=>x.kind===kind),weight=!suited.length?0:forced?.74:.35;
  const avg=(k,def)=>{
    const base=v60Average(p.samples,k,def);
    return base*(1-weight)+v60Average(suited,k,base)*weight;
  };
  const data={};
  for(const k of ['low','box','presence','air','ess','range','center','active']){
    const value=rows=>v60Average(rows.map(s=>s.data),k,0);
    const general=value(p.samples),role=suited.length?value(suited):general;
    const compare=same.length?value(same):general;
    data[k]=general*(1-weight)+role*weight;
    // Never transplant the microphone's spectral bias to an unknown input.
    if(same.length&&k!=='range'&&k!=='active')data[k]+=clamp((general-compare)*.36,-1.3,1.3);
  }
  return {data,group,kind:suited.length?kind:'',same:same.length,manual,confidence:Math.min(1,.58+.14*p.samples.length)*(same.length?1:.72),
    prefs:p.prefs,dials:p.dials,glide:avg('glide',.1),vibrato:avg('vibrato',.08),offset:avg('offset',0),
    articulation:avg('articulation',.15),crest:avg('crest',11),name:p.name};
}
// A device key identifies equipment, never a singer. A paused profile can
// still own an older recording made through this microphone.
function v60SharedDevice(db,key){
  return !!key&&db.people.filter(p=>p.samples.some(x=>x.key===key)).length>1;
}
function v60ForTrack(t,at=t.offset||0,offerShared=false){
  const db=v60Store(),p=v60Current(db),take=state.takes.find(k=>k.track===t);
  if(!p||!take||take.channel===1||!p.samples.length)return null;
  const device=v60Device(t);
  if(!device.key||!p.samples.some(x=>x.key===device.key))return null;
  const shared=v60SharedDevice(db,device.key);
  if(shared&&!offerShared)return null;
  const context=v60Context(p,t,device,false,at);
  return context?{...context,sharedDevice:shared}:null;
}
// Keep source racks intact. Recalculate this bounded set of deltas for each
// new render, and freeze the final numerical controls in the project.
function v60Design(initial,dry,engine,recipe){
  const {data:a,prefs:p,dials,group}=engine;
  const amount=dials.fit*.01*engine.confidence,protect=dials.protect*.01,style=dials.style*.01;
  const f=vocal49Front(initial,dry,null,recipe);
  const backing=group==='back',ad=group==='ad',space=backing?1:ad?.55:0;
  const drift=(k,g)=>clamp((a[k]-dry[k])*g,-1.35,1.35);
  const stable=clamp((a.range-10)*.045+(dry.range-a.range)*.06+p.steady*.006,-.6,.9);
  for(const k of ['body','box','air','focus','hp','drive','echo','space','width'])f[k]*=1.12-.46*style;
  f.body+=amount*(drift('low',.11)-clamp((a.low+6)*.14,-.75,.9)+p.warm*.019-(backing?.48:0));
  f.box+=amount*(drift('box',.09)-.004*p.bright);
  f.focus+=amount*(drift('presence',.115)+.016*p.bright+(ad?.5:backing?-.6:.18));
  f.air+=amount*(drift('air',.07)+.012*p.bright+(backing?.64:0));
  f.ess+=amount*(clamp((dry.ess-a.ess)*.14,-1,1.2)+Math.max(0,a.ess+11)*.09+.4*engine.articulation);
  f.threshold+=amount*(-2.5*stable+1.1*protect);
  f.ratio=(f.ratio+amount*stable)*(1-.42*protect);
  f.attack+=amount*protect*clamp((engine.crest-6)*.68,1,6);
  f.release+=amount*(protect*14-9*stable);
  f.drive+=amount*(style-.6)*.8;
  f.space+=amount*(space*1.24+p.space*.024);f.echo+=amount*(ad?1:.33*space)+amount*p.space*.014;
  f.width+=amount*(space*8+p.space*.09);
  return vfSafeFront(f);
}
function v60Recipe(d,engine,controls){
  const r=vocal49Recipe(d,engine?.prefs,controls);
  if(!engine)return r;
  const k=engine.dials.fit*.01*engine.confidence,protect=engine.dials.protect*.01;
  for(const key of ['breath','comp','ride']){
    const weight=key==='breath'?.72:key==='comp'?.48:.36;
    r[key]=vfRound(r[key]*(1-k*weight*protect));
  }
  return vocal49Safe(r);
}
function v60Tone(raw,engine){
  if(!engine||!raw?.enabled||raw.localOnly||raw.mode==='midi'||raw.events?.length||!engine.dials.fit)return raw;
  // Reopening a personal mix must not add the previous correction twice.
  const keys=['strength','speed','transition','flex','stability','humanize','vibrato','guard44'];
  const signature=v=>keys.map(k=>v[k]||0).join('/');
  const previous=raw.base60;
  const base=previous?.result===signature(raw)&&keys.every(k=>Number.isFinite(previous[k]))?previous:raw;
  const c=toneSettings(base),k=engine.dials.fit*.01*engine.confidence;
  const protect=engine.dials.protect*.01,style=engine.dials.style*.01;
  const glide=clamp(engine.glide*4,0,1),vibrate=clamp(engine.vibrato*2.7,0,1);
  const move=(name,step,lo=0,hi=100)=>Math.round(clamp(c[name]+step*k,lo,hi));
  const pitch=engine.prefs.tune*.13+Math.abs(engine.offset)*.11;
  const result={...raw,strength:move('strength',pitch-5*protect+2*style),speed:move('speed',pitch*.7-protect*(4+10*glide),1),
    transition:move('transition',protect*(11+26*glide),0,180),flex:move('flex',protect*(2+6*vibrate),0,50),
    stability:move('stability',8+13*glide,0,90),humanize:move('humanize',protect*24),
    vibrato:move('vibrato',protect*(26+34*vibrate)),guard44:Math.round(clamp((base.guard44||0)+k*protect*(29+29*engine.articulation),0,100))};
  result.base60={...Object.fromEntries(keys.map(k=>[k,k==='guard44'?vfNum(base[k],0,100):c[k]])),result:signature(result)};
  return result;
}
// Only input one opts into automatic application. Guest channels, existing
// tracks, MIDI targets, punch-ins and saved retakes retain their own settings.
function v60PrepareTake(tr,capture,ch){
  if(ch||capture.fitTrial||capture.replace?.length||capture.destination||capture.loop46||tr.fxBypass||state.fxBypass)return;
  const db=v60Store(),p=v60Current(db);
  if(!p?.enabled||!p.auto||!p.samples.length)return;
  const d=capture.devices,device={key:d?.mic&&d.mic!=='default'?d.mic:d?.micLabel?'default/'+d.micLabel:''};
  if(!device.key||v60SharedDevice(db,device.key)||!p.samples.some(x=>x.key===device.key))return;
  try{
    const w=vfWindow(tr),buf=tr.buffer,start=Math.max(0,w.start-tr.offset),len=Math.min(6,w.duration);
    const engine=v60Context(p,tr,device,false,w.start+len/2);
    if(!engine)return;
    const dry=vfDryTraits(buf,start,len);
    if(dry.steady||dry.clipRatio>.005)return;
    const opts={mode:'natural',amount:85,mud:true,duck:0};
    const v49=v60Recipe({hz:dry.center,prominence:0,breaths:0,thick:0,harsh:0,active:dry.active,dynamic:dry.range},engine);
    v49.ring=0;
    const front=v60Design(vfDesign(dry,null,null,opts),dry,engine,v49);
    tr.voiceFit=vfSafeFit({v:1,...opts,eq:[0,0,0,0],center:dry.center,seconds:dry.active,front,v49});
    tr.autoTone=v60Tone(tr.autoTone,engine);
  }catch{ /* Unusable audio must never block committing the dry take. */ }
}
function v60LearnMove(t,delta,label){
  if(!vfIsTake(t)||!state.tracks.includes(t)||state.fxBypass||t.fxBypass)return;
  const p=v60Current();
  if(!p?.learn||!p.enabled||!v60ForTrack(t)||!Object.values(delta).some(v=>Number.isFinite(v)&&Math.abs(v)>.1))return;
  try{
    v60Edit(p.id,label,x=>{
      for(const [key] of V60_PREFS){
        const d=delta[key];
        if(Number.isFinite(d)&&Math.abs(d)>.1)x.prefs[key]=Math.round(clamp(x.prefs[key]+clamp(d*.24,-9,9),-100,100));
      }
      x.changes=Math.min(9999,x.changes+1);
    });
  }catch(err){toast(err.message)}
}
function v60LearnRack(s){
  const before=s?.learnStart,after=s?.track?.rack;
  if(!before||!after||before.name!==after.name||before.devices.length!==after.devices.length)return;
  const delta={warm:0,bright:0,space:0,steady:0};
  for(let i=0;i<before.devices.length;i++){
    const a=before.devices[i],b=after.devices[i];if(a.id!==b.id||a.type!==b.type)return;
    if(!a.enabled||!b.enabled)continue;
    const diff=k=>b.params[k]-a.params[k];
    if(a.type==='eq'){
      delta.warm+=diff('low')*10;delta.bright+=diff('high')*10;
      if(a.params.freq===b.params.freq)delta[a.params.freq<520?'warm':'bright']+=diff('mid')*6;
    }else if(['reverb','delay'].includes(a.type))delta.space+=diff('mix')*1.7;
    else if(a.type==='compressor')delta.steady+=diff('ratio')*8-diff('threshold')*2;
  }
  v60LearnMove(s.track,delta,'工作台手动调整');
}
