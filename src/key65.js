// Pitch-class analysis. No audio graph, pitch correction or project mutation here.
// Capture a bounded set of independent stereo frames, then reason in song time.
function keySpectrum65(sr){
  const N=4096,D=Math.max(1,Math.floor(sr/8000)),rate=sr/D,span=Math.min(N,Math.round(rate*.42));
  const r=new Float64Array(N),im=new Float64Array(N),power=new Float64Array(N/2);
  const rev=Uint16Array.from({length:N},(_,i)=>{let b=0;for(let j=0;j<12;j++){b=b*2+(i&1);i>>=1}return b});
  const cos=Float64Array.from({length:N/2},(_,i)=>Math.cos(i*2*Math.PI/N));
  const sin=Float64Array.from(cos,(_,i)=>-Math.sin(i*2*Math.PI/N));
  const win=Float64Array.from({length:span},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(span-1)));
  // Windowed low-pass before decimation. Keep drums and upper harmonics out of the bass.
  const taps=Float64Array.from({length:D===1?1:6*D+1},(_,i)=>{
    if(D===1)return 1;
    const t=(i-3*D)/D;
    return (t===0?.8:Math.sin(.8*Math.PI*t)/(Math.PI*t))*(.5+.5*Math.cos(Math.PI*t/3))/D;
  });
  const size=(span-1)*D+taps.length,lo=Math.ceil(37*N/rate),hi=Math.floor(1750*N/rate);
  function read(channels,start){
    power.fill(0);
    for(const samples of channels){
      r.fill(0);im.fill(0);
      for(let n=0,pos=start;n<span;n++,pos+=D){
        let v=0;for(let j=0;j<taps.length;j++)v+=samples[pos+j]*taps[j];
        r[rev[n]]=v*win[n];
      }
      for(let step=1;step<N;step*=2){
        const stride=N/(step*2);
        for(let a=0;a<N;a+=2*step)for(let i=a,k=0;i<a+step;i++,k+=stride){
          const j=i+step,x=cos[k]*r[j]-sin[k]*im[j],y=cos[k]*im[j]+sin[k]*r[j];
          r[j]=r[i]-x;im[j]=im[i]-y;r[i]+=x;im[i]+=y;
        }
      }
      for(let i=lo-1;i<=hi+1;i++)power[i]+=r[i]*r[i]+im[i]*im[i];
    }
    let sum=0,max=0;
    for(let i=lo;i<=hi;i++){sum+=power[i];max=Math.max(max,power[i])}
    if(!(max>span*span*1e-12)||!Number.isFinite(sum))return null;
    const peaks=[],floor=Math.max(max*.00016,sum/(hi-lo)*1.3);
    let tonal=0;
    for(let i=lo;i<=hi;i++){
      const b=power[i],a=power[i-1],c=power[i+1];
      if(b<floor||b<=a||b<c)continue;
      const l=Math.log(Math.max(a/b,1e-12)),u=Math.log(Math.max(c/b,1e-12)),
        f=(i+.5*(l-u)/(l+u))*rate/N;
      peaks.push({f,note:69+12*Math.log2(f/440),amp:Math.sqrt(b)});
      tonal+=a+b+c;
    }
    if(!peaks.length||tonal/sum<.32||max/sum<.025)return null;
    const strongest=peaks.sort((a,b)=>b.amp-a.amp).slice(0,24).sort((a,b)=>a.f-b.f);
    // Only discount harmonics when the lower partial is present, never fold L/R to mono.
    for(const p of strongest){
      let discount=1;
      for(const low of strongest){
        if(low.f>p.f*.53)break;
        const h=Math.round(p.f/low.f);
        if(h<=9&&Math.abs(p.f-h*low.f)<Math.max(1.6,p.f*.008)&&low.amp>p.amp*.4)
          discount=Math.min(discount,h===2||h===4?.64:.28);
      }
      p.weight=discount*Math.pow(p.amp/Math.sqrt(max),.7)*(p.f<78?.55:p.f>950?.66:1);
    }
    return {peaks:strongest,power:sum,tonality:Math.min(1,tonal/sum)};
  }
  return {read,size};
}
const keyTemplates65=(()=>{
  // Each profile is centered and unit-normalized so that a flat chromagram
  // carries no key evidence, and neither mode has an energy advantage.
  const weights=[[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],
    [6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17]];
  return Array.from({length:24},(_,k)=>{
    const root=k%12,m=k>=12,w=weights[+m],avg=w.reduce((a,b)=>a+b)/12,norm=Math.hypot(...w.map(x=>x-avg));
    return {root,scale:m?'minor':'major',third:m?3:4,steps:m?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11],
      profile:w.map(x=>(x-avg)/norm)};
  });
})();
function pitchEvidence65(frame,offset){
  const pitches=new Float64Array(12),bass=new Float64Array(12);
  let sum=0,bs=0;
  for(const p of frame.peaks){
    const n=p.note-offset,nearest=Math.round(n),i=nearest%12,
      w=p.weight*Math.pow(Math.cos((n-nearest)*Math.PI/2),4);
    pitches[i]+=w;sum+=w;
    if(p.f<190){const low=w*Math.min(1,95/p.f);bass[i]+=low;bs+=low}
  }
  for(let i=0;i<12;i++){pitches[i]/=sum||1;bass[i]/=bs||1}
  const choices=keyTemplates65.map(({root:r,third})=>{
    const a=pitches[r],b=pitches[(r+third)%12],c=pitches[(r+7)%12];
    return .42*a+.3*b+.28*c+.4*Math.min(a,b,c)+.075*bass[r];
  });
  const best=choices.indexOf(Math.max(...choices)),runner=Math.max(...choices.filter((_,i)=>i!==best));
  frame.chord=best;frame.vote=Math.min(1,(choices[best]-runner)*13)*Math.min(1,choices[best]*2.8);
  frame.pitches=pitches;frame.bass=bass;
}
function rankKeys65(rows){
  const bins=new Float64Array(12),low=new Float64Array(12),votes=new Float64Array(24),returns=new Float64Array(24);
  let weight=0,bassWeight=0,last=-1,transitions=0;
  for(let j=0;j<rows.length;j++){
    const row=rows[j],w=row.strength;
    weight+=w;
    for(let n=0;n<12;n++){
      bins[n]+=row.pitches[n]*w;low[n]+=row.bass[n]*w;bassWeight+=row.bass[n]*w;
    }
    const chord=row.chord;
    votes[chord]+=w*row.vote*(j<rows.length*.075||j>=rows.length*.91?1.65:1);
    if(row.vote>.26&&last!==chord){
      if(last>=0){
        const d=(last-chord+24)%12;
        if(d===7||d===5||d===10&&chord>=12)returns[chord]+=row.vote*(d===7?1:.6);
        transitions++;
      }
      last=chord;
    }
  }
  for(let n=0;n<12;n++){bins[n]/=weight||1;low[n]/=bassWeight||1}
  const norm=Math.hypot(...bins.map(x=>x-1/12))||1;
  const scores=keyTemplates65.map(({root,scale,steps,third,profile},k)=>{
    const at=i=>bins[(i+root)%12];
    const corr=profile.reduce((v,x,i)=>v+x*(at(i)-1/12),0)/norm;
    const fit=steps.reduce((s,i)=>s+at(i),0)+(third===3?.44*at(11):0);
    const triad=at(0)+at(third)+at(7);
    // Mode, tonic, chord quality and resolution all matter for relative pairs.
    const score=.29*corr+1.04*fit+.21*triad+.18*at(0)+.13*low[root]+
      .43*votes[k]/(weight||1)+.24*returns[k]/Math.max(3,transitions);
    return {root,scale,score,fit,corr};
  });
  scores.sort((a,b)=>b.score-a.score);
  const gap=scores[0].score-scores[1].score,notes=bins.filter(v=>v>.038).length;
  return {scores,notes,transitions,gap,bins:Array.from(bins)};
}
function keyId65(k){return k.root+(k.scale==='minor'?12:0)}
function relative65(a,b){return (a.root+(a.scale==='minor'?3:0)-b.root-(b.scale==='minor'?3:0)+24)%12===0}
function difference65(group,key){
  return group.scores[0].score-group.scores.find(c=>keyId65(c)===keyId65(key)).score;
}
// Long verses can contain sparse drums and tonal dropouts. Compare both
// sides of a candidate boundary over longer spans before trusting a switch.
function sustainedChange65(rows){
  const first=rows[0].t,last=rows.at(-1).t,span=last-first;
  if(span<29||rows.length<65)return [];
  const margin=Math.min(30,span*.29),stride=Math.max(1,Math.floor(rows.length/84));
  let winner=null;
  const test=i=>{
    if(i<12||i>rows.length-12||rows[i].t-first<margin||last-rows[i].t<margin)return;
    const left=rankKeys65(rows.slice(0,i)),right=rankKeys65(rows.slice(i)),a=left.scores[0],b=right.scores[0];
    if(relative65(a,b)||Math.min(left.notes,right.notes)<4||Math.min(a.fit,b.fit)<.765||
        Math.min(a.corr,b.corr)<.45||Math.min(left.gap,right.gap)<.036)return;
    const x=difference65(left,b),y=difference65(right,a);
    if(Math.min(x,y)<.17||Math.min(Math.abs(a.fit-left.scores.find(k=>keyId65(k)===keyId65(b)).fit),
        Math.abs(b.fit-right.scores.find(k=>keyId65(k)===keyId65(a)).fit))<.018)return;
    const gain=(x*y/(x+y))*Math.sqrt(i*(rows.length-i))/rows.length;
    if(!winner||gain>winner.gain)winner={gain,i,left,right};
  };
  for(let i=stride;i<rows.length;i+=stride)test(i);
  if(!winner)return [];
  const pivot=winner.i;
  for(let i=pivot-stride;i<=pivot+stride;i++)test(i);
  const {left,right,i}=winner,a=left.scores[0],b=right.scores[0];
  // Distant material cannot by itself justify a change at this instant.
  const window=Math.max(10,Math.floor(Math.min(i,rows.length-i)*.6));
  const nearLeft=rankKeys65(rows.slice(i-window,i)),nearRight=rankKeys65(rows.slice(i,i+window));
  if(difference65(nearLeft,a)>.075||difference65(nearRight,b)>.075)return [];
  return [left,right].map((g,j)=>({start:j?+((rows[i-1].t+rows[i].t)/2).toFixed(2):0,
    root:g.scores[0].root,scale:g.scores[0].scale,confidence:Math.min(.97,.48+g.gap*2.5)}));
}
function keySections65(rows){
  // Test for persistent changes across independent windows. A short chord
  // change or a relative-key tie must not create a new AutoTone target.
  const first=rows[0].t,last=rows.at(-1).t,span=last-first;
  if(span<17||rows.length<32)return [];
  const long=sustainedChange65(rows);
  if(long.length)return long;
  const step=Math.max(1,span/440),runs=[];
  for(let t=first+4;t<last-3.85;t+=step){
    const part=rows.filter(f=>Math.abs(f.t-t)<=4.5);
    if(part.length<7||part.at(-1).t-part[0].t<5.8)continue;
    const {scores,notes,gap}=rankKeys65(part),k=scores[0];
    if(notes<4||gap<.064||k.fit<.8||k.corr<.44)continue;
    const prev=runs.at(-1);
    if(prev&&k.root===prev.root&&k.scale===prev.scale&&t-prev.end<=3.5*step){prev.end=t;prev.count++;continue}
    runs.push({start:t,end:t,root:k.root,scale:k.scale,count:1});
  }
  const stable=[];
  for(const r of runs){
    if(r.count<3||r.end-r.start<2)continue;
    const prev=stable.at(-1);
    if(prev&&prev.root===r.root&&prev.scale===r.scale){prev.end=r.end;continue}
    stable.push(r);
  }
  if(stable.length<2||stable.length>32||stable[0].start-first>8||last-stable.at(-1).end>8)return [];
  const parts=[];
  for(let i=0;i<stable.length;i++){
    const k=stable[i],prev=stable[i-1];
    if(prev&&k.start-prev.end>10)return [];
    const start=i?(k.start+prev.end)/2:first,end=i+1<stable.length?(k.end+stable[i+1].start)/2:last+.01;
    if(end-start<Math.max(7,Math.min(15,span*.18)))return [];
    const {scores,gap,notes}=rankKeys65(rows.filter(f=>f.t>=start&&f.t<end)),a=scores[0];
    if(a.root!==k.root||a.scale!==k.scale||a.fit<.81||gap<.068||notes<4)return [];
    if(prev){
      if(relative65(prev,k))return [];
      const here=rankKeys65(rows.filter(f=>f.t>=start&&f.t<end));
      if(difference65(here,prev)<.15)return [];
    }
    parts.push({start:i?+start.toFixed(2):0,root:k.root,scale:k.scale,confidence:Math.min(.97,.48+gap*2.5)});
  }
  return parts;
}
async function estimateAudioKey(buffer,options={}){
  const sr=buffer?.sampleRate;
  if(!Number.isFinite(sr)||sr<6000||!buffer.numberOfChannels)return null;
  const {from=0,to=buffer.duration,cancelled=()=>false,progress=()=>{}}=options;
  const channels=Array.from({length:Math.min(buffer.numberOfChannels,2)},(_,i)=>buffer.getChannelData(i));
  const a=Math.max(0,Math.round(from*sr)),b=Math.min(channels[0].length,Math.round((to??channels[0].length/sr)*sr));
  const fft=keySpectrum65(sr),length=b-a-fft.size;
  if(!(length>=0))return null;
  const count=Math.min(860,1+Math.ceil(length/(sr*.205))),frames=[];
  let lastYield=performance.now();
  for(let i=0;i<count;i++){
    if(cancelled())return null;
    const jitter=i&&i<count-1?.18*Math.sin(i*2.39996):0,start=a+Math.round(length*(i+jitter)/Math.max(1,count-1));
    const frame=fft.read(channels,start);
    if(frame){frame.t=(start+fft.size/2)/sr;frames.push(frame)}
    if(performance.now()-lastYield>=12){
      progress((i+1)/count);await new Promise(done=>setTimeout(done,0));lastYield=performance.now();
    }
  }
  if(!frames.length||cancelled())return null;
  const levels=frames.map(f=>f.power).sort((x,y)=>x-y),ref=levels[Math.floor(levels.length*.8)];
  const rows=frames.filter(f=>f.power>=ref*.00035);
  let x=0,y=0,total=0;
  for(const f of rows){
    f.strength=f.tonality*Math.min(1,Math.pow(f.power/ref,.24));
    const weights=f.peaks.reduce((s,p)=>s+p.weight,0);
    for(const p of f.peaks){
      const w=p.weight*f.strength/weights*(p.f<80?.4:1);
      total+=w;x+=w*Math.cos(p.note*2*Math.PI);y+=w*Math.sin(p.note*2*Math.PI);
    }
  }
  const focus=Math.hypot(x,y)/(total||1),offset=focus>.23?Math.atan2(y,x)/(2*Math.PI):0;
  for(const f of rows)pitchEvidence65(f,offset);
  const {scores,notes,gap,bins,transitions}=rankKeys65(rows),best=scores[0];
  const seconds=Math.min((b-a)/sr,rows.length*Math.min(.42,(b-a)/sr/count));
  // A relative-major/minor pair shares all seven notes. Demand a larger
  // separation in that case, unless a clear cadence confirms the tonic.
  const boundary=relative65(best,scores[1])&&gap<.12&&transitions<rows.length*.3;
  const issue=seconds<3.8?'short':notes<4?'sparse':focus<.28||best.corr<.41||best.fit<.78?'weak':
    Math.abs(offset)>.455?'tuning':(gap<.072||boundary)?'tie':'';
  const segments=!['sparse','short','tuning'].includes(issue)&&focus>=.28?keySections65(rows):[];
  const reason=segments.length?'change':issue;
  const confidence=Math.min(reason ? .49 : .98,.23+.23*focus+.17*Math.max(0,best.corr)+Math.min(.38,gap*2.25));
  progress(1);
  return {...best,confidence,reliable:!reason&&confidence>=.61,reason:reason||(confidence<.61?'weak':''),
    candidates:scores.slice(0,3),segments,windows:rows.length,seconds,notes,transitions,
    cents:Math.round(100*offset),focus,bins,gap};
}
