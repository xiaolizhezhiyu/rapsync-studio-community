'use strict';
// A new, offline browser profile owns this IndexedDB. No native files, microphone,
// playback, external project ids or user media are involved.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),dir=require('./stage-dir.cjs');
const fs=require('node:fs'),vm=require('node:vm');
// Test the actual WebView transfer loop with a disposable memory-only receiver.
async function checkTransfer(){
  const steps=[];
  let authorized=true;
  const context=vm.createContext({Blob,Uint8Array,crypto:require('node:crypto').webcrypto,projectParts:new WeakMap(),windowsSound:{projectBuffer:new Uint8Array(8)},
    projects:{queue:Promise.resolve()},nativeDesktop:true,async projectCall(op,a){
      steps.push(op);
      if(op==='Begin')return {token:'test'};
      assert.equal(a.token,'test');
      if(op==='Reuse')return false;
      if(op==='Write')authorized=false;
      return true;
    }});
  vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../src/project-store.js'),'utf8'),context);
  const verify=()=>{if(!authorized)throw Error('revoked')};
  await assert.rejects(context.projectIO('Save',{},new Blob(['only QA']),verify),/revoked/);
  assert.deepEqual(steps,['Begin','Write','Abort']);
  steps.length=0;
  await assert.rejects(context.projectIO('Save',{},new Blob(['only QA']),verify),/revoked/);
  assert.deepEqual(steps,[]);
  await context.projectIO('Save',{},new Blob(['only QA']));
  assert.deepEqual(steps,['Begin','Write','Commit']);
  const packet=new Blob(['pooled']);
  context.projectParts.set(packet,[packet]);steps.length=0;authorized=true;
  await assert.rejects(context.projectIO('Save',{},packet,verify),/revoked/);
  assert.deepEqual(steps,['Begin','Reuse','Write','Abort']);
}
(async()=>{
  await checkTransfer();
  const browser=await chromium.launch({channel:process.env.RAPSYNC_BROWSER||'msedge',headless:true,args:['--mute-audio','--disable-background-networking']});
  try{
    const p=await browser.newPage({offline:true,serviceWorkers:'block'}),errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{
      navigator.mediaDevices.enumerateDevices=async()=>[];
      navigator.mediaDevices.getUserMedia=async()=>{throw Error('Hardware forbidden')};
    });
    await p.goto(pathToFileURL(path.join(dir,'合拍.html')).href,{timeout:90000});
    await p.waitForFunction(()=>typeof state!=='undefined'&&!$('record').disabled);
    const report=await p.evaluate(async()=>{
      const check=(x,message)=>{if(!x)throw Error(message)};
      let rejected=0;
      async function fails(f,label){
        try{await f()}catch(e){rejected++;return}
        throw Error('Unexpectedly accepted '+label);
      }
      newSession('home');
      const bed=ac.createBuffer(2,48000*4,48000),dry=ac.createBuffer(1,48000,48000);
      dry.getChannelData(0)[1200]=.5;bed.getChannelData(1)[9865]=-.25;
      const main=track('主唱 · 录制 05','主唱',dry,.70,false,.35);
      setSong({title:'QA 71',artist:'Fixture',tracks:[track('bed','伴奏',bed),main],duration:4,raw:'',bpm:110,time:.4,demo:false,key:'C',scale:'major'});
      state.takes=[{track:main,serial:5,batch:5,route:'mono',channel:0}];
      const secret='not-open-private',otherBlob=await projectBlob();
      const other=await projectIO('Save',{...projectMeta({name:secret,copy:true}),size:otherBlob.size},otherBlob);
      await readLocalList();
      mcpGrant('read');
      const tool=(name,values={})=>mcpExecute('hepai_project_'+name,{session:mcpLocal.session,...values});
      const edit=(head,rest={})=>({revision:head.revision,expected:head.expected,confirm:true,...rest});
      const overview=()=>tool('overview'),versions=()=>tool('versions');
      const initial=await overview();
      check(initial.expected===0&&!initial.stored&&!initial.dirty&&!initial.targets.total,'empty head');
      check(!(await versions()).versions.total,'unsaved versions');
      const pendingList=versions();
      mcpGrant('off');
      await fails(()=>pendingList,'revoked read of an unsaved project');
      mcpGrant('read');
      await fails(()=>tool('overview',{id:other.id}),'arbitrary id');
      await fails(()=>tool('versions',{start:null}),'null index');
      await fails(()=>tool('checkpoint',edit(initial,{name:'bad'})),'read-only save');
      mcpGrant('edit');
      await fails(()=>tool('checkpoint',edit(initial,{name:'bad',confirm:false})),'no confirmation');
      await fails(()=>tool('checkpoint',edit(initial,{name:'  '})),'blank');
      const first=await tool('checkpoint',edit(initial,{name:'混音前'}));
      check(first.stored&&first.expected>0&&first.checkpoint==='混音前'&&!first.dirty,'first save');
      const owner=projects.session,id=owner.meta.id;
      await mcpExecute('hepai_set_track',{session:mcpLocal.session,trackId:main.id,volume:1.2});
      const changed=await overview(),depth=editHistory.past.length;
      check(changed.revision>first.revision&&changed.dirty&&depth,'pending edit');
      await fails(()=>tool('copy',edit(first,{name:'stale'})),'stale revision');
      await fails(()=>tool('copy',edit(changed,{name:'bad',open:null})),'invalid open');
      await fails(()=>tool('copy',edit(changed,{name:'dirty',open:true})),'cannot switch away from dirty state');
      await fails(()=>tool('copy',edit(changed,{name:'unsafe',path:'x'})),'extra data');
      const cloneRequest=edit(changed,{name:'平行混音'});
      const clone=await tool('copy',cloneRequest),retry=await tool('copy',cloneRequest);
      check(clone.created&&!retry.created&&retry.targetId===clone.targetId,'retry deduplication');
      check(projects.session===owner&&owner.meta.id===id&&owner.rev>owner.saved&&editHistory.past.length===depth,'source stays dirty');
      const read=async name=>{
        const e=(await projectIO('List')).find(x=>x.name===name);
        return readProjectData((await projectIO('Open',{id:e.id,expected:e.updated})).blob);
      };
      const savedCopy=await read('平行混音');
      check(savedCopy.tracks[1].volume===1.2&&savedCopy.info.takes[0].serial===5&&
        Math.abs(savedCopy.tracks[1].buffer.getChannelData(0)[1200]-.5)<1e-6,'copied latest signal and take history');
      await fails(()=>tool('switch',edit(changed,{targetId:clone.targetId})),'dirty switch');
      projects.autoBackup=false;
      const second=await tool('checkpoint',edit(changed,{name:'修音后'}));
      await fails(()=>tool('checkpoint',edit(changed,{name:'stale'})),'outdated storage token');
      const list=await versions();
      check(list.versions.total===2&&list.versions.items[0].current&&!list.versions.items[0].restorable&&
        list.versions.items[1].restorable&&list.versions.items[1].version===first.version,'named versions');
      check((await tool('versions',{start:1})).versions.items[0].version===first.version,'pagination');
      await fails(()=>tool('restore',edit(second,{name:'bad',version:second.version})),'restore head');
      await fails(()=>tool('restore',edit(second,{name:'bad',version:1})),'unlisted revision');
      const recovered=await tool('restore',edit(second,{name:'恢复到混音前',version:first.version}));
      check(recovered.created&&recovered.sourceVersion===first.version&&projects.session===owner,'non-destructive rollback');
      check((await read('恢复到混音前')).tracks[1].volume===.70&&state.tracks[1].volume===1.2,'restore original levels');
      const visible=await overview(),wire=JSON.stringify([visible,list,recovered]);
      check(visible.targets.total===2&&!wire.includes(secret)&&!wire.includes(other.id)&&!wire.includes(id)&&!wire.includes('deviceConfig'),'grant scope');
      projectHandles71.get(clone.targetId).until=performance.now()-1;
      await fails(()=>tool('switch',edit(second,{targetId:clone.targetId})),'expired handle');
      check((await overview()).targets.total===1,'expired targets removed from overview');
      await fails(()=>tool('switch',edit(second,{targetId:other.id})),'arbitrary switch');
      mcpLocal.imports.set(3,{});
      await fails(()=>tool('switch',edit(second,{targetId:recovered.targetId})),'unsaved selections');
      mcpLocal.imports.clear();
      const oldToken=mcpLocal.session;
      const opened=await tool('switch',edit(second,{targetId:recovered.targetId}));
      check(opened.switched&&!opened.session&&opened.refresh==='hepai_status'&&mcpLocal.mode==='edit'&&
        mcpLocal.owner===projects.session&&mcpLocal.session!==oldToken&&!mcpLocal.projectSwitch71,'switch renews authorization');
      check(projects.session.meta.name==='恢复到混音前'&&state.tracks[1].volume===.70&&state.takes[0].track===state.tracks[1],'opened restored edition');
      await fails(()=>tool('overview',{session:oldToken}),'old grant');
      const isolated=await overview();
      check(!isolated.targets.total,'hidden parked tabs');
      await fails(()=>tool('switch',edit(isolated,{targetId:clone.targetId})),'expired copy target');
      mcpLocal.followTabs71=true;mcpGrant('edit');
      const followed=await overview(),dest=followed.targets.items.find(t=>t.name==='QA 71');
      check(followed.followTabs&&dest?.targetId&&!JSON.stringify(followed).includes(secret),'authorized parked tabs only');
      const token=mcpLocal.session;
      await tool('switch',edit(followed,{targetId:dest.targetId}));
      check(projects.session===owner&&owner.meta.id===id&&mcpLocal.session!==token&&state.tracks[1].volume===1.2&&
        editHistory.past.length===depth,'previous tab and undo stack recovered');
      const before=(await projectIO('List')).length;
      const io=pooledBrowserSave;
      const cancel=async (name,reason)=>{
        const h=await overview();
        pooledBrowserSave=async blob=>{const data=await io(blob);mcpGrant('off');return data};
        try{await fails(()=>tool(name,edit(h,{name:reason})),reason)}
        finally{pooledBrowserSave=io;mcpGrant('edit')}
        check((await projectIO('List')).length===before&&projects.session===owner&&owner.meta.updated===second.expected&&!owner.error,'revocation during '+name);
      };
      await cancel('checkpoint','revoked checkpoint');
      await cancel('copy','revoked copy');
      const single=await tool('restore',edit(await overview(),{name:'一次打开',version:first.version,open:true}));
      check(single.created&&single.switched&&!single.targetId&&single.sourceUnchanged&&single.refresh==='hepai_status'&&
        projects.session.meta.name==='一次打开'&&state.tracks[1].volume===.70,'restore and open');
      const one=await overview();
      await tool('switch',edit(one,{targetId:one.targets.items.find(t=>t.name==='QA 71').targetId}));
      check(projects.session===owner,'return after one-step restore');
      const previous=readProjectData,grantHead=await overview();
      const stopSwitch=await tool('copy',edit(grantHead,{name:'撤销切换权限'}));
      readProjectData=async blob=>{const result=await previous(blob);mcpGrant('off');return result};
      try{
        await fails(()=>tool('switch',edit(grantHead,{targetId:stopSwitch.targetId})),'revoked while preparing switch');
        check(mcpLocal.mode==='off'&&projects.session===owner&&!mcpLocal.projectSwitch71&&projectHandles71.size===0,'revoked switch never re-enables access');
      }finally{readProjectData=previous;mcpGrant('edit')}
      const parkedHead=await overview(),parked=parkedHead.targets.items.find(t=>t.name==='一次打开');
      const parkedId=projectHandles71.get(parked.targetId);
      await projectIO('Rename',{id:parkedId.id,expected:parkedId.updated,name:'Changed from another window'});
      await fails(()=>tool('switch',edit(parkedHead,{targetId:parked.targetId})),'changed parked tab');
      check(projects.session===owner,'failed tab switch preserves origin');
      const h=await overview(),switchTarget=await tool('copy',edit(h,{name:'回滚测试'}));
      const runtime=restoreProjectRuntime;
      restoreProjectRuntime=async()=>{throw Error('Simulated load failure')};
      try{
        await fails(()=>tool('switch',edit(h,{targetId:switchTarget.targetId})),'load failure');
        const partial=await tool('copy',edit(await overview(),{name:'仅副本保存成功',open:true}));
        check(partial.copySaved&&!partial.switched&&partial.refresh==='hepai_status'&&
          (await read('仅副本保存成功')).tracks[1].volume===1.2,'partial result retains copy');
      }
      finally{restoreProjectRuntime=runtime}
      check(projects.session===owner&&owner.meta.id===id&&!mcpLocal.projectSwitch71&&!state.busy&&!projects.loading&&state.tracks[1].volume===1.2,'rollback after failed load');
      mcpGrant('edit');
      const last=await overview();
      await projectIO('Rename',{id,expected:last.expected,name:'Modified elsewhere'});
      await fails(()=>versions(),'external conflict');
      await fails(()=>tool('checkpoint',edit(last,{name:'conflicting save'})),'concurrent checkpoint');
      const rescue=await tool('copy',edit(last,{name:'冲突救援'}));
      check(rescue.created&&owner.meta.id===id&&owner.error&&state.tracks[1].volume===1.2,'recover stale edit via copy');
      check((await projectIO('List')).some(r=>r.id===id&&r.name==='Modified elsewhere'),'no overwrite');
      return {rejected,versions:list.versions.total,takes:state.takes.length,tracks:state.tracks.length};
    });
    assert.deepEqual(errors,[]);
    assert.ok(report.rejected>=15);assert.equal(report.versions,2);
    console.log('PASS MCP project grant limits, checkpoint, restore, switch, conflict, revoke, rollback',report);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
