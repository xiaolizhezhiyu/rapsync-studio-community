// Pure numerical fixtures only. No browser, audio device, media or file output.
'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const sr=48000;
let allocations=0;
function pcm(channels,length,fn=()=>0,sampleRate=sr){
  const data=Array.from({length:channels},(_,ch)=>Float32Array.from({length},(_,j)=>fn(ch,j)));
  return {sampleRate,numberOfChannels:channels,length,getChannelData(ch){
    assert(Number.isInteger(ch)&&ch>=0&&ch<channels);return data[ch];
  }};
}
const scope=vm.createContext({ac:{createBuffer(channels,length,rate){
  assert.equal(rate,sr);assert(length>0&&length<=200000);allocations++;
  return pcm(channels,length);
}}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/region-audio.js'),'utf8'),scope);
const {arrangedBuffer:render,validatePieces:validate,pieceSource,regionGain}=scope;
const part=(id,at,from,frames,extra={})=>({id,at,from,frames,...extra});
const lane=(buffer,...regions)=>({buffer,regions});
const plane=(b,ch=0)=>b.getChannelData(ch);
const equal=(a,b)=>{
  assert.equal(a.numberOfChannels,b.numberOfChannels);
  for(let ch=0;ch<a.numberOfChannels;ch++)assert.deepEqual(plane(a,ch),plane(b,ch));
};
const near=(actual,expected)=>assert(Math.abs(actual-expected)<1e-6,'numeric mismatch '+actual+' / '+expected);
const blank=pcm(1,1),mono=pcm(1,1200,(_,j)=>(j%41+1)/64);
const stereo=pcm(2,1200,(ch,j)=>((ch?-1:1)*(j%37+1))/32);
const before=[...plane(mono)],stereoBefore=[...plane(stereo,1)];
const corrected=pcm(1,1200,()=>.75);

// Source and timing invariants apply to each individual clip, not its lane.
{
  const raw=part(1,0,415,600,{source:stereo,gainDb:22,fadeIn:720,fadeOut:80,
    fadeInSkip:12,fadeOutSkip:5,label:'测'.repeat(50),color:'#C4A6FF',reverse:true,unknown:1});
  const [c]=validate([raw],blank,1);
  assert.equal(c.source,stereo);assert.equal(c.gainDb,18);assert.equal(c.fadeIn,720);
  assert.equal(c.fadeInSkip,12);assert.equal(c.fadeOutSkip,5);
  assert.equal(c.label,'测'.repeat(32));assert.equal(c.color,'#c4a6ff');assert(c.reverse);
  assert(!('unknown' in c));assert.equal(raw.gainDb,22);
  assert.equal(pieceSource({buffer:blank},c),stereo);
  assert.equal(pieceSource({buffer:mono},{}),mono);
  assert.equal(validate(null,mono,1),null);assert.equal(validate([],blank,1).length,0);
  const [sanitised]=validate([{...raw,gainDb:-72,color:'red',fadeOut:999999}],blank,1);
  assert.equal(sanitised.gainDb,-48);assert.equal(sanitised.color,undefined);assert.equal(sanitised.fadeOut,stereo.length);
  for(const patch of [{from:601},{from:-1},{at:-1},{at:3},{at:1e9},{frames:0},{frames:1.5},
    {source:{}},{source:pcm(1,1200,()=>0,44100)},{id:0},{gainDb:NaN},{fadeIn:-1},{fadeOutSkip:1.5}]){
    assert.throws(()=>validate([{...raw,...patch}],blank,1));
  }
  assert.throws(()=>validate([raw,raw],blank,1));
  assert.throws(()=>validate([raw,,],blank,1));
  assert.throws(()=>validate([raw,{...raw,id:2,at:99000}],blank,1));
  assert.throws(()=>validate(Array(10001).fill(raw),blank,1));
  assert.throws(()=>render(lane(blank,part(1,0,500,800,{source:stereo}))));
}
// Identity, AutoTone replacement and empty lanes. No full-size silent copies.
{
  const a=part(1,0,0,700),b=part(2,700,700,500,{source:mono,label:'片段',color:'#8edfd2'});
  const t=lane(mono,b,a);
  assert.equal(render({buffer:mono}),mono);assert.equal(render(t),mono);
  assert.equal(render(t,corrected),corrected);
  const tracks=[lane(stereo),lane(blank)];
  tracks[1].regions.push(part(1,0,0,1200,{source:pieceSource(tracks[0],{})}));
  tracks.shift();
  assert.equal(render(tracks[0]),stereo);
  assert.equal(allocations,0);
  const empty=lane(mono),silent=render(empty);
  assert.equal(silent.length,1);assert.equal(plane(silent)[0],0);assert.equal(render(empty),silent);
  const mixed=lane(mono,a,{...b,source:stereo});
  const output=render(mixed,corrected);
  assert.equal(output.numberOfChannels,2);
  for(const ch of [0,1]){
    near(plane(output,ch)[100],.75);
    near(plane(output,ch)[699],.75/97);
    near(plane(output,ch)[700],plane(stereo,ch)[700]/97);
    near(plane(output,ch)[949],plane(stereo,ch)[949]);
  }
  assert.equal(render(mixed,corrected),output);
  assert.notEqual(render(mixed),output);
  mixed.regions=null;assert.equal(render(mixed),mono);assert.equal(mixed._arrangement,null);
}
// Overlap uses addition without clipping. Empty gaps stay silent. Wide inputs
// retain discrete channels while mono feeds L and R exactly once.
{
  const wide=pcm(4,30,ch=>ch+1);
  const one=pcm(1,64,()=>.5),two=pcm(2,15,ch=>ch?.125:.25);
  const t=lane(blank,part(1,0,0,64,{source:one}),part(2,8,0,30,{source:wide}),
    part(3,8,0,15,{source:two}),part(4,90,0,64,{source:one}));
  const out=render(t);
  assert.equal(out.length,154);assert.equal(out.numberOfChannels,4);
  for(let ch=0;ch<4;ch++)for(let j=0;j<154;j++){
    const a=ch<2&&(j<64||j>=90)?.5:0,b=j>=8&&j<38?ch+1:0;
    const d=ch<2&&j>=8&&j<23?(ch?.125:.25):0;
    near(plane(out,ch)[j],a+b+d);
  }
  const dup=render(lane(one,part(1,0,0,64),part(2,0,0,64)));
  assert(plane(dup).every(x=>x===1));
}
// Manual fades are in display order and can cross. Reverse changes only
// sample addressing. Cached results must not survive an in-place edit.
{
  const c=part(1,0,0,1200,{gainDb:-6,fadeIn:850,fadeOut:700,reverse:true});
  const t=lane(mono,c),out=render(t);
  for(let j=0;j<c.frames;j++){
    const g=10**(-6/20)*Math.min(1,j/850)*Math.min(1,(1199-j)/700);
    near(regionGain(c,j),g);near(plane(out)[j],plane(mono)[1199-j]*g);
  }
  assert.equal(regionGain(c,-1),0);assert.equal(regionGain(c,1200),0);
  c.gainDb=3;const changed=render(t);assert.notEqual(changed,out);
  c.fadeInSkip=30;assert.notEqual(render(t),changed);
  c.source=stereo;assert.equal(render(t).numberOfChannels,2);
  c.source=mono;c.reverse=false;c.fadeIn=0;c.fadeOut=0;c.gainDb=0;
  assert.equal(render(t),mono);
}
// Repeated splits and save/reopen validation preserve phase, including tiny
// children in the first/last 2 ms, reversed material and overlapping fades.
{
  for(const reverse of [false,true])for(const fadeIn of [0,600,960])for(const fadeOut of [0,470,910]){
    const c=part(1,0,100,1000,{source:stereo,gainDb:-2.5,reverse,fadeIn,fadeOut});
    const original=render(lane(blank,c)),stops=[0,1,39,199,310,452,482,561,821,950,997,1000];
    const children=stops.slice(1).map((end,i)=>{
      const start=stops[i],from=c.from+(reverse?c.frames-end:start);
      return {...c,id:i+1,at:start,from,frames:end-start,
        fadeInSkip:start,fadeOutSkip:c.frames-end};
    });
    const loaded=validate(children.reverse(),blank,1);
    equal(render(lane(blank,...loaded)),original);
    for(const child of loaded)for(let j=0;j<child.frames;j++)near(regionGain(child,j),regionGain(c,child.at+j));
  }
}
// Short cuts use at most one third of the region for the safety ramp.
{
  const input=pcm(1,100,(_,j)=>j/100);
  for(const reverse of [false,true]){
    const p=part(1,0,10,9,{reverse}),b=render(lane(input,p));
    for(let j=0;j<9;j++)near(plane(b)[j],plane(input)[reverse?18-j:10+j]*Math.min(1,(j+1)/4,(9-j)/4));
  }
}
// A scalar reference checks the optimized block copy, overlap and envelope
// paths together. Every clip here is from a separate complete source.
{
  let seed=17;
  const pick=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
  for(let trial=0;trial<48;trial++){
    const clips=[];
    for(let id=1;id<10;id++){
      const n=1+pick(230),ch=1+pick(2);
      const source=pcm(ch,n,()=>((pick(2001)-1000)/2048));
      clips.push(part(id,id===1?0:pick(440),0,n,{source,reverse:pick(3)===0,gainDb:pick(3)?0:pick(27)-13,
        fadeIn:pick(3)?0:pick(n+1),fadeOut:pick(3)?0:pick(n+1),fadeInSkip:pick(10),fadeOutSkip:pick(10)}));
    }
    const t=lane(blank,...clips),out=render(t);
    assert.equal(out.length,Math.max(...clips.map(c=>c.at+c.frames)));
    for(let ch=0;ch<out.numberOfChannels;ch++){
      const ref=new Float32Array(out.length);
      for(const c of clips.slice().sort((a,b)=>a.at-b.at)){
        const data=plane(c.source,Math.min(ch,c.source.numberOfChannels-1));
        for(let j=0;j<c.frames;j++){
          let gain=10**(c.gainDb/20);
          if(c.fadeIn)gain*=Math.min(1,(j+c.fadeInSkip)/c.fadeIn);
          if(c.fadeOut)gain*=Math.min(1,(c.frames-1-j+c.fadeOutSkip)/c.fadeOut);
          ref[c.at+j]+=data[c.reverse?c.frames-1-j:j]*gain;
        }
      }
      assert.deepEqual(plane(out,ch),ref);
    }
  }
}
assert.deepEqual([...plane(mono)],before);assert.deepEqual([...plane(stereo,1)],stereoBefore);
console.log('PASS region audio: validation, immutable sources, cuts, overlap, multichannel, cache, gain, fades, reversal, split/reload');
