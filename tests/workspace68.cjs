'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),dir=require('./stage-dir.cjs');
(async()=>{
  const browser=await chromium.launch({channel:process.env.RAPSYNC_BROWSER||'msedge',headless:true,args:['--mute-audio']});
  try{
    const page=await browser.newPage({viewport:{width:1600,height:960},offline:true,deviceScaleFactor:1.25});
    const errors=[];page.setDefaultTimeout(8500);page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      navigator.mediaDevices.enumerateDevices=async()=>[];
      navigator.mediaDevices.getUserMedia=async()=>{throw Error('Hardware not used')};
    });
    await page.goto(pathToFileURL(path.join(dir,'合拍.html')).href,{timeout:90000});
    await page.waitForFunction(()=>!$('record').disabled);
    await page.evaluate(()=>{
      newSession('home');
      const buffer=ac.createBuffer(1,8*48000,48000);
      setSong({title:'布局测试',artist:'Fixture',bpm:90,time:0,raw:'[00:00.00]第一行\n[00:03.00]第二行',duration:8,demo:false,tracks:[
        track('轨道一','主唱',buffer),track('轨道二','和声',buffer),track('三','主唱',buffer)]});
      resetProjectHistory();recordPanel(0);window.originalCam=$('roomCamera');window.originalInput=$('micDevice');
    });
    const key=x=>page.keyboard.press(x),pick=i=>key('Alt+'+(i+1)),at=s=>page.locator(s),wait=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
    const pane=k=>at('[data-pane68="'+k+'"]'),split=z=>at('[data-split68="'+z+'"]');
    const saved=()=>page.evaluate(()=>studioPreference('workspace.68',{}));
    const assertRoom=async()=>assert.strictEqual(await page.evaluate(()=>room.active&&originalCam===$('roomCamera')&&originalInput===$('micDevice')&&$('roomLanes').clientHeight>45&&$('rulerArea').clientWidth>80),true);
    await key('Alt+0');await wait();await assertRoom();await key('Escape');
    assert.equal(await at('#recordRoom').getAttribute('data-dock68'),null);
    await pick(1);await wait();await assertRoom();
    await at('[data-tab68="setup"]:visible').click();assert.ok(await at('#takeRole').isVisible());
    await at('[data-tab68="input"]:visible').click();
    const before=await pane('input').boundingBox();
    const drag=async(src,x,y,cancel=false)=>{
      const a=await src.boundingBox();assert.ok(a);
      await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
      await page.mouse.move(x,y,{steps:6});await wait();if(cancel)await key('Escape');await page.mouse.up();await wait();
    };
    await drag(split('left'),before.x+before.width+76,410);
    const resized=await pane('input').boundingBox();assert.ok(resized.width-before.width>55);
    await drag(split('left'),560,400,true);assert.equal((await pane('input').boundingBox()).width,resized.width);
    await drag(at('[data-tab68="setup"]:visible'),1500,340);
    assert.equal(await pane('setup').getAttribute('data-zone68'),'right');await assertRoom();
    await key('Alt+w');await at('[data-wcmd="lock"]').click();assert.equal(await split('left').isVisible(),false);
    await at('[data-wcmd="lock"]').click();await at('[data-pos68="mix"]').selectOption('bottom');
    await at('[data-rate68="smooth"]').click();await key('Escape');
    assert.equal(await page.evaluate(()=>motionMode68),'smooth');await assertRoom();
    await at('[data-pane68="mix"] [data-tools68="full"]').click();assert.equal(await at('.rs-session').isVisible(),false);
    await key('Escape');await assertRoom();
    await at('[data-pane68="mix"] [data-tools68="hide"]').click();assert.equal(await at('.bank68').isVisible(),false);
    await pick(3);await wait();
    assert.equal(await at('.channel68').count(),3);
    await at('.channel68 [data-channel68="solo"]').first().click();assert.equal(await page.evaluate(()=>state.tracks[0].solo),true);
    await at('#roomUndo').click();await wait();assert.equal(await page.evaluate(()=>state.tracks[0].solo),false);
    await at('.channel68 input').first().evaluate(t=>{t.value='61';t.dispatchEvent(new Event('input'));t.dispatchEvent(new Event('change'))});
    assert.equal(await page.evaluate(()=>state.tracks[0].volume),.61);await at('#roomUndo').click();await wait();
    assert.notEqual(await page.evaluate(()=>state.tracks[0].volume),.61);
    await page.evaluate(()=>{$('countdown').hidden=false;$('countdown').textContent='3'});await wait();
    assert.equal(await at('#count68').isVisible(),true);await page.evaluate(()=>$('countdown').hidden=true);
    await pick(1);await wait();assert.equal((await pane('input').boundingBox()).width,resized.width);
    const snapshot=await saved();
    for(const [width,height] of [[1366,768],[1024,650],[760,520],[390,844],[1600,960]]){
      await page.setViewportSize({width,height});await wait();await assertRoom();
      const ok=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&$('deskButton68').getBoundingClientRect().right<innerWidth&&$('roomExport').getBoundingClientRect().right<=innerWidth+1);
      assert.ok(ok,'overflow '+width);
    }
    assert.deepEqual(await saved(),snapshot);
    assert.equal(await pane('setup').getAttribute('data-zone68'),'right');
    await pick(2);await wait();assert.ok(await at('#desk63').isVisible()&&await at('#cueNow').isVisible());
    await key('Alt+w');await at('[data-wcmd="reset"]').click();await key('Escape');
    const popupWait=page.waitForEvent('popup');
    await at('[data-pane68="cue"] [data-tools68="pop"]').click();
    const popup=await popupWait;
    await popup.waitForFunction(()=>!!document.querySelector('#now')?.textContent);
    await page.evaluate(()=>{roomSeek(3.6);$('cueNow').textContent='<img src=x>纯文本'});
    await popup.waitForFunction(()=>document.querySelector('#now')?.textContent==='<img src=x>纯文本');
    assert.equal(await popup.locator('img,audio,video,script').count(),0);
    await page.evaluate(()=>exitRoom());await page.waitForTimeout(120);assert.ok(popup.isClosed());
    await page.evaluate(()=>recordPanel(0));await wait();await assertRoom();
    assert.ok(await at('#desk63').isVisible());
    const rates=await page.evaluate(()=>{
      const result={};
      for(const hz of [60,90,120,144,165,240]){
        result[hz]=[];
        for(const mode of ['auto','smooth','eco']){
          motionMode68=mode;resetMotion();let n=0;
          for(let frame=0;frame<2*hz;frame++)if(motionFrame68(1000+frame*1000/hz))n++;
          result[hz].push(n);
        }
      }
      motionMode68='auto';resetMotion();return result;
    });
    for(const [hz,counts] of Object.entries(rates)){
      assert.equal(counts[0],2*hz);assert.equal(counts[1],2*hz);assert.ok(Math.abs(counts[2]-120)<=1,JSON.stringify(rates));
    }
    await pick(0);await assertRoom();assert.deepEqual(errors,[]);
    console.log('PASS layouts, pointer/keyboard, cancel, responsive reflow, recovery, mixer with undo, safe cue window, frame scheduling',rates);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
