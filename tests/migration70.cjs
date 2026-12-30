'use strict';
// Build the input at runtime with an actual earlier community release.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),dir=require('./stage-dir.cjs');
(async()=>{
  const b=await chromium.launch({channel:process.env.RAPSYNC_BROWSER||'msedge',headless:true,args:['--mute-audio']});
  try{
    const p=await b.newPage({offline:true,permissions:[]}),errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const open=async f=>{
      await p.goto(pathToFileURL(f).href,{timeout:60000});
      await p.waitForFunction(()=>!$('record').disabled&&state.tracks.length>0);
    };
    await open(path.resolve(process.argv[2]||path.join(dir,'../6.1.4/合拍.html')));
    const bytes=await p.evaluate(async()=>{
      newSession('home');
      const buf=ac.createBuffer(2,12000,48000);buf.getChannelData(1)[234]=.37;
      const t=track('Legacy test','主唱',buf,.65,false,.375);t.pan=-.2;t.profile='dry';
      setSong({title:'Migration test',artist:'QA',tracks:[t],duration:8,time:0,raw:'',bpm:114,freeTimeline:true,demo:false});
      return Array.from(new Uint8Array(await (await projectBlob()).arrayBuffer()));
    });
    await open(path.join(dir,'合拍.html'));
    const result=await p.evaluate(async data=>{
      const old=await readProjectData(new Blob([Uint8Array.from(data)]));
      await applyProjectData(old);
      const x={...scoreDefault('drums'),bars:1,notes:[{p:36,t:0,d:60,v:45}]};
      scoreCommit(x,null,await scoreRender(x,0,null),0,null);
      const saved=await projectBlob(),reloaded=await readProjectData(saved);
      const [t,drum]=reloaded.tracks;
      return {title:reloaded.info.title,tempo:reloaded.info.bpm,tracks:reloaded.tracks.length,
        channels:t.buffer.numberOfChannels,frames:t.buffer.length,offset:t.offset,pan:t.pan,level:t.volume,
        max:t.buffer.getChannelData(1)[234],min:t.buffer.getChannelData(0)[234],kind:drum.score68.kind};
    },bytes);
    assert.ok(Math.abs(result.max-.37)<.00001&&result.min===0,JSON.stringify(result));
    delete result.max;delete result.min;
    assert.deepEqual(result,{title:'Migration test',tempo:114,tracks:2,channels:2,frames:12000,offset:.375,pan:-.2,level:.65,kind:'drums'});
    assert.deepEqual(errors,[]);console.log('PASS legacy project, stereo PCM, offsets, pan, gain, tempo, new instrument, reopen');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
