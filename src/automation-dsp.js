// Points use the project clock in seconds. Keep automation independent of
// clip trim, source sample rate, fader positions and playback speed.
const auLanes={
  gain:{name:'音量',unit:'dB',lo:-36,hi:12,base:0,color:'#c2f578',step:.1,tips:'叠加在轨道推杆上，最低点为静音。'},
  pan:{name:'声像',unit:'%',lo:-100,hi:100,base:0,color:'#75d6ff',step:1,tips:'相对当前声像左右移动，0 保持原位。'},
  mix:{name:'效果比例',unit:'%',lo:0,hi:100,base:100,color:'#bf9dff',step:1,tips:'100% 保持当前效果，0% 保留修音与音色转换，旁通混音链。'},
  reverb:{name:'混响发送',unit:'%',lo:0,hi:200,base:100,color:'#6fe0d0',step:1,tips:'控制进入混响的信号量。100% 为原量，降低后保留自然尾音。'},
  delay:{name:'延迟发送',unit:'%',lo:0,hi:200,base:100,color:'#ffab80',step:1,tips:'控制进入延迟的信号量。只推高句尾，可让最后几个字产生回声。'}
};
const auTypes=['linear','in','out','smooth'],auPointLimit=512;
function safeAutomation(raw,duration=3600){
  if(!raw||typeof raw!=='object')return null;
  const result={};
  for(const [key,lane] of Object.entries(auLanes)){
    if(!Array.isArray(raw[key]))continue;
    const map=new Map();
    for(const x of raw[key].slice(0,auPointLimit)){
      if(!Number.isFinite(x?.at)||x.at<0||x.at>duration+.00051||!Number.isFinite(x.value))continue;
      const at=Math.round(x.at*1000)/1000;
      map.set(at,{at,value:clamp(x.value,lane.lo,lane.hi),shape:auTypes.includes(x.shape)?x.shape:'linear',locked:x.locked===true});
    }
    if(map.size)result[key]=Array.from(map.values()).sort((a,b)=>a.at-b.at);
  }
  return Object.keys(result).length?result:null;
}
function auInterpolate(a,b,time){
  const u=clamp((time-a.at)/(b.at-a.at),0,1);
  const f=a.shape==='in'?u*u:a.shape==='out'?u*(2-u):a.shape==='smooth'?u*u*(3-2*u):u;
  return a.value+(b.value-a.value)*f;
}
function auValue(points,at,base){
  if(!points?.length||at<points[0].at||at>points.at(-1).at)return base;
  let lo=0,hi=points.length-1;
  while(lo<hi){const m=(lo+hi+1)>>1;if(points[m].at<=at)lo=m;else hi=m-1}
  return lo===points.length-1?points[lo].value:auInterpolate(points[lo],points[lo+1],at);
}
// Generate ramps on the audio clock, including the exact entry value for a
// seek, punch-in or loop. No per-frame JS writes to AudioParams.
function auSchedule(param,points,key,when,start,rate,transform,glide=false){
  if(!points?.length)return;
  const base=auLanes[key].base,toTime=t=>when+Math.max(0,t-start)/rate;
  const enter=value=>glide?param.linearRampToValueAtTime(value,when):param.setValueAtTime(value,when);
  const end=points.at(-1);
  if(end.at<start){enter(transform(base));return}
  if(points[0].at>start){
    enter(transform(base));
    param.setValueAtTime(transform(points[0].value),toTime(points[0].at));
  }else if(end.at===start)enter(transform(end.value));
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];if(b.at<=start)continue;
    // Fixed positions per segment keep the shape stable across range exports.
    const steps=key==='gain'?Math.max(1,Math.ceil(Math.abs(b.value-a.value)*1.5)):key==='pan'?Math.max(1,Math.ceil(Math.abs(b.value-a.value)/5)):1;
    const count=a.shape==='linear'?steps:Math.max(24,steps);
    const step=(b.at-a.at)/count;
    const first=clamp(Math.floor((start-a.at)/step),0,count-1);
    if(a.at<=start){
      // Interpolate between the actual linear ramps after unit conversion.
      // Interpolating dB first would change the level on every range boundary.
      const lo=a.at+first*step,hi=lo+step;
      const v0=transform(auInterpolate(a,b,lo)),v1=transform(auInterpolate(a,b,hi));
      enter(v0+(v1-v0)*clamp((start-lo)/step,0,1));
    }
    for(let j=first+1;j<=count;j++){
      const at=j===count?b.at:a.at+(b.at-a.at)*j/count;
      if(at>start)param.linearRampToValueAtTime(transform(auInterpolate(a,b,at)),toTime(at));
    }
  }
  if(end.value!==base)param.setValueAtTime(transform(base),toTime(end.at)+.00001);
}
const auLinear=v=>v<=-36?0:dbGain(v);
function auConnectStrip(ctx,source,output,t,when,start,rate){
  const lanes=t.automation;
  let node=source;
  if(lanes?.gain?.length){
    node=ctx.createGain();source.connect(node);
    auSchedule(node.gain,lanes.gain,'gain',when,start,rate,auLinear);
  }
  if(lanes?.pan?.length){
    const p=ctx.createStereoPanner();
    // The ordinary centre route duplicates mono at unity. Preserve that
    // level at neutral instead of applying a new -3 dB pan law.
    if(!t.pan)p.channelCountMode='explicit';
    node.connect(p);p.connect(output);
    auSchedule(p.pan,lanes.pan,'pan',when,start,rate,v=>clamp((t.pan+v)/100,-1,1));
    if(ctx===ac)source._automatedPan=()=>{
      const now=ctx.currentTime,at=Math.max(when,now+.009);
      if(p.pan.cancelAndHoldAtTime)p.pan.cancelAndHoldAtTime(now);
      else{const current=p.pan.value;p.pan.cancelScheduledValues(now);p.pan.setValueAtTime(current,now)}
      p.channelCountMode=t.pan?'clamped-max':'explicit';
      auSchedule(p.pan,lanes.pan,'pan',at,start+(at-when)*rate,rate,v=>clamp((t.pan+v)/100,-1,1),true);
    };
    return;
  }
  if(!t.pan){node.connect(output);return}
  const p=ctx.createStereoPanner();p.pan.value=clamp(t.pan/100,-1,1);
  node.connect(p);p.connect(output);if(ctx===ac)source._stripPan=p;
}
function auSend(ctx,input,automation,key,when,start,rate){
  if(!automation?.[key]?.length)return input;
  const send=ctx.createGain();input.connect(send);
  auSchedule(send.gain,automation[key],key,when,start,rate,v=>v/100);
  return send;
}
// Crossfade the *existing* mix against its pre-FX signal. Pitch and character
// are already rendered into src.buffer and stay audible at 0% wet.
function auMixDestination(ctx,src,dest,t,when,start,rate){
  const points=t.automation?.mix;
  if(!points?.length||state.fxBypass||t.fxBypass||!hasTrackFX(t))return dest;
  const wet=ctx.createGain(),dry=ctx.createGain(),rack=rackForTrack(t);
  const comps=rack?rack.devices.filter(x=>x.enabled!==false&&x.type==='compressor').length:
    fxChainFor(t).includes('compressor')&&(profileFor(t,start)||vfUnstyled(t))?1:0;
  if(comps&&(!rack||rack.mix>0)){
    const align=ctx.createDelay(.2);align.delayTime.value=.006*comps;
    src.connect(align);align.connect(dry);
  }else src.connect(dry);
  wet.connect(dest);dry.connect(dest);
  auSchedule(wet.gain,points,'mix',when,start,rate,v=>v/100);
  auSchedule(dry.gain,points,'mix',when,start,rate,v=>1-v/100);
  return wet;
}
