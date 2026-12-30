// 480 PPQ clips. The score is immutable outside its editor, the waveform is a
// normal dry source. No plugin or MIDI device is needed to reopen a project.
const scorePPQ=480,scoreBar=1920,scoreLimit=2048;
const scoreVoices={keys:'玻璃电钢',pluck:'短拨弦',bass:'低音合成器',sub:'808 滑音低音',pad:'宽立体声铺底',lead:'模拟主奏',organ:'拉杆风琴',bell:'调频钟琴',drums:'鼓机',sample:'采样器'};
const scoreKit=[[36,'底鼓'],[38,'军鼓'],[39,'拍手'],[42,'闭镲'],[46,'开镲'],[45,'通鼓'],[37,'边击'],[49,'吊镲']];
const scoreSteps={480:'1/4',240:'1/8',160:'1/8 T',120:'1/16',80:'1/16 T',60:'1/32'};
function scoreDefault(kind='keys'){
  return {v:1,kind,bars:2,grid:120,swing:0,repeat:1,attack:4,release:155,brightness:62,root:60,
    trimStart:0,trimEnd:1000,reverse:false,loop:false,notes:[]};
}
function scoreValidate(raw){
  const bad=()=>{throw Error('编曲参数或音符超出范围。')};
  const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b?n:bad();
  if(!raw||raw.v!==1||typeof raw.kind!=='string'||!Object.hasOwn(scoreVoices,raw.kind)||
     !Number.isInteger(raw.grid)||!Object.hasOwn(scoreSteps,raw.grid)||!Array.isArray(raw.notes)||raw.notes.length>scoreLimit)bad();
  const x=scoreDefault(raw.kind);
  for(const [k,min,max] of [['grid',60,480],['bars',1,16],['repeat',1,8],['swing',0,75],['attack',0,1200],['release',5,2400],['brightness',0,100],['root',0,127],['trimStart',0,999],['trimEnd',1,1000]])x[k]=int(raw[k],min,max);
  if(x.trimStart>=x.trimEnd||typeof raw.loop!=='boolean'||typeof raw.reverse!=='boolean')bad();
  x.reverse=raw.reverse;x.loop=raw.loop;
  const end=x.bars*scoreBar;
  for(const n of raw.notes){
    if(!n||typeof n!=='object')bad();
    const p=int(n.p,0,127),t=int(n.t,0,end-1),d=int(n.d,1,end-t),v=int(n.v,1,127);
    if(x.kind==='drums'&&!scoreKit.some(a=>a[0]===p))bad();
    x.notes.push({t,p,d,v});
  }
  return x;
}
function scoreSwing(x,t){
  const a=x.grid,base=Math.floor(t/(2*a))*2*a,r=t-base;
  return t+Math.min(r,2*a-r)*x.swing/100;
}
function scoreSchedule(x,offset,once=false){
  if(!Number.isFinite(offset)||offset<0||offset>=3600)throw Error('时间线起点无效。');
  const origin=beatIndex(offset),per=x.bars*scoreBar,reps=once?1:x.repeat;
  const sec=t=>beatTime(origin+t/scorePPQ)-offset;
  const duration=sec(per*reps);
  if(!(duration>0&&duration<=150)||x.notes.length*reps>8192)throw Error('请减少小节数或循环次数，每次最多 150 秒和 8192 次触发。');
  const events=[];let work=0;
  for(let i=0;i<reps;i++)for(const n of x.notes){
    const begin=sec(i*per+scoreSwing(x,n.t)),end=sec(i*per+scoreSwing(x,n.t+n.d));
    const start=Math.max(0,Math.round(begin*ac.sampleRate)),stop=Math.max(start+1,Math.round(end*ac.sampleRate));
    work+=stop-start+Math.round(ac.sampleRate*(x.kind==='drums'?1.1:x.release/1000));
    if(work>ac.sampleRate*1100)throw Error('音符过于密集，请分段渲染或缩短释放时间。');
    events.push({start,stop,p:n.p,v:n.v});
  }
  events.sort((a,b)=>a.start-b.start||a.p-b.p);
  return {duration,frames:Math.round(duration*ac.sampleRate),events};
}
function scoreDrum(p,i,sr,seed,tone){
  const t=i/sr,f=2*Math.PI*t;
  seed.value=(Math.imul(seed.value,1664525)+1013904223)|0;
  const n=seed.value/2147483648,h=(n-seed.last)*.7;seed.last=n;
  switch(p){
    case 36:return .96*Math.sin(2*Math.PI*(49*t+2.4*(1-Math.exp(-t*68))))*Math.exp(-t*9)+h*.18*Math.exp(-t*280);
    case 38:return .56*Math.sin(f*182)*Math.exp(-t*26)+(.47*n+.36*h)*Math.exp(-t*17);
    case 39:return (.65*h+.23*n)*(.6*Math.exp(-t*14)+(t<.038?.65*Math.exp(-(t%.012)*245):0));
    case 45:return .9*Math.sin(f*101+4.4*(1-Math.exp(-48*t)))*Math.exp(-t*9);
    case 37:return (.6*Math.sin(f*1380)+.26*Math.sin(f*630)+n*.14)*Math.exp(-t*105);
    default:return (.27+.2*tone)*(h+.16*Math.sin(f*5348)*Math.sin(f*6173))*Math.exp(-t*(p===42?85:p===46?12:5));
  }
}
function scoreVoice(x,n,left,right,sample,previous){
  const sr=ac.sampleRate,kind=x.kind,kit=kind==='drums',smp=kind==='sample',hz=440*2**((n.p-69)/12),tau=2*Math.PI;
  const att=Math.max(.001,x.attack/1000),rel=x.release/1000,hold=(n.stop-n.start)/sr,bright=x.brightness/100;
  const amp=(n.v/127)**1.4*(kit?.72:smp?.83:.48),frames=left.length;
  const length=Math.min(frames-n.start,Math.ceil(sr*(kit?(n.p===49?1.1:n.p===46?.55:.42):hold+rel)));
  if(length<=0)return;
  const from=smp?Math.floor(sample.length*x.trimStart/1000):0,to=smp?Math.ceil(sample.length*x.trimEnd/1000):0;
  const sl=smp?sample.getChannelData(0):null,srgt=smp&&sample.numberOfChannels===2?sample.getChannelData(1):sl;
  const rate=smp?2**((n.p-x.root)/12)*sample.sampleRate/sr:1,span=to-from,seed={value:0x9e3779b9^n.p^n.start,last:0};
  const gain=k=>Math.sin(k),harm=Math.floor(sr*.46/hz),freq=tau*hz;
  const cut=1-Math.exp(-tau*Math.min(sr*.4,320+bright*bright*15500)/sr);
  let fl=0,fr=0,phase=0;
  const port=previous&&n.start-previous.stop<sr*.033?440*2**((previous.p-69)/12):hz;
  for(let i=0;i<length;i++){
    const t=i/sr,j=n.start+i;
    let a=0,b=0,env=Math.min(1,(length-i)/(sr*.003));
    if(kit){
      a=b=scoreDrum(n.p,i,sr,seed,bright);
      if(n.choke!=null)env*=clamp((n.choke-j)/(sr*.004),0,1);
    }else{
      env*=Math.min(1,t/att)*(t>hold?Math.max(0,1-(t-hold)/rel)**2:1);
      if(smp){
        let pos=i*rate;if(!x.loop&&pos>=span)break;
        pos%=span;
        const ix=Math.floor(pos),mix=pos-ix,k=x.reverse?to-1-ix:from+ix,m=x.reverse?Math.max(from,k-1):Math.min(to-1,k+1);
        a=sl[k]+(sl[m]-sl[k])*mix;b=srgt[k]+(srgt[m]-srgt[k])*mix;
        const cross=Math.max(1,Math.min(span*.2,sample.sampleRate*.003));
        env*=Math.min(1,(span-pos)/cross,x.loop?pos/cross:1);
      }else{
        const f=t*freq,s=gain(f),second=harm>=2?gain(2*f):0,third=harm>=3?gain(3*f):0;
        if(kind==='pad'){
          a=.6*s+.29*gain(f*.9962)+.16*second;b=.6*s+.29*gain(f*1.0043)+.16*second;
          env*=Math.min(1,t/.085);
        }else{
          if(kind==='keys')a=(s+.45*bright*second*Math.exp(-t*5)+.18*third*Math.exp(-t*8))*Math.exp(-t*1.7);
          if(kind==='pluck')a=(s+.58*second+.24*third)*Math.exp(-t*6.5);
          if(kind==='bass')a=.85*s+.22*second+.16*third;
          if(kind==='sub'){phase+=tau*(hz+(port-hz)*Math.exp(-t*28)+hz*.68*Math.exp(-t*110))/sr;a=Math.tanh(1.4*gain(phase))*Math.exp(-t*.9)}
          if(kind==='lead'){
            a=s;for(let k=2;k<=Math.min(9,harm);k++)a+=gain(f*k)*bright/k;
          }
          if(kind==='organ')a=.64*s+.3*second+.17*third+(harm>=4?.16*gain(4*f):0);
          if(kind==='bell')a=gain(f+(harm>=5?1.75:0)*Math.exp(-t*4)*gain(f*2.01))*Math.exp(-t*2);
          b=a;
        }
      }
    }
    fl+=(a-fl)*cut;fr+=(b-fr)*cut;
    left[j]+=fl*amp*env;right[j]+=fr*amp*env;
  }
}
// Long renders run the same DSP in a disposable worker. Copy sample data
// once and transfer output buffers. Only the UI thread owns AudioBuffers.
function scoreFinish70(l,r,rate){
  let peak=0;
  for(let i=0;i<l.length;i++)peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]));
  if(!Number.isFinite(peak))throw Error('采样包含无效数值。');
  const scale=Math.min(1,.92/(peak||1)),fade=Math.round(.003*rate);
  for(let i=0;i<l.length;i++){
    const g=scale*Math.min(1,i/fade,(l.length-1-i)/fade);l[i]*=g;r[i]*=g;
  }
}
function scoreThread70(){
  self.onmessage=({data:{x,plan,pcm,rate}})=>{
    try{
      ac.sampleRate=rate;
      const l=new Float32Array(plan.frames),r=new Float32Array(plan.frames);
      const sample=pcm&&{...pcm,getChannelData:i=>pcm.data[i]};
      let prev;
      for(const n of plan.events){scoreVoice(x,n,l,r,sample,prev);prev=n}
      scoreFinish70(l,r,rate);self.postMessage({l,r},[l.buffer,r.buffer]);
    }catch(e){self.postMessage({error:e.message})}
  };
}
async function scoreWorker70(x,plan,sample,valid){
  if(typeof Worker!=='function')return null;
  const code=['"use strict";const ac={},clamp=(x,a,b)=>Math.min(b,Math.max(a,x));',
    scoreDrum.toString(),scoreVoice.toString(),scoreFinish70.toString(),'('+scoreThread70.toString()+')()'].join('\n');
  const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
  let worker,timer,deadline;
  try{
    try{worker=new Worker(url)}catch{return null}
    const pcm=x.kind==='sample'?{sampleRate:sample.sampleRate,length:sample.length,numberOfChannels:sample.numberOfChannels,
      data:Array.from({length:sample.numberOfChannels},(_,i)=>sample.getChannelData(i).slice())}:null;
    const result=await new Promise((resolve,reject)=>{
      timer=setInterval(()=>{if(!valid())reject(Error('编曲预览已取消。'))},75);
      deadline=setTimeout(()=>reject(Error('编曲渲染超时，请分段处理。')),90000);
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data);
      worker.onerror=e=>{e.preventDefault();resolve(null)};
      worker.postMessage({x,plan,pcm,rate:ac.sampleRate},pcm?pcm.data.map(a=>a.buffer):[]);
    });
    if(!result)return null;
    if(!valid())throw Error('编曲预览已取消。');
    const b=ac.createBuffer(2,plan.frames,ac.sampleRate);
    b.copyToChannel(result.l,0);b.copyToChannel(result.r,1);return b;
  }finally{clearTimeout(deadline);clearInterval(timer);worker?.terminate();URL.revokeObjectURL(url)}
}
async function scoreRender(raw,offset,sample,{once=false,valid=()=>true,hit=null}={}){
  const x=scoreValidate(raw);
  if(!x.notes.length)throw Error('请先写入音符或鼓点。');
  if(x.kind==='sample'&&(!sample||!(sample.duration>0&&sample.duration<=30.01)||![1,2].includes(sample.numberOfChannels)))throw Error('请选择 30 秒以内的单声道或立体声采样。');
  const plan=hit?{frames:Math.round(ac.sampleRate*2),events:[{start:0,stop:Math.round(ac.sampleRate*1.6),...hit}]}:scoreSchedule(x,offset,once);

  let prev,hat,deadline=performance.now()+9;
  if(x.kind==='drums')for(const n of plan.events){
    if(n.p===42||n.p===46){if(hat)hat.choke=n.start+Math.round(.004*ac.sampleRate);hat=n.p===46?n:null}
  }
  if(!valid())throw Error('编曲预览已取消。');
  if(!hit&&(plan.frames>=ac.sampleRate*3||plan.events.length>=12)){
    const out=await scoreWorker70(x,plan,sample,valid);
    if(out)return out;
  }
  const b=ac.createBuffer(2,plan.frames,ac.sampleRate),l=b.getChannelData(0),r=b.getChannelData(1);
  for(const event of plan.events){
    if(!valid())throw Error('编曲预览已取消。');
    scoreVoice(x,event,l,r,sample,prev);prev=event;
    if(!hit&&performance.now()>=deadline){await new Promise(r=>setTimeout(r,0));deadline=performance.now()+9}
  }
  scoreFinish70(l,r,ac.sampleRate);
  return b;
}
function scoreStore(t,storeAudio){
  if(!t.score68)return;
  const out=scoreValidate(t.score68);
  if(out.kind==='sample'){if(!t.scoreSample68)throw Error('找不到原始采样。');out.sample=storeAudio(t.scoreSample68)}
  return out;
}
async function scoreRead(tr,data,readAudio){
  const score=scoreValidate(data);
  if(score.kind==='sample'){
    tr.scoreSample68=await readAudio(data.sample);
    if(tr.scoreSample68.duration>30.01||tr.scoreSample68.numberOfChannels>2)throw Error('采样格式无效。');
  }
  tr.score68=score;
}
function scoreWritable(t){
  return !!(t&&state.tracks.includes(t)&&t.score68&&!editLocked(t)&&!t.regions&&!t.master&&!t.blank&&!t.guide&&!t.pluginPrint&&!t.comp&&
    !(typeof frozenTracks!=='undefined'&&frozenTracks.has(t)));
}
function scoreCommit(raw,sample,buffer,offset,target,name,ai=false){
  const x=scoreValidate(raw);
  if(target&&!scoreWritable(target))throw Error('原轨已剪辑、锁定或冻结，请另存为新轨。');
  if(!Number.isFinite(offset)||offset<0||offset+buffer.duration>3600.00001||(!state.freeTimeline&&offset+buffer.duration>state.duration+.00005))
    throw Error('片段超出工程，请前移起点或减少循环。');
  const t=target||Object.assign(track(name||scoreVoices[x.kind],'伴奏',buffer,.85,false,offset),{locked:false,profile:'dry',color:x.kind==='drums'?'#ffa975':'#8edfd2'});
  historyAction((ai?'AI · ':'')+(target?'更新编曲':'新建编曲轨'),()=>{
    if(target){setTrackPosition(t,offset);t.buffer=buffer;delete t._arrangement;delete t._pitchedArrangement}
    t.score68=x;t.scoreSample68=x.kind==='sample'?sample:null;
    if(!target)insertLane(t,state.tracks.at(-1));
    if(state.freeTimeline&&offset+buffer.duration>state.duration){state.duration=Math.min(3600,Math.ceil(offset+buffer.duration));state.groups=parseLyrics(state.raw,state.duration)}
    room.trackDirty=room.liveDirty=true;
  });
  if(ai)mcpMarkEdit();
  paintSong();refreshRoom();paintTrackSummary();return t;
}
