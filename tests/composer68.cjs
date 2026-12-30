'use strict';
// Generated test signals only. Physical audio and the network are disabled.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),dir=require('./stage-dir.cjs');
(async()=>{
 const b=await chromium.launch({channel:process.env.RAPSYNC_BROWSER||'msedge',headless:true,args:['--mute-audio']});
 try{
  const p=await b.newPage({viewport:{width:1370,height:850},offline:true}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(9000);
  await p.addInitScript(()=>{navigator.mediaDevices.enumerateDevices=async()=>[];navigator.mediaDevices.getUserMedia=async()=>{throw Error('No devices')}});
  await p.goto(pathToFileURL(path.join(dir,'合拍.html')).href,{timeout:60000});
  await p.waitForFunction(()=>!$('record').disabled);
  const result=await p.evaluate(async()=>{
    const check=(a,m)=>{if(!a)throw Error(m)};
    newSession('home');
    const bed=track('数值测试','伴奏',ac.createBuffer(1,48000*4,48000));
    setSong({title:'合成测试',artist:'QA',tracks:[bed],duration:8,time:0,raw:'',bpm:120,freeTimeline:true,demo:false});
    resetProjectHistory();
    const sample=ac.createBuffer(2,24000,48000);sample.getChannelData(1).fill(.15);
    const one={p:60,t:0,d:240,v:104};
    for(const kind of Object.keys(scoreVoices)){
      const pattern={...scoreDefault(kind),bars:1,notes:kind==='drums'?scoreKit.map(([p],i)=>({p,t:120*i,d:115,v:86})):[one]};
      const out=await scoreRender(pattern,0,sample);
      const pcm=out.getChannelData(1);check(out.length===96000&&pcm.some(n=>n>.01)&&pcm.every(n=>Number.isFinite(n)&&Math.abs(n)<.93),'render '+kind);
      if(kind==='sample')check(out.getChannelData(0).every(v=>v===0),'stereo preserved');
      const bytes=new Uint8Array(await midiWrite68(pattern,120).arrayBuffer());
      const read=midiRead68(bytes,1,kind==='drums');
      check(read.notes.length===pattern.notes.length&&read.notes.every((n,i)=>Object.keys(one).every(k=>n[k]===pattern.notes[i][k])),'MIDI '+kind);
      let rejected=false;try{midiRead68(bytes.slice(0,-2))}catch{rejected=true}check(rejected,'truncated MIDI');
    }
    const sustained=new Uint8Array([77,84,104,100,0,0,0,6,0,1,0,1,1,224,77,84,114,107,0,0,0,20,0,144,61,80,0,176,64,127,60,128,61,0,60,176,64,0,0,255,47,0]);
    check(midiRead68(sustained).notes[0].d===120,'pedal');
    const x={...scoreDefault('sample'),bars:1,notes:[one],loop:true,reverse:true,root:65,repeat:2};
    const wave=await scoreRender(x,0,sample),tr=scoreCommit(x,sample,wave,0,null);
    const saved=await projectBlob(),decoded=await readProjectData(saved);
    const copy=decoded.tracks.at(-1);check(copy.score68.root===65&&copy.score68.loop&&copy.scoreSample68.length===24000&&Math.abs(copy.scoreSample68.getChannelData(1)[10]-.15)<.00001,'sample round trip');
    check(tr.buffer.length===192000,'repeats');
    tr.locked=true;check(!scoreWritable(tr),'lock');tr.locked=false;
    historyUndo();check(state.tracks.length===1,'undo');
    historyRedo();check(state.tracks[1].score68.repeat===2,'redo');
    scoreEditor68();return {voices:Object.keys(scoreVoices).length,sampleFrames:copy.scoreSample68.length};
  });
  const click=sel=>p.locator(sel).first().click(),x=await p.locator('#sqPaper').boundingBox(),y=await p.locator('[data-pitch68="60"]').boundingBox();
  await p.mouse.click(x.x+13,y.y+8);
  assert.equal(await p.evaluate(()=>composer68.x.notes[0].p),60);
  const drag=async(sel,dx,dy)=>{const a=await p.locator(sel).first().boundingBox();await p.mouse.move(a.x+a.width/2,a.y+a.height/2);await p.mouse.down();await p.mouse.move(a.x+a.width/2+dx,a.y+a.height/2+dy,{steps:5});await p.mouse.up()};
  await drag('[data-resize68]',75,0);
  assert.ok(await p.evaluate(()=>composer68.x.notes[0].d>120));
  await drag('[data-sqn]',78,-22);assert.equal(await p.evaluate(()=>composer68.x.notes[0].p),61);
  await click('#sqDuplicate');assert.equal(await p.locator('.sqEvent').count(),2);await click('#sqUndo');
  assert.equal(await p.locator('.sqEvent').count(),1);await click('#sqRedo');
  await p.selectOption('#sqVoice','drums');
  const a=await p.locator('#sqPaper').boundingBox();await p.mouse.click(a.x+15,a.y+12);
  assert.equal(await p.evaluate(()=>composer68.x.notes[0].p),36);
  await click('#sqApply');await p.waitForFunction(()=>!$('panel').open);
  assert.equal(await p.evaluate(()=>state.tracks.at(-1).score68.kind),'drums');
  await p.evaluate(()=>scoreEditor68(state.tracks.at(-1)));await click('#sqApply');await p.waitForFunction(()=>!$('panel').open);
  assert.equal(await p.evaluate(()=>state.tracks.length),3);
  await p.evaluate(()=>{scoreEditor68();composer68.recording=true;composer68.playing=true;composer68.start=ac.currentTime;composer68.duration=4;
    midiMessage({data:[144,64,97]});midiMessage({data:[176,64,127]});midiMessage({data:[128,64,0]});
    if(composer68.x.notes.length)throw Error('premature note off');midiMessage({data:[176,64,0]})});
  assert.equal(await p.evaluate(()=>composer68.x.notes[0].v),97);
  for(const [width,height] of [[390,844],[768,520],[1366,768]]){
    await p.setViewportSize({width,height});await p.waitForTimeout(80);
    assert.ok(await p.evaluate(()=>$('sqApply').getBoundingClientRect().right<innerWidth+1&&$('sqScroll').clientHeight>=85),'layout '+width);
  }
  p.once('dialog',d=>d.dismiss());await p.locator('#close').click();
  assert.ok(await p.evaluate(()=>!!composer68&&$('panel').open),'keep unsaved draft');
  p.once('dialog',d=>d.accept());await p.locator('#close').click();await p.waitForFunction(()=>!composer68);assert.deepEqual(errors,[]);
  console.log('PASS composer, MIDI, sampler, drum grid, edit/resize, undo, sustain, bounded window, save/reopen',result);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
