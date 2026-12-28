'use strict';
// No real view or device is opened. Simulate a WebView bridge and track objects.
const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const sent=[],handlers=new Set(),tracks=[
 {id:10,name:'A',role:'主唱',volume:1,pan:0,mute:false,solo:false,locked:false},
 {id:11,name:'B',role:'叠唱',volume:.8,pan:0,mute:false,solo:false,locked:true}
];
const bridge={postMessage:m=>sent.push(JSON.parse(JSON.stringify(m))),addEventListener:(_,f)=>handlers.add(f),removeEventListener:(_,f)=>handlers.delete(f)};
let committed=0,cancelled=0,reads=0,destroyed=0,fallback=0;
const state={title:'Synthetic',tracks,playing:false};
const projects={session:{}},room={active:true},editHistory={pending:null};
const ctx=vm.createContext({state,room,projects,editHistory,nativeDesktop:true,window:{chrome:{webview:bridge},addEventListener:()=>{}},
  setInterval:fn=>{ctx.poll=fn;return 1},clearInterval:()=>{ctx.poll=null},setTimeout,clearTimeout,
  document:{querySelector:()=>({click(){}})},mixPanel:()=>fallback++,$:()=>null,
  clamp:(v,a,b)=>Math.min(b,Math.max(a,v)),editLocked:t=>t.locked,renderTracks(){},setLaneMix(){},refreshTrackSound(){},updateGains(){},
  historyBegin:label=>{assert.equal(editHistory.pending,null);editHistory.pending={label}},
  historyCommit:()=>{assert.ok(editHistory.pending);committed++;editHistory.pending=null},
  historyCancel:()=>{cancelled++;editHistory.pending=null},
  rackMeterTap:()=>({peak(){reads++;return -8},destroy(){destroyed++}})});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/float46.js'),'utf8'),ctx);
ctx.openFloat46();
const first=sent.at(-1);
assert.equal(first.float46,'open');assert.equal(first.tracks.length,2);
const fire=(m,token=first.token)=>{for(const f of handlers)f({data:{token,floatMixer46:true,id:first.tracks[0].id,...m}})};
fire({action:'ready'});
for(const v of [95,80,65])fire({action:'vol',value:v,final:false});
assert.equal(committed,0);assert.equal(tracks[0].volume,.65);
fire({action:'vol',value:65,final:true});assert.equal(committed,1);
fire({action:'pan',value:-33,final:true});assert.equal(tracks[0].pan,-33);
fire({action:'solo',checked:true});fire({action:'mute',checked:true});
assert.equal(tracks[0].mute,true);assert.equal(tracks[0].solo,false);assert.equal(committed,4);
fire({action:'vol',value:60,id:first.tracks[1].id,final:true});assert.equal(tracks[1].volume,.8);
for(const m of [{action:'vol',value:999},{action:'vol',value:NaN},{action:'constructor',value:1},{action:'solo',checked:1}]){
  fire({...m,final:true});assert.equal(committed,4);
}
state.recording={};fire({action:'vol',value:1,final:true});assert.equal(tracks[0].volume,.65);
state.recording=null;editHistory.pending={label:'main'};fire({action:'vol',value:2,final:true});
assert.equal(tracks[0].volume,.65);assert.equal(editHistory.pending.label,'main');editHistory.pending=null;
state.playing=true;tracks[0].gain={};ctx.poll();assert.ok(reads>0);assert.equal(sent.at(-1).tracks[0].db,-8);
const original=tracks[0];tracks[0]={...original,name:'restored'};
fire({action:'vol',value:40,final:true});assert.equal(tracks[0].volume,.65);
ctx.poll();assert.ok(destroyed>0);assert.notEqual(sent.at(-1).tracks[0].id,first.tracks[0].id);
fire({action:'vol',value:30,id:sent.at(-1).tracks[0].id});assert.ok(editHistory.pending);
projects.session={};fire({action:'vol',value:10,final:true});assert.equal(tracks[0].volume,.3);
assert.equal(cancelled,1);assert.equal(handlers.size,0);assert.equal(ctx.poll,null);
ctx.openFloat46();const next=sent.at(-1);assert.notEqual(next.token,first.token);
fire({action:'vol',value:5,final:true});assert.equal(tracks[0].volume,.3);
fire({action:'closed'},next.token);assert.equal(handlers.size,0);assert.equal(ctx.poll,null);
ctx.nativeDesktop=false;ctx.openFloat46();assert.equal(fallback,1);
console.log('PASS floating mixer gesture history, pan/solo/mute, locks, stale tab/track rejection, meter disposal, web fallback');
