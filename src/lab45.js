// The lab creates a new audio layer. Its recipe and sampled XY envelope are
// small, immutable metadata. Source buffers never cross a worker by reference.
const labTypes45={
  formant:['共振峰移位','Formant Shifter','共振峰','移位深度',.75,.56,1,'只平移声道共振包络，保留旋律和速度。'],
  micro:['微移调','Micro Pitch','音高偏差','延时',.43,.39,.56,'双读头微移调，左右偏差相反，叠在原声下方加宽。'],
  granular:['颗粒重组','Granular','颗粒时长','散布',.41,.5,.74,'把录音分成短窗，改变颗粒位置与方向，重叠淡化后合成。'],
  stutter:['节拍切片','Stutter','细分','收口',.52,.32,.86,'把每组第一段重复到后续拍格，跟随工程变速。'],
  tape:['磁带刹停','Tape Stop','刹停起点','减速时长',.59,.34,.94,'从指定位置开始减速直至静止，尾部淡出。'],
  reverse:['反向混响','Reverse Reverb','空间长度','阻尼',.56,.47,.64,'把混响安排在字头之前，适合吸气般的过渡。'],
  vocoder:['声码器','Vocoder','载波音高','释放时间',.33,.32,.91,'用 16 个频段的人声包络调制合成载波。'],
  ring:['环形调制','Ring Modulator','载波频率','波形',.27,.58,.77,'在人声两侧生成金属边带，可从正弦渐变到软方波。'],
  delay:['变调延迟','Pitch Delay','每次移调','反馈',.67,.42,.52,'八分音符回声逐次移调，反馈内置低通与限幅。'],
  freeze:['频谱冻结','Spectral Freeze','捕获位置','保持时间',.35,.6,.9,'冻结局部频谱并推进相位，释放后自然接回原声。']
};
const labColors45=['#b9a0ff','#82cbff','#ffabcb','#8ee0c9','#ffb588','#a5c5ff','#e0bbff','#ffc087','#9be4df','#cbef86'];
const labNames45=Object.keys(labTypes45);
const labMapNames45={off:'不映射',a:'参数 1',b:'参数 2',mix:'干湿比','-a':'反向 · 参数 1','-b':'反向 · 参数 2','-mix':'反向 · 干湿比'};
const labBanks45=[
  ['声线漂移',['formant','micro']],
  ['故障人声',['granular','stutter','delay']],
  ['太空回卷',['reverse','freeze','tape']],
  ['金属电台',['vocoder','ring','micro']]
];
let labSession45=null;
function labUnit45(type){
  const d=labTypes45[type];
  return {type,on:true,a:d[4],b:d[5],mix:d[6],x:'a',y:type==='formant'?'b':'mix',depth:.74};
}
function labSafe45(v){
  if(!v||v.version!==1||!Array.isArray(v.units)||!v.units.length||v.units.length>10)return null;
  const num=(n,f)=>Number.isFinite(n)?clamp(n,0,1):f,units=[];
  for(const raw of v.units){
    if(!raw||!labNames45.includes(raw.type))return null;
    const d=labUnit45(raw.type);
    for(const k of ['a','b','mix','depth'])d[k]=num(raw[k],d[k]);
    for(const k of ['x','y'])if(Object.hasOwn(labMapNames45,raw[k]))d[k]=raw[k];
    d.on=raw.on!==false;units.push(d);
  }
  const path=[];
  if(Array.isArray(v.path))for(const row of v.path.slice(0,1024)){
    if(!Array.isArray(row)||row.length!==3||!row.every(Number.isFinite))continue;
    const at=num(row[0],0);
    if(path.length&&at<=path.at(-1)[0])continue;
    path.push([at,num(row[1],.5),num(row[2],.5)]);
  }
  return {version:1,units,x:num(v.x,.5),y:num(v.y,.5),path:path.length>1?path:[],gain:num(v.gain,.82)};
}
function labRecipe45(mode){
  const types=labNames45.includes(mode)?[mode]:labBanks45[Number.isInteger(mode)&&labBanks45[mode]?mode:0][1];
  const units=types.map((name,i)=>{
    const u=labUnit45(name);
    if(i%2){u.x='-mix';u.y='a';u.depth=.52}
    return u;
  });
  return {version:1,units,x:.5,y:.5,path:[],gain:.82};
}
function labAxis45(d,axis){
  const target=d[axis],key=target.replace(/^-/,'');
  return {key,sign:target.startsWith('-')?-1:1};
}
function labMod45(d,x,y){
  const v=[d.a,d.b,d.mix],index={a:0,b:1,mix:2};
  for(const [name,amount] of [['x',x],['y',y]]){
    const map=labAxis45(d,name);
    if(map.key!=='off')v[index[map.key]]+=map.sign*(amount-.5)*d.depth;
  }
  return v.map(a=>clamp(a,0,1));
}
function labXY45(recipe,t){
  const p=recipe.path;
  if(!p.length)return [recipe.x,recipe.y];
  let a=0,b=p.length;
  while(a+1<b){const mid=(a+b)>>1;if(p[mid][0]<=t)a=mid;else b=mid}
  const l=p[a],r=p[Math.min(p.length-1,a+1)],f=clamp((t-l[0])/Math.max(.00001,r[0]-l[0]),0,1);
  return [l[1]+(r[1]-l[1])*f,l[2]+(r[2]-l[2])*f];
}
function labControls45(recipe,d,len){
  // Sample macros at 64-frame intervals and interpolate audio-rate values.
  // The same curve drives all devices, including a reversed assignment.
  const count=Math.ceil(len/64)+1,arrays=[new Float32Array(count),new Float32Array(count),new Float32Array(count)];
  for(let i=0;i<count;i++){
    const p=labXY45(recipe,i*64/Math.max(1,len-1)),v=labMod45(d,...p);
    for(let k=0;k<3;k++)arrays[k][i]=v[k];
  }
  return arrays.map(arr=>i=>{
    const j=clamp(i,0,len-1)/64,k=Math.floor(j);
    return arr[k]+(arr[k+1]-arr[k])*(j-k);
  });
}
function labRead45(x,p){
  if(p<0||p>x.length-1)return 0;
  const i=Math.floor(p),w=p-i;
  return x[i]+(x[Math.min(x.length-1,i+1)]-x[i])*w;
}
function labShifter45(x,i,phase,delay,window){
  // Two phase-offset read heads. A squared sine crossfade sums to unity.
  const p=phase-Math.floor(phase),q=(p+.5)%1,g=Math.sin(Math.PI*p)**2;
  return g*labRead45(x,i-delay-window*p)+(1-g)*labRead45(x,i-delay-window*q);
}
async function labFreeze45(x,sr,A,B,step){
  const n=sr>=30000?2048:1024,h=n/2,hop=n/4,fft=vcTransform(n),tau=2*Math.PI;
  const out=new Float32Array(x.length),win=new Float64Array(n),re=new Float64Array(n),im=re.slice();
  const amp=new Float64Array(h+1),phase=amp.slice(),advance=amp.slice(),prev=amp.slice();
  for(let i=0;i<n;i++)win[i]=Math.sin(Math.PI*(i+.5)/n);
  const initial=Math.floor(A(0)*Math.max(0,x.length-n));
  // Search a short neighbourhood so a cursor on a consonant or a gap can
  // still find a usable frame. A completely silent input remains exactly zero.
  let center=initial,best=-1;
  for(let a=Math.max(0,initial-Math.round(sr*.12));a<=Math.min(x.length-1,initial+sr*.12);a+=hop){
    let p=0;
    for(let j=a;j<Math.min(x.length,a+n);j+=4)p+=x[j]*x[j];
    p*=1-.35*Math.min(1,Math.abs(a-initial)/(sr*.12));
    if(p>best){best=p;center=a}
  }
  const analysis=at=>{
    im.fill(0);
    for(let j=0;j<n;j++)re[j]=(x[at+j]||0)*win[j];
    fft(re,im);
  };
  analysis(center-hop);
  for(let k=0;k<=h;k++)prev[k]=Math.atan2(im[k],re[k]);
  analysis(center);
  for(let k=0;k<=h;k++){
    amp[k]=Math.hypot(re[k],im[k]);phase[k]=Math.atan2(im[k],re[k]);
    const expected=tau*k*hop/n,delta=phase[k]-prev[k]-expected;
    advance[k]=expected+delta-tau*Math.round(delta/tau);
  }
  const from=Math.min(x.length-1,center+Math.min(h,Math.floor(x.length*.13)));
  let end=from;
  for(let a=center,idx=0;a<x.length;a+=hop,idx++){
    const until=from+Math.max(.06*sr,(x.length-from)*(.04+.96*B(a)));
    if(a>=until)break;
    end=Math.min(x.length,Math.max(end,until));
    for(let k=0;k<=h;k++){
      re[k]=amp[k]*Math.cos(phase[k]);im[k]=k===0||k===h?0:amp[k]*Math.sin(phase[k]);
      if(k>0&&k<h){re[n-k]=re[k];im[n-k]=-im[k]}
      phase[k]+=advance[k];
    }
    fft(re,im,true);
    for(let j=0;j<n&&a+j<out.length;j++)out[a+j]+=re[j]*win[j]/(2*n);
    if(!(idx%45))await step(a/x.length);
  }
  for(let i=0;i<out.length;i++){
    const m=clamp(Math.min((i-from)/(sr*.032),(end-i)/(sr*.042)),0,1);
    out[i]=x[i]+(out[i]-x[i])*m;
  }
  return out;
}
function labVocoder45(x,y,sr,A,B){
  const tau=Math.PI*2;
  const filters=Array.from({length:16},(_,i)=>{
    const f=115*(Math.min(8400,sr*.41)/115)**(i/15),w=tau*f/sr,alpha=Math.sin(w)/(2*3.1);
    const g=alpha/(1+alpha),a1=2*Math.cos(w)/(1+alpha),a2=(alpha-1)/(1+alpha);
    return {g,a1,a2,a:0,b:0,c:0,d:0,env:0};
  });
  let phase=0,prev=0,last=0,noise=753,carrierPrev=0,carrierOld=0;
  const atk=1-Math.exp(-1/(sr*.004)),hp=1-Math.exp(-tau*4500/sr);
  let release=0,dt=0;
  for(let i=0;i<x.length;i++){
    if(!(i&31)){dt=82*2**(A(i)*2.5)/sr;release=1-Math.exp(-1/(sr*(.012+B(i)*.13)))}
    phase=(phase+dt)%1;
    let carrier=phase*2-1;
    if(phase<dt){const u=phase/dt;carrier-=u+u-u*u-1}
    else if(phase>1-dt){const u=(phase-1)/dt;carrier-=u*u+u+u+1}
    noise=(Math.imul(noise,1664525)+1013904223)>>>0;
    carrier=.86*carrier+.14*(noise/2147483648-1);
    let z=0;
    for(const b of filters){
      const m=b.g*(x[i]-last)+b.a1*b.a+b.a2*b.b;
      const v=b.g*(carrier-carrierOld)+b.a1*b.c+b.a2*b.d;
      b.b=b.a;b.a=m;b.d=b.c;b.c=v;
      const rect=Math.abs(m);
      b.env+=(rect-b.env)*(rect>b.env?atk:release);
      z+=v*b.env;
    }
    const high=x[i]-prev;prev+=hp*high;
    y[i]=Math.tanh(z*5.5)+high*.14;
    carrierOld=carrierPrev;carrierPrev=carrier;last=i?x[i-1]:0;
  }
}
function labReverse45(x,y,sr,A,B){
  // Backwards Schroeder network with a damped feedback comb bank. Read the
  // immutable source in reverse, write the anticipatory field in song order.
  const delays=[.0233,.0317,.0391,.0437,.0531,.0613];
  const line=delays.map(t=>new Float32Array(Math.max(2,Math.round(sr*t))));
  const z=new Float64Array(delays.length),feedback=z.slice();
  let damp=.3;
  for(let i=x.length-1,k=0;i>=0;i--,k++){
    if(!(k&63)){
      const rt=.15+A(i)*2.9;damp=.12+.8*(1-B(i));
      for(let j=0;j<line.length;j++)feedback[j]=10**(-3*delays[j]/rt);
    }
    let sum=0;
    for(let j=0;j<line.length;j++){
      const ring=line[j],at=k%ring.length,v=ring[at];
      z[j]+=damp*(v-z[j]);ring[at]=x[i]+feedback[j]*z[j];sum+=v;
    }
    y[i]=sum*.29;
  }
}
function labGrains45(x,y,sr,A,B){
  const hop=Math.max(1,Math.round(.012*sr)),w=new Float32Array(x.length);
  let seed=478221;
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  for(let at=-hop;at<x.length;at+=hop){
    const n=Math.round((.029+.122*A(at))*sr),spread=B(at);
    const center=clamp(at+n/2+(random()-.5)*sr*.29*spread,0,x.length-1);
    const rate=(.91+.18*random())*(random()<spread*.28?-1:1);
    for(let i=Math.max(0,-at);i<n&&i+at<x.length;i++){
      const g=Math.sin(Math.PI*i/n)**2;
      y[at+i]+=g*labRead45(x,center+(i-n/2)*rate);w[at+i]+=g;
    }
  }
  for(let i=0;i<x.length;i++)if(w[i]>.012)y[i]/=w[i];
}
function labTime45(type,x,y,sr,A,B,clock,side){
  const grid=vcRapGrid(clock,sr),origin=grid.at(0),n=x.length,tau=2*Math.PI;
  if(type==='tape'){
    const start=Math.round(A(0)*.94*n);
    let p=start,speed=1;
    for(let i=0;i<n;i++){
      if(i<start){y[i]=x[i];continue}
      const t=Math.min(1,(i-start)/(sr*(.07+1.4*B(i))));
      speed=Math.min(speed,Math.cos(t*Math.PI*.5)**1.7);
      y[i]=labRead45(x,p)*Math.min(1,speed*7);p+=speed;
    }
  }else if(type==='stutter'){
    let sub=0,from=0,next=0,hold=0,position=origin;
    for(let i=0;i<n;i++){
      if(i>=next){
        if(sub%4===0){from=i;hold=[1,2,3,4,6,8][Math.min(5,Math.floor(A(i)*6))]}
        position+=1/hold;next=Math.max(i+1,grid.sample(position));sub++;
      }
      const begin=grid.sample(position-1/hold),local=i-begin,duration=Math.max(1,next-begin),gate=duration*(1-.76*B(i));
      y[i]=labRead45(x,from+Math.max(0,local))*clamp(Math.min(local,gate-local)/(sr*.004),0,1);
    }
  }else if(type==='micro'){
    const size=sr*.023;let ph=.29;
    for(let i=0;i<n;i++){
      const detune=side*(2+25*A(i));
      ph+=(1-2**(detune/1200))/size;
      y[i]=labShifter45(x,i,ph,sr*(.002+.026*B(i)),size);
    }
  }else if(type==='delay'){
    const size=sr*.035,line=new Float32Array(n);
    let ph=.25,filtered=0;
    for(let i=0;i<n;i++){
      const delay=Math.max(size, i-grid.sample(grid.at(i)-.5));
      const shift=(A(i)-.5)*24;
      ph+=(1-2**(shift/12))/size;
      const delayed=labShifter45(line,i,ph,delay-size*.5,size);
      filtered+=.57*(delayed-filtered);line[i]=x[i]+Math.tanh(filtered*1.25)*.66*B(i);
      y[i]=filtered;
    }
  }else if(type==='ring'){
    let ph=0;
    for(let i=0;i<n;i++){
      ph=(ph+tau*22*2**(A(i)*5)/sr)%tau;
      const c=Math.sin(ph),shape=B(i);
      y[i]=x[i]*(c+(Math.tanh(4*c)-c)*shape);
    }
  }
}
async function labDsp45(input,sr,recipe,clock,progress){
  const n=input[0].length,units=recipe.units.filter(d=>d.on);
  let channels=input;
  for(const [k,d] of units.entries()){
    const [A,B,mix]=labControls45(recipe,d,n);
    const step=async f=>progress((k+clamp(f,0,1))/Math.max(1,units.length));
    await step(0);
    let wet;
    if(d.type==='formant'){
      // Envelope warp uses time-varying coefficients while carrier phase and
      // fundamental period remain untouched. No pitch shifter is in this path.
      const settings={version:2,mode:'plain',air:0,depth:100,protect:true,formant:0};
      wet=await vcSpectral(channels,sr,settings,i=>2**(((A(i)-.5)*12*(.55+B(i)*.9))/12),step);
    }else{
      const count=d.type==='micro'?2:channels.length;
      wet=[];
      for(let c=0;c<count;c++){
        const x=channels[Math.min(c,channels.length-1)],y=new Float32Array(n);
        if(d.type==='freeze')wet.push(await labFreeze45(x,sr,A,B,f=>step((c+f)/count)));
        else{
          if(d.type==='vocoder')labVocoder45(x,y,sr,A,B);
          else if(d.type==='reverse')labReverse45(x,y,sr,A,B);
          else if(d.type==='granular')labGrains45(x,y,sr,A,B);
          else labTime45(d.type,x,y,sr,A,B,clock,c?1:-1);
          wet.push(y);
        }
        await step((c+1)/count);
      }
    }
    for(let c=0;c<wet.length;c++){
      const dry=channels[Math.min(c,channels.length-1)],y=wet[c];
      for(let i=0;i<n;i++){
        const v=y[i],abs=Math.abs(v),wetSample=!Number.isFinite(v)?0:abs>.93?Math.sign(v)*(.93+.066*Math.tanh((abs-.93)/.066)):v;
        y[i]=dry[i]+(wetSample-dry[i])*mix(i);
      }
    }
    channels=wet;
  }
  await progress(1);
  return channels;
}
function labSource45(){
  return "'use strict';const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),toneClock=()=>performance.now();\n"+
    [vcTransform,vcSmooth,vcVocalFilter,vcSpectral,vcRapGrid,labAxis45,labMod45,labXY45,labControls45,labRead45,labShifter45,labFreeze45,labVocoder45,labReverse45,labGrains45,labTime45,labDsp45].map(f=>f.toString()).join('\n')+
    "\nself.onmessage=async({data:d})=>{try{const output=await labDsp45(d.channels,d.sr,d.recipe,d.clock,async progress=>self.postMessage({progress}));self.postMessage({output},output.map(x=>x.buffer))}catch(e){self.postMessage({error:e.message})}}";
}
async function labRender45(raw,recipe,start,signal,notify){
  const n=raw.length,sr=raw.sampleRate,clock=vcOnGrid({offset:start},vcRapPreset('alien')).clock;
  const read=()=>Array.from({length:Math.min(2,raw.numberOfChannels)},(_,i)=>raw.getChannelData(i).slice());
  let planes=null;
  if(typeof Worker==='function'&&typeof URL.createObjectURL==='function'){
    const url=URL.createObjectURL(new Blob([labSource45()],{type:'text/javascript'}));
    let worker,stop;
    try{
      worker=new Worker(url);
      planes=await new Promise((resolve,reject)=>{
        stop=()=>reject(vcCancelled());
        if(signal.aborted)return stop();
        signal.addEventListener('abort',stop,{once:true});
        worker.onmessage=({data})=>{
          if(data.error)reject(Error(data.error));else if(data.output)resolve(data.output);else notify(data.progress);
        };
        worker.onerror=e=>{e.preventDefault();reject(Error(e.message||'无法启动本机处理线程。'))};
        worker.onmessageerror=()=>reject(Error('创意处理结果无法读取。'));
        const channels=read();worker.postMessage({channels,sr,clock,recipe},channels.map(x=>x.buffer));
      });
    }catch(e){
      if(signal.aborted||e.name==='AbortError')throw vcCancelled();
      if(worker)throw e;
    }finally{if(stop)signal.removeEventListener('abort',stop);worker?.terminate();URL.revokeObjectURL(url)}
  }
  if(!planes)planes=await labDsp45(read(),sr,recipe,clock,async p=>{
    if(signal.aborted)throw vcCancelled();notify(p);await toneYield();
  });
  if(signal.aborted)throw vcCancelled();
  const out=ac.createBuffer(planes.length,n,sr);
  planes.forEach((a,i)=>out.copyToChannel(a,i));
  return out;
}
function labAlive45(s){return !!s&&s===labSession45&&$('panel').open&&!!$('lab45')&&state.tracks.includes(s.track)}
function labNote45(s,text,error=false){
  if(!labAlive45(s))return;
  $('labStatus45').textContent=text;$('labStatus45').classList.toggle('error45',error);
}
function labStop45(s){
  if(!s)return;
  s.playId++;s.playing=false;s.starting=false;cancelAnimationFrame(s.raf);
  vfReleaseNodes(s.nodes,ac.currentTime);s.nodes=[];
  if(labAlive45(s)){
    $('labPlay45').innerHTML=icon('play')+'循环试听';$('labCursor45').hidden=true;
    labPoint45(s,s.recipe.x,s.recipe.y);
  }
}
function labDetach45(){
  const s=labSession45;if(!s)return;
  s.life.abort();s.recording=null;s.signal?.abort();++s.ticket;
  labStop45(s);labSession45=null;
}
function labCancel45(s){
  s.signal?.abort();s.signal=null;s.ticket++;s.busy=false;s.result=null;
  labStop45(s);
}
function labSnapshot45(s){return JSON.stringify([s.recipe,s.index])}
function labRemember45(s,old){
  if(old===labSnapshot45(s))return;
  s.past.push(old);if(s.past.length>48)s.past.shift();
  s.future=[];s.dirty=true;
}
function labChange45(s,fn){
  if(!labAlive45(s)||s.recording)return;
  const old=labSnapshot45(s);
  labCancel45(s);fn();labRemember45(s,old);labPaint45(s);
}
function labUndo45(s,redo){
  const src=redo?s.future:s.past,dst=redo?s.past:s.future;
  if(!src.length||s.recording)return;
  labCancel45(s);dst.push(labSnapshot45(s));[s.recipe,s.index]=JSON.parse(src.pop());labPaint45(s);
}
function labReadable45(type,field,value){
  const pct=v=>Math.round(v*100)+'%',hz=v=>Math.round(v)+' Hz',ms=v=>Math.round(v)+' ms',st=v=>v.toFixed(1)+' 半音';
  if(field==='mix'||field==='depth'||field==='gain')return pct(value);
  const a=field==='a',v=value;
  switch(type){
    case 'formant':return a?st((v-.5)*12):Math.round(55+90*v)+'%';
    case 'micro':return a?Math.round(2+25*v)+' 音分':ms(2+26*v);
    case 'granular':return a?ms(29+122*v):pct(v);
    case 'stutter':return a?['1/4','1/8','1/8T','1/16','1/16T','1/32'][Math.min(5,Math.floor(v*6))]:pct(v);
    case 'tape':return a?pct(.94*v):ms(70+1400*v);
    case 'reverse':return a?(.15+v*2.9).toFixed(2)+' s':pct(v);
    case 'vocoder':return a?hz(82*2**(v*2.5)):ms(12+130*v);
    case 'ring':return a?hz(22*2**(v*5)):pct(v);
    case 'delay':return a?st((v-.5)*24):pct(v*.66);
    default:return pct(v);
  }
}
function labPoint45(s,x,y){
  const pad=$('labPad45');if(!pad)return;
  pad.style.setProperty('--lx',x*100+'%');pad.style.setProperty('--ly',(1-y)*100+'%');
  $('labXYRead45').textContent='X '+Math.round(x*100)+'　Y '+Math.round(y*100);
  const d=s.recipe.units[s.index];
  if(!d)return;
  const values=labMod45(d,x,y);
  for(let i=0;i<3;i++){
    const k=['a','b','mix'][i],el=$('labEffective45'+k);
    if(el)el.textContent=labReadable45(d.type,k,values[i]);
  }
}
function labDraw45(s){
  const r=s.recording?.path||s.recipe.path;
  const poly=r.map(([,x,y])=>(x*100).toFixed(2)+','+((1-y)*100).toFixed(2)).join(' ');
  $('labTrail45').setAttribute('points',poly);
  for(let i=1;i<=2;i++)$('labLine45'+i).setAttribute('points',r.map(v=>(v[0]*100).toFixed(2)+','+(100-100*v[i]).toFixed(2)).join(' '));
  $('labLength45').textContent=r.length>1?r.length+' 个坐标 · '+s.raw.duration.toFixed(2)+' s':'静态坐标';
}
function labControlsPaint45(s){
  if(!labAlive45(s))return;
  const valid=s.recipe.units.some(d=>d.on),locked=s.busy||!!s.recording;
  $('labApply45').disabled=$('labPlay45').disabled=locked||!valid;
  $('labCancel45').hidden=!s.busy;
  $('labRecord45').disabled=s.busy||!valid;
  $('labRecord45').setAttribute('aria-pressed',String(!!s.recording));
  $('labRecord45').textContent=s.recording?'结束录制':'录制 XY';
  $('labUndo45').disabled=locked||!s.past.length;$('labRedo45').disabled=locked||!s.future.length;
  $('labReset45').disabled=locked||!s.recipe.path.length;
  $('labCenter45').disabled=locked||!!s.recipe.path.length;
  $('labAdd45').disabled=locked||s.recipe.units.length>=10;
  $('labSave45').disabled=locked;
  for(const el of all('[data-lab-lock]',$('lab45')))el.inert=locked;
  $('labPad45').inert=!!s.busy;
}
function labPaint45(s){
  const r=s.recipe,units=r.units;
  s.index=clamp(s.index,0,units.length-1);
  const chosen=units[s.index],spec=labTypes45[chosen.type],n=labNames45.indexOf(chosen.type);
  $('lab45').style.setProperty('--lab',labColors45[n]);
  $('labRange45').textContent=timeText(s.start)+' – '+timeText(s.end)+'　'+bpmAt(s.start)+' BPM';
  $('labFrom45').value=s.start.toFixed(3);$('labTo45').value=s.end.toFixed(3);
  $('labTrack45').value=String(s.track.id);$('labGain45').value=Math.round(r.gain*100);rangeFill($('labGain45'));
  $('labLevel45').textContent=Math.round(r.gain*100)+'%';
  $('labChain45').innerHTML=units.map((d,i)=>{
    const name=labTypes45[d.type][0];
    return '<div class="labUnit45" style="--tint:'+labColors45[labNames45.indexOf(d.type)]+'" data-current="'+(s.index===i)+'" data-muted="'+(!d.on)+'">'+
    '<button data-lab-device="'+i+'" aria-pressed="'+(i===s.index)+'"><small>'+pad(i+1)+'</small><strong>'+name+'</strong></button>'+
    '<button data-lab-switch="'+i+'" aria-label="'+(d.on?'旁通':'启用')+name+'" aria-pressed="'+d.on+'">'+icon('rxPower')+'</button></div>';
  }).join('');
  const range=(k,label)=>'<label class="labParam45"><span>'+esc(label)+'</span><input data-lab-param="'+k+'" type="range" min="0" max="1000" step="1" value="'+Math.round(chosen[k]*1000)+'">'+
    '<output id="labEffective45'+k+'">'+labReadable45(chosen.type,k,chosen[k])+'</output></label>';
  const map=k=>'<label class="labMap45"><b>'+k.toUpperCase()+'</b><select data-lab-map="'+k+'">'+Object.entries(labMapNames45).map(([v,name])=>
    '<option value="'+v+'" '+(chosen[k]===v?'selected':'')+'>'+esc(name.replace('参数 1',spec[2]).replace('参数 2',spec[3]))+'</option>').join('')+'</select></label>';
  $('labSettings45').innerHTML='<div class="labUnitHead45"><div><b>'+spec[0]+'</b><small>'+spec[1]+'</small></div>'+
    '<button class="chip" id="labLeft45" aria-label="前移一个效果器" '+(!s.index?'disabled':'')+'>←</button>'+
    '<button class="chip" id="labRight45" aria-label="后移一个效果器" '+(s.index===units.length-1?'disabled':'')+'>→</button>'+
    '<button class="chip" id="labDelete45" aria-label="移除这个效果器" '+(units.length===1?'disabled':'')+'>'+icon('trash')+'</button></div>'+
    '<p>'+spec[7]+'</p><div class="labParams45">'+range('a',spec[2])+range('b',spec[3])+range('mix','干湿比')+'</div>'+
    '<div class="labMaps45">'+map('x')+map('y')+'</div>'+range('depth','映射深度');
  for(const el of all('[data-lab-param]',$('labSettings45')))rangeFill(el);
  $('labChain45').children[s.index]?.scrollIntoView({block:'nearest',inline:'nearest'});
  labPoint45(s,r.x,r.y);labDraw45(s);labControlsPaint45(s);
  labNote45(s,units.some(d=>d.on)?(r.path.length?'试听和新轨将跟随已录制的 XY 轨迹。':'拖动 XY 可同时控制已映射的设备。试听前会处理选段。'):'所有设备已旁通，请先开启一台。');
}
function labSetRange45(s,t,start,end){
  const raw=arrangedBuffer(t),lo=Math.max(0,t.offset),hi=Math.min(state.duration,t.offset+raw.duration);
  if(hi-lo<.06)throw Error('人声太短或不在工程范围内，请换一轨。');
  if(start==null){
    const w=vfSelection();
    if(w&&w.end>lo&&w.start<hi){start=Math.max(lo,w.start);end=Math.min(hi,w.end)}
    else{
      start=state.time>=lo&&state.time<hi-.3?state.time:lo;
      end=Math.min(hi,start+12);
    }
  }
  if(!Number.isFinite(start)||!Number.isFinite(end)||end-start<.06||end<=lo||start>=hi)throw Error('请在当前人声内选择至少 0.06 秒。');
  start=clamp(start,lo,hi);end=Math.min(hi,end,start+32);
  if(end-start<.06)throw Error('当前选段没有足够的人声。');
  const piece=vfCopyInterval(raw,start-t.offset,end-start);
  labCancel45(s);Object.assign(s,{track:t,source:raw,offset:t.offset,start,end,raw:piece});labPaint45(s);
}
function labPresetList45(){
  const raw=studioPreference('lab45.presets',[]);
  if(!Array.isArray(raw))return [];
  return raw.slice(0,20).map(p=>({name:String(p?.name||'').slice(0,36),recipe:labSafe45(p?.recipe)})).filter(p=>p.name&&p.recipe);
}
function labBanksPaint45(s){
  const list=$('labBank45');list.replaceChildren(new Option('选择组合或配方',''));
  labBanks45.forEach(([name],i)=>list.add(new Option(name,'bank:'+i)));
  for(const [i,p] of labPresetList45().entries())list.add(new Option('本机 · '+p.name,'saved:'+i));
  for(const t of state.tracks)if(labSafe45(t.lab45))list.add(new Option('轨道 · '+t.name,'track:'+t.id));
}
function labJump45(s){
  const value=$('labBank45').value;if(!value)return;
  const [kind,num]=value.split(':'),id=Number(num),recipe=kind==='bank'?labRecipe45(id):kind==='track'?labSafe45(state.tracks.find(t=>t.id===id)?.lab45):labPresetList45()[id]?.recipe;
  if(recipe)labChange45(s,()=>{s.recipe=recipe;s.index=0});
  $('labBank45').value='';
}
function labSave45(s){
  const name=$('labName45').value.trim().slice(0,36);
  if(!name)return labNote45(s,'请先填写配方名称。',true);
  const old=labPresetList45();
  if(old.length>=20&&!old.some(p=>p.name===name))return labNote45(s,'已保存 20 组配方，换用已有名称可更新。',true);
  const next=[{name,recipe:labSafe45(s.recipe)},...old.filter(p=>p.name!==name)];
  if(!storeStudioPreference('lab45.presets',next))return labNote45(s,'无法保存，请检查本机存储。',true);
  labBanksPaint45(s);labNote45(s,'已保存本机配方「'+name+'」及其 XY 轨迹。');
}
async function labBuild45(s){
  if(!labAlive45(s)||s.busy||s.recording)return null;
  if(s.result)return s.result;
  if(!s.recipe.units.some(d=>d.on))return null;
  const ticket=++s.ticket,signal=(s.signal=new AbortController()).signal;
  s.busy=true;labControlsPaint45(s);
  try{
    const check=()=>labAlive45(s)&&s.ticket===ticket&&!signal.aborted;
    const result=await labRender45(s.raw,labSafe45(s.recipe),s.start,signal,p=>{
      if(check())labNote45(s,'正在处理选段 · '+Math.round(100*p)+'%');
    });
    if(!check())return null;
    s.result=result;labNote45(s,'选段已准备好，可以试听或新增效果轨。');return result;
  }catch(e){
    if(labAlive45(s)&&ticket===s.ticket)labNote45(s,e.name==='AbortError'?'处理已取消。':e.message||'处理选段失败。',true);
    return null;
  }finally{if(labAlive45(s)&&ticket===s.ticket){s.busy=false;labControlsPaint45(s)}}
}
function labSound45(s,processed){
  const entries=[{b:s.raw,level:1,tag:'dry'}];
  if(processed)entries.push({b:processed,level:s.recipe.gain,tag:'wet'});
  if($('labBed45').checked){
    for(const t of vfBedTracks().filter(t=>trackIntersects(t,s.start,s.end))){
      entries.push({b:vfCopyInterval(arrangedBuffer(t),s.start-t.offset,s.raw.duration),level:t.volume*.52,tag:'bed'});
    }
  }
  let voicePeak=0,bedPeak=0;
  for(const e of entries){
    let peak=0;
    for(let c=0;c<e.b.numberOfChannels;c++){
      const data=e.b.getChannelData(c);
      for(let i=0;i<data.length;i++)peak=Math.max(peak,Math.abs(data[i]));
    }
    if(e.tag==='bed')bedPeak+=e.level*peak;else voicePeak=Math.max(voicePeak,e.level*peak);
  }
  const scale=Math.min(.84,.92/Math.max(.001,voicePeak+bedPeak));
  s.anchor=ac.currentTime+.035;
  for(const e of entries){
    const level=e.level*scale,audible=e.tag==='bed'||e.tag===(processed?s.ab:'dry');
    s.nodes.push({...crAudioNode(e.b,audible?level:0,0,s.anchor,!!processed),tag:e.tag,level});
  }
}
function labListenMode45(s,mode){
  s.ab=mode;
  for(const b of all('[data-lab-ab]'))b.setAttribute('aria-pressed',String(b.dataset.labAb===mode));
  if(!s.playing||s.recording)return;
  for(const n of s.nodes)if(n.tag!=='bed')n.gain.gain.setTargetAtTime(n.tag===mode?n.level:0,ac.currentTime,.009);
}
function labMove45(s,point){
  const previous=[s.recipe.x,s.recipe.y];
  s.recipe.x=point[0];s.recipe.y=point[1];
  labPoint45(s,...point);
  if(!s.recording)return;
  const pos=clamp((ac.currentTime-s.anchor)/s.raw.duration,0,1),row=[+pos.toFixed(5),...point.map(v=>+v.toFixed(4))],arr=s.recording.path;
  // Preserve holds between gestures. Compact only if a high-rate pointer has
  // filled the budget, so a long performance never loses its final motions.
  if(arr.length>=1021){
    const last=arr.at(-1),thin=arr.filter((_,i)=>!(i%2));
    if(thin.at(-1)!==last)thin.push(last);
    arr.splice(0,arr.length,...thin);
  }
  if((row[0]-arr.at(-1)[0])*s.raw.duration>.09){
    const hold=+(row[0]-.012/s.raw.duration).toFixed(5);
    if(hold>arr.at(-1)[0])arr.push([hold,...previous]);
  }
  if(arr.length&&row[0]-arr.at(-1)[0]<Math.min(.001,.004/s.raw.duration)){
    if(arr.length===1)arr[0]=[0,...row.slice(1)];
    else arr[arr.length-1]=row;
  }else if(arr.length<1023)arr.push(row);
  labDraw45(s);
}
function labRecordEnd45(s){
  if(!s.recording)return;
  const {before,path}=s.recording;s.recording=null;
  if(path.at(-1)?.[0]<1)path.push([1,s.recipe.x,s.recipe.y]);
  s.recipe.path=labSafe45({...s.recipe,path}).path;
  labRemember45(s,before);labCancel45(s);labPaint45(s);
  labNote45(s,'XY 已录制 · '+s.recipe.path.length+' 个坐标。点循环试听回放自动化。');
}
async function labPlay45(s,record=false){
  if(!labAlive45(s)||s.busy)return;
  if(s.recording){labRecordEnd45(s);return}
  if(s.playing||s.starting){labStop45(s);if(!record)return}
  const id=++s.playId;s.starting=true;
  try{
    const result=record?null:await labBuild45(s);
    if(!record&&!result||!labAlive45(s)||id!==s.playId)return;
    await ensureMonitorOutput();
    if(!labAlive45(s)||id!==s.playId)return;
    labSound45(s,result);s.playing=true;
    if(record){
      s.recording={before:labSnapshot45(s),path:[[0,s.recipe.x,s.recipe.y]]};
      labControlsPaint45(s);labDraw45(s);
      labNote45(s,'正在跟随原声录制 XY · 在控制板上拖动。结束后可试听处理结果。');
    }else{
      $('labPlay45').innerHTML=icon('stop')+'停止试听';
      labNote45(s,state.muted||!state.level?'总监听已静音。':'正在循环试听 · A/B 可切换原声和处理结果。');
    }
    $('labCursor45').hidden=false;
    const paint=()=>{
      if(!labAlive45(s)||!s.playing||id!==s.playId)return;
      const pos=Math.max(0,(ac.currentTime-s.anchor)/s.raw.duration);
      if(s.recording&&pos>=1){labRecordEnd45(s);return}
      const t=pos%1;
      $('labCursor45').style.left=t*100+'%';
      if(!s.recording)labPoint45(s,...labXY45(s.recipe,t));
      s.raf=requestAnimationFrame(paint);
    };
    paint();
  }catch(e){
    if(labAlive45(s)&&id===s.playId){s.recording=null;labStop45(s);labControlsPaint45(s);labNote45(s,e.message,true)}
  }finally{if(labAlive45(s)&&id===s.playId)s.starting=false}
}
async function labApply45(s){
  if(!labAlive45(s)||s.busy||s.recording||state.busy||state.recording)return;
  labStop45(s);
  const buffer=await labBuild45(s);
  if(!buffer||!labAlive45(s)||state.busy||state.recording)return;
  if(arrangedBuffer(s.track)!==s.source||s.track.offset!==s.offset){labNote45(s,'来源轨道已经变化，请重新选择人声。',true);return}
  const title=s.recipe.units.filter(d=>d.on).map(d=>labTypes45[d.type][0]).join(' + ').slice(0,42),t=track('实验室 · '+title,'Ad-lib',buffer,s.recipe.gain,false,s.start);
  const fade=Math.min(Math.round(.005*buffer.sampleRate),Math.floor(buffer.length/3));
  Object.assign(t,{profile:'dry',color:'#c4a6ff',singer:s.track.singer||'',solo:!!s.track.solo,lab45:labSafe45(s.recipe),
    regions:[{id:1,from:0,at:0,frames:buffer.length,fadeIn:fade,fadeOut:fade,label:title.slice(0,32)}]});
  historyAction('实验室 · 新增效果轨',()=>{insertLane(t,s.track);room.liveDirty=room.trackDirty=true});
  labDetach45();closePanel();refreshVoice();paintTrackSummary();
  if(room.active){refreshRoom();revealLane(t)}
  toast('已新增独立效果轨 · '+title+'，可撤回');
}
function labBind45(s,takes){
  const root=$('lab45'),pad=$('labPad45'),track=$('labTrack45');
  const choose=(t,start,end)=>{
    try{labSetRange45(s,t,start,end)}
    catch(e){
      if(s.raw){labPaint45(s);labNote45(s,e.message,true)}
      else{labDetach45();closePanel();toast(e.message)}
    }
  };
  track.onchange=()=>choose(takes.find(t=>t.id===+track.value));
  $('labSetRange45').onclick=()=>choose(s.track,$('labFrom45').valueAsNumber,$('labTo45').valueAsNumber);
  $('labSelection45').onclick=()=>choose(s.track);
  $('labBank45').onchange=()=>labJump45(s);
  $('labSave45').onclick=()=>labSave45(s);
  $('labUndo45').onclick=()=>labUndo45(s,false);$('labRedo45').onclick=()=>labUndo45(s,true);
  $('labAdd45').onclick=()=>labChange45(s,()=>{
    if(s.recipe.units.length>=10)return;
    s.recipe.units.push(labUnit45($('labType45').value));s.index=s.recipe.units.length-1;
  });
  $('labChain45').onclick=e=>{
    const d=e.target.closest('button')?.dataset;if(!d||s.busy||s.recording)return;
    if(d.labDevice!=null){s.index=+d.labDevice;labPaint45(s)}
    if(d.labSwitch!=null)labChange45(s,()=>{const fx=s.recipe.units[+d.labSwitch];fx.on=!fx.on});
  };
  $('labSettings45').onclick=e=>{
    const id=e.target.closest('button')?.id;
    if(!['labLeft45','labRight45','labDelete45'].includes(id))return;
    labChange45(s,()=>{
      const arr=s.recipe.units,i=s.index;
      if(id==='labDelete45'){if(arr.length>1)arr.splice(i,1);s.index=Math.min(i,arr.length-1);return}
      const where=clamp(i+(id==='labLeft45'?-1:1),0,arr.length-1);
      arr.splice(where,0,arr.splice(i,1)[0]);s.index=where;
    });
  };
  $('labSettings45').onchange=e=>{
    const k=e.target.dataset.labMap;
    if(k)labChange45(s,()=>{s.recipe.units[s.index][k]=e.target.value});
  };
  root.addEventListener('input',e=>{
    const el=e.target,k=el.dataset.labParam;
    if(!k&&el.id!=='labGain45')return;
    if(!s.sliderBefore){s.sliderBefore=labSnapshot45(s);labCancel45(s)}
    if(k){
      const d=s.recipe.units[s.index];d[k]=+el.value/1000;
      if(k==='depth')$('labEffective45depth').textContent=labReadable45(d.type,'depth',d.depth);
      labPoint45(s,s.recipe.x,s.recipe.y);
    }else{s.recipe.gain=+el.value/100;$('labLevel45').textContent=el.value+'%'}
    rangeFill(el);
  });
  root.addEventListener('change',e=>{
    if(s.sliderBefore&&(e.target.dataset.labParam||e.target.id==='labGain45')){
      labRemember45(s,s.sliderBefore);s.sliderBefore=null;labControlsPaint45(s);
      labNote45(s,'参数已调整，可重新试听。');
    }
  });
  const point=e=>{
    const box=pad.getBoundingClientRect();
    return [clamp((e.clientX-box.left)/box.width,0,1),clamp(1-(e.clientY-box.top)/box.height,0,1)];
  };
  pad.onpointerdown=e=>{
    if(s.busy||s.drag||e.button!==0)return;
    if(!s.recording&&s.recipe.path.length){labNote45(s,'当前为轨迹回放模式。点「清除轨迹」后可调整静态坐标，或重新录制。');return}
    e.preventDefault();pad.focus();pad.setPointerCapture(e.pointerId);
    s.drag={id:e.pointerId,before:labSnapshot45(s),recording:!!s.recording};
    if(!s.recording)labCancel45(s);
    labMove45(s,point(e));
  };
  pad.onpointermove=e=>{if(s.drag?.id===e.pointerId&&s.drag.recording===!!s.recording)labMove45(s,point(e))};
  const finish=e=>{
    if(s.drag?.id!==e.pointerId)return;
    const old=s.drag;s.drag=null;
    if(!old.recording){labRemember45(s,old.before);labControlsPaint45(s)}
  };
  pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=finish;
  pad.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)||s.busy)return;
    e.preventDefault();e.stopPropagation();
    if(!s.recording&&s.recipe.path.length)return;
    const n=e.shiftKey?.005:.025,x=e.key==='ArrowLeft'?-n:e.key==='ArrowRight'?n:0,y=e.key==='ArrowDown'?-n:e.key==='ArrowUp'?n:0;
    const move=()=>labMove45(s,[clamp(s.recipe.x+x,0,1),clamp(s.recipe.y+y,0,1)]);
    if(s.recording)move();else labChange45(s,move);
  };
  $('labReset45').onclick=()=>labChange45(s,()=>{s.recipe.path=[];s.recipe.x=.5;s.recipe.y=.5});
  $('labCenter45').onclick=()=>labChange45(s,()=>{s.recipe.x=.5;s.recipe.y=.5});
  $('labPlay45').onclick=()=>labPlay45(s);
  $('labRecord45').onclick=()=>labPlay45(s,true);
  $('labApply45').onclick=()=>labApply45(s);
  $('labCancel45').onclick=()=>{labCancel45(s);labPaint45(s);labNote45(s,'已取消，原轨保持不变。')};
  $('labBed45').onchange=()=>{if(s.playing&&!s.recording){labStop45(s);labPlay45(s)}};
  for(const el of all('[data-lab-ab]',root))el.onclick=()=>labListenMode45(s,el.dataset.labAb);
  document.addEventListener('keydown',e=>{
    if(!labAlive45(s)||e.isComposing||e.target.matches('input,select,textarea')||e.repeat)return;
    const key=e.key.toLowerCase();
    if((e.ctrlKey||e.metaKey)&&['z','y'].includes(key)){
      e.preventDefault();e.stopPropagation();if(!s.busy&&!s.recording)labUndo45(s,key==='y'||e.shiftKey);return;
    }
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    if(key===' '&&!e.target.matches('button')){e.preventDefault();e.stopPropagation();labPlay45(s)}
    if((key==='a'||key==='b')&&!s.recording){e.preventDefault();e.stopPropagation();labListenMode45(s,key==='a'?'dry':'wet')}
  },{capture:true,signal:s.life.signal});
}
function openLab45(t=null,mode=''){
  if(state.busy||state.recording)return false;
  const takes=state.tracks.filter(vfIsTake);
  if(!takes.length){openVoiceColor();return false}
  pause();stopVoiceAudition();
  t=takes.includes(t)?t:takes.find(x=>x.id===room.selectedClip?.track)||takes.find(x=>!x.mute)||takes[0];
  const options=labNames45.map(k=>'<option value="'+k+'">'+labTypes45[k][0]+' · '+labTypes45[k][1]+'</option>').join('');
  modal(mode==='formant'?'共振峰移位 · 人声实验室':'说唱创意实验室',
    '<section id="lab45">'+
    '<div class="labRow45 labTrackRow45" data-lab-lock><select id="labTrack45" aria-label="原始人声轨">'+takes.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join('')+'</select>'+
    '<label>从 <input type="number" step=".01" id="labFrom45" aria-label="选段起点秒"></label><label>至 <input type="number" step=".01" id="labTo45" aria-label="选段终点秒"> 秒</label>'+
    '<button class="chip" id="labSetRange45">更新选段</button><button class="chip" id="labSelection45">时间线选区</button>'+
    '<div class="labRow45 labEnd45"><button class="chip" id="labUndo45" aria-label="撤回实验室调整">'+icon('undo')+'</button><button class="chip" id="labRedo45" aria-label="重做实验室调整">'+icon('redo')+'</button></div></div>'+
    '<div class="labRow45 labTools45" data-lab-lock><select id="labBank45" aria-label="效果组合与本机配方"></select>'+
    '<input id="labName45" type="text" maxlength="36" placeholder="配方名称" aria-label="保存的配方名称"><button id="labSave45" class="chip">保存配方</button>'+
    '<div class="labEnd45 labRow45"><select id="labType45" aria-label="选择效果器">'+options+'</select><button class="chip" id="labAdd45">'+icon('plus')+'添加</button></div></div>'+
    '<div id="labChain45" data-lab-lock></div><div class="labSplit45">'+
    '<section id="labSettings45" data-lab-lock></section>'+
    '<section class="labXY45"><div class="labRow45"><b>XY 自动化</b><small id="labXYRead45"></small><button id="labCenter45" class="link labEnd45" data-lab-lock>居中</button></div>'+
    '<div id="labPad45" role="group" tabindex="0" aria-label="XY 控制板，方向键移动，Shift 微调">'+
    '<span class="axisY45">Y ↑</span><span class="axisX45">X →</span>'+
    '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline id="labTrail45" fill="none" stroke="currentColor" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg><i></i></div>'+
    '<div class="labRow45 labMotion45"><button id="labRecord45" class="chip">录制 XY</button><small id="labLength45"></small><button id="labReset45" class="link labEnd45">清除轨迹</button></div>'+
    '<div id="labLines45"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline id="labLine451" fill="none" stroke="#9ee1ff" stroke-width="1.8" vector-effect="non-scaling-stroke"/>'+
    '<polyline id="labLine452" fill="none" stroke="#ffc384" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg><i id="labCursor45" hidden></i></div></section></div>'+
    '<div class="labFooter45"><div class="labRow45"><span id="labStatus45" role="status"></span><button id="labCancel45" class="link" hidden>停止处理</button><small class="labEnd45" id="labRange45"></small></div>'+
    '<div class="labRow45 labActions45"><button id="labPlay45" class="secondary">'+icon('play')+'循环试听</button><div class="labRow45" data-lab-lock>'+
    '<button class="chip" data-lab-ab="dry" aria-pressed="false">A 原声</button><button class="chip" data-lab-ab="wet" aria-pressed="true">B 效果</button>'+
    '<label><input type="checkbox" id="labBed45" '+(vfBedTracks().length?'':'disabled')+'> 带伴奏</label></div>'+
    '<label class="labLevel45 labEnd45" data-lab-lock>新轨 <input type="range" min="0" max="100" id="labGain45"><output id="labLevel45"></output></label>'+
    '<button id="labApply45" class="primary">新增效果轨</button></div></div></section>',true);
  const s=labSession45={track:t,recipe:labRecipe45(mode),index:0,playId:0,ticket:0,life:new AbortController(),nodes:[],
    ab:'wet',past:[],future:[],recording:null,busy:false};
  labBanksPaint45(s);labBind45(s,takes);
  try{labSetRange45(s,t)}
  catch(e){labDetach45();closePanel();toast(e.message);return false}
  return true;
}
