'use strict';
// Synthetic tones and filtered noise only. No input, playback or network.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),dir=require('./stage-dir.cjs');
(async()=>{
  const b=await chromium.launch({channel:process.env.RAPSYNC_BROWSER||'msedge',headless:true,args:['--mute-audio']});
  try{
    const p=await b.newPage({offline:true}),errors=[];
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    await p.addInitScript(()=>{
      navigator.mediaDevices.enumerateDevices=async()=>[];
      navigator.mediaDevices.getUserMedia=async()=>{throw Error('no physical input')};
    });
    await p.goto(pathToFileURL(path.join(dir,'合拍.html')).href,{timeout:90000});
    await p.waitForFunction(()=>typeof vocalTool71==='function'&&!$('record').disabled);
    const result=await p.evaluate(async()=>{
      let checks=0;
      function ok(value,message){if(!value)throw Error(message);checks++}
      async function deny(fn,message){try{await fn()}catch{checks++;return}throw Error(message)}
      const sr=48000,origin=3.25,first=.12,last=.44;
      const a=ac.createBuffer(1,3*sr,sr),d=a.getChannelData(0),ref=ac.createBuffer(1,a.length,sr),r=ref.getChannelData(0);
      let seed=151,noise=0;
      for(let j=0;j<d.length;j++){
        const sec=j/sr;
        if(sec<.53||sec>.95&&sec<1.56||sec>1.90&&sec<2.65){
          d[j]=.12*Math.sin(2*Math.PI*(sec<.53?254:sec<1.56?287:326)*sec);
          r[j]=.10*Math.sin(2*Math.PI*(sec<.53?262:sec<1.56?294:330)*sec);
        }else if(sec>.63&&sec<.855){
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          noise=.925*noise+.024*(seed/4294967296-.5);d[j]=noise;
        }else if(sec>1.62&&sec<1.69){
          // A short bright consonant is not a breath.
          d[j]=.024*Math.sin(2*Math.PI*6620*sec);
        }
      }
      newSession('home');
      const dryCopy=d.slice(),bed=track('伴奏','伴奏',ac.createBuffer(1,sr*8,sr));
      const tr=track('录制','主唱',a,1,false,origin),guide=track('参照','主唱',ref,.85,true,origin);
      guide.guide=true;tr.profile='dry';
      const roleText='不可回传的歌词正文';
      setSong({tracks:[bed,tr,guide],title:'QA',artist:'Test',raw:'[00:03.25]'+roleText+'\n[00:04.20]one two\n[00:05.15]测试',
        duration:8,bpm:110,key:'C',scale:'major',time:3.6,demo:false});
      state.takes=[{track:tr,serial:1}];resetProjectHistory();
      const call=(name,args={})=>mcpExecute('hepai_'+name,{session:mcpLocal.session,...args});
      const t=()=>state.tracks[1],read=(args={})=>call('vocal_notes',{trackId:t().id,...args});
      const preview=(edits,extra={})=>call('vocal_preview',{trackId:t().id,...(edits?{edits}:{}),...extra});
      const apply=(plan,extra={})=>call('vocal_apply',{planId:plan.planId,confirm:true,...extra});
      const edit={kind:'pitch',start:origin+first,end:origin+last,midi:60,keep:15,amount:92,glideMs:22,ease:'early'};
      const gain={kind:'gain',start:origin+.618,end:origin+.875,gainDb:-7.5,fadeMs:19};
      const curve={kind:'curve',start:origin+1.04,end:origin+1.45,points:[{at:origin+1.04,midi:62},{at:origin+1.23,midi:62.5},{at:origin+1.45,midi:61.7}]};
      mcpGrant('read');
      const info=await read({referenceTrackId:guide.id});
      ok(info.notes.length>=3&&info.notes[0].start>=origin&&info.notes[0].midi>59&&info.notes[0].midi<60,'absolute pitch');
      ok(info.notes[0].reference?.midi>59.8&&info.notes[0].referenceDeltaCents>40,'same-time reference');
      ok(info.words.estimated&&info.words.rows.some(q=>q.line===1&&q.word===2)&&!JSON.stringify(info).includes(roleText),'time only lyrics');
      ok(info.breaths.some(q=>q.start>origin+.56&&q.end<origin+.93)&&!info.breaths.some(q=>q.start>=origin+1.57&&q.start<origin+1.85),'breath candidates');
      const pre=await preview([edit,curve,gain],{revision:info.revision});
      ok(!t().regions&&!t().automation&&!t().autoTone.enabled&&!editHistory.past.length,'read preview mutated project');
      await deny(()=>apply(pre),'read-only edit');
      mcpGrant('edit');
      await deny(()=>apply(pre),'stale grant');
      await deny(()=>read({trackId:guide.id}),'guide chosen as lead');
      await deny(()=>read({referenceTrackId:bed.id}),'bed chosen as guide');
      await deny(()=>read({start:0,end:1}),'empty timeline range');
      await deny(()=>read({cursor:-1}),'cursor');
      await deny(()=>preview([{...edit,midi:NaN}]),'NaN');
      await deny(()=>preview([{...edit,path:'x'}]),'unknown nested field');
      await deny(()=>preview([{...edit,clipId:999}]),'unknown clip');
      await deny(()=>preview([{...edit,snap:'key'}]),'ambiguous target');
      await deny(()=>preview([{...gain,gainDb:-42}]),'bad gain');
      await deny(()=>preview([gain,{...gain,start:gain.start+.01}]),'overlapping gain');
      await deny(()=>preview([{...curve,points:[...curve.points].reverse()}]),'descending curve');
      await deny(()=>preview([{...curve,points:[{...curve.points[0],file:'x'},curve.points[2]]}]),'unknown curve field');
      await deny(()=>preview([{...edit,start:.1,end:.4}]),'wrong timebase');
      await deny(()=>preview([edit,{...edit,start:origin+.26}]),'overlapping notes');
      await deny(()=>preview([{...edit,start:origin+2.75,end:origin+2.88}]),'silent note');
      await deny(()=>preview([edit],{revision:info.revision+1}),'stale read');
      await deny(()=>preview(null,{tone:{strength:120}}),'invalid tone');
      await deny(()=>preview(null,{tone:{events:[]}}),'injected MIDI');
      tr.locked=true;await deny(()=>preview([edit]),'locked track');tr.locked=false;
      tr.automation=safeAutomation({gain:[{at:gain.start+.04,value:-.2,locked:true}]},8);
      await deny(()=>preview([gain]),'locked gain');
      tr.automation=safeAutomation({gain:[{at:3,value:1,shape:'smooth'},{at:5,value:-1,shape:'in'}],pan:[{at:2.5,value:10},{at:5,value:-10}]},8);
      const oldAutomation=JSON.stringify(tr.automation);
      const stale=await preview([edit]);tr.offset+=.002;
      await deny(()=>apply(stale),'moved track');tr.offset-=.002;
      const expired=await preview([edit]);mcpLocal.vocalPlan71.until=0;
      await deny(()=>apply(expired),'expired plan');
      const prior=await preview([gain]);
      const plan=await preview([edit,curve,gain],{revision:info.revision});
      await deny(()=>apply(prior),'wrong plan');
      await deny(()=>apply(plan,{confirm:false}),'confirmation');
      await deny(()=>vocalCandidate71(plan.planId,guide.id),'other candidate track');
      const clone=vocalCandidate71(plan.planId,tr.id),pcm=await prepareTrackAudio(clone);
      ok(clone.buffer===tr.buffer&&clone.autoTone.localOnly&&clone.regions[0].pitchEdits.length===2,'draft clone');
      ok(!tr.regions&&!tr.autoTone.enabled&&JSON.stringify(tr.automation)===oldAutomation,'draft isolation');
      let diff=0,changed=0;
      const samples=pcm.getChannelData(0);
      for(let k=0;k<samples.length;k++){
        const sec=k/sr,delta=Math.abs(samples[k]-d[k]);
        if(sec<first||sec>=last&&sec<1.04||sec>=1.45)diff=Math.max(diff,delta);else changed+=delta;
      }
      ok(diff<1e-6&&changed>2,'pitch escaped selection');
      ok(Math.abs(auValue(clone.automation.gain,4,0)-auValue(tr.automation.gain,4,0)+7.5)<.05,'gain depth');
      for(const at of [3.1,3.75,4.4,4.9])ok(Math.abs(auValue(clone.automation.gain,at,0)-auValue(tr.automation.gain,at,0))<.05,'gain drifted outside selection');
      ok(JSON.stringify(clone.automation.pan)===JSON.stringify(tr.automation.pan),'other automation changed');
      // A consumer must not be able to rewrite a cached plan.
      clone.regions[0].pitchEdits[0].note=88;clone.automation.gain[0].value=11;
      const result=await apply(plan);
      await deny(()=>apply(plan),'replayed plan');
      ok(result.applied&&state.unsavedTakes&&editHistory.past.length===1&&t().regions[0].pitchEdits[0].note===60&&t().automation.gain[0].value===1,'atomic commit');
      ok(t().buffer===a&&dryCopy.every((s,i)=>s===d[i])&&state.takes[0].track===t(),'PCM changed');
      const after=await read();
      ok(after.notes.some(q=>q.edit?.kind==='curve'&&q.edit?.points?.length===3),'curve readback');
      const saved=await projectBlob(),decoded=await readProjectData(saved),loaded=decoded.tracks[1];
      ok(loaded.autoTone.localOnly&&loaded.regions[0].pitchEdits.length===2&&JSON.stringify(loaded.automation)===JSON.stringify(safeAutomation(t().automation,8)),'project round trip');
      await call('undo');
      ok(!t().regions&&!t().autoTone.enabled&&JSON.stringify(t().automation)===oldAutomation&&t().buffer===a,'one-step undo');
      await call('redo');
      ok(hasPitchEdits(t())&&t().autoTone.localOnly&&t().regions[0].pitchEdits.length===2,'one-step redo');
      const dry=await preview([{kind:'dry',start:edit.start,end:edit.end}]);
      ok(vocalCandidate71(dry.planId,t().id).regions[0].pitchEdits[0].kind==='dry','dry override');
      const clean=await preview([{kind:'clear',start:edit.start,end:edit.end}]);
      ok(vocalCandidate71(clean.planId,t().id).regions[0].pitchEdits.length===1,'clear one note');
      const tone=await preview(null,{tone:{enabled:true,localOnly:false,strength:99,speed:94,transition:24,formant:92,key:'Db',scale:'minor'}});
      ok(tone.tone.enabled&&!tone.tone.localOnly&&tone.tone.key==='C♯'&&tone.tone.scale==='minor','tone settings');
      historyAction('manual',()=>t().volume=.78);
      await deny(()=>apply(tone),'manual intervening change');
      await deny(()=>call('undo'),'manual undo guard');
      const oldRack=JSON.stringify(t().rack),oldRide=JSON.stringify(t().automation),past=editHistory.past.length;
      const brush=await preview([{...edit,midi:61},{...gain,start:origin+1.66,end:origin+1.85}]);
      const mix=await call('rack_preview',{trackId:t().id,basePlanId:brush.planId,operations:[
        {op:'clear'},{op:'add',type:'eq',params:{mid:2,freq:2800}},{op:'strip',volume:.7}]});
      const focus={trackId:t().id,start:origin,end:origin+2.7};
      const compared=await call('mix_compare',{...focus,planId:mix.planId,referenceTrackId:guide.id,includeMix:true});
      ok(!compared.after.silent&&!compared.reference.silent&&Number.isFinite(compared.mix.after.truePeakDb),'vocal + rack + master render');
      ok(t().volume===.78&&JSON.stringify(t().rack)===oldRack&&JSON.stringify(t().automation)===oldRide&&t().regions[0].pitchEdits[0].note===60,'compare leaked patch');
      const commit=await call('mix_commit',{planId:mix.planId,confirm:true});
      ok(commit.applied&&editHistory.past.length===past+1&&t().volume===.7&&t().rack.devices[0].type==='eq'&&
        t().regions[0].pitchEdits[0].note===61&&JSON.stringify(t().automation)!==oldRide,'combined one-step commit');
      const meter=await call('mix_render',{...focus,stage:'track'});
      ok(Math.abs(meter.metrics.lufs-compared.after.lufs)<.05&&Math.abs(meter.metrics.truePeakDb-compared.after.truePeakDb)<.05,'render mismatch after commit');
      await deny(()=>apply(brush),'reused vocal plan after mix');
      await call('undo');
      ok(t().volume===.78&&JSON.stringify(t().rack)===oldRack&&JSON.stringify(t().automation)===oldRide&&t().regions[0].pitchEdits[0].note===60,'combined undo');
      const off=await preview(null,{tone:{enabled:false}});
      ok(!off.tone.active&&off.tone.manual&&vocalCandidate71(off.planId,t().id).regions[0].pitchEdits.length===2,'bypass lost edits');
      state.duration=180;
      t().regions=Array.from({length:70},(_,j)=>({id:j+1,at:j*sr/4,from:0,frames:sr/5}));
      t().regions.push({id:99,at:120*sr,from:0,frames:sr/3});
      const wide=await read(),tail=await read({cursor:wide.next});
      ok(wide.notes.length===64&&wide.next===64&&tail.notes.length===6&&tail.next===null,'note pages');
      ok(wide.nextStart===origin+120&&(await read({start:wide.nextStart})).notes[0].clipId===99,'skip long timeline gaps');
      const sparse=await preview([{...gain,start:origin+.03,end:origin+.13}]);
      t().regions[0].from=12;
      await deny(()=>apply(sparse),'in-place trim during preview');
      state.duration=8;
      const source=ac.createBuffer(1,sr*2,sr);source.copyToChannel(d.slice(0,sr*2),0);
      t().regions=[{id:17,at:0,source,from:0,frames:sr*2,reverse:true}];t().automation=null;
      const rev=await preview([{kind:'pitch',clipId:17,start:origin+1.58,end:origin+1.84,deltaCents:65}]);
      const revTrack=vocalCandidate71(rev.planId,t().id),entry=revTrack.regions[0].pitchEdits[0];
      ok(entry.a===.16*sr&&entry.b===.42*sr&&revTrack.regions[0].source===source,'reverse or foreign source clock');
      const timed=await read({start:origin+1.58,end:origin+1.84,clipId:17});
      ok(timed.notes.length&&timed.notes[0].start>=origin+1.58&&timed.notes[0].end<=origin+1.84,'bounded slice');
      t().regions.push({id:18,at:0,from:0,frames:sr*2});
      await deny(()=>preview([edit]),'ambiguous mixed clip');
      await deny(()=>preview([{...gain,clipId:17}]),'overlapping gain cannot isolate one clip');
      const isolated=await preview([{...edit,clipId:18}]);
      ok(vocalCandidate71(isolated.planId,t().id).regions[1].pitchEdits.length===1,'explicit clip choice');
      const before=JSON.stringify(t().regions);
      const replacing=preview([{...edit,clipId:18}]);
      mcpGrant('off');
      await deny(()=>replacing,'revoked async scan');
      ok(before===JSON.stringify(t().regions)&&!state.playing&&!state.recording&&!mcpLocal.vocalPlan71,'session release');
      return {checks,notes:info.total,breaths:info.breaths.length,peakLeak:diff,revision:result.revision};
    });
    assert.deepEqual(errors,[]);console.log('PASS MCP 7.1 individual vocal notes, curves, breath rides, permissions, candidates, project and undo',result);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
