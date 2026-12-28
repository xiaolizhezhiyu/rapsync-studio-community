// The live analyser is only drawn against a frequency axis. All other traces
// are static responses to the controls, never simulated playback meters.
function mountRackVisual(canvas,device,onEdit){
  const main=canvas.getContext('2d'),layer=document.createElement('canvas'),g=layer.getContext('2d');
  const events=new AbortController(),saved={cursor:canvas.style.cursor,touch:canvas.style.touchAction};
  const attrs=['role','tabindex','aria-label','aria-valuetext','aria-valuemin','aria-valuemax','aria-valuenow'].map(k=>[k,canvas.getAttribute(k)]);
  const listen=(el,type,fn,opts={})=>el.addEventListener(type,fn,{...opts,signal:events.signal});
  const font='Consolas,"Segoe UI","Microsoft YaHei UI",sans-serif',textFont='"Microsoft YaHei UI","Segoe UI",sans-serif';
  const amp=db=>Math.pow(10,db/20),db=x=>20*Math.log10(Math.max(1e-7,x)),tau=2*Math.PI;
  const beatTimes=[.125,.25,.5,.75,1,2];
  const labelHz=f=>f>=1000?+(f/1000).toFixed(1)+'k':Math.round(f)+'';
  const signed=n=>n>0?'+'+n:String(n).replace('-','−');
  let w=0,h=0,scale=1,L,R,T,B,W,H,accent,def,p,signature='',spectrum=null,frequency=null;
  let points=[],hot=-1,chosen=0,drag=null,focus=false,dead=false;
  function line(c,x0,y0,x1,y1,color,width=1,dash=[]){
    c.save();c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.restore();
  }
  function text(c,s,x,y,color='#99a5b5',align='center',size=11,face=font){
    c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;c.font=size+'px '+face;
    c.fillText(s,x,y);
  }
  function disc(c,x,y,r,color){
    c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();
  }
  function grid(xs,ys){
    let previous=-100;
    for(const [x,label] of xs){
      if(x<L-.1||x>R+.1)continue;
      const X=Math.round(x)+.5;
      line(g,X,T,X,B,'#98adca20');
      if(label!=null){
        const tx=clamp(x,12,w-16),half=String(label).length*3.2;
        if(tx-half>previous+5){text(g,label,tx,B+14);previous=tx+half}
      }
    }
    for(const [y,label,zero] of ys){
      if(y<T-.1||y>B+.1)continue;
      const Y=Math.round(y)+.5;
      line(g,L,Y,R,Y,zero?'#a9bfd84a':'#98adca20',1,zero?[4,4]:[]);
      if(label!=null)text(g,label,L-7,y,zero?'#c6cfdb':'#94a0b1','right');
    }
  }
  function box(x0,x1,y0,y1,log=false){
    const span=log?Math.log(x1/x0):x1-x0;
    return {
      x:n=>L+W*(log?Math.log(n/x0):n-x0)/span,
      y:n=>B-H*(n-y0)/(y1-y0),
      vx:px=>log?x0*Math.exp((px-L)*span/W):x0+span*(px-L)/W,
      vy:py=>y0+(B-py)*(y1-y0)/H
    };
  }
  function plot(pts,base=null,color=accent,thick=2,dash=[]){
    if(!pts.length)return;
    g.save();g.beginPath();g.rect(L-1,T-1,W+2,H+2);g.clip();
    const path=new Path2D();path.moveTo(...pts[0]);
    for(let i=1;i<pts.length;i++)path.lineTo(...pts[i]);
    if(base!==null){
      const fill=new Path2D(path);fill.lineTo(pts.at(-1)[0],base);fill.lineTo(pts[0][0],base);fill.closePath();
      const grad=g.createLinearGradient(0,T,0,B);
      grad.addColorStop(0,color+'47');grad.addColorStop(.57,color+'29');grad.addColorStop(1,color+'06');
      g.fillStyle=grad;g.fill(fill);
    }
    g.setLineDash(dash);g.strokeStyle=color;g.lineWidth=thick;g.lineJoin='round';g.lineCap='round';
    if(thick>=1.8){g.shadowColor=accent+'65';g.shadowBlur=7}
    g.stroke(path);g.restore();
  }
  function curve(axis,fn,base=null,color=accent,width=2,dash=[]){
    const steps=Math.min(760,Math.ceil(W*1.25)),pts=[];
    for(let i=0;i<=steps;i++){
      const x=L+i*W/steps;pts.push([x,axis.y(fn(axis.vx(x)))]);
    }
    plot(pts,base,color,width,dash);
  }
  function point(x,y,label,xkey,xval,ykey,yval){
    points.push({x:clamp(x,L,R),y:clamp(y,T,B),label,xkey,xval,ykey,yval,key:ykey||xkey});
  }
  // RBJ magnitude response of the 48 kHz Web Audio filters in rack-dsp.
  function biquad(type,f,q=1,gain=0){
    const a=Math.pow(10,gain/40),w0=tau*f/48000,c=Math.cos(w0),s=Math.sin(w0),alpha=s/(2*q);
    const b=2*Math.sqrt(a)*s/Math.SQRT2;
    let k;
    if(type==='low')k=[a*(a+1-(a-1)*c+b),2*a*(a-1-(a+1)*c),a*(a+1-(a-1)*c-b),a+1+(a-1)*c+b,-2*(a-1+(a+1)*c),a+1+(a-1)*c-b];
    else if(type==='high')k=[a*(a+1+(a-1)*c+b),-2*a*(a-1+(a+1)*c),a*(a+1+(a-1)*c-b),a+1-(a-1)*c+b,2*(a-1-(a+1)*c),a+1-(a-1)*c-b];
    else if(type==='mid')k=[1+alpha*a,-2*c,1-alpha*a,1+alpha/a,-2*c,1-alpha/a];
    else if(type==='hp')k=[(1+c)/2,-1-c,(1+c)/2,1+alpha,-2*c,1-alpha];
    else if(type==='lp')k=[(1-c)/2,1-c,(1-c)/2,1+alpha,-2*c,1-alpha];
    else k=[alpha,0,-alpha,1+alpha,-2*c,1-alpha];
    return hz=>{
      const w=tau*hz/48000,co=Math.cos(w),si=Math.sin(w);
      const mag=i=>((k[i]+k[i+2])*co+k[i+1])**2+((k[i]-k[i+2])*si)**2;
      return 10*Math.log10(Math.max(1e-12,mag(0))/Math.max(1e-12,mag(3)));
    };
  }
  function frequencyChart(type){
    const resonance=p.resonance;
    const eq=type==='eq',ess=type==='deesser',res=type==='resonance',plo=type==='plosive';
    const axis=frequency=box(ess?750:plo?25:20,plo?500:22000,eq?-18:ess?-20:res?-14:plo?-20:-36,eq?18:ess?2:res?3:plo?3:18,true);
    const {x,y,vx,vy}=axis;
    const ticks=ess?[1000,2000,3000,4000,5000,6000,8000,10000,16000,20000]:[30,50,100,200,300,500,1000,2000,3000,5000,10000,20000];
    const major=ess?[1000,2000,4000,8000,16000]:w<360?[30,100,300,1000,3000,10000]:[30,100,300,1000,3000,10000,20000];
    grid(ticks.map(n=>[x(n),major.includes(n)?n===major[0]?(n>=1000?n/1000+' kHz':n+' Hz'):labelHz(n):null]),
      (eq?[-12,-6,0,6,12]:ess?[-18,-12,-6,0]:[-36,-24,-12,0,12]).map(n=>[y(n),n?signed(n):'0 dB',!n]));
    if(eq){
      const low=biquad('low',160,1,p.low),mid=biquad('mid',p.freq,p.q,p.mid),high=biquad('high',8000,1,p.high);
      const response=f=>low(f)+mid(f)+high(f);
      curve(axis,response,y(0));
      for(const [key,f,name] of [['low',65,'低频'],['mid',p.freq,'中频'],['high',15500,'高频']]){
        const value=response(f),offset=p[key]-value;
        point(x(f),y(value),name,key==='mid'?'freq':null,vx,key,py=>vy(py)+offset);
      }
    }else if(ess){
      const band=biquad('bp',p.hz,1.45),max=1-amp(-p.amount)**2;
      const response=f=>10*Math.log10(Math.max(.0001,1-max*amp(band(f))**2));
      curve(axis,response,y(0));
      line(g,x(p.hz),T,x(p.hz),B,accent+'56',1,[3,4]);
      point(x(p.hz),y(-p.amount),'齿音区','hz',vx,'amount',py=>-vy(py));
    }else if(res){
      const band=biquad('bp',p.freq,p.q),cut=-p.depth;
      curve(axis,f=>cut*amp(band(f)),y(0));
      line(g,x(p.freq),T,x(p.freq),B,accent+'56',1,[3,4]);
      point(x(p.freq),y(cut),'共振中心','freq',vx,'depth',py=>-vy(py));
    }else if(plo){
      const shelf=biquad('low',p.freq,.707,-p.depth);
      curve(axis,shelf,y(0));
      line(g,x(p.freq),T,x(p.freq),B,accent+'56',1,[3,4]);
      point(x(p.freq),y(-p.depth),'爆破区','freq',vx,'depth',py=>-vy(py));
    }else{
      const hp=biquad('hp',p.hp,p.resonance),lp=biquad('lp',p.lp,p.resonance),response=f=>hp(f)+lp(f)+p.trim;
      curve(axis,response,B);
      for(const [key,name] of [['hp','低切'],['lp','高切']]){
        const f=p[key],n=response(f);
        line(g,x(f),y(n),x(f),B,accent+'5a',1,[3,3]);
        point(x(f),y(n),name,key,vx,'resonance',py=>resonance*amp(vy(py)-n));
      }
    }
  }
  function dynamicsChart(type){
    const comp=type==='compressor',gate=type==='gate',lo=comp?-66:gate?-84:-36,hi=comp?18:gate?0:6;
    const axis=box(lo,comp||gate?0:12,gate?-105:lo,hi),{x,y,vx,vy}=axis;
    const xt=comp?[-60,-48,-36,-24,-12,0]:gate?[-80,-60,-40,-20,0]:[-36,-24,-12,0,12];
    const yt=comp?[-60,-40,-20,0,15]:gate?[-100,-80,-60,-40,-20,0]:[-36,-24,-12,0];
    grid(xt.map(n=>[x(n),n?signed(n):'0 dB']),yt.map(n=>[y(n),n?signed(n):'0 dB',!n]));
    curve(axis,n=>n,null,'#cad4e868',1.1,[5,5]);
    if(comp){
      const t=p.threshold,r=p.ratio,k=4,makeup=p.makeup;
      const response=n=>p.makeup+(n<t-k/2?n:n>t+k/2?t+(n-t)/r:n+(1/r-1)*(n-t+k/2)**2/(2*k));
      curve(axis,response,B);line(g,x(t),y(response(t)),x(t),B,accent+'72',1,[3,4]);
      point(x(t),y(response(t)),'阈值','threshold',vx);
      point(x(0),y(response(0)),'压缩比',null,null,'ratio',py=>Math.max(1,-t)/Math.max(.01,vy(py)-t-makeup));
    }else if(gate){
      const t=p.threshold,floor=amp(-p.range);
      const response=n=>{
        const v=clamp((.5*amp(n-t)-.24)/.38,0,1);
        return n+db(floor+(1-floor)*Math.min(1,2*v*v*(3-2*v)));
      };
      curve(axis,response,B);line(g,x(t),y(t),x(t),B,accent+'55',1,[3,4]);
      point(x(t),y(t),'开门','threshold',vx);
      const at=t-8,range=p.range,level=clamp(y(response(at)),T,B);
      point(x(at),y(response(at)),'衰减',null,null,'range',py=>range+vy(level)-vy(py));
    }else{
      const ceiling=amp(p.ceiling),knee=ceiling*(1-p.softness*.0085),span=ceiling-knee;
      const response=n=>{
        const z=amp(n+p.drive);
        return db(z<knee?z:span>0?knee+span*Math.tanh((z-knee)/span):ceiling);
      };
      curve(axis,response,B);line(g,L,y(p.ceiling),R,y(p.ceiling),accent+'55',1,[3,4]);
      const at=p.ceiling-p.drive;
      point(x(at),y(response(at)),'推力','drive',px=>p.ceiling-vx(px));
      point(R,y(p.ceiling),'上限',null,null,'ceiling',vy);
    }
  }
  function delayChart(){
    const bpm=typeof state!=='undefined'?state.bpm||120:120;
    const {x,y,vx,vy}=box(0,4.18,-54,3);
    grid([0,.5,1,1.5,2,2.5,3,3.5,4].map(n=>[x(n),n%1?null:n?n+' 拍':'0']),
         [-48,-36,-24,-12,0].map(n=>[y(n),n?signed(n):'0 dB',!n]));
    const dt=beatTimes[p.time],mix=p.mix/100;
    const pulse=(px,py,a)=>{
      if(py>=B)return;
      const width=clamp(W*dt/4.18*.45,2,11),grad=g.createLinearGradient(0,py,0,B);
      grad.addColorStop(0,accent);grad.addColorStop(1,accent+'15');
      g.save();g.globalAlpha=a;g.fillStyle=grad;g.beginPath();g.roundRect(px-width*.5,py,width,B-py,Math.min(width/2,3));g.fill();g.restore();
    };
    const taps=[];
    for(let i=1;i<=10&&i*dt<4.18;i++){
      const level=mix*Math.pow(p.feedback/100,i-1),py=clamp(y(db(level)),T,B),px=x(dt*i);
      taps.push([px,py]);pulse(px,py,1);
    }
    plot(taps,null,accent+'ba',1.15,[3,4]);
    const step=px=>beatTimes.reduce((best,n,i)=>Math.abs(n-vx(px))<Math.abs(beatTimes[best]-vx(px))?i:best,0);
    const level=py=>py>=B-1?0:100*amp(vy(py));
    point(...taps[0],Math.round(dt*60000/bpm)+' ms','time',step,'mix',level);
    point(...taps[1],'反馈',null,null,'feedback',py=>level(py)/Math.max(.01,mix));
  }
  function reverbChart(){
    // RT60 is the time to decay by 60 dB after the pre-delay.
    const axis=box(0,5.2,-88,3),{x,y,vx,vy}=axis,pre=p.preMs/1000,peak=Math.max(-80,db(p.mix/100));
    grid([0,1,2,3,4,5].map(n=>[x(n),n+' s']),[-80,-60,-40,-20,0].map(n=>[y(n),n?signed(n):'0 dB',!n]));
    const at=pre+(p.type===2?.035:.006);
    const response=n=>n<=pre?-80:peak+Math.min(0,db((n-pre)/(at-pre)))-60*(n-pre)/p.seconds;
    const stop=pre+p.seconds;
    const pts=[[x(pre),B],[x(at),y(response(at))]];
    for(let i=1;i<=90;i++){
      const t=at+i*(stop-at)/90;pts.push([x(t),y(response(t))]);
    }
    plot(pts,B);
    for(let k=1;k<=24;k++){
      const t=at+p.seconds*k/25,px=x(t),py=y(response(t));
      if(py<B-3)line(g,px,py+3,px,B,accent+'30',1);
    }
    const peakY=clamp(y(response(at)),T,B),tailX=x(stop),initialDecay=60*(at-pre)/p.seconds;
    line(g,tailX,T,tailX,B,accent+'52',1,[3,4]);
    point(x(at),peakY,'湿声',null,null,'mix',py=>py>=B-1?0:100*amp(vy(py)+initialDecay));
    point(tailX,clamp(y(response(stop)),T,B),'尾音','seconds',px=>vx(px)-pre);
  }
  function doubleChart(){
    const {x,y,vx,vy}=box(0,56,-110,110);
    grid([0,10,20,30,40,50].map(n=>[x(n),n?n+'ms':'0']),[-100,-50,0,50,100].map(n=>[y(n),n===0?'中':n>0?'L '+n:'R '+(-n),!n]));
    const left=[x(.82*p.time),y(p.width)],right=[x(1.18*p.time),y(-p.width)];
    const origin=[L,y(0)];
    g.beginPath();g.moveTo(...origin);g.lineTo(...left);g.lineTo(...right);g.closePath();
    const grad=g.createLinearGradient(L,0,right[0],0);grad.addColorStop(0,accent+'07');grad.addColorStop(1,accent+'27');g.fillStyle=grad;g.fill();
    for(const pos of [left,right]){
      line(g,...origin,...pos,accent,1.6);line(g,pos[0],pos[1],pos[0],y(0),accent+'73',1,[3,4]);
      disc(g,...pos,9+p.mix*.1,accent+'22');
    }
    disc(g,...origin,3.5,'#dce5f0');
    point(...left,'左声部','time',px=>vx(px)/.82,'width',vy);
    point(...right,'右声部','time',px=>vx(px)/1.18,'width',py=>-vy(py));
  }
  function modChart(chorus){
    const span=chorus?2.5:2,axis=box(0,span,chorus?1:-6,chorus?31:106),{x,y,vx,vy}=axis;
    grid([0,.5,1,1.5,2,2.5].map(n=>[x(n),n+'s']),
      (chorus?[4,10,16,22,28]:[0,25,50,75,100]).map(n=>[y(n),n+(chorus?'ms':'%'),n===16]));
    const cycle=drag?.a?.cycle??Math.max(0,Math.round(p.rate*span*.4-(chorus?.25:.5)))+(chorus?.25:.5);
    const t=cycle/p.rate;
    if(chorus){
      curve(axis,n=>16-p.depth*Math.sin(tau*n*p.rate),null,accent+'77',1.5,[3,4]);
      curve(axis,n=>16+p.depth*Math.sin(tau*n*p.rate),y(16));
      point(x(t),y(16+p.depth),'深度','rate',px=>cycle/Math.max(.001,vx(px)),'depth',py=>vy(py)-16);
    }else{
      const response=n=>{
        const phase=n*p.rate%1;
        const v=p.shape===0?(1-Math.cos(tau*phase))*.5:p.shape===1?1-Math.abs(phase*2-1):phase>.25&&phase<.75?1:0;
        return 100-v*p.depth;
      };
      curve(axis,response,B);
      point(x(t),y(100-p.depth),'深度','rate',px=>cycle/Math.max(.001,vx(px)),'depth',py=>100-vy(py));
    }
    points.at(-1).cycle=cycle;
  }
  function driveChart(){
    const axis=box(-1,1,-1.06,1.06),{x,y,vx,vy}=axis;
    const ticks=[-1,-.5,0,.5,1];grid(ticks.map(n=>[x(n),signed(n)]),ticks.map(n=>[y(n),signed(n),!n]));
    const drive=p.drive,wet=n=>Math.tanh(amp(drive)*n)*amp(-.6*drive);
    const response=n=>n+(wet(n)-n)*p.mix/100;
    curve(axis,n=>n,null,'#b9c5d874',1,[4,4]);
    curve(axis,wet,null,accent+'8c',1.3,[3,4]);curve(axis,response,y(0));
    const knee=.75/amp(p.drive);
    point(x(-knee),y(response(-knee)),'驱动','drive',px=>db(.75/Math.max(.001,-vx(px))));
    const n=.9;
    point(x(n),y(response(n)),'混合',null,null,'mix',py=>100*(vy(py)-n)/(wet(n)-n));
  }
  function lofiChart(){
    // A fixed low-level probe makes the quantisation steps readable.
    const axis=box(0,1,-1.3,1.3),{x,y,vx}=axis;
    const level=.0625,bits=2**(p.bits-1);
    const wave=n=>Math.sin(tau*n);
    const response=n=>{
      const dry=wave(n),wet=Math.round(dry*level*bits)/(level*bits);
      return dry+(wet-dry)*p.mix/100;
    };
    grid([0,.25,.5,.75,1].map(n=>[x(n),null]),[-1,-.5,0,.5,1].map(n=>[y(n),n?signed(n):'0',!n]));
    curve(axis,wave,null,'#bac5d780',1,[4,3]);curve(axis,response,y(0));
    const bx=bits=>x((bits-3)/13);
    for(let i=3;i<=16;i++){
      line(g,bx(i),B-3,bx(i),B+2,i<=p.bits?accent:'#717c8a');
      if((w<255?[3,7,11,16]:[3,6,9,12,16]).includes(i))text(g,i+' bit',bx(i),B+14);
    }
    line(g,L,B,bx(p.bits),B,accent,1.5);
    point(bx(p.bits),B,'位深','bits',px=>3+13*vx(px));
  }
  // The frequency axes here use the same log mapping as the analyser overlay.
  function spectrumGrid(low,high,min,max,levels){
    const axis=frequency=box(low,high,min,max,true),{x,y}=axis;
    const ticks=[30,50,80,100,150,200,300,500,750,1000,1500,2000,3000,5000,7500,10000,15000,20000];
    const names=[30,100,300,1000,3000,10000,20000].filter(n=>n>=low&&n<=high);
    grid(ticks.map(n=>[x(n),names.includes(n)?labelHz(n)+(n===names[0]?' Hz':''):null]),
      levels.map(n=>[y(n),n?signed(n):'0 dB',!n]));
    return axis;
  }
  function toneChart(type){
    const equal=type==='parametric',axis=spectrumGrid(28,22000,-26,24,[-24,-12,0,12,24]);
    const {x,y,vx,vy}=axis;
    if(equal){
      const {freq,gain,q}=p,bell=biquad('mid',freq,q,gain);
      curve(axis,bell,y(0));
      line(g,x(freq),T,x(freq),B,accent+'47',1,[2,4]);
      point(x(freq),y(gain),'频点','freq',vx,'gain',vy);
      // The half-gain edge is a direct, logarithmic bandwidth adjustment.
      const k=1/(2*q),factor=Math.sqrt(1+k*k)+k;
      const side=freq>1800?-1:1,centre=Math.tan(Math.PI*freq/48000);
      const edge=Math.atan(centre*factor**side)*48000/Math.PI;
      const adjust=px=>{
        const v=Math.tan(Math.PI*clamp(vx(px),20,22500)/48000)/centre;
        return 1/Math.max(.001,side*(v-1/v));
      };
      const h=clamp(y(gain*.5)+(gain<0?-22:22),T+3,B-3);
      line(g,x(freq),h,x(edge),h,accent+'95',1.5);
      line(g,x(edge),y(bell(edge)),x(edge),h,accent+'95',1,[3,3]);
      point(x(edge),h,'带宽','q',adjust);
    }else{
      const {freq,trim,tilt}=p,low=biquad('low',freq,1,-tilt),high=biquad('high',freq,1,tilt);
      const response=f=>low(f)+high(f)+trim;
      curve(axis,response,y(trim));
      line(g,L,y(trim),R,y(trim),accent+'59',1,[4,4]);
      point(x(freq),y(trim),'支点','freq',vx,'trim',vy);
      const amount=response(19000)-tilt;
      point(x(19000),y(tilt+amount),'明暗',null,null,'tilt',py=>vy(py)-amount);
    }
  }
  function pitchChart(){
    // Two dimensions show coarse steps and fine cents independently.
    const axis=box(-12.6,12.6,-114,114),{x,y,vx,vy}=axis;
    const {semitones,cents}=p;
    grid([-12,-9,-6,-3,0,3,6,9,12].map(n=>[x(n),n===0?'原调':signed(n)]),
      [-100,-50,0,50,100].map(n=>[y(n),n?signed(n):'0 ct',!n]));
    const span=W/25.2;
    for(let i=-12;i<=12;i++){
      const black=[1,3,6,8,10].includes((i+12)%12),left=x(i)-span/2+1;
      const isCurrent=i===semitones,active=i>=Math.min(0,semitones)&&i<=Math.max(0,semitones);
      g.fillStyle=isCurrent?accent+'40':active?accent+'1f':black?'#8092bb0b':'#8092bb18';
      g.beginPath();g.roundRect(left,T,Math.max(2,span-2),H,Math.min(3,span*.2));g.fill();
      line(g,left+1,B-2,left+Math.max(2,span-3),B-2,isCurrent?accent:black?'#6979905a':'#bac5d578',black?1:2.4);
    }
    const cx=x(semitones),cy=y(cents);
    line(g,x(0),y(0),cx,y(0),accent,1.8);line(g,cx,y(0),cx,cy,accent,1.8);
    disc(g,x(0),y(0),3,'#d0d8e2');point(cx,cy,signed(semitones)+' 半音','semitones',vx,'cents',vy);
  }
  function motionChart(type){
    const pan=type==='autopan',shape=p.shape||0,{depth,rate}=p,centre=pan?p.center:0;
    // Low rates need a longer fixed view, retained for the duration of a drag.
    const span=drag?.a?.span??(pan?(rate<.1?16:rate<.2?8:rate<.4?4:2):1);
    const axis=box(0,span,pan?-108:-130,pan?108:130),{x,y,vx,vy}=axis;
    grid([0,.25,.5,.75,1].map(f=>[x(f*span),+(span*f).toFixed(2)+'s']),
      (pan?[-100,-50,0,50,100]:[-120,-60,0,60,120]).map(n=>[y(n),pan?['右','','中','','左'][2+n/50]:n?signed(n):'0 ct',!n]));
    const wave=t=>shape===1?2/Math.PI*Math.asin(Math.sin(tau*t)):shape===2?(Math.sin(tau*t)>=0?1:-1):Math.sin(tau*t);
    const direction=pan&&centre>0?1:-1;
    const phase=direction===1?.75:.25;
    const cycle=drag?.a?.cycle??Math.max(0,Math.round(rate*span*.37-phase))+phase;
    const t=Math.min(cycle/rate,span);
    if(pan){
      const fn=n=>-clamp(centre+depth*wave(n*rate),-100,100);
      line(g,L,y(-centre),R,y(-centre),accent+'78',1,[4,4]);
      curve(axis,fn,y(-centre));point(x(t),y(fn(t)),'摆幅','rate',px=>cycle/Math.max(.001,vx(px)),'depth',py=>Math.abs(-vy(py)-centre));
      points.at(-1).cycle=cycle;points.at(-1).span=span;
      point(L,y(-centre),'中心',null,null,'center',py=>-vy(py));
    }else{
      curve(axis,n=>depth*wave(n*rate),y(0));
      const py=y(depth);
      point(x(t),py,'音分','rate',px=>cycle/Math.max(.001,vx(px)),'depth',vy);
      points.at(-1).cycle=cycle;points.at(-1).span=span;
    }
  }
  function spike(x,baseline,top,width,color=accent){
    const gr=g.createLinearGradient(0,top,0,baseline+(baseline===top?1:0));
    gr.addColorStop(0,color);gr.addColorStop(1,color+'20');
    g.fillStyle=gr;g.beginPath();g.roundRect(x-width/2,Math.min(top,baseline),width,Math.max(1,Math.abs(top-baseline)),Math.min(width/2,3));g.fill();
  }
  function ringChart(){
    // The frequency difference around the reference is the modulation rate.
    const span=Math.asinh(1600/40),axis=box(-span,span,0,108),{y,vy}=axis;
    const x=n=>axis.x(Math.asinh(n/40)),vx=px=>40*Math.sinh(axis.vx(px));
    grid([-1500,-400,-100,0,100,400,1500].map(n=>[x(n),n?signed(n):'原频']),
      [0,25,50,75,100].map(n=>[y(n),n+'%',!n]));
    const {freq,shape,mix}=p;
    spike(x(0),B,y(100-mix),5,'#bac8de');
    const norm=shape===1?8/Math.PI**2:shape===2?4/Math.PI:1;
    for(let n=1;n*freq<1600&&n<49;n+=2){
      const level=mix*.5*norm/(shape===1?n*n:n);
      for(const side of [-1,1])spike(x(side*freq*n),B,y(level),n===1?6:3);
      if(!shape)break;
    }
    const py=y(mix*.5*norm);
    line(g,x(-freq),py,x(freq),py,accent+'66',1,[3,3]);
    point(x(freq),py,'±'+freq+' Hz','freq',vx,'mix',p=>2*vy(p)/norm);
  }
  function stereoChart(){
    const {width,balance}=p,{x,y,vx,vy}=box(-108,108,-10,210);
    grid([-100,-50,0,50,100].map(n=>[x(n),n===0?'中':n>0?'R '+n:'L '+(-n)]),
      [0,50,100,150,200].map(n=>[y(n),n+'%',n===100]));
    const cx=x(balance),cy=y(width);
    const spread=width/200,mid=y(100),rad=Math.max(2,.44*W*spread);
    g.save();g.beginPath();g.rect(L,T,W,H);g.clip();
    for(let i=3;i>=1;i--){
      g.beginPath();g.ellipse(cx,mid,rad*i/3,H*.41*i/3,0,0,tau);
      g.fillStyle=accent+'0f';g.fill();g.strokeStyle=accent+(i===3?'ce':'68');g.lineWidth=i===3?1.6:1;g.stroke();
    }
    line(g,cx,T,cx,B,accent+'a5',1,[4,4]);line(g,cx-rad,mid,cx+rad,mid,accent,1.5);
    g.restore();
    point(cx,cy,'声场','balance',vx,'width',vy);
  }
  function echoChart(type){
    const haas=type==='haas',span=haas?44:240,{time}=p;
    const {x,y,vx,vy}=box(0,span,haas?-110:-5,haas?110:105);
    grid((haas?[0,10,20,30,40]:[0,50,100,150,200]).map(n=>[x(n),n?n+'ms':'0']),
      (haas?[-100,-50,0,50,100]:[0,25,50,75,100]).map(n=>[y(n),haas?n===0?'中':(n>0?'L ':'R ')+Math.abs(n):n+'%',!n]));
    const mid=y(0),px=x(time),side=haas?(p.side?-1:1):1,gain=haas?amp(p.level)*100:p.mix,py=y(side*gain);
    const direct=y(haas?-side*100:100-p.mix);
    spike(L+2,mid,direct,4,'#bac8de');spike(px,mid,py,7);
    line(g,L+2,py,px,py,accent+'73',1,[4,4]);line(g,px,T,px,B,accent+'48',1,[3,3]);
    if(haas){
      point(px,py,p.side?'右耳':'左耳','time',vx,'level',py=>db(Math.max(.001,side*vy(py)/100)));
    }else{
      point(px,py,'回声','time',vx,'mix',vy);
    }
  }
  function morphChart(type){
    const vowel=type==='formant',axis=spectrumGrid(55,23600,-30,12,[-24,-12,0,12]);
    const {x,y,vx,vy}=axis;
    const centres=vowel?rackVowels[p.vowel].map(f=>f*2**(p.shift/12)):[p.freq,Math.min(23040,p.freq*2**(p.spread/12))];
    const weights=vowel?[1.45,1.08,.75]:[1.1,1.1],q=vowel?2+p.focus*.09:p.q;
    const bands=centres.map((f,i)=>{
      const centre=tau*f/48000,co=Math.cos(centre),a=Math.sin(centre)/(2*q);
      return hz=>{
        const w=tau*hz/48000,real=Math.cos(w)-co,imag=a*Math.sin(w),den=real*real+imag*imag;
        return [weights[i]*imag*imag/den,weights[i]*real*imag/den];
      };
    });
    const response=hz=>{
      let re=0,im=0;
      for(const band of bands){const [r,i]=band(hz);re+=r;im+=i}
      return db(Math.hypot(re,im));
    };
    for(const band of bands)curve(axis,n=>db(Math.hypot(...band(n))),null,accent+'57',1,[3,4]);
    curve(axis,response,B);
    if(vowel){
      const base=rackVowels[p.vowel][0];
      for(const [i,f] of centres.entries()){
        line(g,x(f),y(response(f)),x(f),B,accent+'42',1,[3,4]);
        if(i===0)point(x(f),y(response(f)),param('vowel').options[p.vowel]+' · F1','shift',px=>12*Math.log2(vx(px)/base));
        else text(g,'F'+(i+1),x(f),B-10,accent);
      }
    }else{
      point(x(centres[0]),y(response(centres[0])),'基频','freq',vx);
      const y2=y(response(centres[1])),x2=x(centres[1]);
      const offset=Math.abs(x2-x(centres[0]))<18?26:0;
      if(offset)line(g,x2,y2,x2,y2+offset,accent+'9b');
      point(x2,y2+offset,'间距','spread',px=>12*Math.log2(vx(px)/centres[0]));
    }
  }
  function sweepChart(type){
    const flange=type==='flanger',mix=p.mix/100;
    const axis=flange?box(0,2250,-41,4):spectrumGrid(25,21000,-41,4,[-40,-30,-20,-10,0]);
    const {x,y,vx,vy}=axis;
    if(flange){
      frequency=axis;
      grid([0,250,500,750,1000,1250,1500,1750,2000,2250].map(n=>[x(n),n%500?null:n?labelHz(n):'0 Hz']),
        [-40,-30,-20,-10,0].map(n=>[y(n),n?signed(n):'0 dB',!n]));
    }
    const {time,freq,polarity,stages,depth}=p;
    const sweep=offset=>{
      const poles=[];
      if(!flange)for(let i=0;i<2*(stages+1);i++){
        const w0=tau*freq*2**((i-3.5)*.23+offset*depth/80)/48000;
        poles.push([Math.cos(w0),Math.sin(w0)/1.4]);
      }
      return hz=>{
        let phase=0;
        if(flange)phase=tau*hz*time*(1+offset*depth*.0098)/1000+(polarity?Math.PI:0);
        else{
          const w=tau*hz/48000,co=Math.cos(w),si=Math.sin(w);
          for(const [c,a] of poles)phase-=2*Math.atan2(a*si,co-c);
        }
        return db(Math.hypot(1-mix+mix*Math.cos(phase),mix*Math.sin(phase)));
      };
    };
    curve(axis,sweep(-1),null,accent+'45',1,[2,4]);
    curve(axis,sweep(1),null,accent+'55',1,[2,4]);
    const response=sweep(0);
    curve(axis,response,y(0));
    const f=flange?(polarity?1000:500)/time:freq,px=x(f);
    line(g,px,T,px,B,accent+'80',1,[3,3]);
    if(flange)point(px,Math.max(T+6,Math.min(B-5,y(response(f)))),'梳距','time',xx=>(polarity?1000:500)/Math.max(10,vx(xx)));
    else point(px,clamp(y(response(f)),T+5,B-5),'中心','freq',vx);
    const sweepX=R-9,sweepY=T+8+(H-16)*(1-depth/100);
    line(g,sweepX,T+8,sweepX,B-8,accent+'88',2);
    point(sweepX,sweepY,'扫动',null,null,'depth',yy=>100*(B-8-yy)/(H-16));
  }
  function wahChart(){
    const axis=spectrumGrid(60,21500,-36,6,[-30,-20,-10,0]),{x,y,vx}=axis;
    const {freq,q,depth}=p,extent=Math.min(48000*.43,freq*7)-freq,end=freq+extent*depth/100;
    const band=f=>{const fn=biquad('bp',f,q);return hz=>fn(hz)+db(1.65)};
    const fn=band(freq),tail=band(end);
    const grad=g.createLinearGradient(x(freq),0,x(end)+1,0);
    grad.addColorStop(0,accent+'0d');grad.addColorStop(1,accent+'26');
    g.fillStyle=grad;g.fillRect(x(freq),T,x(end)-x(freq),H);
    curve(axis,tail,null,accent+'b5',1.5,[5,4]);curve(axis,fn,B);
    point(x(freq),y(fn(freq)),'起点','freq',vx);
    const py=y(-9);
    line(g,x(end),y(tail(end)),x(end),py,accent+'9d',1);
    point(x(end),py,'开口','depth',px=>100*(vx(px)-freq)/extent);
  }
  function cabinetChart(){
    const axis=spectrumGrid(25,22000,-35,15,[-30,-20,-10,0,10]),{x,y,vy}=axis;
    const [hp,lp,body,air]=rackCabinets[p.model],cuts=[biquad('hp',hp,.707),biquad('lp',lp*2**((p.air-50)/100),.707)];
    const bands=[biquad('mid',body,.9,(p.body-30)*.12),biquad('mid',air,1.2,(p.air-30)*.14)];
    const base=f=>cuts[0](f)+cuts[1](f),response=f=>base(f)+bands[0](f)+bands[1](f);
    curve(axis,base,null,'#abbacc70',1,[4,4]);curve(axis,response,B);
    for(const [f,key,slope,label] of [[body,'body',.12,'厚度'],[air,'air',.14,'通透']]){
      const height=response(f),init=p[key];
      point(x(f),y(height),label,null,null,key,py=>init+(vy(py)-height)/slope);
    }
  }
  function exciterChart(){
    const axis=spectrumGrid(100,22000,-40,18,[-36,-24,-12,0,12]),{x,y,vx,vy}=axis;
    const {freq,amount,drive}=p,hp=biquad('hp',freq,.707);
    // Small-signal gain of the parallel exciter, including both high passes.
    const gain=.65*drive+db(.009*(1-Math.tanh(.21)**2)),level=f=>2*hp(f)+gain+db(amount);
    curve(axis,n=>2*hp(n),null,accent+'74',1.3,[4,3]);
    curve(axis,level,B);
    for(let n=freq*2;n<21900;n+=freq)line(g,x(n),clamp(y(level(n)),T,B),x(n),B,accent+'4a',1,[3,4]);
    point(x(freq),clamp(y(level(freq)),T,B),'起点','freq',vx,'amount',py=>py>=B-1?0:amp(vy(py)-gain-2*hp(freq)));
  }
  function colourChart(type){
    const tape=type==='tape',{fold,bias,mix,drive}=p;
    const axis=box(-1,1,-1.15,1.15),{x,y,vx,vy}=axis;
    const gridPts=[-1,-.5,0,.5,1];
    grid(gridPts.map(n=>[x(n),signed(n)]),gridPts.map(n=>[y(n),signed(n),!n]));
    const triangle=n=>2/Math.PI*Math.asin(Math.sin(n*Math.PI/2)),offset=(bias||0)*.009;
    const wet=tape?n=>(Math.tanh(n*amp(drive)+.13)-Math.tanh(.13))*amp(-.72*drive):
      n=>(triangle(n*fold+offset)-triangle(offset))/Math.sqrt(fold);
    const response=n=>n+(wet(n)-n)*mix*.01;
    curve(axis,n=>n,null,'#bac7d879',1,[3,4]);
    curve(axis,wet,null,accent+'82',1.2,[3,4]);
    curve(axis,response,y(0));
    if(tape){
      const k=.75/amp(drive);
      point(x(k),y(response(k)),'推力','drive',px=>db(.75/Math.max(.01,vx(px))));
      const v=-.89;
      point(x(v),y(response(v)),'染色',null,null,'mix',py=>100*(vy(py)-v)/Math.max(.001,wet(v)-v));
    }else{
      const corner=(bias>0?1:-1)-offset,at=corner/fold,pivot=-offset/fold;
      point(x(at),y(response(at)),'折叠','fold',px=>Math.abs(corner)/Math.max(.001,Math.abs(vx(px))));
      point(x(pivot),y(response(pivot)),'偏置','bias',px=>-vx(px)*fold/.009);
    }
  }
  function tapChart(){
    const {pattern,time,width,decay,mix}=p,step=[.25,.5,1][time];
    const {x,y,vx,vy}=box(0,4.2,-110,110),mid=y(0);
    grid([0,.5,1,1.5,2,2.5,3,3.5,4].map(n=>[x(n),n%1?null:n+' 拍']),
      [-100,-50,0,50,100].map(n=>[y(n),n<0?'R '+(-n):n>0?'L '+n:'中',!n]));
    const taps=rackTapPatterns[pattern],pts=[];
    for(let i=0;i<taps.length;i++){
      const px=x(step*taps[i]),pan=-rackTapPan[i],level=width*pan*(decay/100)**i,py=y(level);
      const size=clamp(W*step/4.2*.16+mix*.03,3,11);
      spike(px,mid,py,size);pts.push([px,py]);
    }
    plot(pts,null,accent+'82',1.2,[3,4]);
    const nearest=px=>clamp(Math.round(Math.log2(Math.max(.1,vx(px)/taps[0]))+2),0,2);
    point(...pts[0],'声像','time',nearest,'width',vy);
    point(...pts[1],'延续',null,null,'decay',py=>-100*vy(py)/Math.max(.01,width*rackTapPan[1]));
  }
  function slicerChart(){
    const {depth,time}=p,pattern=rackSliceWindows(p),step=1/2**time;
    const hz=(typeof state==='undefined'?120:state.bpm||120)/[120,60,30,15][time];
    const axis=box(0,4,-8,108),{x,y,vx,vy}=axis;
    grid([0,.5,1,1.5,2,2.5,3,3.5,4].map(n=>[x(n),n%1?null:n*step+' 拍']),
      [0,25,50,75,100].map(n=>[y(n),n+'%',!n]));
    const floor=100-depth,pts=[[L,y(floor)]];
    for(let j=-1;j<2;j++)for(const [a,b] of pattern){
      const start=2*j+a,end=2*j+b;if(end<=0||start>=4)continue;
      const attack=Math.min(.025,hz*.005,(end-start)*.32);
      for(let i=0;i<=6;i++){const v=i/6;pts.push([x(start+v*attack),y(floor+depth*v*v*(3-2*v))])}
      for(let i=6;i>=0;i--){const v=i/6;pts.push([x(end-v*attack),y(floor+depth*v*v*(3-2*v))])}
    }
    pts.push([R,y(floor)]);plot(pts,y(floor));
    const start=pattern[0][0],end=pattern[0][1],length=pattern[1][0]-start;
    point(x(end),y(100),'门长','length',px=>100*(vx(px)-start)/length);
    point(x(2+end),y(floor),'深度',null,null,'depth',py=>100-vy(py));
  }
  function spectrumLayer(){
    if(!frequency||!spectrum?.length)return;
    const pts=[],count=Math.min(320,Math.ceil(W));
    for(let i=0;i<=count;i++){
      const px=L+W*i/count,k=frequency.vx(px)*spectrum.length/24000;
      const a=Math.max(0,Math.floor(k)),b=Math.min(spectrum.length-1,Math.ceil(k));
      let value=(spectrum[a]||0)*(1-k+a)+(spectrum[b]||0)*(k-a);
      const end=Math.min(spectrum.length,Math.floor(frequency.vx(px+W/count)*spectrum.length/24000));
      for(let n=a+1;n<end;n++)value=Math.max(value,spectrum[n]);
      pts.push([px,B-H*value/255]);
    }
    const area=new Path2D();area.moveTo(L,B);
    for(const [x,y] of pts)area.lineTo(x,y);
    area.lineTo(R,B);area.closePath();
    const grad=main.createLinearGradient(0,T,0,B);grad.addColorStop(0,'#b8c8e660');grad.addColorStop(1,'#889cc615');
    main.fillStyle=grad;main.fill(area);
  }
  const param=key=>def?.params.find(a=>a.key===key);
  function format(key){
    const d=param(key);if(!d)return '';
    const v=p[key],suffix=d.unit&&d.unit!=='%'&&d.unit!=='∶1'?' '+d.unit:d.unit||'';
    const f=d.options?.[v]??(d.unit==='Hz'&&v>=1000?+(v/1000).toFixed(2)+' kHz':(+v.toFixed(3))+suffix);
    return d.label+' '+f;
  }
  function labelAt(a,current,placed){
    const value=current?[a.xkey,a.ykey].filter(Boolean).map(format).join('   '):a.label;
    const size=w<320?10.5:11.5;
    main.font=size+'px '+textFont;
    const width=Math.min(w-8,main.measureText(value).width+13),height=current?23:18;
    const safeX=xx=>clamp(xx,L-6+width/2,R+8-width/2);
    const candidates=[[a.x,a.y-20],[a.x,a.y+20],[a.x+width/2+12,a.y],[a.x-width/2-12,a.y]];
    let slot;
    for(const [xx,yy] of candidates){
      const x=safeX(xx),y=yy;
      if(y-height/2<2||y+height/2>B+4)continue;
      if(placed.some(r=>Math.abs(x-r.x)<(r.width+width)/2+4&&Math.abs(y-r.y)<(r.height+height)/2+2))continue;
      if(points.some(q=>Math.abs(q.x-x)<width/2+6&&Math.abs(q.y-y)<height/2+6))continue;
      slot={x,y,width,height};break;
    }
    if(!slot&&!current)return;
    if(!slot)slot={x:clamp(a.x,width/2+3,w-width/2-3),y:a.y<(B+T)/2?B-height/2-4:T+height/2+3,width,height};
    const {x,y}=slot;placed.push(slot);
    main.beginPath();main.roundRect(x-width/2,y-height/2,width,height,5);main.fillStyle=current?'#141b24f8':'#0f131ac7';main.fill();
    if(current){main.strokeStyle=accent+'97';main.lineWidth=1;main.stroke()}
    text(main,value,x,y,current?'#f1f6ff':'#c2cedd','center',size,textFont);
  }
  function compose(){
    if(dead||!w||!h)return;
    main.clearRect(0,0,w,h);
    spectrumLayer();main.drawImage(layer,0,0,w,h);
    const active=drag?drag.i:hot>=0?hot:focus?chosen:-1;
    const a=points[active];
    if(a){
      if(a.xkey)line(main,a.x,T,a.x,B,accent+'77',1,[3,3]);
      if(a.ykey)line(main,L,a.y,R,a.y,accent+'77',1,[3,3]);
    }
    for(const q of points){
      const selected=q===a;
      disc(main,q.x,q.y,selected?12:9,accent+(selected?'44':'26'));
      disc(main,q.x,q.y,selected?7.4:6.4,'#10151c');
      disc(main,q.x,q.y,selected?5.7:4.8,accent);
      if(selected)disc(main,q.x,q.y,2.1,'#16212a');
    }
    const placed=[];
    if(a)labelAt(a,true,placed);
    for(const q of points)if(q!==a)labelAt(q,false,placed);
  }
  function aria(){
    const active=points[chosen],d=param(active?.key);
    if(!d)return;
    canvas.setAttribute('aria-label',def.name+' · '+active.label+'。拖动调节，双击复位，方向键微调，回车切换控制点。');
    canvas.setAttribute('aria-valuemin',d.min);canvas.setAttribute('aria-valuemax',d.max);
    canvas.setAttribute('aria-valuenow',p[active.key]);
    canvas.setAttribute('aria-valuetext',[active.xkey,active.ykey].filter(Boolean).map(format).join('，'));
  }
  function draw(next=device,data=null){
    if(dead||!next||!rackTypes[next.type])return;
    const nextW=canvas.clientWidth,nextH=canvas.clientHeight,dpr=clamp(window.devicePixelRatio||1,1,2.5);
    const changed=next.type!==device.type||next.id!==device.id;
    device=next;spectrum=data;
    if(!nextW||!nextH)return;
    if(changed){hot=-1;chosen=0}
    const bpm=typeof state!=='undefined'?state.bpm:120;
    const key=[nextW,nextH,dpr,next.type,next.enabled,bpm,JSON.stringify(next.params)].join('|');
    if(key===signature&&!changed){if(frequency)compose();return}
    signature=key;
    if(nextW!==w||nextH!==h||scale!==dpr){
      w=nextW;h=nextH;scale=dpr;
      canvas.width=layer.width=Math.round(w*dpr);canvas.height=layer.height=Math.round(h*dpr);
      main.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
      g.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    }
    g.clearRect(0,0,w,h);
    L=w<335&&!['doubler','multitap','haas'].includes(device.type)?36:41;R=Math.max(L+5,w-19);T=h<140?11:15;B=Math.max(T+4,h-24);W=R-L;H=B-T;
    const type=device.type;def=rackTypes[type];p={...device.params};
    accent=device.enabled===false?'#98a5b6':def.color;
    frequency=null;points=[];
    if(['eq','filter','deesser','resonance','plosive'].includes(type))frequencyChart(type);
    else if(['compressor','gate','limiter'].includes(type))dynamicsChart(type);
    else if(type==='delay')delayChart();
    else if(type==='reverb')reverbChart();
    else if(type==='doubler')doubleChart();
    else if(type==='chorus'||type==='tremolo')modChart(type==='chorus');
    else if(type==='drive')driveChart();
    else if(type==='lofi')lofiChart();
    else if(type==='pitch')pitchChart();
    else if(type==='parametric'||type==='tilt')toneChart(type);
    else if(type==='formant'||type==='resonator')morphChart(type);
    else if(type==='vibrato'||type==='autopan')motionChart(type);
    else if(type==='flanger'||type==='phaser')sweepChart(type);
    else if(type==='ringmod')ringChart();
    else if(type==='autowah')wahChart();
    else if(type==='exciter')exciterChart();
    else if(type==='tape'||type==='wavefold')colourChart(type);
    else if(type==='cabinet')cabinetChart();
    else if(type==='width')stereoChart();
    else if(type==='haas'||type==='slap')echoChart(type);
    else if(type==='multitap')tapChart();
    else if(type==='slicer')slicerChart();
    chosen=clamp(chosen,0,Math.max(0,points.length-1));aria();compose();
  }
  function value(key,v){
    const d=param(key),step=d.step||1;
    return +clamp(d.min+Math.round((v-d.min)/step)*step,d.min,d.max).toFixed(6);
  }
  function local(e){
    const r=canvas.getBoundingClientRect();
    return {x:(e.clientX-r.left)*w/r.width,y:(e.clientY-r.top)*h/r.height};
  }
  function hit(e){
    const pos=local(e);
    let best=e.pointerType==='touch'?29:21,idx=-1;
    points.forEach((a,i)=>{const dist=Math.hypot(pos.x-a.x,pos.y-a.y);if(dist<best){best=dist;idx=i}});
    return idx;
  }
  function hover(i){
    const a=points[i];
    canvas.style.cursor=drag?'grabbing':!a?'default':a.xkey&&a.ykey?'grab':a.xkey?'ew-resize':'ns-resize';
    if(hot!==i){hot=i;compose()}
  }
  function finish(cancel=false){
    const d=drag;if(!d)return;
    drag=null;
    if(canvas.hasPointerCapture(d.id))canvas.releasePointerCapture(d.id);
    if(d.began)onEdit(d.a.key,cancel?d.start[d.a.key]:d.values[d.a.key],cancel?'cancel':'end');
    hover(-1);compose();
  }
  listen(canvas,'pointerdown',e=>{
    if(e.button!==0||drag)return;
    const i=hit(e);if(i<0)return;
    e.preventDefault();canvas.focus({preventScroll:true});focus=false;chosen=i;aria();
    const a=points[i];
    drag={a,i,id:e.pointerId,pos:local(e),dx:0,dy:0,start:{...p},values:{...p}};
    canvas.setPointerCapture(e.pointerId);hover(i);compose();
  });
  listen(canvas,'pointermove',e=>{
    if(!drag){hover(hit(e));return}
    if(e.pointerId!==drag.id)return;
    const d=drag,a=d.a,pos=local(e),factor=e.shiftKey?.18:1;
    d.dx+=(pos.x-d.pos.x)*factor;d.dy+=(pos.y-d.pos.y)*factor;d.pos=pos;
    const {dx,dy}=d;
    const updates=[];
    for(const [key,fn,origin,delta] of [[a.xkey,a.xval,a.x,dx],[a.ykey,a.yval,a.y,dy]]){
      if(!key||!fn||(!d.began&&Math.abs(delta)<1.2))continue;
      const v=value(key,fn(origin+delta));
      if(v!==d.values[key])updates.push([key,v]);
    }
    if(!updates.length)return;
    if(!d.began){d.began=true;onEdit(a.key,d.start[a.key],'begin')}
    for(const [key,v] of updates){d.values[key]=v;onEdit(key,v,'input')}
  });
  listen(canvas,'pointerup',e=>{if(drag?.id===e.pointerId)finish()});
  listen(canvas,'dblclick',e=>{
    const a=points[hit(e)];if(!a||drag)return;
    e.preventDefault();
    const reset=[a.xkey,a.ykey].filter(k=>k&&p[k]!==param(k).default);
    if(!reset.length)return;
    onEdit(a.key,p[a.key],'begin');
    for(const key of reset)onEdit(key,param(key).default,'input');
    onEdit(a.key,p[a.key],'end');
  });
  for(const event of ['pointercancel','lostpointercapture'])listen(canvas,event,e=>{if(drag?.id===e.pointerId)finish(true)});
  listen(canvas,'pointerleave',()=>{if(!drag)hover(-1)});
  listen(window,'blur',()=>finish(true));
  listen(window,'keydown',e=>{
    if(e.key==='Escape'&&drag){e.preventDefault();e.stopImmediatePropagation();finish(true)}
  },{capture:true});
  listen(canvas,'focus',()=>{focus=true;compose()});
  listen(canvas,'blur',()=>{focus=false;compose()});
  listen(canvas,'keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||drag||!points.length)return;
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter',' ','Home','End'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();focus=true;hot=-1;
    if(e.key==='Enter'||e.key===' '){chosen=(chosen+1)%points.length;aria();compose();return}
    const a=points[chosen],horizontal=e.key==='ArrowLeft'||e.key==='ArrowRight';
    const key=(horizontal?a.xkey:a.ykey)||a.key,d=param(key);
    const sign=e.key==='ArrowUp'||e.key==='ArrowRight'?1:-1;
    const change=d.options?1:e.shiftKey?d.step:Math.max(d.step,(d.max-d.min)/100);
    const v=value(key,e.key==='Home'?d.min:e.key==='End'?d.max:p[key]+sign*change);
    if(v!==p[key]){onEdit(key,p[key],'begin');onEdit(key,v,'input');onEdit(key,v,'end')}
    aria();compose();
  });
  canvas.setAttribute('role','slider');canvas.tabIndex=0;canvas.style.touchAction='none';
  const observer=new ResizeObserver(()=>draw(device,spectrum));observer.observe(canvas);draw(device);
  return {draw,destroy(){
    if(dead)return;
    dead=true;events.abort();observer.disconnect();
    if(drag&&canvas.hasPointerCapture(drag.id))canvas.releasePointerCapture(drag.id);
    drag=null;layer.width=layer.height=1;
    canvas.style.cursor=saved.cursor;canvas.style.touchAction=saved.touch;
    for(const [name,v] of attrs)if(v===null)canvas.removeAttribute(name);else canvas.setAttribute(name,v);
  }};
}
