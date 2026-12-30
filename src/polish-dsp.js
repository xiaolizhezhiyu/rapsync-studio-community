// Performance-dependent vocal processing. The envelopes come from the edited
// buffer, never the playback clock or a microphone. Each channel contributes
// power independently so stereo cancellation cannot disable the detector.
const vpStyles={
  close:['贴耳主唱','稳住轻声，保留呼吸',46,62,34,52,52,44],
  flow:['密集快嘴','字头清楚，收紧回声',62,76,75,81,63,52],
  hook:['旋律副歌','保留起伏，让尾音展开',33,53,28,66,36,59],
  stack:['和声铺底','平稳托底，收敛字头',59,62,9,34,58,65],
  ad:['回应点缀','咬字靠前，留更多回声',32,64,63,26,40,35]
};
const vpFields=['ride','pop','bite','duck','mud','harsh'];
function vpPreset(mode){
  const row=vpStyles[mode];
  return {on:true,mode,...Object.fromEntries(vpFields.map((key,i)=>[key,row[i+2]]))};
}
function vpSafe(value){
  if(!value||typeof value!=='object'||!Object.hasOwn(vpStyles,value.mode))return null;
  const out=vpPreset(value.mode);out.on=value.on===true;
  // Absence means legacy automation. Do not opt an existing take into new EQ.
  out.mud=out.harsh=0;
  for(const key of vpFields)if(Number.isFinite(value[key]))out[key]=clamp(Math.round(value[key]),0,100);
  return out;
}
function vpRole(role){
  if(/ad.?lib|点缀|回应|应答/i.test(role))return 'ad';
  if(/和声|叠|高|低|double|harm|back/i.test(role))return 'stack';
  return /副歌|hook/i.test(role)?'hook':'close';
}
function vpAuto(){
  try{return localStorage.getItem('rapsync.polish.auto')!=='0'}catch{return true}
}
function vpNewTake(role,at){
  if(!vpAuto())return null;
  let mode=vpRole(role);
  if(mode==='close'&&state.vocalPlan?.enabled&&vocalRowAt(at)?.kind==='chorus')mode='hook';
  return vpPreset(mode);
}
function vpAllowed(t){
  return voiceEligible(t)&&!state.fxBypass&&!t.fxBypass&&(t.profile!=='dry'||!!rackForTrack(t));
}
function vpActive(t){return !!(t.polish?.on&&vpAllowed(t)&&vpFields.some(key=>t.polish[key]>0))}
const vpCache=new WeakMap();
// Constant-peak band pass. Power is accumulated per channel before linking.
function vpBand66(sr,hz,q){
  const w=2*Math.PI*hz/sr,alpha=Math.sin(w)/(2*q);
  return [alpha/(1+alpha),2*Math.cos(w)/(1+alpha),(alpha-1)/(1+alpha)];
}
function vpAnalyze(buf){
  let result=vpCache.get(buf);if(result)return result;
  const sr=buf.sampleRate,hop=Math.max(1,Math.round(sr*.01)),count=Math.ceil(buf.length/hop);
  const make=()=>new Float32Array(count),power=make(),bass=make(),edge=make();
  const warm=make(),hard=make(),[a,b,c]=vpBand66(sr,315,1.25),[d,e,f]=vpBand66(sr,3370,1.48);
  const channels=Math.min(2,buf.numberOfChannels);
  const lowK=1-Math.exp(-2*Math.PI*116/sr),topK=1-Math.exp(-2*Math.PI*4950/sr);
  for(let channel=0;channel<channels;channel++){
    const data=buf.getChannelData(channel);
    let low=0,sub=0,top=0,w1=0,w2=0,h1=0,h2=0;
    for(let i=0;i<count;i++){
      const start=i*hop,stop=Math.min(buf.length,start+hop);
      let p=0,bottom=0,h=0,u=0,v=0;
      for(let j=start;j<stop;j++){
        const x=data[j];low+=lowK*(x-low);sub+=lowK*(low-sub);top+=topK*(x-top);
        p+=x*x;bottom+=sub*sub;h+=(x-top)*(x-top);
        const y=a*x+w1,z=d*x+h1;
        w1=b*y+w2;w2=c*y-a*x;h1=e*z+h2;h2=f*z-d*x;
        u+=y*y;v+=z*z;
      }
      const n=(stop-start)*channels;
      power[i]+=p/n;bass[i]+=bottom/n;edge[i]+=h/n;warm[i]+=u/n;hard[i]+=v/n;
    }
  }
  const peak=vfQuantile(power,.997),gate=Math.max(6.3e-7,peak*.0008);
  const active=[],ratios=[],warmRatios=[],hardRatios=[];
  for(let i=0;i<count;i++)if(power[i]>gate){
    active.push(power[i]);ratios.push(bass[i]/power[i]);
    warmRatios.push(warm[i]/power[i]);hardRatios.push(hard[i]/power[i]);
  }
  const ref=vfDb(vfQuantile(active,.6)),floor=vfDb(gate);
  const normalBass=clamp(vfQuantile(ratios,.50),.018,.44);
  const warmRef=clamp(vfQuantile(warmRatios,.55),.09,.85);
  const hardRef=clamp(vfQuantile(hardRatios,.55),.025,.82);
  const mud=make(),harsh=make();
  let box=0,ring=0,age=0;
  const ride=make(),pop=make(),bite=make(),duck=make(),level=make();
  const strength=(x,lo,span)=>clamp((x-lo)/span,0,1);
  let body=0,past=0,thump=0,word=0,focus=0,correction=0,hold=0;
  for(let i=0;i<count;i++){
    const p=Math.max(1e-12,power[i]),db=vfDb(p),air=edge[i]/p;
    const voiced=strength(db,floor,8),hiss=strength(air,.065,.20);
    const bassRatio=clamp(bass[i]/p,0,1);
    const excessive=strength(bassRatio,normalBass+.09,.33);
    const burst=excessive*strength(db,ref-3,10)*voiced;
    // Follow departures from this voice's usual spectral balance. A short
    // onset guard keeps consonants, and bass bursts stay with the pop filter.
    age=voiced>.35?age+1:0;
    const present=voiced*strength(db,ref-19,13)*strength(age,1,3);
    const cloudy=present*(1-burst)*strength(warm[i]/p,warmRef+.09,.32);
    const sharp=present*strength(hard[i]/p,hardRef+.066,.32)*(1-strength(air,.35,.23));
    box+=(cloudy-box)*(cloudy>box?.27:.155);
    ring+=(sharp-ring)*(sharp>ring?.48:.21);
    mud[i]=-4.8*box;harsh[i]=-4.2*ring;
    // A slow estimate follows syllables, not individual waveform peaks.
    // Do not compensate the thumps being removed, sibilants, or the noise floor.
    const musical=p*(1-.85*burst);
    body+=(musical-body)*(musical>body?.25:.085);
    const diff=ref-vfDb(Math.max(body,musical*.65));
    const gain=clamp((Math.abs(diff)>1.6?diff-Math.sign(diff)*1.6:0)*.52,-4.6,4.2);
    const target=gain*voiced*(gain>0?(1-hiss)*(1-burst)*strength(db,ref-24,12):1);
    correction+=(target-correction)*(target<correction?.26:.11);
    const attack=strength(vfDb(p)-vfDb(past),1.4,7)*voiced;
    past+=(p-past)*(p>past?.17:.09);
    const detail=attack*(1-hiss)*(1-excessive)*strength(db,ref-20,12);
    focus+=(detail-focus)*(detail>focus?.88:.27);
    thump+=(burst-thump)*(burst>thump?.91:.19);
    // Hold across short gaps between syllables. The release continues after
    // the final PCM sample so delay and reverb tails are never left clamped.
    if(voiced>.48)hold=5;else if(hold)hold--;
    const activity=hold?Math.max(word,voiced):voiced;
    word+=(activity-word)*(activity>word?.77:.078);
    ride[i]=correction*voiced;pop[i]=-12*thump;bite[i]=3.8*focus*(1-hiss);duck[i]=-12*word;
    level[i]=clamp((db-Math.max(-78,ref-39))/48,0,1);
  }
  // Pre-open the attenuators using available file lookahead. No audio delay.
  for(let i=0;i<count-1;i++){
    pop[i]=Math.min(pop[i],pop[i+1]*.9);
    duck[i]=Math.min(duck[i],duck[i+1]*.94,(duck[i+2]||0)*.72);
  }
  result={ride,pop,bite,duck,mud,harsh,level,step:hop/sr,duration:buf.duration,ref};
  vpCache.set(buf,result);return result;
}
function vpRead(env,key,t){
  if(t<0)return 0;
  const y=env[key],x=t/env.step,i=Math.floor(x);
  if(i>=y.length-1){
    const last=y[y.length-1]||0;
    if(t<=env.duration)return last;
    return key==='duck'?last*Math.exp(-(t-env.duration)/.115):0;
  }
  return y[i]+(y[i+1]-y[i])*(x-i);
}
// Run analysis before choosing a playback anchor or starting the count-in.
function vpPrimeTracks(){
  for(const t of state.tracks){
    if(!t.polish?.on||!vpActive(t)||!trackFrames(t)||needsTrackAudio(t))continue;
    const buffer=bufferForTrack(t);
    if(!vpCache.has(buffer))vpAnalyze(buffer);
  }
}
function vpBuild(ctx,src,t,when,songStart,rate){
  if(!vpActive(t))return null;
  const cfg=t.polish,env=vpAnalyze(src.buffer),local=Math.max(0,songStart-(t.offset||0));
  const seconds=(env.duration-local+.8)/rate;
  const length=Math.min(seconds,ctx.length?ctx.length/ctx.sampleRate-when:Infinity);
  if(!(length>0))return null;
  const curves={},n=Math.max(2,Math.min(180001,Math.ceil(length*rate/env.step)+1));
  function schedule(param,key,linear){
    if(!curves[key]){
      const curve=curves[key]=new Float32Array(n);
      const amount=cfg[key]/100;
      for(let i=0;i<n;i++){
        const db=vpRead(env,key,local+length*rate*i/(n-1))*amount;
        curve[i]=linear?dbGain(db):db;
      }
    }
    param.setValueCurveAtTime(curves[key],when,length);
  }
  let input=src;
  if(cfg.pop){
    input=vfBand(ctx,input,'lowshelf',154,.707,0);schedule(input.gain,'pop',false);
  }
  if(cfg.ride){
    const node=ctx.createGain();input.connect(node);input=node;schedule(node.gain,'ride',true);
  }
  if(cfg.bite){
    input=vfBand(ctx,input,'peaking',2850,.87,0);schedule(input.gain,'bite',false);
  }
  if(cfg.mud){
    input=vfBand(ctx,input,'peaking',315,1.1,0);schedule(input.gain,'mud',false);
  }
  if(cfg.harsh){
    input=vfBand(ctx,input,'peaking',3370,1.52,0);schedule(input.gain,'harsh',false);
  }
  return {input,wet(node){
    if(!cfg.duck)return node;
    const ret=ctx.createGain();node.connect(ret);schedule(ret.gain,'duck',true);return ret;
  }};
}
