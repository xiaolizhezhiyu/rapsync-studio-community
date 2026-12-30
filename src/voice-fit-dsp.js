// Voice matching works on the local take. The project stores only the recipe,
// never another copy of the take, an FFT buffer or a Web Audio node.
const VF_CENTERS=[80,100,125,160,200,250,315,400,500,630,800,1000,1250,1600,2000,2500,3150,4000,5000,6300,8000,10000,12500,16000];
const VF_STYLES=['natural','match','clear'];
const vfDb=x=>10*Math.log10(Math.max(x,1e-12));
const vfAmp=x=>Math.pow(10,x/20);
const vfNum=(value,lo,hi,fallback=0)=>typeof value==='number'&&Number.isFinite(value)?clamp(value,lo,hi):fallback;
const vfRound=n=>Math.round(n*100)/100;
function vfQuantile(seq,q){
  return vfPercentile(seq.slice().sort((x,y)=>x-y),q);
}
function vfPercentile(a,q){
  if(!a.length)return 0;
  const i=(a.length-1)*q,k=Math.floor(i);
  return a[k]+(a[Math.min(k+1,a.length-1)]-a[k])*(i-k);
}
function vfSafeFit(x,child=false){
  if(!x||typeof x!=='object'||x.v!==1||!x.eq||!Array.isArray(x.eq)||x.eq.length!==4||!x.eq.every(Number.isFinite))return null;
  const result={v:1,on:x.on!==false,mode:VF_STYLES.includes(x.mode)?x.mode:'natural',amount:vfNum(x.amount,0,125,100),
    reference:typeof x.reference==='string'?x.reference.slice(0,90):'',mud:x.mud!==false,duck:vfNum(x.duck,0,3),
    eq:x.eq.map(n=>vfNum(n,-3.5,3.5)),center:vfNum(x.center,200,420,310),cut:vfNum(x.cut,0,3),
    ess:vfNum(x.ess,0,3.5),level:vfNum(x.level,0,2),trim:vfNum(x.trim,-12,2),seconds:vfNum(x.seconds,0,15)};
  const front=x.front&&vfSafeFront(x.front);if(front)result.front=front;
  if(x.v49&&typeof vocal49Safe==='function'){const v=vocal49Safe(x.v49);if(v)result.v49=v}
  if(!child&&Array.isArray(x.ranges)){
    const ranges=[];let last=-Infinity;
    for(const e of x.ranges.slice(0,128)){
      if(!e||!Number.isFinite(e.start)||!Number.isFinite(e.end)||e.start<last||e.end-e.start<.02-1e-9)continue;
      // A whole-track move may park an interval before zero or past the end.
      // Keep its exact bounds so reversing the move restores the entire phrase.
      const parked=e.start<0||e.end>3600;
      if(parked&&(e.moved!==true||e.start< -7200||e.end>10800||e.end-e.start>3600))continue;
      const fit=vfSafeFit(e.fit,true);if(!fit?.amount)continue;
      ranges.push(parked?{start:e.start,end:e.end,fit,moved:true}:{start:e.start,end:e.end,fit});last=e.end;
    }
    if(ranges.length)result.ranges=ranges;
  }
  return result;
}
// Only explicit whole-track moves opt into this translation. Timeline search,
// clip trimming and the per-singer section map remain on the project clock.
function vfShiftRanges(fit,delta){
  if(!fit?.ranges?.length||!Number.isFinite(delta)||Math.abs(delta)<1e-10)return fit;
  return {...fit,ranges:fit.ranges.map(r=>{
    const start=r.start+delta,end=r.end+delta;
    return start<0||end>3600?{start,end,fit:r.fit,moved:true}:{start,end,fit:r.fit};
  })};
}
// Intervals use the project clock, like the singer/section plan. Later edits
// split only their intersection. Existing non-overlapping sections survive.
function vfInsertRange(previous,fit,range){
  const parent=vfSafeFit(previous)||vfSafeFit({v:1,amount:0,eq:[0,0,0,0]});
  const ranges=[],start=range.start,end=range.end;
  for(const e of parent.ranges||[]){
    if(e.end<=start||e.start>=end){ranges.push(e);continue}
    if(start-e.start>=.02)ranges.push({...e,end:start});
    if(e.end-end>=.02)ranges.push({...e,start:end});
  }
  if(fit)ranges.push({start,end,fit:vfSafeFit(fit,true),moved:range.moved===true});
  if(ranges.length>128)throw Error('单轨最多保存 128 个适配区间，请先移除不需要的段落。');
  parent.ranges=ranges.sort((a,b)=>a.start-b.start);
  if(fit)parent.on=true;
  return parent.amount||ranges.length?vfSafeFit(parent):null;
}
function vfAtTime(fit,time){
  const list=fit?.ranges;if(!list?.length)return fit;
  let a=0,b=list.length-1;
  while(a<=b){
    const i=(a+b)>>1,p=list[i];
    if(time<p.start)b=i-1;else if(time>=p.end)a=i+1;else return p.fit;
  }
  return fit;
}
function vfHasDuck(f){
  return !!(f&&(f.amount&&f.duck||f.ranges?.some(p=>p.fit.duck&&p.fit.amount)));
}
function vfEnabled(t){
  return !!(t&&voiceEligible(t)&&!t.guide&&!t.master&&t.voiceFit?.on&&(t.voiceFit.amount>0||t.voiceFit.ranges?.length)&&!state.fxBypass&&!t.fxBypass&&t.profile!=='dry');
}
function vfIsTake(t){
  return !!(t&&voiceEligible(t)&&!t.guide&&!t.master&&trackFrames(t)>0);
}
// Unwindowed measurements are independent of FFT size and channel phase.
// This is an internal mid/high-weighted RMS estimate, not an LUFS meter.
function vfMeter(buf,start=0,length=buf.duration){
  const sr=buf.sampleRate,a=Math.max(0,Math.round(start*sr)),b=Math.min(buf.length,Math.round((start+length)*sr));
  const step=Math.max(1,Math.round(sr*.04)),powers=[],weighted=[];
  let peak=0,clips=0,count=0;
  for(let c=0;c<Math.min(buf.numberOfChannels,2);c++){
    const data=buf.getChannelData(c),lp=1-Math.exp(-2*Math.PI*1550/sr),hp=1-Math.exp(-2*Math.PI*65/sr);
    let bass=0,low=0;
    for(let i=a,k=0;i<b;i+=step,k++){
      let p=0,w=0,m=0;const end=Math.min(b,i+step);
      for(let j=i;j<end;j++){
        const s=data[j],abs=Math.abs(s);
        bass+=hp*(s-bass);
        const y=s-bass;low+=lp*(y-low);
        const z=y+.62*(y-low);
        p+=y*y;w+=z*z;m=Math.max(m,abs);if(abs>=.999)clips++;
      }
      count+=end-i;peak=Math.max(peak,m);
      const n=(end-i)*Math.min(buf.numberOfChannels,2);
      powers[k]=(powers[k]||0)+p/n;weighted[k]=(weighted[k]||0)+w/n;
    }
  }
  const sorted=powers.slice().sort((a,b)=>a-b),high=vfPercentile(sorted,.93),gate=Math.max(2.5e-7,high*.0063,vfPercentile(sorted,.995)*.00063);
  let sum=0;const levels=[];
  powers.forEach((p,i)=>{if(p>gate){levels.push(vfDb(p));sum+=weighted[i]}});
  levels.sort((a,b)=>a-b);
  return {peak,clips,clipRatio:clips/Math.max(1,count),loud:vfDb(sum/Math.max(1,levels.length)),
    active:Math.min((b-a)/sr,levels.length*step/sr),range:vfPercentile(levels,.9)-vfPercentile(levels,.1),
    powers,gate,step,first:a,stop:b};
}
function vfPartSpans(t,singer=''){
  const plan=state.vocalPlan;
  if(!plan?.enabled||t._vfFile)return [];
  const start=t.offset||0,stop=start+trackDuration(t);
  return plan.rows.map((row,i)=>({i,row,start:Math.max(0,start,row.start),end:Math.min(stop,plan.rows[i+1]?.start??state.duration)}))
    .filter(p=>p.end-p.start>=.6&&(!singer||p.row.singer===singer||p.row.together));
}
// Analysis sessions own one window. Cache dry statistics separately from
// rendered buffers: the latter may be gain-adjusted in place during review.
const vfDryCache=new WeakMap(),vfWindowScores=new WeakMap();
function vfDryTraits(buf,start=0,length=buf.duration){
  const key=[Math.round(start*buf.sampleRate),Math.round((start+length)*buf.sampleRate)].join('/');
  let cache=vfDryCache.get(buf);
  if(!cache){cache=new Map();vfDryCache.set(buf,cache)}
  if(!cache.has(key)){
    const value=vfTraits(buf,start,length);
    if(cache.size>=6)cache.delete(cache.keys().next().value);
    cache.set(key,value);
  }
  const data=cache.get(key);
  return {...data,curve:data.curve.slice()};
}
function vfActivityScores(buf,first,last,hop){
  const cached=vfWindowScores.get(buf);
  if(cached&&cached.first===first&&cached.last===last)return cached.scores;
  const a=buf.getChannelData(0),d=buf.numberOfChannels>1?buf.getChannelData(1):a,chunks=[];
  for(let j=first;j<last;j+=hop){
    let p=0;const limit=Math.min(last,j+hop);
    for(let i=j;i<limit;i+=12)p+=a[i]*a[i]+d[i]*d[i];
    chunks.push(p*6/Math.max(1,limit-j));
  }
  const gate=Math.max(2.5e-7,vfQuantile(chunks,.96)*.01,vfQuantile(chunks,.998)*.002);
  const scores=Float64Array.from(chunks,p=>p>gate?1+clamp(vfDb(p/gate)/50,0,.28):0);
  vfWindowScores.set(buf,{first,last,scores});return scores;
}
function vfWindow(t,mode='auto',pos=state.time,bounds=null){
  const b=arrangedBuffer(t),base=t.offset||0;
  const part=mode.startsWith('part-')?vfPartSpans(t).find(p=>p.i===+mode.slice(5)):null;
  const saved=mode.startsWith('saved-')?t.voiceFit?.ranges?.[+mode.slice(6)]:null;
  const limit=bounds||part||saved||(mode==='range'?vfSelection():null);
  const from=Math.max(0,base,limit?.start??0),end=Math.min(base+b.duration,limit?.end??Infinity,t._vfFile?Infinity:state.duration);
  if(end-from<.6)throw Error('这段可分析的声音不足 0.6 秒，换成自动选段或移动播放头再试。');
  let start=mode==='cursor'?clamp(pos,from,end):from,stop=Math.min(end,start+15);
  if((mode==='auto'||part)&&end-from>15){
    const w=Math.round(b.sampleRate*.1),size=150;
    const scores=vfActivityScores(b,Math.round((from-base)*b.sampleRate),Math.min(b.length,Math.round((end-base)*b.sampleRate)),w);
    let best=-Infinity,sum=0,first=0;
    for(let i=0;i<scores.length;i++){
      sum+=scores[i]-(i>=size?scores[i-size]:0);
      if(i<size-1)continue;
      const k=i-size+1,at=from+k*.1,score=sum-Math.min(2,Math.abs(at-pos)/12);
      if(score>best+.00001){first=k;best=score}
    }
    start=Math.max(from,Math.min(end-15,from+first*.1));stop=Math.min(end,start+15);
  }
  if(stop-start<.6)throw Error('播放头在本轨末尾，请向前移动或选「自动选择」。');
  return {start,end:stop,duration:stop-start};
}
const vfFftTables=new Map();
function vfFftTable(n,sr){
  const key=n+'/'+sr;if(vfFftTables.has(key))return vfFftTables.get(key);
  const win=new Float32Array(n),rev=new Uint16Array(n),cos=new Float32Array(n/2),sin=new Float32Array(n/2),bin=new Int16Array(n/2);
  for(let i=0;i<n;i++){
    win[i]=.5-.5*Math.cos(2*Math.PI*i/(n-1));
    rev[i]=(rev[i>>1]>>1)|((i&1)?n>>1:0);
    if(i>=n/2)continue;
    cos[i]=Math.cos(i*2*Math.PI/n);sin[i]=-Math.sin(i*2*Math.PI/n);
    const hz=i*sr/n;
    let k=0;while(k<VF_CENTERS.length-1&&hz*hz>VF_CENTERS[k]*VF_CENTERS[k+1])k++;
    bin[i]=hz>=68&&hz<=17000?k:-1;
  }
  const table={win,rev,cos,sin,bin};vfFftTables.set(key,table);return table;
}
function vfSpectrumFrame(data,from,to,re,im,table,bands){
  const {rev,win,cos,sin,bin}=table,n=re.length;
  im.fill(0);
  for(let j=0;j<n;j++)re[rev[j]]=(j+from<to?data[from+j]:0)*win[j];
  for(let span=2;span<=n;span*=2){
    const half=span/2,stride=n/span;
    for(let i=0;i<n;i+=span)for(let j=0,k=0;j<half;j++,k+=stride){
      const a=i+j,b=a+half,x=re[b]*cos[k]-im[b]*sin[k],y=re[b]*sin[k]+im[b]*cos[k];
      re[b]=re[a]-x;im[b]=im[a]-y;re[a]+=x;im[a]+=y;
    }
  }
  for(let k=1;k<n/2;k++)if(bin[k]>=0)bands[bin[k]]+=re[k]*re[k]+im[k]*im[k];
}
function vfTraits(buf,start=0,length=buf.duration){
  const m=vfMeter(buf,start,length);
  if(m.active<.52||m.loud< -60||!Number.isFinite(m.loud))throw Error('没有检测到足够清晰的声音。请选有演唱的片段，或重新录一段试唱。');
  const n=buf.sampleRate>=36000?2048:1024,table=vfFftTable(n,buf.sampleRate);
  const re=new Float32Array(n),im=new Float32Array(n),bands=new Float64Array(VF_CENTERS.length);
  const a=buf.getChannelData(0),b=buf.numberOfChannels>1?buf.getChannelData(1):null;
  const sums=Array(bands.length).fill(0),sibs=[],concentration=[];
  let weight=0;
  for(let f=0;f<m.powers.length;f++){
    if(m.powers[f]<=m.gate)continue;
    const from=m.first+f*m.step;
    bands.fill(0);vfSpectrumFrame(a,from,m.stop,re,im,table,bands);
    if(b)vfSpectrumFrame(b,from,m.stop,re,im,table,bands);
    let total=0;for(const v of bands)total+=v;
    if(total<1e-7)continue;
    const w=Math.sqrt(total);
    for(let i=0;i<bands.length;i++)sums[i]+=bands[i]/total*w;
    weight+=w;sibs.push(vfDb((bands[18]*.4+bands[19]+bands[20])/total));
    concentration.push(Math.max(...bands)/total);
  }
  if(!weight)throw Error('录音主要是静音或极低频，换一段有咬字的人声再分析。');
  const band=(i,j)=>vfDb(sums.slice(i,j+1).reduce((a,b)=>a+b,0)/weight);
  const curve=sums.map(v=>vfRound(Math.max(-58,vfDb(v/weight))));
  let center=5;for(let i=4;i<=7;i++)if(sums[i]>sums[center])center=i;
  return {curve,low:band(4,7),box:band(8,12),presence:band(14,17),air:band(19,22),
    ess:vfQuantile(sibs,.9),center:VF_CENTERS[center],loud:m.loud,peak:m.peak,active:m.active,
    range:m.range,clipRatio:m.clipRatio,steady:m.range<1.6&&(vfQuantile(concentration,.5)>.7||band(0,12)< -10)};
}
function vfProfileData(traits){
  const p={curve:traits.curve.slice()};
  for(const k of ['low','box','presence','air','ess','range','active','center'])p[k]=vfRound(traits[k]);
  return p;
}
function vfReadProfile(p){
  if(!p||!Array.isArray(p.curve)||p.curve.length!==VF_CENTERS.length||!p.curve.every(Number.isFinite))return null;
  if(!['low','box','presence','air','ess','range','active','center'].every(k=>Number.isFinite(p[k])))return null;
  return {curve:p.curve.map(v=>clamp(v,-60,0)),low:clamp(p.low,-60,0),box:clamp(p.box,-60,0),
    presence:clamp(p.presence,-60,0),air:clamp(p.air,-60,0),ess:clamp(p.ess,-60,0),
    range:clamp(p.range,0,80),center:clamp(p.center,200,400),active:clamp(p.active,0,15)};
}
// Choose a small, bounded correction against the sound AFTER the existing
// preset. With no reference we only correct excursions outside a broad range.
function vfSuggest(dry,base,ref,opts){
  const mode=opts.mode==='match'&&!ref?'natural':opts.mode;
  const trust=clamp(Math.min(dry.active,ref?.active??15)/4,.35,1);
  const follow=ref?(mode==='match'?.86:mode==='clear'?.42:.30):0;
  const delta=(k,lo,hi,weight,limit,bias=0)=>{
    const current=base[k],natural=clamp(current,lo,hi);
    const target=ref?clamp(ref[k],lo-3,hi+3):natural;
    const diff=(natural-current)*(1-follow)+(target-current)*follow+bias;
    // Do not drive a shelf into a missing high band.
    return vfRound(clamp(diff*weight*trust,-limit,limit)*(diff>0&&current< -35?.3:1));
  };
  const bright=mode==='clear',match=mode==='match';
  const eq=[delta('low',-10,-4.8,.60,2.5,bright?-1:0),delta('box',-11,-5,.42,1.8),
    delta('presence',-15,-8,.48,match?3:2.4,bright?2.6:0),delta('air',-25,-13,.30,2.2,bright?2.2:0)];
  const mud=clamp((base.low+6)*.41+(dry.low+6)*.15+Math.max(0,-base.presence-15)*.055+.35,0,2.7);
  const ess=clamp((base.ess-(ref?clamp(ref.ess,-12,-6):-8))*.42+Math.max(0,eq[3])*.35,0,3.1);
  const level=clamp((base.range-(ref?clamp(ref.range,8,15):13))*.14,0,1.8);
  return vfSafeFit({v:1,on:true,mode,amount:opts.amount,reference:ref?opts.reference:'',mud:opts.mud,
    duck:opts.duck,eq,center:base.center,cut:vfRound(mud*trust),ess:vfRound(ess*trust),level:vfRound(level*trust),
    trim:0,seconds:vfRound(dry.active)});
}
// In Match mode solve for the *combined* response. A mid cut shifts the
// relative energy of every other band. Predict that interaction using actual
// Web Audio filter responses instead of boosting each missing band in isolation.
const VF_AREAS=[['low',4,7],['box',8,12],['presence',14,17],['air',19,22]];
function vfDistance(m,r){return VF_AREAS.reduce((sum,[key])=>sum+Math.abs(m[key]-r[key]),0)/VF_AREAS.length}
function vfPeaks(fit){return [[fit.center,1.05],[825,1.12],[3050,.84],[8300,.71]]}
function vfRefineMatch(fit,base,reference,dry){
  if(!reference||fit.mode!=='match'||!fit.amount)return fit;
  const hz=new Float32Array(VF_CENTERS),mag=new Float32Array(hz.length),phase=new Float32Array(hz.length);
  const node=ac.createBiquadFilter();
  function response(type,freq,q,gain){
    node.type=type;node.frequency.value=freq;node.Q.value=q;node.gain.value=gain;
    node.getFrequencyResponse(hz,mag,phase);
    return Array.from(mag,x=>vfDb(x*x));
  }
  const confidence=clamp(Math.min(dry.active,reference.active)/4,.35,1);
  const responseAt=vfPeaks(fit).map(([f,q],i)=>response(i===3?'highshelf':'peaking',f,q,1));
  const mud=response('peaking',fit.center,1.25,fit.mud?-fit.cut*.43:0),ess=response('peaking',6900,1.06,-fit.ess*.12);
  const anchor=base.curve.map((v,i)=>v+mud[i]+ess[i]);
  const initial=fit.eq.slice(),bounds=[2.8,2.0,3.1,2.5].map(v=>v*confidence);
  const aims=VF_AREAS.map(([k])=>base[k]+clamp(reference[k]-base[k],-5.2,5.2)*.84*confidence);
  function cost(q){
    let total=0,loss=0;
    const power=anchor.map((v,i)=>{
      const value=Math.pow(10,(v+q.reduce((sum,x,k)=>sum+x*responseAt[k][i],0))/10);
      total+=value;return value;
    });
    for(let i=0;i<4;i++){
      const [k,a,b]=VF_AREAS[i];
      const predicted=vfDb(power.slice(a,b+1).reduce((a,b)=>a+b,0)/total);
      const weight=(base[k]< -38||reference[k]< -38) ? .08 : (i===3 ? .66 : 1);
      loss+=weight*(predicted-aims[i])**2+.13*q[i]**2+.17*(q[i]-initial[i])**2;
    }
    return loss;
  }
  let q=initial.slice(),best=cost(q);
  for(const step of [.65,.35,.17,.08])for(let pass=0;pass<3;pass++)for(let i=0;i<4;i++){
    const before=q.slice();
    for(const sign of [-1,1]){
      const candidate=before.slice();candidate[i]=clamp(candidate[i]+step*sign,-bounds[i],bounds[i]);
      const loss=cost(candidate);if(loss<best-1e-5){q=candidate;best=loss}
    }
  }
  fit.eq=q.map(vfRound);return fit;
}
const vfEnvCache=new WeakMap();
const VF_STEP=.04;
function vfEnvelope(buf){
  if(vfEnvCache.has(buf))return vfEnvCache.get(buf);
  const sr=buf.sampleRate,span=Math.round(sr*VF_STEP),count=Math.ceil(buf.length/span);
  const l=buf.getChannelData(0),r=buf.numberOfChannels>1?buf.getChannelData(1):null;
  const rms=new Float32Array(count),mud=new Float32Array(count),ess=new Float32Array(count);
  const open=new Float32Array(count),level=new Float32Array(count);
  const a=1-Math.exp(-2*Math.PI*490/sr),b=1-Math.exp(-2*Math.PI*145/sr),c=1-Math.exp(-2*Math.PI*5700/sr);
  for(let ch=0;ch<(r?2:1);ch++){
    const data=ch?r:l;let low=0,sub=0,high=0;
    for(let i=0;i<count;i++){
      const from=i*span,to=Math.min(buf.length,from+span);
      let p=0,u=0,s=0;
      for(let j=from;j<to;j++){
        const x=data[j];low+=a*(x-low);sub+=b*(x-sub);high+=c*(x-high);
        p+=x*x;u+=(low-sub)*(low-sub);s+=(x-high)*(x-high);
      }
      const n=(to-from)*(r?2:1);
      rms[i]+=p/n;mud[i]+=u/n;ess[i]+=s/n;
    }
  }
  const gate=Math.max(1.2e-7,vfQuantile(Array.from(rms),.995)*.001);
  const valid=Array.from(rms).filter(p=>p>gate),mid=vfDb(vfQuantile(valid,.62)),threshold=vfDb(gate);
  let o=0,m=0,s=0,g=0;
  for(let i=0;i<count;i++){
    const p=Math.max(1e-12,rms[i]),db=vfDb(p);
    const want=clamp((db-threshold)/9,0,1);
    const low=clamp((mud[i]/p-.054)/.17,0,1)*want;
    const hiss=clamp((ess[i]/p-.042)/.20,0,1)*want;
    const loud=clamp((mid-db)/13,-1,1)*want;
    // Look ahead one block at attacks. Relax slowly in rests to avoid pumping.
    o+=(want-o)*(want>o?.87:.28);m+=(low-m)*(low>m?.64:.28);
    s+=(hiss-s)*(hiss>s?.91:.54);g+=(loud-g)*(loud<g?.62:.20);
    open[i]=o;mud[i]=m;ess[i]=s;level[i]=g;
  }
  const envelope={open,mud,ess,level,duration:buf.duration,step:span/sr};
  vfEnvCache.set(buf,envelope);return envelope;
}
function vfAt(env,prop,sec){
  if(sec<0||sec>=env.duration)return 0;
  const x=sec/env.step,i=Math.floor(x),y=env[prop];
  return y[i]+((y[i+1]??y[i])-y[i])*(x-i);
}
function vfCurve(param,when,seconds,get){
  if(!(seconds>.001)){param.setValueAtTime(get(0),when);return}
  const n=Math.max(2,Math.min(120000,Math.ceil(seconds/VF_STEP)+1)),curve=new Float32Array(n);
  for(let i=0;i<n;i++)curve[i]=get(seconds*i/(n-1));
  param.setValueCurveAtTime(curve,when,seconds);
}
function vfBand(ctx,src,type,hz,q,value){
  const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=Math.min(ctx.sampleRate*.46,hz);f.Q.value=q;f.gain.value=value;src.connect(f);return f;
}
// The fine rider runs before the rack. Reduce only the overlapping broadband
// correction here so cached smart-mix previews and full renders use the same gain.
function vfLevelWeight(t){
  return t.polish?.on&&vpActive(t)?1-.60*t.polish.ride/100:1;
}
function vfPost(ctx,node,dest,fit,env,local,when,rate,seconds,songStart,weight=1){
  if(fit.ranges?.length){
    // A single set of filters is automated instead of creating one graph per
    // section. Web Audio interpolates between 40 ms control points.
    const at=(param,read)=>vfCurve(param,when,seconds,t=>{
      const f=vfAtTime(fit,songStart+t*rate);
      return read(f,f.on?f.amount/100:0,local+t*rate);
    });
    const bands=vfPeaks(fit);
    for(let i=0;i<4;i++){
      node=vfBand(ctx,node,i===3?'highshelf':'peaking',bands[i][0],bands[i][1],0);
      if(!i)at(node.frequency,f=>f.center);
      at(node.gain,(f,k)=>k*f.eq[i]);
    }
    node=vfBand(ctx,node,'peaking',fit.center,1.25,0);
    at(node.frequency,f=>f.center);
    at(node.gain,(f,k,p)=>f.mud?-k*f.cut*vfAt(env,'mud',p):0);
    node=vfBand(ctx,node,'peaking',6900,1.06,0);
    at(node.gain,(f,k,p)=>-k*f.ess*vfAt(env,'ess',p));
    const output=ctx.createGain();node.connect(output);output.connect(dest);
    at(output.gain,(f,k,p)=>k?vfAmp(f.trim+k*weight*f.level*vfAt(env,'level',p)):1);
    return;
  }
  const strength=fit.amount/100;
  const bands=vfPeaks(fit);
  for(let i=0;i<4;i++){
    const gain=fit.eq[i]*strength;
    if(Math.abs(gain)>.005)node=vfBand(ctx,node,i===3?'highshelf':'peaking',bands[i][0],bands[i][1],gain);
  }
  if(fit.mud&&fit.cut>0){
    node=vfBand(ctx,node,'peaking',fit.center,1.25,0);
    vfCurve(node.gain,when,seconds,t=>-strength*fit.cut*vfAt(env,'mud',local+t*rate));
  }
  if(fit.ess>0){
    node=vfBand(ctx,node,'peaking',6900,1.06,0);
    vfCurve(node.gain,when,seconds,t=>-strength*fit.ess*vfAt(env,'ess',local+t*rate));
  }
  const output=ctx.createGain();node.connect(output);output.connect(dest);
  if(fit.level>0)vfCurve(output.gain,when,seconds,t=>vfAmp(fit.trim+strength*weight*fit.level*vfAt(env,'level',local+t*rate)));
  else output.gain.value=vfAmp(fit.trim);
}
function vfGroupGain(t,buses){
  if(typeof mixLevel64==='function')return mixLevel64(t,buses);
  const group=buses?.on&&typeof mix40Group==='function'?buses.groups?.[mix40Group(t)]:null;
  return group?.mute?0:group?vfAmp(group.level):1;
}
function vfSideSources(tracks,buses=null){
  return tracks.filter(t=>vfEnabled(t)&&vfHasDuck(t.voiceFit)&&trackFrames(t)&&t.volume>0&&vfGroupGain(t,buses)>0).map(t=>({
    offset:t.offset,env:vfEnvelope(arrangedBuffer(t)),
    spectrum:typeof vocal49Active==='function'&&vocal49Active(t.voiceFit,'mask')?vocal49Envelope(arrangedBuffer(t)):null,
    fit:t.voiceFit,level:t.volume*vfGroupGain(t,buses)/.65,gainCurve:t.automation?.gain
  }));
}
function vfDuckDepth(pos,voices,band=-1,bed=null){
  let depth=0;
  for(const v of voices){
    const f=vfAtTime(v.fit,pos);
    const level=clamp(v.level*(v.gainCurve?auLinear(auValue(v.gainCurve,pos,0)):1),0,1);
    let weight=band<0?1:(f.front?.mask||[.42,1,.55])[band];
    if(band>=0&&f.v49&&!f.v49.mask)weight=0;
    else if(band>=0&&bed&&v.spectrum&&f.v49)weight*=vocal49Overlap(v.spectrum,pos-v.offset,bed.env,pos-bed.offset,band)*f.v49.mask/100;
    if(f.on)depth=Math.max(depth,weight*Math.min(3,f.duck*f.amount/100)*level*vfAt(v.env,'open',pos-v.offset));
  }
  return depth;
}
function vfDuckCurve(params,when,seconds,at,rate,voices,bed=null){
  const list=Array.isArray(params)?params:[params];
  // A vocal's gate, automation and active segment are shared by all three
  // bands. Skip cells outside each clip, including gaps before punch-ins.
  if(list.length<3||!(seconds>.001)){
    list.forEach((param,index)=>vfCurve(param,when,seconds,t=>-vfDuckDepth(at+t*rate,voices,index%3,bed)));
    return;
  }
  const n=Math.max(2,Math.min(120000,Math.ceil(seconds/VF_STEP)+1));
  const curves=[new Float32Array(n),new Float32Array(n),new Float32Array(n)],defaults=[.42,1,.55];
  const interval=seconds*rate/(n-1);
  for(const v of voices){
    const first=interval>0?Math.max(0,Math.floor((v.offset-at)/interval)):0;
    const end=interval>0?Math.min(n,Math.ceil((v.offset+v.env.duration-at)/interval)+1):n;
    for(let i=first;i<end;i++){
      const pos=at+(seconds*i/(n-1))*rate,local=pos-v.offset,gate=vfAt(v.env,'open',local);
      if(!gate)continue;
      const f=vfAtTime(v.fit,pos);
      if(!f.on||!f.duck||!f.amount||f.v49&&!f.v49.mask)continue;
      const level=clamp(v.level*(v.gainCurve?auLinear(auValue(v.gainCurve,pos,0)):1),0,1);
      const depth=Math.min(3,f.duck*f.amount/100)*level*gate,mask=f.front?.mask||defaults;
      for(let k=0;k<3;k++){
        let weight=mask[k];
        if(bed&&v.spectrum&&f.v49)weight*=vocal49Overlap(v.spectrum,local,bed.env,pos-bed.offset,k)*f.v49.mask/100;
        curves[k][i]=Math.min(curves[k][i],-weight*depth);
      }
    }
  }
  list.forEach((param,i)=>param.setValueCurveAtTime(curves[i%3],when,seconds));
}
function vfLiveKey(){
  if(state.fxBypass)return '';
  const buses=typeof mix40SideConfig==='function'?mix40SideConfig(ac):null;
  return state.tracks.filter(t=>vfEnabled(t)&&vfHasDuck(t.voiceFit)&&mixValue(t)>0&&trackFrames(t)&&vfGroupGain(t,buses)>0).map(t=>
    [t.id,t.offset,t.volume,vfGroupGain(t,buses),t.voiceFit.duck,t.voiceFit.amount,t.voiceFit.front?.mask,t.voiceFit.v49?.mask,trackFrames(t)].join(',')).join('|');
}
function vfRefreshDucking(force=false){
  if(!state.playing)return;
  const key=vfLiveKey();
  for(const t of state.tracks){
    if(t.role!=='伴奏'||t.guide||t.fxBypass||!t._source)continue;
    const d=t._source._vfDuck;
    if(!force&&(d?.key||'')===key)continue;
    if(!d){if(key)refreshTrackSound(t);continue}
    const now=Math.max(d.when,ac.currentTime),duration=d.until-now;
    if(duration<.002)continue;
    const params=d.params||d.param;
    (Array.isArray(params)?params:[params]).forEach(param=>param.cancelScheduledValues(0));
    const voices=vfSideSources(state.tracks.filter(x=>mixValue(x)>0),typeof mix40SideConfig==='function'?mix40SideConfig(ac):null);
    vfDuckCurve(params,now,duration,d.at+(now-d.when)*d.rate,d.rate,voices,voices.some(v=>v.spectrum)?vocal49Bed(t):null);
    d.key=key;
  }
}
// Shared by transport, selected-range export and offline preview. Treat a
// backing track as a single bus even if several vocal parts overlap.
function voiceChain(ctx,src,dest,t,when,songStart,rate=1,sideTracks=null,buses=typeof mix40SideConfig==='function'?mix40SideConfig(ctx):null){
  if(t.automation?.mix)dest=auMixDestination(ctx,src,dest,t,when,songStart,rate);
  const live=typeof ac!=='undefined'&&ctx===ac,fit=vfEnabled(t)?t.voiceFit:null;
  const bed=t.role==='伴奏'&&!t.guide&&!t.fxBypass&&!state.fxBypass;
  const voices=bed?vfSideSources(sideTracks??state.tracks.filter(x=>mixValue(x)>0),buses):[];
  if(!fit&&!voices.length)return voiceBaseChain(ctx,src,dest,t,when,songStart,rate);
  const local=songStart-(t.offset||0);
  const seconds=Math.max(.001,Math.min((src.buffer.duration-local)/rate,ctx.length?ctx.length/ctx.sampleRate-when:Infinity));
  const input=fit&&typeof vocal49Input==='function'?vocal49Input(ctx,src,t,fit,local,when,rate,seconds,songStart):src;
  const junction=ctx.createGain(),graph=voiceBaseChain(ctx,input,junction,t,when,songStart,rate);
  if(fit)vfPost(ctx,junction,dest,fit,vfEnvelope(arrangedBuffer(t)),local,when,rate,seconds,songStart,vfLevelWeight(t));
  else{
    const low=vfBand(ctx,junction,'peaking',360,.82,0);
    const mid=vfBand(ctx,low,'peaking',2750,.86,0);
    const high=vfBand(ctx,mid,'peaking',7200,1.08,0);
    high.connect(dest);
    const params=[low.gain,mid.gain,high.gain];
    vfDuckCurve(params,when,seconds,songStart,rate,voices,voices.some(v=>v.spectrum)?vocal49Bed(t):null);
    if(live)src._vfDuck={params,when,until:when+seconds,at:songStart,rate,key:vfLiveKey()};
  }
  return graph;
}
