'use strict';
// Speech-like harmonic/noise probes only. No devices, external network or playback.
const {chromium}=require('playwright'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),dir=require('./stage-dir.cjs');
(async()=>{
  const browser=await chromium.launch({channel:process.env.RAPSYNC_BROWSER||'msedge',headless:true,args:['--mute-audio']});
  try{
    const page=await browser.newPage({offline:true,viewport:{width:1300,height:940}}),errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    await page.addInitScript(()=>{
      navigator.mediaDevices.enumerateDevices=async()=>[];
      navigator.mediaDevices.getUserMedia=async()=>{throw Error('test has no input devices')};
    });
    await page.goto(pathToFileURL(path.join(dir,'合拍.html')).href,{timeout:90000});
    await page.waitForFunction(()=>typeof matchMix71==='function'&&!$('record').disabled);
    const result=await page.evaluate(async()=>{
      let checks=0;
      const check=(v,why)=>{if(!v)throw Error(why);checks++};
      const close=(x,y,tol=.03)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<tol;
      async function fail(p,desc,pattern=null){
        try{await p()}catch(e){if(pattern&&!pattern.test(e.message))throw Error(desc+': '+e.message);checks++;return}
        throw Error('accepted '+desc);
      }
      const sr=48000,offset=1.25,end=7.25;
      const wave=ac.createBuffer(1,sr*6,sr),ref=ac.createBuffer(1,wave.length,sr),bed=ac.createBuffer(2,sr*9,sr);
      const a=wave.getChannelData(0),b=ref.getChannelData(0);
      let seed=347,phi=0;
      for(let i=0;i<a.length;i++){
        const t=i/sr,phase=t%(1/3);
        phi+=2*Math.PI*(144+6*Math.sin(t*8.2)+2*Math.cos(t*19))/sr;
        seed=(Math.imul(1664525,seed)+1013904223)>>>0;
        const n=(seed/4294967296-.5)*.006;
        const env=Math.min(1,phase*110,(1/3-phase)*80)*(.75+.19*Math.sin(11*t));
        const low=.085*Math.sin(phi)+.045*Math.sin(2*phi)+.027*Math.sin(3*phi);
        const mid=.024*Math.sin(6*phi+.18)+.021*Math.sin(10*phi);
        const upper=.011*Math.sin(17*phi)+.009*Math.sin(23*phi)+.005*Math.sin(47*phi)+n;
        a[i]=(low+mid+upper)*env;
        b[i]=(t<3?low*.76+mid+upper*1.52:low*.84+mid*.92+upper*1.38)*env;
      }
      for(let i=0;i<bed.length;i++){
        bed.getChannelData(0)[i]=.062*Math.sin(i*.0111);
        bed.getChannelData(1)[i]=.067*Math.sin(i*.01113);
      }
      const stem=track('底 · 测试','伴奏',bed,.7,false,0),take=track('主唱 · 合成探针','主唱',wave,1,false,offset);
      const guide=track('导音 <测试>','主唱',ref,.11,true,offset);
      guide.guide=true;guide.mute=true;take.profile='dry';
      newSession('home');
      setSong({tracks:[stem,take,guide],title:'MCP 7.1 regression',artist:'QA',raw:'',duration:9,bpm:110,
        key:'C',scale:'major',time:2.5,demo:false});
      state.takes=[{track:take,serial:7,batch:4}];state.vocalPlan=null;
      resetProjectHistory();
      const target=()=>state.tracks[1],reference=()=>state.tracks[2];
      const call=(s,args={})=>mcpExecute('hepai_'+s,{session:mcpLocal.session,...args});
      const status=()=>mcpExecute('hepai_status',{});
      const lane=(s,args={})=>call(s,{trackId:target().id,...args});
      const preview=(operations,extra={})=>lane('rack_preview',{operations,...extra});
      const read=(stage,args={})=>lane('mix_render',{stage,start:offset,end,...args});
      const compare=(planId,args={})=>lane('mix_compare',{planId,referenceTrackId:reference().id,start:offset,end,includeMix:true,...args});
      const save=p=>call('mix_commit',{planId:p.planId,confirm:true});
      const fit=(args={})=>lane('mix_match',{referenceTrackId:reference().id,start:offset,end,...args});
      const raw=a.slice(),rev=projects.session.rev;
      mcpGrant('read');
      const service=await status();
      check(service.version==='7.1.0'&&Object.keys(mcpNames).length===43,'release tool count');
      check(service.suggestedTrackId===take.id&&service.tracks[1].takeSerial===7&&service.tracks[1].takeBatch===4,'actual lead take');
      check(service.referenceTrackIds.join(',')===String(guide.id)&&!service.tracks[2].routed,'guide role');
      guide.mute=false;guide.solo=true;
      const soloGuide=await status();
      check(soloGuide.suggestedTrackId===take.id&&!soloGuide.tracks[1].monitorAudible&&!soloGuide.tracks[2].routed&&
        soloGuide.tracks[2].monitorAudible,'separate export and monitor when guide soloed');
      guide.mute=true;guide.solo=false;
      const second=track('another lead','主唱',wave,1,false,offset);state.tracks.push(second);
      const ambiguous=await status();
      check(ambiguous.suggestedTrackId===null&&ambiguous.selectionReason==='multiple-leads','do not guess between leads');
      room.selectedClip={track:second.id,id:1};check((await status()).suggestedTrackId===second.id,'explicit selection');
      room.selectedClip=null;state.tracks.pop();
      const cat=await call('rack_catalog'),eq=await call('rack_catalog',{type:'eq'});
      check(cat.total>=30&&cat.maxDevices===16&&eq.params.find(x=>x.key==='freq').min>0,'real device parameter schemas');
      const original=await lane('rack_get');
      check(!original.rack.devices.length&&original.source==='dry','empty dry chain');
      const d=await read('dry'),s=await read('track'),m=await read('mix');
      check(d.metrics.lufs<-5&&d.metrics.lufs>-55&&d.metrics.activeSec>5,'measured dry');
      check(close(d.metrics.lufs,s.metrics.lufs)&&s.metrics.widthPct===0&&s.metrics.correlation===1,'dry pass-through');
      const exact={},master=await mixAudio(offset,end,true,exact),meter=await listeningMeter.inspect(master);
      check(close(m.metrics.lufs,meter.loudness)&&close(m.metrics.truePeakDb,meter.peakDb)&&
        close(m.metrics.preLimiterPeakDb,exact.rawTruePeakDb)&&m.metrics.guidesExcluded,'export meter parity');
      const silent=(await read('dry',{start:0,end:1})).metrics;
      check(silent.silent&&silent.lufs===null&&silent.bandsDb===null,'silence is not -Infinity');
      const operations=[{op:'clear'},{op:'add',type:'eq',params:{freq:315,mid:-3,high:1.5}},
        {op:'add',type:'filter',params:{hp:85}},{op:'move',index:1,to:0},{op:'set',index:0,enabled:false},
        {op:'chain',mix:90,output:-1,name:'QA rack'},{op:'strip',volume:.74,pan:9}];
      let p=await preview(operations);
      check(p.rack.devices.map(d=>d.type).join(',')==='filter,eq'&&!p.rack.devices[0].enabled,'chain order and bypass');
      const q=await preview([{op:'remove',deviceId:p.rack.devices[0].id},{op:'set',index:0,params:{high:3}}],{basePlanId:p.planId});
      check(q.rack.devices.length===1&&q.rack.devices[0].params.high===3,'chained candidate');
      check((await lane('rack_get',{planId:p.planId})).rack.devices.length===2&&!take.rack,'independent sibling');
      const measured=await compare(p.planId);
      check(measured.mix.after.targetRouted&&measured.after.lufs<measured.before.lufs-1&&measured.afterMinusReference.bandsDb,'measured dual pass');
      check(!JSON.stringify(measured).includes('getChannelData')&&JSON.stringify(measured).length<8000,'numeric summary only');
      const rr=await compare(q.planId,{againstPlanId:p.planId,referenceGainDb:-3});
      check(close(rr.before.lufs,measured.after.lufs)&&close(rr.reference.lufs+3,measured.reference.lufs,.1),'two drafts and reference trim');
      check(!state.playing&&!state.recording&&projects.session.rev===rev&&!editHistory.past.length,'read operations do not mark dirty');
      await fail(()=>save(p),'read-only commit',/只读/);
      await fail(()=>preview([{op:'set',index:1,params:{high:1000}}],{basePlanId:p.planId}),'knob bound',/范围/);
      await fail(()=>preview([{op:'add',type:'__proto__'}]),'invalid device');
      await fail(()=>preview([{op:'add',type:'eq',params:{file:'x'}}]),'unknown parameter');
      await fail(()=>preview([{op:'strip',volume:1.8}]),'gain range');
      await fail(()=>preview([{op:'clear'}],{revision:rev+1}),'wrong revision');
      await fail(()=>call('rack_preview',{trackId:guide.id,operations:[{op:'clear'}]}),'guide write');
      await fail(()=>read('track',{end:offset}),'empty time window');
      await fail(()=>read('wet'),'unknown stage');
      await fail(()=>read('mix',{start:0,end:3601}),'unbounded render');
      await fail(()=>lane('mix_compare',{referenceTrackId:take.id}),'self reference');
      await fail(()=>fit({start:0,end:1}),'never jump to another phrase',/重叠/);
      await fail(()=>fit({referenceTrackId:stem.id}),'instrument reference',/人声/);
      await fail(()=>lane('mix_match',{referenceTrackId:guide.id,sections:[{}]}),'incomplete section');
      await fail(()=>lane('mix_match',{referenceTrackId:guide.id,sections:[{start:1,end:3},{start:2.9,end:4}]}),'overlapping sections');
      await fail(()=>fit({passes:5}),'passes');
      const limit=Array.from({length:16},()=>({op:'add',type:'eq'}));
      check((await preview(limit)).rack.devices.length===16,'16-device chain');
      await fail(()=>preview([...limit,limit[0]]),'seventeenth device');
      check((await call('mix_discard',{planId:q.planId})).discarded,'discard');
      await fail(()=>compare(q.planId),'discarded sibling');
      const work=read('mix');check(!!(await status()).offlineJob,'progress while rendering');
      await fail(()=>read('track'),'concurrent render',/进行中/);await work;
      const revoked=read('mix');mcpGrant('edit');
      await fail(()=>revoked,'revoked during render');
      check(!mcpLocal.render71&&!mixPlans71.size,'released revoked jobs');
      await fail(()=>save(p),'prior grant');
      p=await preview(operations);
      await fail(()=>call('mix_commit',{planId:p.planId,confirm:false}),'missing confirmation');
      await fail(()=>call('mix_commit',{planId:p.planId,confirm:true,verifyRender:true}),'explicit verification without observation');
      const against=await compare(p.planId);
      analysisPanel();$('mcpReview71').click();
      check(!$('reviewOutput71').hidden&&$('reviewStatus71').textContent.includes('AI 复测')&&$('reviewApply71').hidden,'visible remote comparison');
      closePanel();
      const receipt=await save(p);
      check(receipt.applied&&target().rack.devices.length===2&&target().volume===.74,'commit chain and fader');
      check(receipt.verification.status==='verified'&&receipt.verification.master.matches&&
        receipt.verification.tracks[0].matches,'postcommit automatic verification');
      const post=await read('track'),postMix=await read('mix');
      check(close(post.metrics.lufs,against.after.lufs)&&close(postMix.metrics.truePeakDb,against.mix.after.truePeakDb),'commit = preview');
      await fail(()=>save(p),'double-commit');
      await call('undo');check(!target().rack&&target().volume===1&&(await status()).canRedo,'undo all');
      await call('redo');check(target().rack.devices.length===2&&(await status()).canUndo,'redo all');
      const restore=await preview([{op:'inherit'}]);check(restore.source==='dry','inherit');
      check((await save(restore)).verification.status==='not_compared','no unmeasured success label');await call('undo');await call('undo');
      check(!target().rack&&!mcpCanHistory71(false),'consecutive AI undo');
      await call('redo');await call('redo');
      check(!target().rack&&target().volume===.74,'consecutive AI redo');
      await call('undo');await call('undo');
      const outdated=await preview(operations);
      historyAction('manual action',()=>{target().pan=2});
      await fail(()=>save(outdated),'stale edit');
      await fail(()=>call('undo'),'protect manual action');
      historyUndo();
      const sections=[{start:0,end:1},{start:offset,end:4.25},{start:4.25,end:6.5}];
      const out=await lane('mix_match',{referenceTrackId:reference().id,sections,passes:3});
      check(out.improved&&out.acceptedSections>=1&&!!out.sections[0].skipped,'fit accepted '+JSON.stringify(out.sections.map(s=>s.scores)));
      const accepted=out.sections.filter(x=>x.accepted);
      check(accepted.every(s=>s.finalScore<s.scores[0]&&s.scores.length>=2),'improved after merge');
      check(accepted.some(s=>s.afterMinusReference.meanBandErrorDb<s.beforeMinusReference.meanBandErrorDb),'genuine spectral fit');
      check(out.mix.after.truePeakDb<=out.mix.after.ceilingDb+.03,'true peak ceiling');
      const probe=await read('track',{planId:out.planId}),outside=await read('track',{start:6.75,end:7.2});
      const print=await save(out);
      check(print.verification.status==='verified'&&print.verification.tracks.length===accepted.length&&print.verification.master.matches,'all fitted ranges verified');
      check(target().voiceFit?.ranges?.length===accepted.length&&target().buffer===wave,'lightweight section recipe');
      const printed=await read('track'),untouched=await read('track',{start:6.75,end:7.2});
      check(close(probe.metrics.lufs,printed.metrics.lufs)&&close(probe.metrics.truePeakDb,printed.metrics.truePeakDb),'section print parity');
      check(close(outside.metrics.lufs,untouched.metrics.lufs,.05),'outside section remains dry');
      check(a.every((x,i)=>x===raw[i]),'source preservation');
      await call('undo');
      const gain=await lane('vocal_preview',{edits:[{kind:'gain',start:1.65,end:1.88,gainDb:-4,fadeMs:20}]});
      const custom=await preview([{op:'add',type:'eq',params:{mid:-1,freq:340}}],{basePlanId:gain.planId});
      const composite=await fit({basePlanId:custom.planId,passes:3});
      check(composite.improved&&['voiceFit','automation','rack'].every(k=>composite.changed.includes(k)),'fit inherits vocal automation and rack');
      const combo=await compare(composite.planId);await save(composite);
      check(target().rack&&target().automation&&close(combo.after.lufs,(await read('track')).metrics.lufs),'composite print');
      await call('undo');check(!target().rack&&!target().voiceFit,'undo combined chain');
      const tmp=await preview(operations);mixPlans71.get(tmp.planId).until=performance.now()-1;
      await fail(()=>save(tmp),'expired candidate');
      for(let i=0;i<8;i++)await preview([{op:'strip',pan:i}]);
      check(mixPlans71.size===6,'bounded plans');
      mcpGrant('off');
      analysisPanel();
      check($('reviewTake71').value===String(target().id)&&$('reviewRef71').value===String(reference().id),'local targeting');
      return {checks,devices:cat.total,accepted:accepted.length,residual:accepted.map(x=>[x.scores[0],x.finalScore]),after:printed.metrics.lufs};
    });
    await page.locator('#reviewRun71').click();
    await page.waitForFunction(()=>!$('reviewOutput71').hidden||!$('reviewRun71').disabled);
    assert.ok(await page.locator('#reviewOutput71').isVisible(),await page.locator('#reviewStatus71').innerText());
    await page.locator('#reviewMatch71').click();
    await page.waitForFunction(()=>!$('reviewMatch71').disabled);
    assert.ok(await page.locator('#reviewApply71').isVisible(),await page.locator('#reviewStatus71').innerText());
    assert.equal(await page.evaluate(()=>mcpLocal.mode==='off'&&mixPlans71.size===0&&!state.tracks[1].voiceFit),true);
    for(const width of [1300,780,390]){
      await page.setViewportSize({width,height:width===390?850:940});
      const layout=await page.evaluate(()=>['panel','analysisStudio','mixReview71','reviewOutput71'].map(k=>{
        const e=$(k);return [k,e.clientWidth,e.scrollWidth];
      }));
      for(const [name,w,content] of layout)assert.ok(w>0&&content<=w+2,name+' overflow '+JSON.stringify(layout));
      if(process.env.MCP71_SCREEN)await page.locator('#mixReview71').screenshot({path:path.join(dir,'mix71-'+width+'.png')});
    }
    await page.locator('#reviewApply71').click();
    assert.equal(await page.evaluate(()=>!!state.tracks[1].voiceFit&&!mcpCanHistory71(false)&&!state.playing),true);
    assert.deepEqual(errors,[]);
    console.log('PASS MCP 7.1 dry/wet/master, A/B, reference loop, chain, undo, desktop & narrow UI',result);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
