'use strict';
// node tests/latency-dsp.cjs
// Deterministic in-memory transfer paths only. No devices, playback, files or user recordings.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const scope={Math,Float32Array,Float64Array,Array,Number};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/latency-dsp.js'),'utf8'),scope);
const {latencyProbe,latencyMeasure}=scope;
function noise(seed){
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2147483648-1};
}
function lowpass(x,sr,hz){
  let state=0;
  const g=1-Math.exp(-2*Math.PI*hz/sr);
  for(let i=0;i<x.length;i++){state+=g*(x[i]-state);x[i]=state}
}
function highpass(x,sr,hz){
  let prev=0,state=0;
  const k=Math.exp(-2*Math.PI*hz/sr);
  for(let i=0;i<x.length;i++){
    const dry=x[i];state=k*(state+dry-prev);prev=dry;x[i]=state;
  }
}
function capture(p,sr,opt){
  const {ms=0,delay,level=.57,tones,echo=[],hiss=0,hum=0,drift=0,dc=0,band,radio=false,truncate,seed=4481}=opt;
  const n=p.samples.length+sr;
  const y=new Float32Array(n),random=noise(seed);
  for(let j=0;j<p.starts.length;j++){
    const gain=tones?tones[j]:level;
    const at=p.starts[j],stop=p.starts[j+1]||p.samples.length;
    for(const [lag,amount] of [[0,1],...echo]){
      const off=((delay?delay[j]:ms)+lag)*sr/1000;
      // Inverse sampling with linear interpolation simulates a second clock,
      // including sub-sample device delay. Each path has a separate amplitude.
      for(let k=Math.max(0,Math.floor(at*(1+drift)+off));k<Math.min(n,Math.ceil(stop*(1+drift)+off));k++){
        const u=(k-off)/(1+drift),i=Math.floor(u),f=u-i;
        y[k]+=gain*amount*((p.samples[i]||0)*(1-f)+(p.samples[i+1]||0)*f);
      }
    }
  }
  if(band){
    highpass(y,sr,band[0]);highpass(y,sr,band[0]);
    lowpass(y,sr,band[1]);lowpass(y,sr,band[1]);
  }
  for(let j=0;j<n;j++){
    const v=radio?Math.round(2048*Math.tanh(y[j]*7)/7)/2048:y[j];
    y[j]=v+dc+hiss*random()+hum*Math.sin(2*Math.PI*60*j/sr);
  }
  return truncate?y.slice(0,Math.round(sr*truncate)):y;
}
const results=[];
function check(name,sr,opt,valid=true,tolerance=.65,minHits=3){
  const p=latencyProbe(sr);
  assert(p.samples instanceof Float32Array&&Array.isArray(p.starts)&&p.starts.length>=3);
  assert(p.starts[0]>=sr*.25&&p.samples.subarray(0,p.starts[0]).every(v=>v===0));
  assert(p.samples.every(v=>Number.isFinite(v)&&Math.abs(v)<=.16));
  const original=p.samples.slice(),y=capture(p,sr,opt),saved=y.slice();
  if(opt.invalid)y[Math.floor(sr*.5)]=NaN;
  if(opt.onlySine)for(let i=0;i<y.length;i++)y[i]=.08*Math.sin(2*Math.PI*1250*i/sr);
  if(opt.other)for(let i=0;i<y.length;i++)y[i]=.04*Math.sin(2*Math.PI*(490*i/sr+1100*(i/sr)**2));
  const begin=performance.now(),r=latencyMeasure(y,sr,p),elapsed=performance.now()-begin;
  if(!opt.invalid&&!opt.onlySine&&!opt.other)assert.deepEqual(saved,y);
  assert.deepEqual(original,p.samples);
  assert(Number.isFinite(r.ms)&&Number.isFinite(r.spread)&&Number.isInteger(r.hits)&&r.total===p.starts.length);
  const expected=opt.ms??0,error=Math.abs(r.ms-expected);
  const pass=r.ok===valid&&(valid?(error<=tolerance&&r.spread<=7&&r.hits>=minHits):(r.ms===0&&r.reason.length>0));
  results.push({name,sr,expected:valid?expected:null,measured:r.ms,hits:r.hits,spread:r.spread,computeMs:+elapsed.toFixed(1),pass});
}
for(const [sr,ms] of [[44100,-230],[48000,-28.75],[48000,995],[8000,0],[16000,25.75],[44100,94.37],[48000,181.65],[48000,497.21],[96000,800]]){
  check('pure-'+sr+'-'+ms,sr,{ms},true,.17,5);
}
check('quiet-inverted',48000,{ms:348.76,level:-.005,hiss:.00008},true,.28,5);
check('speech-band-and-codec',48000,{ms:199.6,band:[460,2680],level:.32,radio:true,hiss:.008,hum:.037,dc:.003},true,.8,5);
check('voice-profile-8k',8000,{ms:750.125,band:[350,2150],level:.62,radio:true,hiss:.005},true,1.3,5);
check('leading-room-path',44100,{ms:147.37,echo:[[14.7,1.43],[31.57,-.42],[58.3,.33]],hiss:.005},true,.7,5);
check('near-reflection',48000,{ms:60,echo:[[1.6,.6],[6,.35],[18,-.25]],band:[440,3400],hiss:.008},true,1.2,4);
check('drift-and-different-gains',48000,{ms:301.3,tones:[.05,.44,.23,.12,.39],hiss:.002,drift:.00026},true,.75,4);
check('two-missing',48000,{ms:238.6,tones:[.3,0,.24,0,.54],hiss:.006},true,.4,3);
check('partial-tail',44100,{ms:172.63,level:.45,truncate:1.68,band:[360,2820]},true,.8,4);
check('jitter',48000,{ms:194,delay:[192.4,194.1,195.1,193.8,195.3],hiss:.01},true,.5,5);
check('one-outlier',48000,{ms:216,delay:[216,215.6,410,216.0,216.2]},true,.3,4);
check('silent',48000,{level:0},false);
check('white-noise',48000,{level:0,hiss:.12},false);
check('coloured-noise',44100,{level:0,hiss:.025,hum:.18,dc:.09},false);
check('single-tone',48000,{onlySine:true},false);
check('unrelated-chirp',48000,{other:true},false);
check('one-hit',48000,{ms:205.1,tones:[0,0,.6,0,0],hiss:.00002},false);
check('two-hits',48000,{ms:446,tones:[0,.45,0,.21,0],hiss:.003},false);
check('inconsistent',48000,{delay:[213,240,284,310,370]},false);
check('split-three-two',48000,{delay:[186,404,186,404,186]},false);
check('too-short',48000,{ms:200,truncate:.72},false);
check('invalid-samples',48000,{ms:140,invalid:true},false);
const failures=results.filter(x=>!x.pass);
console.table(results);
console.log(JSON.stringify({cases:results.length,failed:failures.length,
  worstErrorMs:+Math.max(...results.filter(x=>x.expected!==null).map(x=>Math.abs(x.measured-x.expected))).toFixed(3),
  medianComputeMs:results.map(x=>x.computeMs).sort((a,b)=>a-b)[results.length>>1]}));
if(failures.length)process.exitCode=1;
