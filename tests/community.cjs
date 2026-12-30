'use strict';
// A new, disposable profile with no microphone, speaker output or network.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const dir=require('./stage-dir.cjs');
(async()=>{
  const browser=await chromium.launch({channel:process.env.RAPSYNC_BROWSER||'msedge',headless:true,args:['--mute-audio']});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:820},offline:true,permissions:[]});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.goto(pathToFileURL(path.join(dir,'合拍.html')).href);
    await page.waitForFunction(()=>typeof state!=='undefined'&&!$('record').disabled);
    assert.deepEqual(await page.evaluate(()=>[demo.library.length,profiles.length,state.tracks.map(t=>t.role),state.freeTimeline]),
      [0,26,['主唱','和声','Ad-lib'],true]);
    await page.click('#welcomeRecord');
    await page.waitForFunction(()=>room.active&&room.rows.filter(row=>row.track).length===3);
    assert.equal(await page.evaluate(()=>room.captureTrack===state.tracks[0].id),true);
    await page.evaluate(()=>exitRoom());
    await page.click('#welcomeImport');
    // Two seconds of silent PCM. No fixtures or personal data are read.
    const bytes=Buffer.alloc(44+32000*2);
    bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);
    bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);
    bytes.writeUInt32LE(16000,24);bytes.writeUInt32LE(32000,28);
    bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);
    bytes.write('data',36);bytes.writeUInt32LE(bytes.length-44,40);
    await page.setInputFiles('#musicFile',{name:'community-smoke.wav',mimeType:'audio/wav',buffer:bytes});
    await page.click('#load');
    await page.waitForFunction(()=>!$('panel').open&&state.tracks[0]?.role==='伴奏');
    assert.deepEqual(await page.evaluate(()=>[state.tracks.length,state.title,Math.round(state.duration)]),[1,'community-smoke',2]);
    await page.click('#importBtn');
    await page.click('#demoBtn');
    await page.waitForFunction(()=>state.freeTimeline&&state.tracks.length===3&&!$('panel').open);
    assert.deepEqual(errors,[]);
    console.log('PASS empty library, three recording lanes, local WAV import and blank project');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
