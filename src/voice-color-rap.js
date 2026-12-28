// Rap vocal colors process only the supplied take. All timing is computed
// from the project grid, including changes of tempo and a nonzero first beat.
const VC_RAP=[
  {id:'alien',name:'外星腔',hint:'暗主声 · 高八度',tint:'#c3a6ff',formant:-3.6,air:1.3,drive:68,motion:60,division:2,mix:92,knob:'高八度',move:'摆动',tip:'压低主声的共鸣，叠一层轻微摇摆的高八度。'},
  {id:'baby',name:'娃娃音',hint:'高八度 · 弹跳',tint:'#ffadd1',formant:4.4,air:1.2,drive:81,motion:58,division:3,mix:82,knob:'尖细度',move:'弹跳',tip:'高八度叠在原声上，按节拍收放，适合短句和尾字。'},
  {id:'demon',name:'低八度',hint:'低沉 · 重叠',tint:'#ff997e',formant:-2.7,air:-.5,drive:79,motion:48,division:1,mix:92,knob:'低八度',move:'脉冲',tip:'原声下面压一层饱和的低八度，咬字留在前面。'},
  {id:'rage',name:'扩音器',hint:'破音 · 短回声',tint:'#ffc775',formant:1.4,air:1,drive:73,motion:46,division:4,mix:83,knob:'失真',move:'回声',tip:'窄频破音配短回声，适合喊腔、重音和背景应答。'},
  {id:'stutter',name:'碎拍',hint:'切片 · 连打',tint:'#89dccf',formant:1.2,air:.8,drive:85,motion:68,division:4,mix:89,knob:'切片量',move:'密度',tip:'把刚唱过的音节按拍重复。选 1/8T 试试三连音。'},
  {id:'throw',name:'尾字回弹',hint:'自动抓尾字',tint:'#91c7ff',formant:-1.2,air:.8,drive:76,motion:68,division:2,mix:100,knob:'回弹量',move:'衰减',tip:'识别停顿前的字，按拍重复。下一句进来时自动压低回声。'}
];
function vcRapPreset(id){
  const p=VC_RAP.find(p=>p.id===id)||VC_RAP[0];
  return {version:3,preset:p.id,mode:'rap',enabled:true,pitch:0,formant:p.formant,air:p.air,drive:p.drive,motion:p.motion,division:p.division,mix:p.mix};
}
function vcRapSafe(raw){
  const spec=VC_RAP.find(p=>p.id===raw?.preset);
  if(!spec||raw.mode!=='rap')return null;
  const n=(k,lo,hi,step=1)=>Number.isFinite(raw[k])?Math.round(clamp(raw[k],lo,hi)/step)*step:spec[k];
  return {version:3,mode:'rap',enabled:raw.enabled===true,preset:spec.id,pitch:0,
    formant:+n('formant',-6,6,.1).toFixed(1),air:+n('air',-6,6,.1).toFixed(1),drive:n('drive',0,100),
    motion:n('motion',0,100),division:[1,2,3,4].includes(raw.division)?raw.division:spec.division,mix:n('mix',0,100)};
}
function vcAudioKey(t,cfg){
  if(cfg?.version!==3)return vcKey(cfg);
  return vcKey(cfg)+'@'+[t.offset||0,state.bpm,state.beatOffset||0,...(state.tempoMap||[]).map(r=>[r.start,r.anchor,r.beat,r.bpm].join('/'))].join(';');
}
function vcOnGrid(t,cfg,skip=0){
  if(cfg?.version!==3)return cfg;
  return {...cfg,clock:{bpm:state.bpm,first:state.beatOffset||0,start:(t.offset||0)+skip,
    map:(state.tempoMap||[]).map(r=>({start:r.start,anchor:r.anchor,bpm:r.bpm,beat:r.beat}))}};
}
// Beat segments exactly mirror the timeline's pickup interpolation. Use a
// rolling cursor for real-time calculations instead of searching per sample.
function vcRapGrid(clock,sr){
  const start=clock?.start||0,rows=clock?.map?.length?clock.map:[{start:0,anchor:clock?.first||0,beat:0,bpm:clock?.bpm||120}];
  const pieces=[];
  for(let i=0;i<rows.length;i++){
    const r=rows[i],next=rows[i+1],rate=clamp(r.bpm,30,300)/60;
    pieces.push({start:i?r.start:-Infinity,at:r.anchor,beat:r.beat,rate});
    if(next){
      const prev=r.anchor+(next.beat-1-r.beat)/rate;
      if(prev>=r.start&&next.start>prev)pieces.push({start:prev,at:prev,beat:next.beat-1,rate:1/(next.start-prev)});
    }
  }
  let cursor=0,item=pieces[0];
  function at(i){
    const time=start+i/sr;
    while(cursor+1<pieces.length&&time>=pieces[cursor+1].start)item=pieces[++cursor];
    while(cursor>0&&time<item.start)item=pieces[--cursor];
    return item.beat+(time-item.at)*item.rate;
  }
  function sample(beat){
    let i=pieces.length-1;
    while(i&&beat<pieces[i].beat)i--;
    const piece=pieces[i];
    return Math.round((piece.at+(beat-piece.beat)/piece.rate-start)*sr);
  }
  return {at,sample,start};
}
// Per-phrase, stereo-linked envelope. Preserve tiny gaps inside fast consonant
// clusters. Throw only the last audible syllable, ducking on the next line.
function vcRapPhrase(input,sr){
  const hop=Math.max(1,Math.round(sr*.01)),length=input[0].length;
  const powers=new Float32Array(Math.ceil(length/hop)),peaks=[],ends=[];
  for(let i=0,j=0;i<length;i+=hop,j++){
    const end=Math.min(i+hop,length);
    let sum=0;
    for(const a of input)for(let k=i;k<end;k+=4)sum+=a[k]*a[k];
    powers[j]=Math.sqrt(sum*4/((end-i)*input.length));
  }
  let high=0,hold=0,active=false,quiet=0,heard=0;
  for(let j=0;j<powers.length;j++){
    const level=powers[j];
    high=Math.max(level,high*.992);
    const threshold=Math.max(.0008,.135*high);
    if(level>threshold){heard++;quiet=0;active=true}
    else quiet++;
    hold=Math.max(hold*.78,clamp((level/threshold-.42)*.8,0,1));
    peaks.push(hold);
    if(active&&quiet>=7){
      if(heard>=7)ends.push((j-quiet+1)*hop);
      active=false;heard=0;
    }
  }
  return {hop,peaks,ends};
}
async function vcRapProcess(input,sr,cfg,control){
  const n=input[0].length,d=cfg.drive*.01,m=cfg.motion*.01,wet=cfg.mix*.01;
  const kind=cfg.preset,division=cfg.division,grid=vcRapGrid(cfg.clock,sr),tau=2*Math.PI;
  const octave=kind==='alien'||kind==='baby'||kind==='demon',sign=kind==='demon'?-1:1;
  const color={...cfg,version:2,mode:'plain',depth:kind==='baby'?115:100,protect:true};
  let dryColor=input,layer=null;
  await control(.01);
  if(cfg.formant||cfg.air){
    dryColor=await vcSpectral(input,sr,color,()=>2**(cfg.formant/12),p=>control(.01+p*(octave ? .39 : .58)));
  }
  if(octave){
    await control(.41);
    const raw=vcArrayBuffer(input,sr),analysis=await toneAnalyse(raw);
    const target=analysis.pitch.map(f=>f*(sign>0?2:.5));
    await control(.59);
    // The extra voice follows the singer's bends and rests. Keep both
    // channels on the same epoch map so the stereo image stays centered.
    const shifted=await toneSynthesize(raw,analysis,target);
    layer=input.map((_,c)=>shifted.getChannelData(c));
    await control(.76);
  }else await control(.62);
  const out=input.map(()=>new Float32Array(n)),phrase=kind==='throw'?vcRapPhrase(input,sr):null;
  const step=1/division,subFirst=Math.floor(grid.at(0)*division+1e-8);
  const spans=[];
  for(let q=subFirst;q<=Math.floor(grid.at(n)*division+1e-8);q++){
    const a=grid.sample(q*step),b=grid.sample((q+1)*step);
    if(b<=a)continue;
    const bar=((q%(division*4))+division*4)%(division*4),odd=bar%2===1;
    const hit=bar===division*4-1||m>.25&&bar===division*2-1||m>.48&&odd&&bar%4===1||m>.8&&odd;
    const prev=grid.sample((q-1)*step);
    spans.push({a,b,prev,hit:prev>=0&&hit});
  }
  const tails=[];
  if(phrase)for(const end of phrase.ends){
    const beat=grid.at(end),count=2+Math.round(3*m);
    for(let j=1;j<=count;j++){
      const offset=grid.sample(beat+j*step)-end;
      const len=Math.max(1,Math.min(Math.round(sr*.205),Math.floor(offset/j*.88),end));
      const launch=end-len+offset;
      if(launch>=n)break;
      tails.push({launch,len,from:end-len,amount:(.32+.83*d)*(.31+.53*m)**(j-1)});
    }
  }
  const bias=Math.tanh(.17),begin=octave ? .76 : .62,feedback=Math.min(.74,.09+m*.61);
  let deadline=toneClock()+12;
  for(let c=0;c<input.length;c++){
    const src=input[c],body=dryColor[c],ghost=layer?.[c],dst=out[c];
    const echoes=kind==='throw'?new Float32Array(n):null;
    if(echoes)for(const tail of tails){
      const {launch,len,from,amount}=tail,fade=Math.min(len*.36,sr*.012);
      for(let j=0;j<len&&j+launch<n;j++){
        const x=Math.min(1,j/fade,(len-1-j)/fade);
        echoes[launch+j]+=body[from+j]*amount*x*x*(3-2*x);
      }
    }
    const lowCut=kind==='demon'?54:kind==='rage'?390:125;
    const hiCut=kind==='demon'?2120:kind==='rage'?3180:kind==='throw'?4200:6100;
    const lo=1-Math.exp(-tau*lowCut/sr),hi=1-Math.exp(-tau*hiCut/sr);
    let sub=0,top=0,echo=0,band=0,dc=0,avg=0;
    for(const span of spans){
      if(toneClock()>deadline){
        await control(begin+(.99-begin)*(c+Math.max(0,span.a)/n)/input.length);deadline=toneClock()+12;
      }
      const {a,b,prev,hit}=span,dur=b-a,end=Math.min(n,b),delay=Math.max(1,a-prev);
      const fade=Math.max(1,Math.min(dur*.18,sr*.006)),rate=(a-prev)/dur;
      for(let i=Math.max(0,a);i<end;i++){
        const pos=i-a,phase=pos/dur,pulse=.5-.5*Math.cos(tau*phase);
        const x=body[i];
        let y=x;
        if(octave){
          const speed=kind==='baby'?1.14:1;
          const time=(i/sr+grid.start),wobble=Math.sin(tau*(phase+time*.31*speed));
          const tap=Math.max(0,i-sr*(.004+m*(.003+.0027*wobble))),j=Math.floor(tap);
          const a0=ghost[j],g=a0+(tap-j)*(ghost[Math.min(j+1,n-1)]-a0);
          sub+=lo*(g-sub);top+=hi*(g-sub-top);
          avg+=.0012*(x*x-avg);
          const norm=Math.min(10,.5/Math.sqrt(.001+avg));
          const z=Math.tanh(top*norm*1.2)/norm;
          if(kind==='alien'){
            // An opposite-register shadow, a narrow animated resonance and
            // phase modulation. There is no generated tune or pitch sequence.
            const ring=Math.sin(tau*36.1*time+2.7*m*Math.sin(tau*phase));
            const sweep=.095+.19*pulse;
            band+=sweep*(x-band);
            y=x*(.93-.27*d)+(x-band)*(.15+.55*d)*(.35+.65*pulse)+z*d*(.84+.48*m*wobble)+x*ring*(.11+.38*m);
          }else if(kind==='baby'){
            y=x*(1-.65*d)+z*(.32+1.22*d)*(1-m*.6*(1-pulse))+x*.17*m*wobble;
          }else{
            y=x*(1-.34*d)+z*(.34+1.23*d)*(.79+.21*pulse*m)+Math.tanh(top*6.2)*.058*d;
          }
        }else if(kind==='rage'){
          sub+=lo*(x-sub);top+=hi*(x-sub-top);
          const u=top*(3.5+31*d),v=Math.tanh(u+.17)-bias;
          dc+=.003*(v-dc);
          const prevSample=i-delay>=0?body[i-delay]:0;
          echo+=hi*(prevSample-echo);
          y=(v-dc)*(.135+.092*d)+echo*m*.67+x*.21;
        }else if(kind==='stutter'){
          const edge=Math.min(1,pos/fade,(dur-1-pos)/fade),ramp=edge*edge*(3-2*edge);
          const where=prev+pos*rate,j=Math.floor(where),frac=where-j;
          const past=j>=0&&j+1<n?body[j]+frac*(body[j+1]-body[j]):x;
          const gate=hit?ramp*d:0;
          y=(x+(past-x)*gate)*(1-.46*m*smoothGate(phase));
        }else if(kind==='throw'){
          const j=Math.floor(i/phrase.hop),next=Math.min(phrase.peaks.length-1,j+1);
          const active=phrase.peaks[j]+(i/phrase.hop-j)*(phrase.peaks[next]-phrase.peaks[j]);
          const tap=i-delay;
          const fallback=tap>=0?body[tap]*(.17+.27*d):0;
          const effect=echoes[i]+fallback*(.55+.45*feedback);
          sub+=lo*(effect-sub);top+=hi*(effect-sub-top);
          y=x+top*(1-.77*active)*d;
        }
        if(!Number.isFinite(y))y=0;
        const val=src[i]+wet*(y-src[i]);
        dst[i]=Math.abs(val)>.85?Math.sign(val)*(.85+.145*Math.tanh((Math.abs(val)-.85)/.145)):val;
      }
    }
  }
  await control(1);return out;
  function smoothGate(x){const a=clamp((x-.69)/.22,0,1),b=clamp((1-x)/.09,0,1);return a*a*(3-2*a)*b*b*(3-2*b)}
}
