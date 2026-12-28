'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const meter=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/listening-dsp.js'),'utf8')+'\nlisteningMeter',{performance});
const sr=48000,signal=(f,amp,n=sr,phase=0)=>Float32Array.from({length:n},(_,i)=>amp*Math.sin(2*Math.PI*f*i/sr+phase));
const buffer=(...x)=>({numberOfChannels:x.length,length:x[0].length,sampleRate:sr,getChannelData:i=>x[i]});
const near=(a,b,tol=.05)=>assert.ok(Math.abs(a-b)<tol,a+' ≠ '+b);
(async()=>{
  const p=[14,90,-161,272,-487,1125,7964,-838,390,-218,122,-68];
  const q=[-239,240,-424,730,-1364,3810,6388,-1641,832,-477,271,-155];
  function scalar(a,from,to){
    let peak=0;
    for(let i=from;i<to;i++){
      peak=Math.max(peak,Math.abs(a[i]));
      for(const fir of [p,q,q.slice().reverse(),p.slice().reverse()]){
        let v=0;
        for(let j=0;j<12;j++)v+=(a[i+j-5]??0)*fir[j];
        peak=Math.max(peak,Math.abs(v)/8192);
      }
    }
    return peak;
  }
  // Include the two guard zones and single-sample ranges so one FIR phase
  // cannot mask an indexing error in a different phase over a large window.
  let seed=433;
  for(const n of [0,1,5,6,11,12,13,23,8192]){
    const a=Float32Array.from({length:n},()=>((seed=Math.imul(seed,1664525)+1013904223|0)/2147483648));
    assert.equal(meter.peak4(a),scalar(a,0,n));
    for(let i=0;i<n;i++)assert.equal(meter.peak4(a,i,i+1),scalar(a,i,i+1));
  }
  const x=signal(997,1),empty=new Float32Array(sr),opposite=x.map(v=>-v);
  const mono=await meter.inspect(buffer(x)),stereo=await meter.inspect(buffer(x,x));
  near(mono.loudness,-3.01);near(stereo.loudness,0);near(stereo.correlation,1);
  const anti=await meter.inspect(buffer(x,opposite)),live=meter.momentary(x,opposite);
  near(anti.correlation,-1);near(live.correlation,-1);near(anti.loudness,stereo.loudness);
  near(live.loudness,stereo.loudness);assert.ok(live.peakDb>-.05);
  for(const [l,r,which] of [[x,empty,'左'],[empty,x,'右']]){
    const one=await meter.inspect(buffer(l,r));
    assert.equal(one.side,which);assert.equal(one.correlation,null);near(one.loudness,mono.loudness);
  }
  const silent=await meter.inspect(buffer(empty,empty));
  assert.equal(silent.silent,true);assert.equal(silent.correlation,null);assert.equal(silent.loudness,-Infinity);
  const isp=signal(12000,1.15,sr,Math.PI/4);
  assert.ok(isp.every(x=>Math.abs(x)<.82));assert.ok(meter.peak4(isp,500,sr-500)>1.08);
  assert.ok((await meter.inspect(buffer(isp,isp))).peakDb>0);
  const held=new Float32Array(sr*6);held.set(x,sr*2);
  const gated=await meter.inspect(buffer(held));assert.ok(gated.loudness>-4.3&&gated.loudness<-3);
  const short=await meter.inspect(buffer(x.subarray(0,4800)));assert.ok(short.short);near(short.loudness,-3.01);
  const nan=empty.slice();nan[6]=NaN;await assert.rejects(()=>meter.inspect(buffer(nan)),/无效采样/);
  console.log('PASS stereo & gated loudness, 4x inter-sample peak, phase, silent channels, short selections, invalid samples');
})().catch(e=>{console.error(e);process.exitCode=1});
