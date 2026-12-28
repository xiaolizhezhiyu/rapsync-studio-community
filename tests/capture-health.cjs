'use strict';
// Silent synthetic blocks. Test discontinuities, device session rollover, a
// local project round trip, and the actual dry-take controls in offline Edge.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const dir=require('./stage-dir.cjs');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']});
  try{
    const p=await browser.newPage({offline:true,viewport:{width:1366,height:800}});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000);
    await p.addInitScript(()=>{
      navigator.mediaDevices.enumerateDevices=async()=>[];
      navigator.mediaDevices.getUserMedia=async()=>{throw Error('No physical input')};
    });
    await p.goto(pathToFileURL(path.join(dir,'合拍.html')).href,{timeout:90000});
    await p.waitForFunction(()=>typeof state!=='undefined'&&!$('record').disabled);
    const report=await p.evaluate(async()=>{
      const sr=48000,start=20200,shift=8832,frames=sr*3;
      const packet=(first,last,b=true)=>({frame:start+shift+first,a:new Float32Array(last-first),
        b:b?new Float32Array(last-first):null});
      const io={input:2,output:7,xruns:27,gaps:9,drops:19};
      const t={chunks:[packet(-400,27800),packet(24000,48000),packet(48000,48960,false),
        packet(48960,frames+500)],startFrame:start,captureShift:shift,ioStart:io,ioEnd:io};
      const a=captureReport(t,frames,0),b=captureReport(t,frames,1);
      const swapped=captureReport({...t,chunks:t.chunks.slice().reverse()},frames,1);
      const edge=captureReport({...t,chunks:[packet(240,frames-480)]},frames,0);
      const monitor=captureReport({...t,ioEnd:{...io,xruns:29}},frames,0);
      const hardware=captureReport({...t,ioEnd:{...io,drops:499,gaps:10}},frames,0);
      const replacement=captureDelta(io,{...io,gaps:0,drops:0,input:3});
      const wrap=captureDelta({...io,xruns:0xffffffff},{...io,xruns:1});
      const bad=[{...b,first:-1},{...a,rate:0},{...b,missing:frames+1},{...a,io:{...a.io,gaps:'3'}},null,{}];
      const statuses=[a,b,monitor,hardware].map(takeHealthStatus);
      const checks={silent:a.missing===0,gap:b.first===sr&&b.missing===960&&b.longest===960,
        order:JSON.stringify(b)===JSON.stringify(swapped),edges:edge.first===0&&edge.missing===720&&edge.longest===480,
        monitor:monitor.io.xruns===2&&!monitor.io.gaps,hardware:hardware.io.drops===480&&hardware.io.gaps===1,
        route:replacement.inputChanged&&!replacement.drops&&!replacement.gaps,wrap:wrap.xruns===2,
        sanitized:bad.every(x=>!safeCaptureReport(x))};
      newSession();
      const buffer=assembleDry(t,frames,1),tracks=['伴奏','主唱','和声'].map(role=>track(role,role,buffer,.65));
      setSong({title:'离线连续性检查',artist:'工作站',tracks,duration:3,time:0,raw:'',bpm:95,key:'C',scale:'major'});
      state.takes=[b,monitor,a,undefined].map((captureReport,i)=>({track:tracks[i%2+1],captureReport,
        route:'pair',channel:i%2,serial:i+1,batch:1,latencyMs:184}));
      resetProjectHistory();
      const entry=await saveLocalProject({kind:'take'});
      const {blob}=await projectIO('Open',{id:entry.id,expected:entry.updated});
      const project=await readProjectData(blob);
      await applyProjectData(project);
      checks.reopened=state.takes.length===4&&state.takes[0].captureReport?.first===sr&&
        state.takes[1].captureReport?.io.xruns===2&&!state.takes[3].captureReport;
      takesPanel();return {checks,statuses};
    });
    assert.deepEqual(report.statuses,['ok','input','monitor','input']);
    for(const [name,ok] of Object.entries(report.checks))assert.equal(ok,true,name);
    assert.deepEqual(await p.locator('.takeHealth').evaluateAll(els=>els.map(el=>el.dataset.health)),['input','monitor','ok']);
    const button=p.locator('[data-take-gap="0"]');
    await button.click();
    await p.waitForFunction(()=>Math.abs(document.querySelector('.take audio').currentTime-.5)<.002);
    assert.equal(await p.locator('.take audio').first().evaluate(a=>a.paused),true);
    for(const width of [1366,390]){
      await p.setViewportSize({width,height:800});
      await p.waitForTimeout(130);
      assert.equal(await p.locator('.takeHealth').evaluateAll(els=>els.every(e=>e.scrollWidth<=e.clientWidth+1)),true);
      await p.locator('#panel').screenshot({path:path.join(dir,'capture-'+width+'.png')});
    }
    assert.deepEqual(errors,[]);
    report.seekPaused=true;report.widths=[1366,390];report.ok=true;
    fs.writeFileSync(path.join(dir,'capture-health.json'),JSON.stringify(report,null,2));console.log(report);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
