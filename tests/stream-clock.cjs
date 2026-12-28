'use strict';
// Deterministic virtual disk, transport and audio callback clocks. Nothing
// opens an audio device or a project. Read the exact packaged implementation.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=require('./stage-dir.cjs'),before=!!process.env.PERF_BASELINE;
const html=fs.readFileSync(process.env.PERF_HTML||path.join(dir,'合拍.html'),'utf8');
function code(a,b){
  const i=html.indexOf(a),j=html.indexOf(b,i+1);
  assert(i>=0&&j>i,a+' missing from Stage');return html.slice(i,j);
}
const disk=code('// Disk-backed playback of pre-rendered stereo strips.','async function diskRender47');
function clock(delay,broken=-1){
  let now=0,serial=0,running=0,peak=0,reads=0;
  const events=new Map(),nodes=[],notes=[];
  const schedule=(fn,ms)=>{events.set(++serial,{at:now+Math.max(0,ms)/1000,fn});return serial};
  async function until(end){
    for(let k=0;k<10000;k++){
      for(let n=0;n<15;n++)await Promise.resolve();
      const next=[...events].sort((a,b)=>a[1].at-b[1].at)[0];
      if(!next||next[1].at>end){now=end;return}
      now=next[1].at;events.delete(next[0]);next[1].fn();
    }
    throw Error('timer storm');
  }
  const param=()=>({value:1,setValueAtTime(){},linearRampToValueAtTime(){},cancelScheduledValues(){}});
  const base=()=>({gain:param(),connect:x=>x,disconnect(){}});
  const ac={
    get currentTime(){return now},sampleRate:48000,createGain:base,
    createBuffer:(channels,length,rate)=>({length,duration:length/rate,numberOfChannels:channels,copyToChannel(){}}),
    createBufferSource:()=>Object.assign(base(),{playbackRate:param(),start(at,offset=0){
      this.at=Math.max(at,now);this.offset=offset;this.issued=now;
      this.end=this.at+this.buffer.duration-offset;nodes.push(this);
    },stop(at=now){this.end=Math.min(this.end,at)}})
  };
  const t={id:2,role:'主唱',offset:0,buffer:{duration:120,original:true}};
  const context={ac,state:{tracks:[t],playing:true,rate:1,recording:null,time:0},projects:{session:{}},
    setTimeout:schedule,clearTimeout:n=>events.delete(n),performance:{now:()=>now*1000},
    bufferForTrack:()=>t.buffer,voiceChain:()=>({dispose(){}}),needsTrackAudio:()=>false,freezeKey:()=>'k',
    toast:m=>notes.push(m),refreshTrackSound:()=>{},liveStop47:()=>{},vfLiveKey:()=>false};
  vm.runInNewContext(disk+';Object.assign(this,{disk47,diskPage47,diskSource47,diskRemove47,stats:()=>typeof streamStats47==="undefined"?null:streamStats47()})',context);
  function entry(){
    return {file:{size:120*48000*8,slice(start,end){
      const n=Math.floor(start/1152000);
      return {arrayBuffer(){
        reads++;peak=Math.max(peak,++running);
        return new Promise(resolve=>schedule(()=>{running--;resolve(new ArrayBuffer(n===broken?4:end-start))},delay(n)));
      }};
    }},root:{removeEntry:async()=>{}},length:120*48000,duration:120,key:'k',pages:new Map()};
  }
  const e=entry();context.disk47.set(t,e);
  return {t,e,entry,context,nodes,notes,until,stats:()=>({peak,reads,running}),start(at,offset){
    const s=t._source=context.diskSource47(t,e);s.start(at,offset);return s;
  }};
}
async function measure(kind,offset,delay,warm,broken=-1){
  const f=clock(delay,broken);
  if(warm){const job=f.context.diskPage47(f.e,0);await f.until(0);await job}
  const at=.018,s=f.start(at,offset);await f.until(5.8);
  let cursor=at,gap=0,error=0;
  for(const node of f.nodes){
    gap=Math.max(gap,node.at-cursor);
    const tag=node.buffer.original?0:Math.round((node.at-at+offset-node.offset)/3)*3;
    error=Math.max(error,Math.abs(node.at-at+offset-node.offset-tag));
    cursor=Math.max(cursor,node.end);
  }
  gap=Math.max(gap,5.8-cursor);s.stop();s.disconnect();
  const count=f.nodes.length;await f.until(20);assert.equal(f.nodes.length,count,'stale read scheduled audio');
  return {kind,gapMs:+(gap*1000).toFixed(3),phaseErrorFrames:+(error*48000).toFixed(3),
    switched:f.nodes.some(n=>n.buffer.original),reads:f.stats().reads,pages:f.e.pages.size};
}
function cue(){
  const messages=[];let Worklet;
  const ctx={sampleRate:48000,currentFrame:0,CuePitch39:class{reset(){}tick(x){return x}},
    AudioWorkletProcessor:class{constructor(){this.port={postMessage:d=>messages.push(d)}}},registerProcessor:(id,w)=>Worklet=w};
  vm.runInNewContext(code('function nativeWorklet(){','const audioDelay')+';nativeWorklet()',ctx);
  const w=new Worklet(),memory=new SharedArrayBuffer(524544),h=new Int32Array(memory,0,64);
  const mic=new Float32Array(memory,256+262144,65536),out=new Float32Array(memory,256,65536);
  const send=data=>w.port.onmessage({data});send({op:'attach',buffer:memory});
  h[2]=1;h[10]=12;h[24]=1000;h[8]=h[9]=-400;
  send({op:'begin',session:12,route:'pair'});send({op:'tune',settings:[{mask:1},{mask:1}]});
  let produced=0;
  const put=count=>{
    for(let i=0;i<count;i++){
      const k=((h[8]+i)&32767)*2;mic[k]=++produced;mic[k+1]=-produced;
    }
    h[8]+=count;
  };
  const tick=()=>{
    h[1]=h[0];const pos=(h[0]&32767)*2;w.process([[new Float32Array(128)]]);
    ctx.currentFrame+=128;return [out[pos],out[pos+1]];
  };
  put(480);tick();put(3840);
  const sample=tick(),backlog=produced-sample[0]+1;
  h[10]=32;
  const retired=tick();
  send({op:'flush',session:12});
  const data=messages.filter(e=>e.op==='samples'),dry=data.flatMap(e=>[...e.a]);
  return {backlog,retired:retired[0],paired:sample[0]===-sample[1]&&sample[0]>0,
    dryIntact:dry.length===4320&&dry.every((v,i)=>v===i+1)&&data.every(d=>d.b.every((v,i)=>v===-d.a[i]))};
}
(async()=>{
  const cases=[];
  cases.push(await measure('cold',2.98,()=>40,false));
  cases.push(await measure('page boundary',2.98,n=>n?100:0,true));
  cases.push(await measure('slow disk',0,n=>n?1750:0,true));
  cases.push(await measure('timeout',0,n=>n?7000:0,true));
  cases.push(await measure('short read',0,()=>0,true,1));
  const fast=clock(()=>60),pending=[];
  for(let n=0;n<32;n++)pending.push(fast.context.diskPage47(fast.e,n));
  await fast.until(3);await Promise.all(pending);
  const rapid=fast.stats();
  const stopped=clock(()=>220),source=stopped.start(.35,0);
  source.stop();source.disconnect();const prior=stopped.nodes.length;await stopped.until(1);
  const cancelled=prior===stopped.nodes.length;
  const tail=clock(()=>4);tail.t.buffer.duration=2;
  const tailSource=tail.start(.018,3.25);await tail.until(.05);
  const tailKept=tail.nodes.some(x=>x.at===.018&&Math.abs(x.offset-.25)<1e-7);
  tailSource.stop();tailSource.disconnect();
  const cache=clock(()=>1),jobs=[];
  for(let i=0;i<72;i++)jobs.push(cache.context.diskPage47(cache.entry(),0));
  await cache.until(1);await Promise.all(jobs);
  const budget=cache.context.stats(),monitor=cue();
  const report={cases,rapid,cancelled,tailKept,budget,monitor};
  fs.writeFileSync(path.join(dir,'stream-clock-'+(before?'before':'after')+'.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
  if(!before){
    for(const item of cases){assert.equal(item.gapMs,0,item.kind);assert(item.phaseErrorFrames<.02,item.kind);assert(item.pages<=2)}
    assert(!cases[2].switched&&cases[3].switched&&cases[4].switched);
    assert(rapid.peak<=6&&rapid.reads<=8&&rapid.running===0);assert(cancelled);
    assert(tailKept,'cold start discarded a valid effect tail');
    assert(budget.bytes<=48*1024*1024&&budget.evictions>0&&budget.peakReads<=6);
    assert(monitor.paired&&monitor.dryIntact&&monitor.retired===0&&monitor.backlog<=960);
  }
})().catch(e=>{console.error(e);process.exitCode=1});
