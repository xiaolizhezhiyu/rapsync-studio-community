'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),dir=require('./stage-dir.cjs');
(async()=>{
 const b=await chromium.launch({channel:process.env.RAPSYNC_BROWSER||'msedge',headless:true,args:['--mute-audio']});
 try{
  const p=await b.newPage({offline:true}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{navigator.mediaDevices.enumerateDevices=async()=>[];navigator.mediaDevices.getUserMedia=async()=>{throw Error('no input')}});
  await p.goto(pathToFileURL(path.join(dir,'合拍.html')).href,{timeout:60000});
  await p.waitForFunction(()=>!$('record').disabled);
  const stats=await p.evaluate(async()=>{
    const check=(a,m)=>{if(!a)throw Error(m)};
    const reject=async(fn,msg)=>{try{await fn()}catch{return}throw Error(msg)};
    check($('studioHome50').querySelector('small').textContent==='工作站 7.0','shell update');
    newSession('home');
    const bed=track('Test','伴奏',ac.createBuffer(1,48000*4,48000));
    setSong({title:'QA',artist:'QA',tracks:[bed],duration:8,time:0,raw:'',bpm:120,freeTimeline:true,demo:false});
    state.fxBypass=true;resetProjectHistory();
    const x={...scoreDefault(),bars:1,notes:[{p:60,t:0,d:120,v:65}]};
    const slow=await scoreRender(x,0,null),fast=await scoreWorker70(x,scoreSchedule(x,0),null,()=>true);
    check(fast&&fast.getChannelData(0).every((v,i)=>v===slow.getChannelData(0)[i]),'worker parity');
    await reject(()=>scoreWorker70(x,scoreSchedule(x,0),null,()=>false),'worker cancellation');
    const call=(name,a={})=>mcpExecute('hepai_'+name,{session:mcpLocal.session,...a});
    const create={operation:'create',bars:1,offset:.25,notes:x.notes};
    const apply=plan=>call('midi_apply',{planId:plan.planId,confirm:true});
    mcpGrant('read');
    const frozen=await call('midi_preview',create);
    await reject(()=>apply(frozen),'read only');mcpGrant('edit');
    await reject(()=>apply(frozen),'revoked');
    await reject(()=>call('midi_preview',{...create,notes:[{...x.notes[0],path:'invalid'}]}),'unexpected field');
    await reject(()=>call('midi_preview',{...create,kind:'sample'}),'raw sample');
    const stale=await call('midi_preview',create);state.bpm=121;
    await reject(()=>apply(stale),'tempo race');state.bpm=120;
    const plan=await call('midi_preview',create);
    check(state.tracks.length===1,'preview changed project');
    const result=await apply(plan),id=result.track.trackId,t=state.tracks.at(-1);
    await reject(()=>apply(plan),'replay');
    check((await call('midi_notes',{trackId:id})).notes[0].v===65,'notes');
    check((await call('arrangement')).tracks.at(-1).instrument.writable,'instrument');
    check((await call('engine_status')).instruments===1,'engine');
    const tr={operation:'transform',trackId:id,transpose:2,quantize:true};
    const locked=await call('midi_preview',tr);t.locked=true;
    await reject(()=>apply(locked),'changed lock');t.locked=false;
    await apply(await call('midi_preview',tr));
    check(t.score68.notes[0].p===62,'transpose');
    await call('undo');mcpGrant('off');
    const inst=state.tracks.at(-1);check(inst.score68.notes[0].p===60,'undo');
    inst.solo=true;inst.pan=-.24;inst.volume=.38;
    check(planTracks70(state.tracks,null).routed.length===1,'solo');
    inst.volume=0;inst.route64={verbPre:true,verb:30};
    check(planTracks70(state.tracks,{on:true}).routed[0]===inst,'pre send');
    inst.mute=true;check(!planTracks70(state.tracks,{on:true}).routed.length,'mute');
    inst.mute=false;inst.volume=.38;inst.route64=null;
    const mix=await mixAudio(0,1,true),print=await renderStems64(0,1);
    const wav=new Float32Array(await print.files[0][1].arrayBuffer(),56);
    let peak=0,diff=0,first=-1;
    for(let i=0;i<48000;i++)for(let c=0;c<2;c++){
      const v=mix.getChannelData(c)[i];if(first<0&&Math.abs(v)>1e-6)first=i;
      peak=Math.max(peak,Math.abs(v));diff=Math.max(diff,Math.abs(wav[i*2+c]-v));
    }
    check(peak>.001&&peak<.9&&first>=12000&&first<12100&&diff<1e-5,'print '+[peak,first,diff]);
    const pending=await (async()=>{mcpGrant('edit');return call('midi_preview',{...create,bars:4})})();
    const applying=apply(pending);mcpGrant('off');
    await reject(()=>applying,'revoked in render');check(state.tracks.length===2,'cancelled mutation');
    return {peak,first,diff};
  });
  assert.deepEqual(errors,[]);console.log('PASS worker parity, strip/print, timing, solo, pre-send, MIDI permissions/undo',stats);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
