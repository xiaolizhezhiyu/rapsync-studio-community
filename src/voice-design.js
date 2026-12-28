// A recipe contains small, bounded offsets in engineering units. No audio,
// profile copies or Web Audio objects are kept in the project. Old fits have
// no front section and retain their original post-only processing.
const VF_FRONT_LIMITS={body:4,box:2.3,focus:3.6,air:2.8,hp:20,threshold:5,ratio:1.15,attack:8,release:35,
  ess:3.2,drive:2.5,space:3,echo:3,width:20};
function vfSafeFront(x){
  if(x?.v!==1||!Object.keys(VF_FRONT_LIMITS).every(k=>Number.isFinite(x[k])))return null;
  const f={v:1};
  for(const [k,b] of Object.entries(VF_FRONT_LIMITS))f[k]=vfRound(clamp(x[k],-b,b));
  if(Array.isArray(x.mask)&&x.mask.length===3&&x.mask.every(Number.isFinite))f.mask=x.mask.map(n=>vfRound(clamp(n,.15,1)));
  return f;
}
function vfHasFront(f){return !!(f?.on&&(f.front&&f.amount||f.ranges?.some(r=>r.fit?.on&&r.fit.front&&r.fit.amount)))}
function vfMidSide(buf){
  if(!buf||buf.numberOfChannels<2)return null;
  const l=buf.getChannelData(0),r=buf.getChannelData(1);let mid=0,side=0;
  for(let i=0;i<l.length;i+=4){mid+=(l[i]+r[i])**2;side+=(l[i]-r[i])**2}
  return mid+side>1e-8?Math.sqrt(side/(mid+side)):null;
}
function vfBedTraits(buffer){
  if(!buffer)return null;
  try{return {...vfTraits(buffer),width:vfMidSide(buffer)}}catch{return null}
}
// Compare band powers, not raw FFT magnitudes. A missing or silent reference
// cannot prescribe dynamics. The guide's stereo ratio is only a space cue.
function vfDesign(dry,ref,bed,opts,width=null){
  const estimate=vfRefineMatch(vfSuggest(dry,dry,ref,opts),dry,ref,dry);
  const trust=clamp(Math.min(dry.active,ref?.active??15)/4,.35,1);
  const follow=ref?(opts.mode==='match'?.85:opts.mode==='clear'?.45:.3):0;
  const [body,box,focus,air]=estimate.eq;
  const thick=clamp((dry.low+6.5)/4,-1,1),sibilance=clamp((dry.ess-(ref?clamp(ref.ess,-14,-7):-10))/7,-1,1);
  const range=clamp((dry.range-(ref?clamp(ref.range,6,16):11))/8,-1,1);
  const level=clamp((dry.loud+19)/12,-1,1);
  const crest=clamp((vfDb(dry.peak**2)-dry.loud-10)/9,-1,1);
  // Cap spectral weighting at the user's ducking depth. Relative energy in
  // the backing determines how much room each of the three bands needs.
  const overlap=(key,nominal)=>bed?clamp((bed[key]-nominal)*.055+(bed.loud-dry.loud)*.012+.5,0,1):0;
  const lows=overlap('low',-9),mid=overlap('presence',-13),top=overlap('air',-19);
  const busy=bed ? .55*mid+.3*lows+.15*top : 0;
  const space=width==null?0:clamp((width-.14)*6,-1,1)*follow;
  const f={v:1,
    body:body-.94*thick*trust-.32*lows,box:box-.28*lows,
    focus:focus+.68*mid,air:air-.42*Math.max(0,sibilance)*trust+.18*top,
    hp:(thick*11+5*lows)*trust,
    threshold:(2.9*level-2.3*range-.75*crest)*trust,ratio:(.78*range+.32*crest)*trust,
    attack:(-4.8*crest-1.8*mid)*trust,release:(-18*range-8*busy)*trust,
    ess:(2.65*sibilance+.24*Math.max(0,air))*trust,
    drive:(-.95*level-.78*thick-.38*sibilance+.25*range)*trust,
    space:(1.65*space-1.8*busy-.46*thick)*trust,echo:(1.1*space-1.65*busy-.5*range)*trust,
    width:((space*13)-(bed?.width??0)*8-3*busy)*trust};
  if(bed)f.mask=[.23+.46*lows,.67+.33*mid,.29+.43*top];
  return vfSafeFront(f);
}
// Compute an effective setting from the unmodified artist recipe every time.
// A thick take should reduce a low-mid lift *in* the EQ, before compression.
function vfFrontAt(fit,at,t){
  const f=vfAtTime(fit,at);
  if(!fit?.on||!f?.on||!f.front||!f.amount)return null;
  const k=f.amount/100,x=f.front,out={};
  for(const key of Object.keys(VF_FRONT_LIMITS))out[key]=x[key]*k;
  const kind=state.vocalPlan?.enabled?vocalRowAt(at)?.kind:'';
  const hook=kind==='chorus',verse=kind==='verse',back=/和声|叠唱|ad.?lib|点缀|回应/i.test(t.role);
  out.width+=k*((hook?5:verse?-3:0)+(back?4:0));
  out.space+=k*((hook?.55:verse?-.45:0)+(back?.45:0));
  out.echo+=k*(hook?.35:verse?-.4:0);
  out.threshold-=k*(hook?.55:0);
  out.focus+=k*(back?-.42:verse?.26:0);
  return out;
}
function vfBodyGain(db,delta){
  const cancel=delta<0&&db>0?Math.min(1,-delta/1.15)*db*.84:0;
  return clamp(db+delta-cancel,-10,9);
}
function vfCompSettings(c,d){
  if(!d)return c;
  return {...c,threshold:clamp(c.threshold+d.threshold,-60,-3),ratio:clamp(c.ratio+d.ratio,1.2,12),
    attack:clamp(c.attack+d.attack,1,80),release:clamp(c.release+d.release,25,320)};
}
// Build a single project-time schedule. Automation is bounded by actual
// window edges, including playback starting in the middle of a fitted range.
function vfCues(fit,from,end){
  const points=new Set();
  for(const r of fit.ranges||[])for(const v of [r.start,r.end])if(v>from&&v<end)points.add(v);
  if(state.vocalPlan?.enabled)for(const row of state.vocalPlan.rows)if(row.start>from&&row.start<end)points.add(row.start);
  return Array.from(points).sort((a,b)=>a-b);
}
function vfVoiceSchedule(t,p,schedule,from,end){
  const fit=t.voiceFit;
  if(!vfEnabled(t)||!vfHasFront(fit))return schedule;
  const plain={profile:p,row:{tone:0,control:0,space:0,echo:0,width:100,double:0,level:0},start:from,blend:0};
  const list=(schedule||[plain]).map(s=>({...s,design:vfFrontAt(fit,Math.max(s.start,from),t)}));
  for(const at of vfCues(fit,from,end)){
    if(list.some(s=>s.start===at))continue;
    const prev=list.findLast(s=>s.start<at)||plain;
    list.push({...prev,start:at,blend:.012,design:vfFrontAt(fit,at,t)});
    list.sort((a,b)=>a.start-b.start);
  }
  for(let i=1;i<list.length;i++)list[i].blend=Math.min(list[i].blend,((list[i+1]?.start??Infinity)-list[i].start)*.48);
  list.fixed=!schedule;
  return list;
}
// DIY racks keep all user choices, disabled devices and routing. Adjust at
// most one device per job and never insert, reorder, or turn on a device.
function vfRackAt(rack,t,at){
  if(!rack||!t||!vfEnabled(t))return rack;
  const d=vfFrontAt(t.voiceFit,at,t);if(!d)return rack;
  const devices=rack.devices.map(v=>({...v,params:{...v.params}}));
  const live=devices.filter(x=>x.enabled!==false),first=type=>live.find(x=>x.type===type)?.params;
  const eq=live.filter(x=>x.type==='eq').map(x=>x.params);
  const body=eq.find(p=>p.freq>=145&&p.freq<520),box=eq.find(p=>p.freq>=520&&p.freq<1450);
  const focus=eq.find(p=>p.freq>=1450&&p.freq<=5600);
  if(body)body.mid=vfBodyGain(body.mid,d.body);else if(eq.length)eq[0].low=vfBodyGain(eq[0].low,d.body);
  if(box)box.mid+=d.box;
  if(focus)focus.mid+=d.focus;
  if(eq.length)eq.at(-1).high+=d.air;
  const hp=first('filter'),c=first('compressor'),ess=first('deesser'),drive=first('drive');
  if(hp&&hp.hp>25&&hp.hp<200)hp.hp=clamp(hp.hp+d.hp,26,210);
  if(c)Object.assign(c,vfCompSettings(c,d));
  if(ess)ess.amount+=d.ess;
  // On the rack use the parallel mix, so the user's nonlinear transfer
  // function stays intact throughout an automated range.
  if(drive)drive.mix*=vfAmp(d.drive);
  for(const type of ['reverb','delay','doubler']){
    const p=first(type);if(!p)continue;
    if(type==='doubler')p.width*=1+d.width/100;
    else if(p.mix>0&&p.mix<100){
      const gain=vfAmp(type==='reverb'?d.space:d.echo);
      p.mix=100*p.mix*gain/(100-p.mix+p.mix*gain);
    }
  }
  for(const x of live)for(const spec of rackTypes[x.type].params){
    const v=x.params[spec.key];
    if(Number.isFinite(v))x.params[spec.key]=clamp(v,spec.min,spec.max);
  }
  return {...rack,devices};
}
function vfRackHint(t,rack,device){
  if(!t||!vfEnabled(t)||!vfHasFront(t.voiceFit)||!device?.enabled)return '';
  const next=vfRackAt(rack,t,state.time).devices.find(d=>d.id===device.id);
  if(!next)return '';
  const values=rackTypes[device.type].params.filter(p=>Math.abs(next.params[p.key]-device.params[p.key])>.01)
    .map(p=>p.label+' '+rackFormatted(p,vfRound(next.params[p.key])));
  return values.length?'智能混音后  '+values.join(' · ')+'  |  旋钮调整基础值':'';
}
// No artist selected. Build a restrained, editable starting point instead
// of inventing a performer. It only exists while the new fit is active.
const vfNeutral={
  id:'vf_neutral',artist:'智能混音',style:'透明人声',hp:72,
  eq:[[300,0,1.04],[3050,0,.84],[8300,0,.71]],ess:{hz:6900,maxDb:2.2},
  comp:{threshold:-18,ratio:2.15,attack:18,release:105,makeup:0},drive:.5,
  reverb:{type:'room',seconds:.78,lp:7200,preMs:24,sendDb:-24},
  delay:{time:'1/8',feedback:12,sendDb:-31},
  layers:{doubleDb:-2,doublePan:16,adlibDb:-3,adlibPan:22,lowDb:-3,highDb:-3,highPan:19,hookDb:0}
};
function vfUnstyled(t){
  return t&&vfEnabled(t)&&vfHasFront(t.voiceFit)&&fxChainFor(t).length?vfNeutral:null;
}
function vfCleanInput(ctx,src,dest,t,when,start,rate,end,polish){
  const p=vfUnstyled(t);
  if(!p){(polish?.input||src).connect(dest);return}
  const cues=vfVoiceSchedule(t,p,null,start,end);
  if(!cues.some(s=>s.design)){(polish?.input||src).connect(dest);return}
  let target=dest;
  // The neutral chain has no dry counterpart. In a selection use a short
  // crossfade at each boundary and keep its compressor off the dry path.
  if(t.voiceFit.ranges?.length){
    const dry=ctx.createGain();target=ctx.createGain();
    (polish?.input||src).connect(dry);dry.connect(dest);target.connect(dest);
    vocalCurve(dry.gain,cues,when,start,rate,s=>s.design?0:1);
    vocalCurve(target.gain,cues,when,start,rate,s=>s.design?1:0);
  }
  buildVoiceProfile(ctx,src,target,t,when,start,rate,p,cues,polish);
}
function vfReview(dry,wet,ref,opts,front){
  const f=vfRefineMatch(vfSuggest(dry,wet,ref,opts),wet,ref,dry);
  f.front=front;
  // The return is a residual, not a second full match pass. Avoid trying
  // to undo an intentional style lift on a marginal discrepancy.
  f.eq=f.eq.map((v,i)=>vfRound(clamp(v*.42,-.95,.95)));
  f.cut=vfRound(Math.min(1.35,f.cut*.66));
  f.ess=vfRound(Math.min(1.2,f.ess*.57));
  f.level=vfRound(Math.min(.85,f.level*.66));
  return f;
}
// Peak check the actual aligned vocal + ducked backing, both channels. Find
// the largest vocal gain that won't create a new overload. Never attempt to
// repair an already clipped backing track by crushing the vocal.
async function vfCheckStrip(voice,t,start){
  if(!t.pan&&!t.automation?.pan?.length&&!t.automation?.gain?.length)return voice;
  const ctx=new OfflineAudioContext(2,voice.length,voice.sampleRate),src=ctx.createBufferSource();
  src.buffer=voice;connectTrack(ctx,src,ctx.destination,t,0,start);src.start();
  return ctx.startRendering();
}
function vfCheckBlend(voice,bed,volume,want){
  let limit=Infinity,peak=0,bedPeak=0;
  const requested=vfAmp(want);
  for(let ch=0;ch<voice.numberOfChannels;ch++){
    const a=voice.getChannelData(ch),b=bed?.getChannelData(Math.min(ch,bed.numberOfChannels-1));
    for(let i=0;i<a.length;i++){
      const x=a[i]*volume,y=b?.[i]||0;
      peak=Math.max(peak,Math.abs(x*requested+y));bedPeak=Math.max(bedPeak,Math.abs(y));
      if(Math.abs(x)>1e-7)limit=Math.min(limit,(.98-Math.sign(x)*y)/Math.abs(x));
    }
  }
  const adjust=bed&&peak>.98&&bedPeak<.98?clamp(20*Math.log10(Math.max(limit,1e-6))-want,-1.5,0):0;
  return {peak,bedPeak,adjust};
}
