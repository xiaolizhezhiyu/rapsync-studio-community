'use strict';
// Deterministic worklet deadlines plus a real, offline Web Audio graph switch.
// No VST DLL, media, recording device or loudspeaker is used by this test.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{pathToFileURL}=require('node:url');
const dir=require('./stage-dir.cjs');
function exercise(source){
  let Worklet;
  const events=[],scope={
    AudioWorkletProcessor:class{constructor(){this.port={postMessage:e=>events.push(e)}}},
    registerProcessor:(id,ctor)=>{Worklet=ctor}
  };
  vm.runInNewContext(source+';register47()',scope);
  const w=new Worklet(),buffer=new SharedArrayBuffer(524544),header=new Int32Array(buffer,0,64);
  const wet=new Float32Array(buffer,256+262144,65536),lag=3072;
  const reset=epoch=>{
    events.length=0;
    w.port.onmessage({data:{buffer,lag,wet:1,reset:true,epoch}});
    header[1]=header[2]=0;header[4]=header[3];wet.fill(.125);
  };
  const l=new Float32Array(128).fill(.25),r=new Float32Array(128).fill(-.5);
  const tick=()=>{
    const out=[new Float32Array(128),new Float32Array(128)];
    w.process([[l,r]],[out]);return out;
  };
  const dry=out=>out[0].every(v=>v===.25)&&out[1].every(v=>v===-.5);
  reset(4);
  for(let i=0;i<lag/128;i++)assert.ok(tick()[0].every(v=>v===0));
  for(let i=0;i<149;i++)assert.ok(dry(tick()));
  assert.equal(events.filter(e=>e.fault).length,0);
  for(let i=0;i<500;i++)assert.ok(dry(tick()),'stalled process interrupted the delayed dry path');
  const faults=events.filter(e=>e.fault);
  assert.equal(faults.length,1);assert.equal(faults[0].fault,'stall');assert.equal(faults[0].epoch,4);
  reset(5);
  for(let i=0;i<lag/128+10;i++)tick();
  header[2]=2048;
  assert.ok(tick().every(ch=>ch.every(v=>v===.125)));assert.equal(w.starved,0);
  assert.ok(!events.some(e=>e.fault));
  reset(6);wet[1]=NaN;header[2]=128;
  for(let i=0;i<lag/128;i++)tick();
  assert.ok(dry(tick()));assert.equal(events.find(e=>e.fault)?.fault,'invalid');
  reset(7);header[4]=header[3]-1;wet.fill(NaN);
  for(let i=0;i<lag/128;i++)tick();
  assert.ok(dry(tick()));assert.ok(!events.some(e=>e.fault));
  return {timeoutMs:400,singleFault:true,shortMissRecovered:true,invalidIsolated:true,generation:true};
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']});
  try{
    const p=await browser.newPage({offline:true}),errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{
      navigator.mediaDevices.enumerateDevices=async()=>[];
      navigator.mediaDevices.getUserMedia=async()=>{throw Error('Device disabled in fixture')};
    });
    await p.goto(pathToFileURL(path.join(dir,'合拍.html')).href,{timeout:90000});
    await p.waitForFunction(()=>typeof state!=='undefined'&&!$('record').disabled);
    const worklet=exercise(await p.evaluate(()=>register47.toString()));
    const graph=await p.evaluate(async()=>{
      const make=new Function('ac','live47','state','projects','room','roomError','nativeDesktop','$','renderLag47',
        'let liveSeq47=0;'+[liveActive47,liveRoute47,liveStop47,failLive47].map(fn=>fn.toString()).join('\n')+
        ';return {route:liveRoute47,fail:failLive47,active:liveActive47}');
      const offline=new OfflineAudioContext(1,24000,48000),node=offline.createDelay(1);
      node.delayTime.value=.064;node.port={postMessage(){}};
      const descriptor={id:12},session={},item={id:12,node,lag:3072,owner:session};
      const input=offline.createBufferSource(),data=offline.createBuffer(1,24000,48000);
      data.getChannelData(0).fill(.25);input.buffer=data;
      const rec={started:true,startFrame:194},state={recording:rec,playing:true,tracks:[descriptor]};
      let alerts=0;
      const engine=make(offline,item,state,{session},{active:true},()=>alerts++,false,()=>null,.064);
      const out=engine.route(input,descriptor);out.connect(offline.destination);
      input.start();const suspended=offline.suspend(.256),rendered=offline.startRendering();
      await suspended;
      engine.fail({...item},'旧回调');
      if(!engine.active()||alerts)throw Error('stale callback was accepted');
      engine.fail(item,'模拟中断');engine.fail(item,'重复通知');
      const replacement=engine.route(offline.createGain(),descriptor);
      await offline.resume();const samples=(await rendered).getChannelData(0);
      let error=0;
      for(let j=3073;j<samples.length;j++)error=Math.max(error,Math.abs(samples[j]-.25));
      return {alerts,continued:state.playing&&state.recording===rec&&rec.startFrame===194,lag:Math.round(replacement.delayTime.value*48000),
        active:!!engine.active(),first:samples.findIndex(v=>v>.1),maxError:error};
    });
    assert.equal(graph.alerts,1);assert.ok(graph.continued);assert.equal(graph.active,false);
    assert.equal(graph.lag,3072);assert.equal(graph.first,3072);assert.ok(graph.maxError<.0001,JSON.stringify(graph));
    assert.deepEqual(errors,[]);
    const result={ok:true,worklet,graph};
    fs.writeFileSync(path.join(dir,'live-failover.json'),JSON.stringify(result,null,2));console.log(result);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
