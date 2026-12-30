// Per-track routing belongs to the track. The editor's Map is temporary and
// never gets serialized with session-local ids. A missing route is unity.
const returnNames64={verb:'空间',echo:'延迟'};
const spaces64={room:['小房间',.54],plate:['板式',1.38],hall:['大厅',2.6],long:['长厅',4.2]};
const divisions64={'1/16':.25,'1/8T':1/3,'1/8':.5,'1/8D':.75,'1/4':1};
function number64(x,min,max,fallback=0){
  return Number.isFinite(x)?Math.round(clamp(x,min,max)*100)/100:fallback;
}
function safeRoute64(r){
  return {group:mix40Keys.includes(r?.group)?r.group:'',trim:number64(r?.trim,-24,12),flip:r?.flip===true,
    verb:number64(r?.verb,0,100),echo:number64(r?.echo,0,100),verbPre:r?.verbPre===true,echoPre:r?.echoPre===true};
}
function storedRoute64(r){
  const v=safeRoute64(r);
  return Object.values(v).some(Boolean)?v:null;
}
function auxSafe64(raw){
  const strip=(key,high,low)=>{
    const r=raw?.[key];
    return {level:number64(r?.level,-36,12),mute:r?.mute===true,pan:number64(r?.pan,-100,100),
      hp:number64(r?.hp,30,900,high),lp:number64(r?.lp,1400,18000,low),duck:number64(r?.duck,0,100)};
  };
  const a=raw?.verb,b=raw?.echo;
  return {verb:{...strip('verb',220,7300),space:typeof a?.space==='string'&&Object.hasOwn(spaces64,a.space)?a.space:'plate',pre:number64(a?.pre,0,180)},
    echo:{...strip('echo',210,5100),sync:typeof b?.sync==='string'&&Object.hasOwn(divisions64,b.sync)?b.sync:'1/8',
      feedback:number64(b?.feedback,0,85,41),spread:number64(b?.spread,0,100,50)}};
}
function tail64(cfg){
  if(!cfg?.on)return 0;
  const aux=cfg.aux||auxSafe64();
  return Math.max(2.5,spaces64[aux.verb.space][1]+aux.verb.pre/1000+.25,
    240*divisions64[aux.echo.sync]/clamp(state.bpm||96,30,300)+.5);
}
function routeFor64(t,cfg){return cfg?.routes64?.get(t.id)||t.route64||null}
function hasPre64(t,cfg){
  if(!cfg?.on||!mix40Group(t,cfg))return false;
  const r=routeFor64(t,cfg);
  return !!(r&&(r.verbPre&&r.verb>0||r.echoPre&&r.echo>0));
}
// Track inserts (including a live VST and its compensating delay) are before
// the split. The pre-fader tap follows mute/solo and recording cue gain, but
// is independent of pan, fader gain and the automation after that fader.
function preLevel64(t,solo){
  return audibleWithSolo(t,solo)?(typeof cueFactor62==='function'?cueFactor62(t):1):0;
}
function faderInput64(ctx,fader,t,cfg,solo=false,when=0,fade=0){
  const live=ctx===ac;
  if(!cfg?.on||!mix40Group(t,cfg)||!live&&!hasPre64(t,cfg))return fader;
  const input=ctx.createGain(),pre=ctx.createGain();
  input.connect(fader);input.connect(pre);fader._pre64=pre;
  const level=live?preLevel64(t,solo):1;
  if(fade){pre.gain.setValueAtTime(0,when);pre.gain.linearRampToValueAtTime(level,when+fade)}
  else pre.gain.value=level;
  return input;
}
function mixLevel64(t,cfg){
  if(!cfg?.on)return 1;
  const g=cfg.groups[mix40Group(t,cfg)];
  return g?.mute?0:dbGain((g?.level||0)+(routeFor64(t,cfg)?.trim||0));
}
// One graph for playback, disk-streamed sources, offline rendering and
// loudness analysis. The graph owns every persistent node and meter.
function matrix64(ctx,settings,live,api){
  const {gain,node,vary,stereo,filter,shape,master,meter,inputs,taps,keys}=api;
  const aux={},channels=new Map(),focusGates={},listeners=[],levelMeters={},reverbs=new Map();
  const currentRate=live?state.rate:1;
  let current=settings,focus='',lastSpace='',kill=false;
  const auxKeys=['verb','echo'];
  const activeSend=k=>keys.some(key=>settings.groups[key][k]>0)||state.tracks.some(t=>
    keys.includes(mix40Group(t,settings))&&routeFor64(t,settings)?.[k]>0);
  const toMaster=(key,from)=>{
    if(!live){from.connect(master);return}
    const gate=gain(from);gate.connect(master);focusGates[key]=gate;
  };
  const listen=key=>{
    if(!live)return;
    const next=Object.hasOwn(focusGates,key)?key:'';
    if(next===focus)return;
    focus=next;
    for(const [name,gate] of Object.entries(focusGates))gate.gain.setTargetAtTime(!focus||name===focus?1:0,ctx.currentTime,.009);
  };
  function pan(from,get){
    if(!live&&!get(settings))return from;
    const n=node(ctx.createStereoPanner(),from);vary(n.pan,c=>get(c)/100);return n;
  }
  function color(from,k){
    const g=cfg=>cfg.groups[k];
    let line=from;
    for(const [key,type,hz,q] of [['body','lowshelf',230,.71],['presence','peaking',3200,.84],['air','highshelf',9500,.71]]){
      if(!live&&!g(settings)[key])continue;
      line=filter(line,type,hz);line.Q.value=q;vary(line.gain,c=>g(c)[key]);
    }
    return pan(line,c=>g(c).pan);
  }
  for(const k of auxKeys)if(live||activeSend(k))aux[k]=stereo();
  function channel(k,from){
    toMaster(k,from);
    for(const key of auxKeys){
      if(!aux[key])continue;
      const send=gain(from);vary(send.gain,c=>c.groups[k][key]/100);send.connect(aux[key]);
    }
  }
  // A linked, rectified detector never cancels opposite-polarity vocals.
  // Attenuation is applied to wet returns only, so the dry path has no
  // compressor look-ahead and a return can never feed its own detector.
  function returns(){
    let detector=null;
    if(taps.lead&&(live||auxKeys.some(k=>settings.aux[k].duck&&aux[k]))){
      const mono=gain(shape(taps.lead,mix40Shape('rectifier',Math.abs)));
      mono.channelCount=1;mono.channelCountMode='explicit';
      const env=filter(mono,'lowpass',5);env.Q.value=-5;
      detector=shape(env,mix40Shape('duck64',x=>-.86*(1-Math.exp(-16*Math.max(0,x)))));
    }
    for(const k of auxKeys){
      if(!aux[k])continue;
      const get=c=>c.aux[k],hp=filter(aux[k],'highpass',get(settings).hp),lp=filter(hp,'lowpass',get(settings).lp);
      vary(hp.frequency,c=>get(c).hp);vary(lp.frequency,c=>get(c).lp);
      const wet=stereo();
      if(k==='verb'){
        const pred=node(ctx.createDelay(.25),lp);
        vary(pred.delayTime,c=>get(c).pre/1000);
        const changeSpace=cfg=>{
          const key=get(cfg).space;if(key===lastSpace||kill)return;
          if(!reverbs.has(key)){
            const conv=node(ctx.createConvolver(),pred);conv.normalize=false;
            conv.buffer=voiceImpulse(ctx,{type:key==='long'?'hall':key,seconds:spaces64[key][1]});
            const g=gain(conv,0);g.connect(wet);reverbs.set(key,{conv,g});
          }
          for(const [id,item] of reverbs){
            const v=id===key?.56:0;
            if(!lastSpace||!live)item.g.gain.value=v;else item.g.gain.setTargetAtTime(v,ctx.currentTime,.018);
            if(id!==key&&live)setTimeout(()=>{
              if(kill||id===lastSpace||reverbs.get(id)!==item)return;
              pred.disconnect(item.conv);item.conv.disconnect();item.g.disconnect();item.conv.buffer=null;
              api.forget(item.conv,item.g);reverbs.delete(id);
            },180);
          }
          lastSpace=key;
        };
        listeners.push(changeSpace);changeSpace(settings);
      }else{
        const beat=60/clamp(state.bpm||96,30,300)/currentRate;
        for(let i=0;i<4;i++){
          const delay=node(ctx.createDelay(Math.min(20,beat*(i+1)+.1)),lp);
          vary(delay.delayTime,c=>Math.min(19.9,beat*divisions64[get(c).sync]*(i+1)));
          const p=pan(delay,c=>(i%2?-1:1)*get(c).spread),repeat=gain(p);
          vary(repeat.gain,c=>.55*Math.pow(get(c).feedback/100,i));repeat.connect(wet);
        }
      }
      let line=wet;
      if(detector){
        const mod=gain(detector,0);vary(mod.gain,c=>get(c).duck/100);
        line=gain(wet);mod.connect(line.gain);
      }
      const output=gain(pan(line,c=>get(c).pan));vary(output.gain,c=>get(c).mute?0:dbGain(get(c).level));
      taps[k]=output;meter(k,output);toMaster(k,output);
    }
  }
  function input(t,pre){
    const key=mix40Group(t,current);
    if(!key)return master;
    let ch=channels.get(t);
    if(!ch){
      const post=stereo(),before=live||pre?stereo():null,paths={},sends=[];
      for(const k of live?keys:[key]){
        if(!inputs[k])continue;
        const via=gain(post,0);via.connect(inputs[k]);paths[k]=via;
      }
      for(const k of auxKeys){
        if(!aux[k])continue;
        const r=routeFor64(t,current);
        if(!live&&!r?.[k])continue;
        for(const [isPre,src] of [[false,post],[true,before]]){
          if(!src||!live&&!!r?.[k+'Pre']!==isPre)continue;
          const v=gain(src,0);v.connect(aux[k]);sends.push({v,k,isPre});
        }
      }
      ch={post,before,update(cfg,initial){
        const r=routeFor64(t,cfg),to=mix40Group(t,cfg),level=dbGain(r?.trim||0)*(r?.flip?-1:1);
        const set=(g,v)=>{if(initial||!live)g.gain.value=v;else if(g._to64!==v)g.gain.setTargetAtTime(v,ctx.currentTime,.009);g._to64=v};
        for(const [k,g] of Object.entries(paths))set(g,k===to?level:0);
        for(const {v,k,isPre} of sends)set(v,cfg.groups[to]?.mute||!!r?.[k+'Pre']!==isPre?0:level*(r?.[k]||0)/100);
      }};
      channels.set(t,ch);ch.update(current,true);
    }
    if(pre&&ch.before)pre.connect(ch.before);
    return ch.post;
  }
  // Do not leave a pair of analysers running on every track when the
  // routing page is closed. Group and master meters remain independent.
  function trackMeters(enabled){
    if(!live||kill)return;
    for(const [t,ch] of channels){
      if(enabled&&!ch.split){
        const split=ch.split=node(ctx.createChannelSplitter(2),ch.post);
        levelMeters[t.id]=[0,1].map(i=>{const a=node(ctx.createAnalyser());a.fftSize=512;split.connect(a,i);return a});
      }else if(!enabled&&ch.split){
        ch.post.disconnect(ch.split);ch.split.disconnect();
        api.forget(ch.split,...levelMeters[t.id]);delete levelMeters[t.id];ch.split=null;
      }
    }
  }
  function stereoMeters(from){
    if(!live)return;
    const splitter=node(ctx.createChannelSplitter(2),from);
    for(const [i,k] of ['left','right'].entries()){
      const a=node(ctx.createAnalyser());a.fftSize=4096;splitter.connect(a,i);levelMeters[k]=a;
    }
  }
  return {input,channel,color,returns,stereoMeters,levelMeters,trackMeters,listen,
    update(cfg){current=cfg;for(const ch of channels.values())ch.update(cfg,false);for(const f of listeners)f(cfg)},
    dispose(){kill=true;channels.clear();reverbs.clear()}};
}
