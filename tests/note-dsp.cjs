'use strict';
// Offline fixtures only. Frequency estimates are independent of the editor.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
class PCM{
  constructor(ch,length,sr){this.length=length;this.sampleRate=sr;this.numberOfChannels=ch;this.duration=length/sr;this.data=Array.from({length:ch},()=>new Float32Array(length))}
  getChannelData(c){return this.data[c]}
  copyToChannel(x,c,offset=0){this.data[c].set(x.subarray(0,this.length-offset),offset)}
}
const make=(c,n,hz)=>new PCM(c,n,hz),scope={console,ac:{createBuffer:make},clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),Math,performance,
 setTimeout,clearTimeout,AudioBuffer:PCM,state:{time:0,tracks:[],key:'C',keySource:'manual',scale:'major'},librarySongs:()=>[],voiceEligible:()=>true};
vm.createContext(scope);
const files=['pitch','autotone','region-audio','clips','note-dsp'];
const read=f=>fs.readFileSync(path.join(__dirname,'../src',f+'.js'),'utf8');
const source=files.map(name=>name==='clips'?read(name).split('function pieceStart')[0]:read(name)).join('\n');
vm.runInContext(source,scope);
function hz(m){return 440*Math.pow(2,(m-69)/12)}
function fixture(sr=48000,seconds=4,vibrato=0,channels=2){
 const b=make(channels,Math.round(sr*seconds),sr);let phase=0;
 for(let i=0;i<b.length;i++){
  const t=i/sr,m=56.31+vibrato*Math.sin(2*Math.PI*t*5.4),h=hz(m);
  phase+=2*Math.PI*h/sr;
  const env=Math.min(1,t/.025,(seconds-t)/.025)*.23;
  const x=env*(Math.sin(phase)+.25*Math.sin(2*phase+.2)+.087*Math.cos(3*phase));
  b.getChannelData(0)[i]=x;if(channels>1)b.getChannelData(1)[i]=-x;
 }
 return b;
}
function measure(buf,a,b){
 const sr=buf.sampleRate,ch=buf.getChannelData(0),cross=[];
 for(let i=Math.round(sr*a)+1;i<Math.min(buf.length,sr*b);i++)
  if(ch[i-1]<0&&ch[i]>=0)cross.push(i-ch[i]/(ch[i]-ch[i-1]));
 assert(cross.length>=4);const f=sr*(cross.length-1)/(cross.at(-1)-cross[0]);
 return 69+12*Math.log2(f/440);
}
function difference(a,b,from,to){
 let peak=0;
 for(let i=from;i<to;i++)peak=Math.max(peak,Math.abs(a[i]-b[i]));
 return peak;
}
const cfg={enabled:true,localOnly:true,mode:'scale',key:'C',scale:'major',strength:92,speed:82,events:[],keyOrigin:0,midiOrigin:0};
const note=(a,b,n)=>({kind:'note',a,b,note:n,base:56.31,keep:0,amount:100,glide:15});
const summarize=x=>Math.round(x*1000)/1000;
(async()=>{
 const checks=[];
 for(const sr of [44100,48000]){
  const buf=fixture(sr),analysis=await scope.toneAnalysis(buf);
  const a=Math.round(.611*sr),b=Math.round(2.529*sr);
  const fixed=await scope.npRenderClip(buf,analysis,cfg,[note(a,b,57)]),estimate=measure(fixed,.84,2.18);
  const clean=measure(buf,.84,2.18),before=difference(buf.data[0],fixed.data[0],0,a),after=difference(buf.data[0],fixed.data[0],b,buf.length);
  assert.equal(before,0);assert.equal(after,0);assert(Math.abs(estimate-57)<.035);
  assert(Math.abs(clean-56.31)<.01);
  for(let i=0;i<fixed.length;i++)assert(Math.abs(fixed.data[0][i]+fixed.data[1][i])<1e-7);
  const dry=await scope.npRenderClip(buf,analysis,{...cfg,localOnly:false,strength:100},[{kind:'dry',a,b}]);
  assert.equal(difference(buf.data[0],dry.data[0],a,b),0);assert(Math.abs(measure(dry,2.9,3.7)-57)<.04);
  const vb=fixture(sr,4,.31),va=await scope.toneAnalysis(vb);
  const segments=scope.npDetect(va,vb.length,sr);
  assert(segments.length===1,'vibrato became multiple notes '+segments.length);
  const keep=await scope.npRenderClip(vb,va,cfg,[{...note(a,b,57),keep:100}]);
  const flat=await scope.npRenderClip(vb,va,cfg,[note(a,b,57)]);
  function variation(buf){const arr=[];for(let t=.78;t<2.25;t+=.031)arr.push(measure(buf,t,t+.052));return Math.max(...arr)-Math.min(...arr)}
  const wide=variation(keep),tight=variation(flat);
  assert(wide>.38&&tight<.13,JSON.stringify({wide,tight}));
  const drawn={...note(a,b,58),kind:'line',line:[[a,55],[b,61]]};
  const swept=await scope.npRenderClip(buf,analysis,cfg,[drawn]);
  const start=measure(swept,.85,.95),end=measure(swept,2.21,2.31);
  assert(end-start>3.5&&end<62);
  const c={id:1,at:0,from:0,frames:buf.length,pitchEdits:[drawn]},track={buffer:buf,role:'主唱',offset:1,regions:[c],autoTone:cfg};
  const whole=await scope.npRenderTrack(track,cfg);
  const cut=Math.round(1.41*sr),slices=[{...c,frames:cut},{...c,id:2,from:cut,at:cut,frames:c.frames-cut}];
  const split=await scope.npRenderTrack({...track,regions:slices},cfg);
  const seam=difference(whole.data[0],split.data[0],0,whole.length);
  assert(seam<.00015,'cut changed rendering '+seam);
  const reversed={...c,from:Math.round(sr*.4),frames:Math.round(sr*2.6),reverse:true};
  const edits=scope.npLocalEdits(reversed);
  const stored=scope.npWritePiece(reversed,edits,[]);assert.equal(JSON.stringify(stored.pitchEdits),JSON.stringify(scope.npSafeEdits([drawn],buf.length)));
  const backward=await scope.npRenderTrack({...track,regions:[reversed]},cfg);
  const reverseStart=measure(backward,.77,.87),reverseEnd=measure(backward,2.05,2.15);
  assert(reverseStart-reverseEnd>3);
  const unit={id:2,source:buf,at:0,from:0,frames:buf.length,pitchEdits:[note(a,b,59)]};
  const dryLayer=fixture(sr,4,0,1),mixed={...track,buffer:dryLayer,regions:[{id:1,at:0,from:0,frames:dryLayer.length},unit]};
  const layered=await scope.npRenderTrack(mixed,cfg);
  const only=await scope.npRenderTrack({...track,regions:[unit]},cfg);
  let layerError=0;
  for(let j=0;j<layered.length;j++){
    layerError=Math.max(layerError,Math.abs(layered.data[0][j]-only.data[0][j]-dryLayer.data[0][j]));
  }
  assert(layerError<.00001);
  const midi=await scope.npRenderClip(buf,analysis,{...cfg,mode:'midi',localOnly:false,strength:100,events:[{time:0,note:60,velocity:100},{time:3.2,note:60,velocity:0}]},[note(a,b,57)]);
  assert(Math.abs(measure(midi,.1,.52)-60)<.08&&Math.abs(measure(midi,1.1,2.2)-57)<.05);
  const sanitized=scope.npSafeEdits([note(88,20,57),note(a,b,NaN),note(a,b,199),note(a+1,b-1,56),note(b,buf.length+10,55)],buf.length);
  assert.equal(sanitized.length,1);assert.equal(sanitized[0].note,96);
  checks.push({sr,raw:summarize(clean),fixed:summarize(estimate),before,after,wide:summarize(wide),tight:summarize(tight),start:summarize(start),end:summarize(end),seam,layerError,reverseStart:summarize(reverseStart),reverseEnd:summarize(reverseEnd)});
 }
 console.log(JSON.stringify({ok:true,checks}));console.log('PASS sample preservation, direction, overlap, split, MIDI precedence, dry bypass, vibrato, sweep, stereo');
})().catch(e=>{console.error(String(e.stack||e).slice(0,650));process.exitCode=1});
