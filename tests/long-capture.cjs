'use strict';
// An offline, accelerated input stream. Only synthetic samples are placed in
// the disposable browser profile, never the Windows user's project store.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const dir=require('./stage-dir.cjs'),baseline=!!process.env.PERF_BASELINE;
const hour=process.env.LONG_CAPTURE_HOUR==='1';
if(hour&&baseline)throw Error('The 1-hour stress fixture requires a paged build.');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']});
  try{
    const page=await browser.newPage({offline:true,viewport:{width:1366,height:768}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      navigator.mediaDevices.enumerateDevices=async()=>[];
      navigator.mediaDevices.getUserMedia=async()=>{throw Error('No physical input')};
    });
    await page.goto(pathToFileURL(process.env.PERF_HTML||path.join(dir,'合拍.html')).href,{timeout:90000});
    await page.waitForFunction(()=>typeof state!=='undefined'&&!$('record').disabled);
    const result=await page.evaluate(async ({baseline,hour})=>{
      newSession();
      const sr=48000,size=4800,shift=4800,startFrame=9231;
      const make=seconds=>({roles:['主唱','和声'],start:1.5,end:1.5+seconds,createdAt:Date.now(),
        startFrame,latencyMs:100,captureShift:shift,mic:{route:'pair'},chunks:[]});
      const append=(t,i)=>{
        const a=new Float32Array(size).fill((1+i%29)/32),b=new Float32Array(size).fill(-(1+i%23)/32);
        const d={frame:startFrame+i*size,a,b};t.chunks.push(d);rescueSample(t,d);
      };
      const fill=async(t,count)=>{
        for(let i=0;i<count;i++){append(t,i);if(i%16===15)await t.rescue.chain}
        flushRescue(t);await t.rescue.chain;
      };
      const memory=t=>t.chunks.reduce((sum,c)=>sum+c.a.byteLength+c.b.byteLength,0);
      const seconds=hour?3600:120,t=make(seconds);
      if(hour){t.start=0;t.end=seconds}
      const began=performance.now();
      await fill(t,seconds*10+1);
      if(t.rescueFailed)throw Error('journal could not keep up');
      const writtenAt=performance.now();
      const sourceBytes=(seconds*sr+shift)*8;
      const info={seconds,sourceBytes,retainedBytes:memory(t),pages:t.rescue.next,
        released:t.rescue.evictedPages||0,protected:!!t.rescue.next};
      if(baseline){await closeRescue(t,true);return info}
      const matches=(buffers,n)=>{
        for(let i=0;i<2;i++){
          const samples=buffers[i].getChannelData(0);
          if(samples.length!==n)return false;
          for(let j=0;j<n;j++){
            const packet=Math.floor(j/size)+1;
            if(samples[j]!==((i?-1:1)*(1+packet%(i?23:29))/32))return false;
          }
        }
        return true;
      };
      const getAll=IDBObjectStore.prototype.getAll;
      let batch=0;
      IDBObjectStore.prototype.getAll=function(range,...args){
        if(this.name==='pages'){
          if(!range?.upper||!range?.lower)throw Error('Unbounded journal read');
          batch=Math.max(batch,range.upper[1]-range.lower[1]+1);
        }
        return getAll.call(this,range,...args);
      };
      t.finishing=true;
      const packed=await materializeCapture(t,seconds*sr,sr);
      const readyAt=performance.now();
      info.writeMs=Math.round(writtenAt-began);info.assembleMs=Math.round(readyAt-writtenAt);
      info.samples=matches(packed.buffers,seconds*sr);
      info.continuous=packed.reports.every(r=>r.missing===0);
      info.maxPageBatch=batch;
      await closeRescue(t,true);
      packed.buffers.length=0;
      if(hour){
        info.cleaned=!(await availableRescues()).length;
        return info;
      }
      const original=rescueTransaction;
      const partial=make(15);await fill(partial,122);
      rescueTransaction=async(write,action)=>{
        if(write)throw Error('synthetic quota failure');
        return original(write,action);
      };
      for(let i=122;i<151;i++)append(partial,i);
      flushRescue(partial);await partial.rescue.chain;rescueTransaction=original;
      partial.finishing=true;
      const fallback=await materializeCapture(partial,sr*15,sr);
      info.diskFailure=!!partial.rescueFailed&&partial.rescue.evictedPages>0&&matches(fallback.buffers,15*sr);
      await closeRescue(partial,true);
      const broken=make(12);await fill(broken,121);broken.finishing=true;
      await original(true,(_,pages)=>pages.delete([broken.rescue.id,1]));
      const rejected=await materializeCapture(broken,12*sr,sr).then(()=>false,()=>true);
      await closeRescue(broken,null);
      const row=(await availableRescues()).find(r=>r.id===broken.rescue.id);
      const failed=await resolveRescue(row).then(()=>false,()=>true);
      info.missingPage=!!(rejected&&failed&&(await availableRescues()).some(r=>r.id===row.id));
      await resolveRescue(row,true);
      const recovered=make(15);await fill(recovered,151);await closeRescue(recovered,null);
      const draft=(await availableRescues()).find(r=>r.id===recovered.rescue.id);
      const entry=await resolveRescue(draft),opened=await projectIO('Open',{id:entry.id,expected:entry.updated});
      const {tracks,info:meta}=await readProjectData(opened.blob);
      info.recovered=tracks.length===2&&tracks[0].offset===1.5&&meta.takes.every(v=>v.captureReport?.missing===0)&&
        Math.abs(tracks[1].buffer.getChannelData(0)[0]+2/32)<.000001&&!projects.session.meta;
      info.maxPageBatch=batch;info.cleaned=!(await availableRescues()).length;
      IDBObjectStore.prototype.getAll=getAll;
      // Use the production begin/finish and save pipeline, with only the
      // microphone, clock and playback replaced by deterministic fixtures.
      newSession();
      const bed=ac.createBuffer(1,20*sr,sr);
      setSong({title:'长录音测试',artist:'Fixture',bpm:100,duration:20,raw:'',time:0,
        tracks:[track('伴奏','伴奏',bed)],key:'D',scale:'major',keySource:'manual'});
      resetProjectHistory();recordPanel(0);
      connectInput=async()=>({route:'mono'});ensureMonitorOutput=async()=>{};
      countIn=async()=>0;play=()=>{state.playing=true};
      await beginTake();
      const take=state.recording;
      if(!take?.started)throw Error('synthetic take did not start');
      for(let i=0;i<120;i++){
        const a=new Float32Array(size).fill((i%29+1)/32);
        handleInputSamples(take.mic,{frame:take.startFrame+take.captureShift+i*size,a});
        if(i%16===15)await take.rescue.chain;
      }
      await take.rescue.chain;
      const paged=!!take.rescue.evictedPages&&$('roomSave').textContent.includes('分段保护中');
      state.playing=false;state.time=take.start+12;
      await finishTake();await flushLocalProject();
      const saved=projects.session.meta;
      if(!saved)throw Error('capture was not saved: '+$('roomError').textContent);
      const file=await projectIO('Open',{id:saved.id,expected:saved.updated});
      const back=await readProjectData(file.blob),row0=back.info.takes[0],signal=back.tracks[row0.track].buffer.getChannelData(0);
      info.endToEnd=paged&&row0.captureReport?.missing===0&&signal.length===12*sr&&
        [0,39,67,118,119].every(i=>Math.abs(signal[i*size+101]-(i%29+1)/32)<1e-6);
      return info;
    },{baseline,hour});
    fs.writeFileSync(path.join(dir,hour?'long-capture-hour.json':'long-capture-'+(baseline?'before':'after')+'.json'),JSON.stringify(result,null,2));
    console.log(result);assert.deepEqual(errors,[]);
    if(!baseline){
      const required=['protected','samples','continuous','cleaned'];
      if(!hour)required.push('diskFailure','missingPage','recovered','endToEnd');
      for(const key of required)
        assert.equal(result[key],true,key);
      assert.ok(result.retainedBytes<=8*48000*8&&result.released>0);
      assert.ok(result.maxPageBatch>0&&result.maxPageBatch<=8);
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
