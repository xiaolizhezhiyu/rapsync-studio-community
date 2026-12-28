'use strict';
// No audio I/O, browser, local library, or microphone. All fixtures are synthetic.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const sr=48000;
function pcm(channels,n,rate=sr){
  const data=Array.from({length:channels},()=>new Float32Array(n));
  return {sampleRate:rate,numberOfChannels:channels,length:n,duration:n/rate,getChannelData:i=>data[i],
    copyToChannel:(src,ch,at=0)=>data[ch].set(src,at)};
}
const src=name=>fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8');
const song={bpm:120,offset:0,score:{starts:[.2,.6,1.4],chords:['C','Dm7','N.C.']}};
const state={duration:12,tracks:[],time:0,key:'C',scale:'major',keySource:'manual'};
const room={active:true,range:[1,4],mic:{ready:true,track:{readyState:'live'}}},projects={session:{}};
const ctx=vm.createContext({state,room,projects,Math,performance,Float32Array,setTimeout,
  clamp:(v,min,max)=>Math.min(max,Math.max(min,v)),ac:{sampleRate:sr,createBuffer:pcm},
  librarySongs:()=>[],activeVocalSong:()=>song,voiceEligible:()=>true,recordingTone:()=>'off',trackFrames:()=>100,$:()=>({open:false})});
const run=expr=>vm.runInContext(expr,ctx);
run(['pitch','autotone','note-dsp','note-editor','session39','tune44'].map(src).join('\n'));
const hz=n=>440*2**((n-69)/12),midi=f=>69+12*Math.log2(f/440);
const close=(a,b,tol=.002)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
const base={enabled:true,strength:100,mode:'scale',scale:'major',key:'C',speed:100};
const fixture={pitch:new Float32Array(350).fill(hz(62.3)),hop:240,confidence:new Float32Array(350).fill(1)};
const curve=cfg=>ctx.toneTargetCurve(fixture,sr,{...base,...cfg});
const natural=curve({blend44:0}),strong=curve({blend44:100}),mix=curve({blend44:50});
close(midi(strong[50]),62);
assert.ok(natural[50]>mix[50]&&mix[50]>strong[50]);close(mix[50],Math.sqrt(natural[50]*strong[50]));
assert.deepEqual(Array.from(curve({strength:0,blend44:72})),Array.from(fixture.pitch));
assert.deepEqual(Array.from(curve({})),Array.from(curve({chord44:0,guard44:0})));
const plan=ctx.tunePlan44(song);
assert.equal(plan.at(.1),null);assert.equal(plan.at(.3).name,'C');assert.equal(plan.at(.62).name,'Dm7');assert.equal(plan.at(1.6),null);
assert.deepEqual(Array.from(ctx.tuneChord44('F♯m7/A').tones),[0,3,7,10]);
assert.equal(ctx.tuneChord44('—'),null);
const follow=curve({chord44:100});
close(midi(follow[3]),62);close(midi(follow[60]),64);close(midi(follow[140]),62);
close(midi(curve({chord44:100,chordOrigin44:.4})[1]),64);
close(midi(curve({chord44:100,palette:'custom',notesMask:4})[60]),62);
close(midi(curve({chord44:100,mode:'midi',events:[{note:65,time:.1,velocity:100}]})[60]),65);
const mapped=ctx.tunePlan44({offset:2,bpm:120,score:{step:4,repeat:true,chords:['D','Em']}});
assert.equal(mapped.at(1),null);assert.equal(mapped.at(4).name,'Em');assert.equal(mapped.at(6).name,'D');
const track={regions:[],offset:0,autoTone:{...base,guard44:5,blend44:42,chord44:45}};
const key=ctx.autoToneSignature(track);track.offset=.7;
assert.notEqual(ctx.autoToneSignature(track),key);track.offset=0;track.autoTone.blend44=43;
assert.notEqual(ctx.autoToneSignature(track),key);
const recipe=ctx.toneRecipe44({guard44:999,chord44:-3,blend44:0});
assert.equal(recipe.guard44,100);assert.ok(!recipe.chord44);assert.equal(recipe.blend44,0);
const edit={a:0,b:24000,kind:'note',base:62.3,note:65,keep:0,amount:100,glide:120};
const eased=kind=>ctx.npCurve(fixture,sr,{localOnly:true},[{...edit,ease44:kind}]).target;
assert.ok(eased('early')[6]>eased('linear')[6]&&eased('linear')[6]>eased('late')[6]);
const piece={at:0,from:500,frames:24000,reverse:true};
const written=ctx.npWritePiece(piece,[{...edit,ease44:'early'}],[]);
assert.equal(ctx.npLocalEdits(JSON.parse(JSON.stringify(written)))[0].ease44,'early');
assert.equal(ctx.npSafeEdits([{...edit,ease44:'invalid'}],24000)[0].ease44,undefined);
assert.equal(ctx.loopBounds46(0,.4,3,4),null);assert.equal(ctx.loopBounds46(0,1,13,4),null);
assert.equal(ctx.loopBounds46(0,1,3,4).rounds,3);assert.equal(ctx.loopBounds46(0,1.1,2,1),null);
const loop={session:projects.session,start:1,end:4,rounds:3,passes:[],roles:['主唱','主唱']};
const take={loop46:loop,mic:room.mic,started:true,end:4};
assert.ok(ctx.loopCan46(take,4,''));assert.ok(!ctx.loopCan46(take,3.8,''));assert.ok(!ctx.loopCan46(take,4,'设备断开'));
loop.stop=true;assert.ok(!ctx.loopCan46(take,4,''));loop.stop=false;
const a={},b={},c={},d={};state.tracks.push(a,b,c,d);loop.passes.push([a,b],[c,d]);
assert.ok(!ctx.loopCan46(take,4,''));
const groups=ctx.loopGroups46(loop);assert.equal(groups.length,2);assert.equal(groups[0].candidates[1],c);assert.equal(groups[1].candidates[0],b);
loop.passes.pop();projects.session={};assert.ok(!ctx.loopCan46(take,4,''));
(async()=>{
  const input=pcm(1,sr),x=input.getChannelData(0);
  for(let i=0;i<x.length;i++)x[i]=.3*Math.sin(i*2*Math.PI*227/sr);
  const label=ctx.tuneMeter44({a:x.subarray(0,4096)});assert.match(label,/A♯3/);assert.match(label,/音分/);
  // Simulate voiced edges bracketing a clipped fricative. The synthesis
  // windows must never bleed into this protected interval.
  const info=await ctx.toneAnalysis(input);
  info.friction.fill(1,60,75);
  const rendered=await ctx.autoToneRender(input,{...base,guard44:100,blend44:100});
  assert.deepEqual(rendered.getChannelData(0).slice(60*240,75*240),x.slice(60*240,75*240));
  assert.notDeepEqual(rendered.getChannelData(0).slice(2000,7000),x.slice(2000,7000));
  const manual=await ctx.npRenderClip(input,info,{localOnly:true,guard44:100},[{...edit,base:57.54,note:59}]);
  assert.deepEqual(manual.getChannelData(0).slice(60*240,75*240),x.slice(60*240,75*240));
  assert.equal(info.pitch.length,200);assert.ok(rendered.getChannelData(0).every(Number.isFinite));
  console.log('PASS 4.4 contour morph, chord clock, MIDI, masks, glide, protection, live pitch, 4.6 loop boundaries, project changes and dual-input isolation');
})().catch(e=>{console.error(e.message);process.exitCode=1});
