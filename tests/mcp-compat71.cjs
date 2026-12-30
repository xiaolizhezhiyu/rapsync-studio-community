'use strict';
// Older producer and assistant plans remain valid inputs to the new renderer.
const {chromium}=require('playwright'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),dir=require('./stage-dir.cjs');
(async()=>{
  const browser=await chromium.launch({channel:process.env.RAPSYNC_BROWSER||'msedge',headless:true,args:['--mute-audio']});
  try{
    const page=await browser.newPage({offline:true,viewport:{width:1240,height:880}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      navigator.mediaDevices.enumerateDevices=async()=>[];
      navigator.mediaDevices.getUserMedia=async()=>{throw Error('QA only')};
    });
    await page.goto(pathToFileURL(path.join(dir,'合拍.html')).href,{timeout:90000});
    await page.waitForFunction(()=>typeof matchMix71==='function'&&!$('record').disabled);
    const result=await page.evaluate(async()=>{
      let count=0;
      function check(ok,msg){if(!ok)throw Error(msg);count++}
      async function deny(action,why){
        try{await action()}catch{count++;return}
        throw Error(why);
      }
      newSession('home');
      const sr=48000,b=ac.createBuffer(1,8*sr,sr),d=b.getChannelData(0);
      for(let i=0;i<d.length;i++){
        const t=i/sr;
        d[i]=t%1<.83?(.09+.022*Math.sin(13*t))*(Math.sin(1198*t)+.29*Math.sin(2396*t)+.14*Math.sin(7777*t)):0;
      }
      const pad=track('QA bed','伴奏',ac.createBuffer(1,b.length,sr)),voice=track('QA lead','主唱',b,.8);
      setSong({title:'兼容测试',artist:'本机',tracks:[pad,voice],duration:8,bpm:105,key:'C',scale:'major',time:2.4,raw:'',demo:false});
      state.vocalPlan={enabled:false,players:[],rows:[{start:0,kind:'verse'},{start:2,kind:'chorus'},{start:4,kind:'verse'},{start:6,kind:'chorus'}]};
      const current=()=>state.tracks[1];
      resetProjectHistory();mcpGrant('edit');
      const call=(name,fields={})=>mcpExecute('hepai_'+name,{session:mcpLocal.session,...fields});
      const lane=(name,fields={})=>call(name,{trackId:current().id,...fields});
      const render=()=>lane('mix_render',{stage:'track',start:0,end:8});
      const compare=planId=>lane('mix_compare',{start:0,end:8,planId,includeMix:true});
      const checkPrint=async p=>{const now=(await render()).metrics;
        check(Math.abs(now.lufs-p.after.lufs)<.05&&Math.abs(now.truePeakDb-p.after.truePeakDb)<.05,'old plan parity')};
      const legacy=await lane('mix_propose',{goal:'forward'});
      const old=await compare(legacy.proposalId);
      check(old.change.lufs>1&&old.change.lufs<2.5,'legacy proposal is audible in preview');
      const applied=await call('mix_apply',{proposalId:legacy.proposalId});
      check(applied.applied,'legacy application');await checkPrint(old);await call('undo');
      const grouped=await lane('assistant_plan',{request:'主歌靠前，第二段副歌清晰'});
      const a={planId:grouped.planId,confirm:true,all:true};
      await deny(()=>call('assistant_apply',{...a,steps:[1]}),'cannot mix all with steps');
      await deny(()=>call('assistant_apply',{...a,all:false}),'all must be explicitly true');
      await deny(()=>call('assistant_apply',{...a,confirm:false}),'missing confirmation');
      const before=await compare(grouped.planId);
      const chosen=await call('assistant_apply',a);
      check(chosen.steps.length===grouped.steps.length&&chosen.steps.length>1&&editHistory.past.length===1,'exactly one history row');
      await checkPrint(before);await call('undo');
      check(!current().automation&&editHistory.past.length===0,'undo whole group');
      await call('redo');check(!!current().automation,'redo whole group');await call('undo');
      const multi=await lane('mix_propose',{goal:'variants'});
      await deny(()=>compare(multi.proposalId),'must not flatten several scenes into one strip');
      const v=await lane('assistant_plan',{request:'人声靠前，声音清晰'});
      const rack=await lane('rack_preview',{basePlanId:v.planId,operations:[{op:'strip',pan:16}]});
      const expected=await compare(rack.planId);
      const receipt=await call('mix_commit',{planId:rack.planId,confirm:true});
      check(receipt.applied&&receipt.verification.status==='verified'&&current().pan===16&&current().volume>.8,'assistant to chain');
      await checkPrint(expected);await call('undo');
      const r=await lane('rack_preview',{operations:[{op:'strip',pan:18}]});
      await compare(r.planId);
      const receiptPending=call('mix_commit',{planId:r.planId,confirm:true});
      check(current().pan===18,'synchronous commit boundary');
      mcpGrant('read');
      const interrupted=await receiptPending;
      check(interrupted.applied&&interrupted.verification.status==='interrupted'&&!interrupted.track,'post-write grant revocation');
      check(current().pan===18&&editHistory.past.length===1,'no duplicated edits');
      await deny(()=>call('undo'),'read grant cannot cross new session');
      mcpGrant('edit');await deny(()=>call('undo'),'re-grant cannot undo another session');
      historyUndo();
      const sameTime=await lane('rack_preview',{operations:[{op:'strip',pan:20}]});
      await compare(sameTime.planId);
      const skip=await call('mix_commit',{planId:sameTime.planId,confirm:true,verifyRender:false});
      check(skip.applied&&skip.verification.status==='skipped','explicit verification skip');
      await call('undo');
      const probe=await lane('rack_preview',{operations:[{op:'strip',pan:14}]});
      await compare(probe.planId);mixPlans71.get(probe.planId).observed.rows[0].expected.lufs+=1;
      const mismatch=await call('mix_commit',{planId:probe.planId,confirm:true});
      check(mismatch.applied&&mismatch.verification.status==='different'&&!mismatch.verification.tracks[0].matches,'detected drift');
      await call('undo');mcpGrant('off');
      analysisPanel();return {checks:count};
    });
    await page.locator('#reviewRun71').click();
    await page.waitForFunction(()=>!$('reviewRun71').disabled);
    if(process.env.MCP71_SCREEN)await page.screenshot({path:path.join(dir,'mix71-full.png')});
    assert.deepEqual(errors,[]);console.log('PASS MCP compatibility, group apply, multi-scene guard, verification boundary',result);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
