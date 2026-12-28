// Dynamic vocal processing is opt-in. Projects retain bounded control values,
// never the microphone identifier, an analysis trace or an acoustic profile.
const V49_CONTROLS=[
  ['eq','动态均衡','只在低中频堆积或咬字偏硬时收一点。',62],
  ['ring','共振抑制','追踪最突出的窄带峰，平稳时放开。',55],
  ['breath','呼吸控制','降低持续的弱气流，保留短促辅音。',48],
  ['ride','自动推子','慢速拉近远近句，停顿处不提底噪。',56],
  ['comp','两级压缩','先收短峰，再轻压持续强音。',52],
  ['mask','频谱避让','只在声部重叠时收窄伴奏的对应频段。',80]
];
const V49_PREFS=[['warm','厚度'],['bright','清晰度'],['steady','稳定感'],['space','空间感']];
function vocal49Safe(x){
  if(x?.v!==1||!Number.isFinite(x.hz)||!V49_CONTROLS.every(([k])=>Number.isFinite(x[k])))return null;
  const a={v:1,hz:vfNum(x.hz,315,5000,1250)};
  for(const [k] of V49_CONTROLS)a[k]=vfRound(clamp(x[k],0,100));
  return a;
}
function vocal49Active(f,k){
  const test=x=>x?.on&&x.amount&&x.v49&&(k?x.v49[k]:true);
  return !!(f?.on&&(test(f)||f.ranges?.some(r=>test(r.fit))));
}
function vocal49Front(initial,dry,profile,recipe){
  const f={...initial};
  // Let the dedicated stages take over some of the preset compression.
  f.ratio*=1-.38*recipe.comp/100;f.threshold*=1-.24*recipe.comp/100;
  if(profile){
    const a=profile.data,p=profile.prefs;
    const trust=clamp(Math.min(a.active,dry.active)/3,.2,1);
    const drift=k=>clamp((a[k]-dry[k])*.09*trust,-.65,.65);
    f.body+=drift('low')+1.5*p.warm/100;
    f.box+=drift('box')*.6-.34*p.bright/100;
    f.focus+=drift('presence')+1.25*p.bright/100;
    f.air+=drift('air')*.55+1.06*p.bright/100;
    f.ratio+=clamp((dry.range-a.range)*.028,-.3,.3)+.47*p.steady/100;
    f.threshold-=p.steady*.016;f.space+=p.space*.02;f.echo+=p.space*.012;f.width+=p.space*.07;
  }
  return vfSafeFront(f);
}
const vocal49Cache=new WeakMap();
function vocal49Envelope(buf){
  let e=vocal49Cache.get(buf);if(e)return e;
  const sr=buf.sampleRate,step=.04,hop=Math.max(1,Math.round(sr*step)),n=Math.ceil(buf.length/hop);
  const series=()=>new Float32Array(n),p=series(),peak=series(),noise=series(),band=[series(),series(),series()];
  e={step:hop/sr,duration:buf.duration,rings:new Map()};
  for(const k of ['mud','edge','air','breath','ride','fast','slow','db'])e[k]=series();
  // Four complementary low-pass differences estimate band activity in both
  // channels without cancellation. No extra AudioBuffer per analysis band.
  const [a,b,c,d]=[145,595,1550,4820].map(hz=>1-Math.exp(-2*Math.PI*hz/sr));
  const channels=Math.min(2,buf.numberOfChannels);
  for(let ch=0;ch<channels;ch++){
    const wave=buf.getChannelData(ch);
    let lo=0,box=0,mid=0,high=0,prev=0;
    for(let i=0;i<n;i++){
      let total=0,low=0,bright=0,air=0,mx=0,zc=0;
      const from=i*hop,to=Math.min(wave.length,from+hop),len=Math.max(1,to-from)*channels;
      for(let j=from;j<to;j++){
        const x=wave[j];
        lo+=a*(x-lo);box+=b*(x-box);mid+=c*(x-mid);high+=d*(x-high);
        total+=x*x;low+=(box-lo)**2;bright+=(high-mid)**2;air+=(x-high)**2;
        if((x>0)!==(prev>0))zc++;prev=x;mx=Math.max(mx,Math.abs(x));
      }
      p[i]+=total/len;peak[i]=Math.max(peak[i],mx);noise[i]+=zc/len;
      band[0][i]+=low/len;band[1][i]+=bright/len;band[2][i]+=air/len;
    }
  }
  const sorted=p.slice().sort(),floor=Math.max(2.5e-7,vfPercentile(sorted,.97)*.003,vfPercentile(sorted,.999)*.0005);
  const active=[],voiced=[],candidates=series();
  for(let i=0;i<n;i++){
    e.db[i]=vfDb(p[i]);if(p[i]>floor){active.push(e.db[i]);voiced.push(i)}
  }
  active.sort((a,b)=>a-b);
  const target=vfPercentile(active,.58),strong=vfPercentile(active,.8),med=band.map(v=>vfQuantile(voiced.map(i=>vfDb(v[i]/p[i])),.55));
  const mix=(x,y,k)=>x+(y-x)*k;
  let rider=0,fast=0,slow=0;
  for(let i=0;i<n;i++){
    const db=e.db[i],open=clamp((db-vfDb(floor)+5)/10,0,1);
    const level=clamp((db-target+27)/15,0,1),rel=k=>vfDb(band[k][i]/Math.max(p[i],1e-12));
    const lo=rel(0),mid=rel(1),hi=rel(2);
    e.mud[i]=open*clamp((lo-Math.min(-9,med[0]+1.6))/6,0,1);
    e.edge[i]=open*clamp((mid-Math.min(-10,med[1]+2.2))/7,0,1);
    e.air[i]=open*clamp((hi-Math.min(-13,med[2]+2))/7,0,1);
    for(let k=0;k<3;k++){
      const x=level*clamp((rel(k)+[23,26,31][k])/16,0,1);
      const key='mask'+k,arr=e[key]||(e[key]=series());
      arr[i]=i?mix(arr[i-1],x,x>arr[i-1]?.69:.39):x;
    }
    // Require sustained noisy, weak, high-frequency energy. Short consonants
    // and isolated transients never trigger the breath control.
    candidates[i]=clamp((noise[i]*sr-3200)/4800,0,1)*clamp((hi+14)/8,0,1)*
      clamp((target-db-4)/8,0,1)*clamp((db+69)/9,0,1)*clamp((db-target+36)/10,0,1);
    const goal=clamp((target-db)*.55,-3.5,3)*open;
    rider=mix(rider,goal,goal<rider?.21:.108);
    fast=Math.max(fast*.55,clamp((vfDb(peak[i]**2)-strong-4.8)*.68,0,4.8));
    slow=mix(slow,clamp((db-target-1.4)*.46,0,3.3),db>target?.37:.138);
    e.ride[i]=rider*open;e.fast[i]=fast;e.slow[i]=slow;
  }
  for(let i=0;i<n;i++){
    const sustained=Math.min(candidates[i],Math.max(
      Math.min(candidates[i-2]||0,candidates[i-1]||0),Math.min(candidates[i-1]||0,candidates[i+1]||0),
      Math.min(candidates[i+1]||0,candidates[i+2]||0)));
    e.breath[i]=sustained;
  }
  e.target=target;vocal49Cache.set(buf,e);return e;
}
function vocal49Ring(buf,hz){
  const env=vocal49Envelope(buf);
  if(env.rings.has(hz))return env.rings.get(hz);
  const n=env.db.length,sr=buf.sampleRate,hop=Math.round(env.step*sr),energy=new Float32Array(n);
  const w=2*Math.PI*Math.min(hz,sr*.45)/sr,a=Math.sin(w)/8.4,b=a/(1+a),c=2*Math.cos(w)/(1+a),d=(1-a)/(1+a);
  const channels=Math.min(2,buf.numberOfChannels);
  for(let ch=0;ch<channels;ch++){
    const x=buf.getChannelData(ch);let y1=0,y2=0;
    for(let i=0;i<n;i++){
      const from=i*hop,to=Math.min(from+hop,x.length);let power=0;
      for(let j=from;j<to;j++){
        const y=b*(x[j]-(j>1?x[j-2]:0))+c*y1-d*y2;
        y2=y1;y1=y;power+=y*y;
      }
      energy[i]+=power/Math.max(1,(to-from)*channels);
    }
  }
  let last=0;
  for(let i=0;i<n;i++){
    const x=clamp((vfDb(energy[i])-env.db[i]+12)/9,0,1)*clamp((env.db[i]-env.target+26)/13,0,1);
    energy[i]=last=last+(x-last)*(x>last?.72:.31);
  }
  const ring={step:env.step,duration:env.duration,ring:energy};
  if(env.rings.size>=8)env.rings.delete(env.rings.keys().next().value);
  env.rings.set(hz,ring);return ring;
}
function vocal49Bed(t){return {env:vocal49Envelope(arrangedBuffer(t)),offset:t.offset||0}}
function vocal49Overlap(voice,vt,bed,bt,i){
  const key='mask'+i;
  return Math.sqrt(Math.max(0,vfAt(voice,key,vt)*vfAt(bed,key,bt)));
}
function vocal49Input(ctx,src,t,fit,local,when,rate,seconds,songStart){
  if(!vocal49Active(fit))return src;
  const raw=arrangedBuffer(t),env=vocal49Envelope(raw),rings=new Map();
  let node=src;
  const automate=(param,k,fn,idle)=>vfCurve(param,when,seconds,x=>{
    const f=vfAtTime(fit,songStart+x*rate),v=f.v49;
    if(!v||!f.on||!f.amount||!v[k])return idle;
    return fn(local+x*rate,f.amount*v[k]/10000,v);
  });
  if(vocal49Active(fit,'eq')){
    for(const [hz,q,k,db] of [[325,1.1,'mud',3.4],[2980,1.35,'edge',2.4],[7080,1.6,'air',1.65]]){
      node=vfBand(ctx,node,'peaking',hz,q,0);
      automate(node.gain,'eq',(x,s)=>-db*s*vfAt(env,k,x),0);
    }
  }
  if(vocal49Active(fit,'ring')){
    node=vfBand(ctx,node,'peaking',1250,4.2,0);
    automate(node.frequency,'ring',(_,s,v)=>Math.min(ctx.sampleRate*.45,v.hz),1250);
    automate(node.gain,'ring',(x,s,v)=>{
      if(!rings.has(v.hz))rings.set(v.hz,vocal49Ring(raw,v.hz));
      return -4.8*s*vfAt(rings.get(v.hz),'ring',x);
    },0);
  }
  const stage=(k,db)=>{
    if(!vocal49Active(fit,k))return;
    const g=ctx.createGain();node.connect(g);node=g;
    automate(node.gain,k,(x,s)=>vfAmp(s*db(x)),1);
  };
  stage('breath',x=>-7*vfAt(env,'breath',x));
  stage('ride',x=>vfLevelWeight(t)*vfAt(env,'ride',x));
  stage('comp',x=>-vfAt(env,'fast',x));
  stage('comp',x=>-vfAt(env,'slow',x));
  // The rack and pitch/section schedulers read buffer duration from the input.
  if(node!==src)node.buffer=src.buffer;
  return node;
}

// This store is intentionally separate from project snapshots, MCP responses
// and the imported reference voices. It never writes during analysis or load.
const V49_STORE='vocal49.devices.v1';
function vocal49Mic(){
  const list=(room.audioDevices||[]).filter(d=>d.kind==='audioinput');
  const selected=$('micDevice')?.value||'default';
  let d=list.find(d=>d.deviceId===selected);
  if(selected==='default'&&d?.groupId)d=list.find(x=>x.groupId===d.groupId&&!['communications','default',''].includes(x.deviceId))||d;
  const label=(d?.label||$('micDevice')?.selectedOptions?.[0]?.textContent||'系统默认输入').slice(0,120);
  const key=d?.deviceId&&d.deviceId!=='default'?d.deviceId:selected!=='default'?selected:'default/'+label;
  return {key:key.slice(0,240),label};
}
function vocal49Prefs(raw){
  return Object.fromEntries(V49_PREFS.map(([k])=>[k,Math.round(vfNum(raw?.[k],-100,100))]));
}
function vocal49Profiles(){
  const items=studioPreference(V49_STORE,[]);
  if(!Array.isArray(items))return [];
  return items.slice(0,40).flatMap(x=>{
    const data=vfReadProfile(x?.data);
    if(!data||typeof x.key!=='string'||!x.key||typeof x.label!=='string'||typeof x.id!=='string'||!/^\d{1,18}$/.test(x.id))return [];
    return [{id:x.id,key:x.key.slice(0,240),label:x.label.slice(0,120),enabled:x.enabled===true,
      samples:Math.floor(vfNum(x.samples,1,999,1)),prefs:vocal49Prefs(x.prefs),data}];
  });
}
function vocal49Profile(id,device=vocal49Mic()){
  if(id==='off')return null;
  return vocal49Profiles().find(p=>p.key===device.key&&p.enabled&&(!id||id===p.id))||null;
}
function vocal49Write(profiles){
  if(profiles.length>40)throw Error('已保存 40 个输入设备，请先删除一个旧档案。');
  if(!storeStudioPreference(V49_STORE,profiles))throw Error('本机存储不可写，未修改档案。');
}
function vocal49Manage(id,action){
  const items=vocal49Profiles(),p=items.find(x=>x.id===id);
  if(!p)throw Error('找不到这个声音档案，请重新打开。');
  if(action==='delete')vocal49Write(items.filter(x=>x!==p));
  else if(action==='enable'||action==='disable'){p.enabled=action==='enable';vocal49Write(items)}
  else throw Error('未知档案操作。');
}
function vocal49Learn(mic,dry,prefs,confirmed,preferenceOnly=false){
  if(confirmed!==true)throw Error('需要先确认保存本机分析结果和偏好。');
  if(mic.key!==vocal49Mic().key)throw Error('输入设备已变化，请重新打开声音档案。');
  const items=vocal49Profiles(),prev=items.find(x=>x.key===mic.key);
  if(preferenceOnly&&!prev)throw Error('请先用干声建立档案。');
  if(!preferenceOnly&&(!dry||dry.active<1||dry.steady||dry.clipRatio>.01))throw Error('请选一段至少 1 秒、动态清晰且没有明显削波的人声。');
  const data=preferenceOnly?prev.data:vfReadProfile(vfProfileData(dry));
  if(!data)throw Error('录音特征无效，请换一条人声。');
  if(prev&&!preferenceOnly){
    const persisting=Math.min(.78,prev.samples/(prev.samples+1));
    const mix=(a,b)=>vfRound(a*persisting+b*(1-persisting));
    for(const k of ['low','box','presence','air','ess','range','active','center'])data[k]=mix(prev.data[k],data[k]);
    data.curve=data.curve.map((v,i)=>mix(prev.data.curve[i],v));
  }
  const profile={id:prev?.id||String(Date.now()),key:mic.key,label:mic.label,data,prefs:vocal49Prefs(prefs),
    enabled:prev?.enabled??true,samples:Math.min(999,(prev?.samples||0)+(preferenceOnly?0:1))};
  vocal49Write([profile,...items.filter(p=>p!==prev)]);return profile;
}
function vocal49Diagnose(raw,dry,w,offset){
  const e=vocal49Envelope(raw),a=Math.max(0,Math.floor((w.start-offset)/e.step)),b=Math.min(e.db.length,Math.ceil((w.end-offset)/e.step));
  let hz=1250,prominence=0;
  for(let i=6;i<=18;i++){
    const bin=dry.curve[i],diff=bin-(dry.curve[i-1]+dry.curve[i+1])*.5;
    if(bin>-25&&diff>prominence){prominence=diff;hz=VF_CENTERS[i]}
  }
  const count=k=>{let n=0;const series=e[k];for(let i=a;i<b;i++)if(series[i]>.32)n++;return n*e.step};
  return {hz,prominence:vfRound(prominence),breaths:vfRound(count('breath')),harsh:vfRound(count('edge')),
    thick:vfRound(count('mud')),dynamic:vfRound(dry.range),active:vfRound(dry.active),peak:vfRound(vfDb(dry.peak**2)),
    clipped:vfRound(dry.clipRatio*100),crest:vfRound(vfDb(dry.peak**2)-dry.loud),steady:dry.steady};
}
function vocal49Summary(d){
  const flags=[];
  if(d.clipped>0)flags.push('疑似削波 '+d.clipped+'%');
  if(d.steady)flags.push('变化过少，建议换一段');
  if(d.thick>d.active*.24)flags.push('低中频偏厚');
  if(d.harsh>d.active*.2)flags.push('咬字偏硬');
  if(d.prominence>4.5)flags.push(d.hz+' Hz 附近可能共振');
  if(d.breaths>.1)flags.push('疑似换气 '+d.breaths.toFixed(1)+' 秒');
  return '有效人声 '+d.active.toFixed(1)+' 秒，动态 '+d.dynamic.toFixed(1)+' dB，峰值 '+d.peak.toFixed(1)+' dBFS。'+
    (flags.length?flags.slice(0,3).join('，')+'。':'未见明显异常。');
}
function vocal49Recipe(d,prefs,controls){
  const v={v:1,hz:d.hz};
  for(const [k,,,initial] of V49_CONTROLS){
    let value=initial;
    if(k==='eq')value+=clamp((d.thick+d.harsh)/d.active*25-9,-14,16);
    if(k==='ring')value+=clamp((d.prominence-6)*3,-40,22);
    if(k==='breath')value+=d.breaths>.1?6:-21;
    if(k==='comp'||k==='ride')value+=clamp((d.dynamic-10)*2.1,-22,21)+(prefs?.steady||0)*.17;
    v[k]=Math.round(vfNum(controls?.[k],0,100,clamp(value,0,100)));
  }
  return vocal49Safe(v);
}
function vocal49Join(voice,bed){
  if(!bed)return voice;
  const out=ac.createBuffer(2,voice.length,voice.sampleRate);
  for(let c=0;c<2;c++){
    const x=voice.getChannelData(c),y=bed.getChannelData(c),z=out.getChannelData(c);
    for(let i=0;i<z.length;i++)z[i]=x[i]+y[i];
  }
  return out;
}
async function vocal49Match(a,b){
  const [ma,mb]=await Promise.all([listeningMeter.inspect(a),listeningMeter.inspect(b)]);
  const target=Math.min(ma.loudness,mb.loudness);
  if(!Number.isFinite(target)||target< -68)throw Error('试听片段过轻，请检查轨道音量和自动化。');
  const da=target-ma.loudness,db=target-mb.loudness;
  const safe=Math.min(0,-1-Math.max(ma.peakDb+da,mb.peakDb+db));
  return {a,b,ma,mb,ga:vfAmp(da+safe),gb:vfAmp(db+safe),target:target+safe};
}

function vocal49Window(t,bounds){
  if(bounds||!t.voiceFit?.ranges?.length)return vfWindow(t,'auto',bounds?.start??state.time,bounds);
  // Keep hand-authored sections intact. Do not judge a new global recipe on
  // a section where an older local recipe will still have priority.
  let at=Math.max(0,t.offset||0);const end=Math.min(state.duration,t.offset+trackDuration(t)),gaps=[];
  for(const r of t.voiceFit.ranges){
    if(r.start>at)gaps.push({start:at,end:Math.min(end,r.start)});
    at=Math.max(at,r.end);if(at>=end)break;
  }
  if(at<end)gaps.push({start:at,end});
  const raw=arrangedBuffer(t);
  for(const gap of gaps.sort((a,b)=>(b.end-b.start)-(a.end-a.start))){
    if(gap.end-gap.start<.6)continue;
    const w=vfWindow(t,'auto',state.time,gap);
    if(vfMeter(raw,w.start-t.offset,w.duration).active>=.52)return w;
  }
  throw Error('现有分段已覆盖有效人声，请选择一个分段单独调整。');
}
async function vocal49Analyze(t,opts={}){
  if(!vfIsTake(t))throw Error('请选择有录音的人声轨。');
  const original=t.buffer,arrangement=t.regions,old=t.voiceFit;
  const valid=()=>t.buffer===original&&t.regions===arrangement&&t.voiceFit===old&&(!opts.validate||opts.validate()!==false);
  const verify=()=>{if(!valid())throw Error('分析已取消，轨道或项目可能发生变化。')};
  const progress=msg=>{verify();opts.progress?.(msg)};
  verify();
  const bounds=opts.bounds?{start:opts.bounds.start,end:opts.bounds.end}:null;
  if(bounds&&(!Number.isFinite(bounds.start)||!Number.isFinite(bounds.end)||bounds.start<0||bounds.end>3600||bounds.end-bounds.start<.6))
    throw Error('分段至少需要 0.6 秒。');
  const w=opts.diagnoseOnly?vfWindow(t,'auto',bounds?.start??state.time,bounds):(opts.window60||vocal49Window(t,bounds));
  const raw=arrangedBuffer(t),dry=vfDryTraits(raw,Math.max(0,w.start-t.offset),w.duration);
  const diagnosis=vocal49Diagnose(raw,dry,w,t.offset),summary=vocal49Summary(diagnosis);
  const output={fit:null,diagnosis,summary,profileUsed:false,window:w,dry};
  if(opts.diagnoseOnly){verify();return output}
  if(dry.steady)throw Error('声音变化太少，请换一段有明显起伏的人声。');
  if(state.fxBypass||t.fxBypass||t.profile==='dry')throw Error('当前效果已旁通，请开启人声效果后再生成方案。');
  const previous=bounds?vfAtTime(old,bounds.start):old;
  const personal=opts.engine?null:vocal49Profile(opts.profileId);
  const v49=opts.engine?v60Recipe(diagnosis,opts.engine,opts.controls):vocal49Recipe(diagnosis,personal?.prefs,opts.controls);
  const style=VF_STYLES.includes(opts.style)?opts.style:previous?.mode;
  let ref=null;
  if(style==='match'||!style){
    const saved=previous?.reference?previous:null;
    ref=vfUpgradeReference(t,saved,w);
    if(!ref&&style==='match')throw Error('缺少独立参考人声。请先在智能混音里指定参考，或改用自然模式。');
  }
  const beds=vfBedTracks().filter(x=>trackIntersects(x,w.start,w.end));
  const amount=vfNum(opts.amount,0,125,previous?.amount||85);
  if(!amount){verify();return {...output,fit:old?vfSafeFit(old):null}}
  const settings={mode:style||(ref?'match':'natural'),amount,mud:true,v49,personal,engine:opts.engine,keepRanges:!!(!bounds&&old?.ranges?.length),
    duck:beds.length&&v49.mask?2.25:0,reference:ref?.name||''};
  progress('准备人声效果与同段伴奏…');
  // Cache A and the unprocessed bed only within this panel. PCM identity
  // and the complete strip settings must still match after any edit.
  let tuned=t;
  const memo=opts.memo;
  if(opts.tone){
    const next={...t,autoTone:opts.tone},sig=autoToneSignature(next);
    if(memo?.source===t&&memo.raw===raw&&memo.sig===sig&&memo.color===t.voiceColor)tuned=memo.tuned;
    else{
      tuned=next;
      if(memo)Object.assign(memo,{source:t,raw,sig,tuned,color:t.voiceColor});
    }
  }
  for(const x of new Set([t,tuned,...beds])){await prepareTrackAudio(x);verify()}
  const group=[t,tuned,...beds],buffers=group.map(x=>bufferForTrack(x));
  const key=memo&&JSON.stringify([w.start,w.end,state.fx,state.fxBypass,state.mixProfile,state.vocalPlan,state.bpm,state.beatOffset,
    group.map(x=>[x.id,x.role,x.singer,x.offset,x.volume,x.pan,x.rack,x.profile,x.pluginChain,x.macro,x.fxBypass,x.automation,x.polish,x.voiceFit])]);
  let base=memo?.base;
  if(!base||base.key!==key||base.buffers.length!==buffers.length||!buffers.every((b,i)=>b===base.buffers[i])){
    const [audio,bedA]=await Promise.all([vfRenderSection([{...tuned,voiceFit:null}],w),beds.length?vfRenderSection(beds,w,[],true):null]);
    verify();
    base={key,buffers,audio,bedA,base:vfTraits(audio),bedTraits:vfBedTraits(bedA)};
    if(memo)memo.base=base;
  }
  const context={...base,t:tuned,window:w,dry,ref,beds};
  const result=await vfRenderDesign(context,settings,bounds,valid,progress);verify();
  if(!result?.fit?.v49||!Number.isFinite(result.check?.final))throw Error('复检没有完成，原混音已保留。');
  const fit=bounds?vfInsertRange(old,result.fit,bounds):vfSafeFit({...result.fit,ranges:old?.ranges});
  base.frontCache=context.frontCache;base.duckCache=context.duckCache;
  output.fit=fit;output.profileUsed=!!personal||!!opts.engine;
  Object.assign(diagnosis,{afterDynamic:vfRound(result.traits.range),blendPeak:vfRound(vfDb(result.check.final**2)),
    withBed:!!context.bedTraits,mask:v49.mask});
  if(opts.preview){
    if(!t.volume)throw Error('本轨音量为零，调高后再试听。');
    progress('正在测量 A / B 响度和真峰值…');
    const next={...tuned,voiceFit:fit};
    const [a,b,aBed]=await Promise.all([base.a||vfRenderSection([t],w,[],true),vfRenderSection([next],w,[],true),
      base.aBed||(beds.length&&vfEnabled(t)&&vfHasDuck(old)?vfRenderSection(beds,w,[t],true):base.bedA)]);
    verify();base.a=a;base.aBed=aBed;
    const mix=!!(opts.withBed!==false&&beds.length);
    output.preview=await vocal49Match(mix?vocal49Join(a,aBed):a,mix?vocal49Join(b,result.bedB):b);
    output.preview.withBed=mix;verify();
  }
  return output;
}

let vocal49Session=null;
function vocal49Valid(s,n=s.ticket){
  return vocal49Session===s&&n===s.ticket&&$('panel').open&&!!$('vocal49Studio')&&(!s.t||state.tracks.includes(s.t));
}
function vocal49Stop(s){
  if(!s)return;
  s.playTicket++;vfReleaseNodes(s.nodes,ac.currentTime);s.nodes=null;
  if(vocal49Valid(s)&&$('v49Play')){$('v49Play').textContent='循环试听';$('v49Play').setAttribute('aria-pressed','false')}
}
function vocal49Detach(){
  const s=vocal49Session;if(!s)return;
  clearTimeout(s.timer);s.ticket++;vocal49Stop(s);s.memo=null;s.preview=null;s.result=null;vocal49Session=null;
}
function vocal49Message(text,err=false){
  const el=$('v49Message');if(!el)return;
  el.textContent=text;el.classList.toggle('warn',err);
}
function vocal49Switch(s,key){
  s.key=key;
  for(const k of ['a','b'])$('v49'+k).setAttribute('aria-pressed',String(k===key));
  if(!s.nodes)return;
  const now=ac.currentTime;
  for(const {gain,side,level} of s.nodes){
    const p=gain.gain;
    if(p.cancelAndHoldAtTime)p.cancelAndHoldAtTime(now);
    else{p.cancelScheduledValues(now);p.setValueAtTime(p.value,now)}
    p.linearRampToValueAtTime(side===key?level:0,now+.022);
  }
}
async function vocal49Play(s){
  if(s.nodes||s.starting){s.starting=false;vocal49Stop(s);return}
  if(!s.result?.preview)return;
  const n=++s.playTicket;s.starting=true;
  try{
    await ensureMonitorOutput();
    if(!vocal49Valid(s)||n!==s.playTicket)return;
    const preview=s.result.preview,at=ac.currentTime+.035;s.nodes=[];
    for(const side of ['a','b']){
      const src=ac.createBufferSource(),gain=ac.createGain(),level=preview['g'+side];
      src.buffer=preview[side];src.loop=true;src.connect(gain);gain.connect(bus);
      gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(side===s.key?level:0,at+.015);
      src.onended=()=>{src.disconnect();gain.disconnect()};
      s.nodes.push({src,gain,side,level});src.start(at);
    }
    $('v49Play').textContent='停止试听';$('v49Play').setAttribute('aria-pressed','true');
    if(state.muted||!state.level)vocal49Message('总监听已静音，请恢复监听音量。',true);
  }catch(err){if(vocal49Valid(s)&&n===s.playTicket){vocal49Stop(s);vocal49Message(err.message,true)}}
  finally{if(n===s.playTicket)s.starting=false}
}
function vocal49Sliders(items,values,isPrefs=false){
  return items.map(([k,label,help,initial])=>{
    const val=values?.[k]??initial??0;
    return '<label class="v49Slider"><span>'+label+'<output id="v49out'+k+'">'+val+(isPrefs?'':'%')+
      '</output></span><input type="range" id="v49'+k+'" aria-label="'+label+'" min="'+(isPrefs?-100:0)+'" max="100" step="1" value="'+val+'">'+
      (help?'<small>'+help+'</small>':'<small>减少<span class="v49more">增加</span></small>')+'</label>';
  }).join('');
}
function vocal49Read(items){return Object.fromEntries(items.map(([k])=>[k,+$('v49'+k).value]))}
function vocal49Bind(items,callback,isPrefs=false){
  for(const [k] of items)rangeFill($('v49'+k));
  for(const [k] of items)$('v49'+k).oninput=()=>{
    rangeFill($('v49'+k));
    $('v49out'+k).textContent=$('v49'+k).value+(isPrefs?'':'%');callback?.();
  };
}
function vocal49Plot(traits){
  if(!traits)return '';
  return '<div class="v49Plot" role="img" aria-label="干声频带能量，从 80 赫兹到 16 千赫兹">'+
    traits.curve.map((v,i)=>'<i title="'+VF_CENTERS[i]+' Hz · '+v.toFixed(1)+' dB" style="height:'+clamp(100+v*1.8,3,100)+'%"></i>').join('')+
    '</div><div class="v49Scale"><span>80 Hz</span><span>315</span><span>1.25 k</span><span>5 k</span><span>16 k</span></div>';
}
function vocal49ProfileUI(s){
  const mic=s.mic,profiles=vocal49Profiles(),p=profiles.find(x=>x.key===mic.key);
  const html='<div class="v49ProfileTop"><section class="v49Card"><div class="v49Row"><strong>'+esc(mic.label)+
    '</strong><span class="v49Badge">'+(p?(p.enabled?'已启用':'已暂停')+' · '+p.samples+' 次学习':'尚未建立')+'</span></div>'+
    (p?vocal49Plot(p.data):'<p>选择这支麦克风录制的人声。建议独唱，留出换气和不同强弱的句子。</p>')+
    '<small>这是录音台当前输入。导入的录音无法自动判断原麦克风，请先核对设备。</small></section>'+
    '<section class="v49Card"><strong>保存范围</strong><p>保存频带能量、动态范围、设备标识和下方偏好。只在这台电脑使用，不保存音频，不随工程导出。</p>'+
    '<small>后续生成新方案时才使用。停用或删除档案不会改变已应用的工程。</small></section></div>'+
    '<div class="v49Row v49Heading"><strong>我的听感偏好</strong><small>中间为中性，左右调整偏好方向</small></div>'+
    '<div class="v49Sliders v49Pref">'+vocal49Sliders(V49_PREFS,p?.prefs,true)+'</div>'+
    '<div class="v49Row v49Consent"><label><input type="checkbox" id="v49Confirm"> 我确认设备与录音相符，同意在本机保存分析特征和偏好</label>'+
    (p?'<button class="chip" id="v49Prefs" disabled>只更新偏好</button>':'')+
    '<button class="primary" id="v49Learn" disabled>'+(p?'从本轨继续学习':'从本轨建立档案')+'</button></div>'+
    '<p id="v49Message" role="status"></p><div class="v49Row v49Heading"><strong>本机档案</strong><small>'+profiles.length+' / 40 支麦克风</small></div>'+
    '<div class="v49List">'+(profiles.length?profiles.map(x=>'<div class="v49Row"><div><b>'+esc(x.label)+(x===p?' · 当前':'')+'</b>'+
      '<small>'+x.samples+' 次学习 · '+(x.enabled?'已启用':'已暂停')+'</small></div>'+
      '<button class="chip" data-v49-id="'+x.id+'" data-mode="'+(x.enabled?'disable':'enable')+'">'+(x.enabled?'暂停':'启用')+'</button>'+
      '<button class="chip" data-v49-id="'+x.id+'" data-mode="delete">删除</button></div>').join(''):'<p>还没有保存过声音档案。</p>')+'</div>';
  $('v49Content').innerHTML=html;
  vocal49Bind(V49_PREFS,null,true);
  $('v49Confirm').onchange=()=>{
    $('v49Learn').disabled=!s.t||!$('v49Confirm').checked;
    if($('v49Prefs'))$('v49Prefs').disabled=!$('v49Confirm').checked;
  };
  if(!s.t)vocal49Message('请先录制或导入独立人声。已有档案仍可管理。');
  const save=only=>{
    try{
      let dry=null;
      if(!only){
        const w=vfWindow(s.t),raw=arrangedBuffer(s.t);
        dry=vfDryTraits(raw,w.start-s.t.offset,w.duration);
      }
      vocal49Learn(mic,dry,vocal49Read(V49_PREFS),$('v49Confirm').checked,only);
      vocal49ProfileUI(s);vocal49Message(only?'已更新偏好。':'已保存本机声音档案，项目中的录音和混音保持原样。');
    }catch(err){vocal49Message(err.message,true)}
  };
  $('v49Learn').onclick=()=>save(false);
  if($('v49Prefs'))$('v49Prefs').onclick=()=>save(true);
  for(const el of $('v49Content').querySelectorAll('[data-v49-id]'))el.onclick=()=>{
    const mode=el.dataset.mode;
    if(mode==='delete'&&el.dataset.confirm!=='yes'){el.dataset.confirm='yes';el.textContent='确认删除';return}
    try{vocal49Manage(el.dataset.v49Id,mode);vocal49ProfileUI(s);vocal49Message(mode==='delete'?'档案已删除。':'已更新档案使用状态。')}
    catch(err){vocal49Message(err.message,true)}
  };
}

function vocal49Info(s,d,w){
  const metric=(name,value,caption)=>'<div><small>'+name+'</small><strong>'+value+'</strong><small>'+caption+'</small></div>';
  $('v49Stats').innerHTML=metric('干声动态',d.dynamic.toFixed(1)+' dB','强弱句差距')+
    metric('峰值',d.peak.toFixed(1)+' dBFS',d.clipped?'疑似削波 '+d.clipped+'%':'干声采样峰值')+
    metric('共振候选',d.prominence>2?d.hz+' Hz':'不明显','相邻频带差 '+d.prominence.toFixed(1)+' dB')+
    metric('疑似换气',d.breaths.toFixed(1)+' 秒','连续的弱气流');
  $('v49Summary').textContent=mmss(w.start)+' – '+mmss(w.end)+'  ·  '+vocal49Summary(d);
  $('v49Spectrum').innerHTML=vocal49Plot(vfDryTraits(arrangedBuffer(s.t),w.start-s.t.offset,w.duration));
}
function vocal49Lock(s){
  vocal49Stop(s);s.starting=false;s.result=null;
  for(const id of ['v49Play','v49Apply','v49a','v49b'])$(id).disabled=true;
  $('v49Review').textContent='';$('v49Match').textContent='';
}
function vocal49Schedule(s,reset=false,delay=245){
  clearTimeout(s.timer);const n=++s.ticket;vocal49Lock(s);
  vocal49Message('正在分析当前人声…');
  const valid=()=>vocal49Valid(s,n);
  s.timer=setTimeout(async()=>{
    if(!valid())return;
    try{
      const scope=$('v49Scope').value;
      const bounds=scope==='selection'?vfSelection():scope==='track'?null:s.t.voiceFit?.ranges?.[+scope];
      if(scope!=='track'&&!bounds)throw Error('选区已变化，请重新打开诊断。');
      const previous=bounds?vfAtTime(s.t.voiceFit,bounds.start):s.t.voiceFit;
      const profileId=$('v49Use').checked?undefined:'off',personal=vocal49Profile(profileId);
      const w=vocal49Window(s.t,bounds),raw=arrangedBuffer(s.t),dry=vfDryTraits(raw,w.start-s.t.offset,w.duration);
      const d=vocal49Diagnose(raw,dry,w,s.t.offset);
      vocal49Info(s,d,w);
      if(reset){
        const recipe=reset==='initial'&&previous?.v49||vocal49Recipe(d,personal?.prefs);
        for(const [k] of V49_CONTROLS){
          $('v49'+k).value=recipe[k];rangeFill($('v49'+k));$('v49out'+k).textContent=recipe[k]+'%';
        }
        if(reset==='initial')$('v49Style').value=previous?.mode||'auto';
      }
      const controls=vocal49Read(V49_CONTROLS);
      const result=await vocal49Analyze(s.t,{validate:valid,style:$('v49Style').value,controls,bounds,profileId,preview:true,
        memo:s.memo??={},withBed:$('v49WithBed').checked,amount:+$('v49Amount').value,progress:text=>{if(valid())vocal49Message(text)}});
      if(!valid())return;
      s.result=result;s.previous=s.t.voiceFit;s.raw=arrangedBuffer(s.t);
      const p=result.preview;
      $('v49Match').textContent='等响 '+p.target.toFixed(1)+' LUFS · '+(p.withBed?'人声与伴奏':'独听人声');
      $('v49Review').textContent='处理后动态 '+result.diagnosis.afterDynamic.toFixed(1)+' dB  ·  '+(result.diagnosis.withBed?'叠加':'人声')+
        '峰值 '+result.diagnosis.blendPeak.toFixed(1)+' dBFS';
      vocal49Message((result.profileUsed?'已结合当前麦克风档案。':'使用本次干声。')+
        (result.diagnosis.blendPeak>-.1?'峰值接近或超过上限，建议先降低轨道电平。':bounds?'仅更新选中分段。':s.t.voiceFit?.ranges?.length?'已有分段保留。':'确认后应用到本轨。'),result.diagnosis.blendPeak>-.1);
      for(const id of ['v49Play','v49Apply','v49a','v49b'])$(id).disabled=false;
    }catch(err){if(valid())vocal49Message(err.message||'分析失败，请重试。',true)}
  },delay);
}
function vocal49Apply(s){
  if(!vocal49Valid(s)||!s.result?.fit)return;
  const t=s.t;
  if(s.previous!==t.voiceFit||s.raw!==arrangedBuffer(t)||s.mic.key!==vocal49Mic().key){
    vocal49Lock(s);vocal49Message('轨道或设备已经变化，请重新打开诊断。',true);return;
  }
  const fit=vfSafeFit(s.result.fit);
  if(!fit)return;
  vocal49Stop(s);
  historyAction('应用听感优化',()=>{
    t.voiceFit=fit;room.trackDirty=true;
    if(state.takes.some(k=>k.track===t))state.unsavedTakes=true;
  });
  refreshVoice();if(room.active)refreshRoom();
  closePanel();toast('已应用到 '+t.name+'，可以撤回。');
}
function vocal49MixUI(s){
  const t=s.t;
  if(!t){$('v49Content').innerHTML='<p class="v49Empty">需要一条独立人声。录制或导入后，在这里查看动态、共振和换气。</p>';return}
  const hasBed=vfBedTracks().length>0;
  const profile=vocal49Profile(),ranges=t.voiceFit?.ranges||[];
  const scope=ranges.map((r,i)=>'<option value="'+i+'">'+mmss(r.start)+' – '+mmss(r.end)+' · 分段 '+(i+1)+'</option>').join('');
  const amount=t.voiceFit?.amount||85;
  $('v49Content').innerHTML=
    '<div class="v49Options"><label>应用范围<select id="v49Scope"><option value="track">整轨 · 保留已有分段</option>'+scope+
    (vfSelection()?'<option value="selection">时间线选区</option>':'')+'</select></label>'+
    '<label>风格方向<select id="v49Style"><option value="auto">沿用当前方向</option><option value="natural">自然</option><option value="clear">清晰</option><option value="match">贴近参考</option></select></label>'+
    '<label class="v49Slider"><span>处理强度<output id="v49outAmount">'+amount+'%</output></span><input type="range" min="1" max="125" step="1" id="v49Amount" value="'+amount+'"></label></div>'+
    '<div class="v49Analysis"><div id="v49Spectrum" aria-label="干声频谱"></div><div id="v49Stats"></div></div>'+
    '<p id="v49Summary"></p><div class="v49Row v49Heading"><strong>动态处理</strong>'+
    '<label><input type="checkbox" id="v49Use" '+(profile?'checked':'disabled')+'> '+(profile?'使用当前麦克风档案':'当前未启用声音档案')+'</label>'+
    '<button class="chip" id="v49Reset">按干声推荐</button></div>'+
    '<div class="v49Sliders">'+vocal49Sliders(V49_CONTROLS)+'</div>'+
    '<div class="v49Row v49Result"><p id="v49Message" role="status"></p><small id="v49Review"></small></div>'+
    '<footer class="v49Row"><div class="v49Listen"><button class="chip" id="v49a" aria-pressed="false" disabled>A 原混音</button>'+
    '<button class="chip" id="v49b" aria-pressed="true" disabled>B 优化后</button></div>'+
    '<button class="chip" id="v49Play" aria-pressed="false" disabled>循环试听</button>'+
    '<label><input type="checkbox" id="v49WithBed" '+(hasBed?'checked':'disabled')+'> 伴奏</label><small id="v49Match"></small>'+
    '<button class="primary" id="v49Apply" disabled>应用到本轨</button></footer>';
  $('v49WithBed').onchange=$('v49Style').onchange=()=>vocal49Schedule(s,false,0);
  $('v49Use').onchange=()=>vocal49Schedule(s,true,0);
  $('v49Scope').onchange=()=>vocal49Schedule(s,'initial',0);
  $('v49Reset').onclick=()=>vocal49Schedule(s,true,0);
  rangeFill($('v49Amount'));
  $('v49Amount').oninput=()=>{rangeFill($('v49Amount'));$('v49outAmount').textContent=$('v49Amount').value+'%';vocal49Schedule(s)};
  vocal49Bind(V49_CONTROLS,()=>vocal49Schedule(s));
  $('v49Play').onclick=()=>vocal49Play(s);$('v49Apply').onclick=()=>vocal49Apply(s);
  for(const key of ['a','b'])$('v49'+key).onclick=()=>vocal49Switch(s,key);
  vocal49Schedule(s,'initial',0);
}
function openVocal49(t,page='mix'){
  if(state.recording||state.busy)return;
  pause();stopVoiceAudition();
  const takes=state.tracks.filter(vfIsTake);
  t=takes.includes(t)?t:takes.find(x=>x.id===room.selectedClip?.track)||room.last?.find(x=>takes.includes(x))||takes.find(x=>!x.mute)||takes[0]||null;
  const profile=page==='profile';
  const options=takes.map((x,i)=>'<option value="'+i+'" '+(x===t?'selected':'')+'>'+esc(x.name)+'</option>').join('');
  modal('人声工作台','<section id="vocal49Studio"><div class="v49Row v49Top"><div class="v49Listen">'+
    '<button class="chip" id="v49TabMix" aria-pressed="'+!profile+'">听感诊断</button><button class="chip" id="v49TabProfile" aria-pressed="'+profile+'">声音档案</button></div>'+
    '<select aria-label="人声轨" id="v49Track" '+(t?'':'disabled')+'>'+(options||'<option>暂无人声</option>')+'</select>'+
    '<button class="chip" id="v49Back">智能混音</button></div><div id="v49Content"></div></section>',true);
  const s=vocal49Session={t,page,mic:vocal49Mic(),ticket:0,playTicket:0,key:'b'};
  $('v49Track').onchange=()=>openVocal49(takes[+$('v49Track').value],page);
  $('v49TabMix').onclick=()=>openVocal49(t);$('v49TabProfile').onclick=()=>openVocal49(t,'profile');
  $('v49Back').onclick=()=>openVoiceFit(t);
  if(profile)vocal49ProfileUI(s);else vocal49MixUI(s);
}
