// Every device has a distinct schematic in the chain. These symbols are
// static identifiers; the editable response and live spectrum are separate.
Object.assign(iconPaths,{
  rxPower:'<path d="M12 2.5v9m-5.3-6a9 9 0 1 0 10.6 0"/>',
  rxLeft:'<path d="m15 5-7 7 7 7"/>',rxRight:'<path d="m9 5 7 7-7 7"/>',
  rxDrag:'<path d="M9 5h.02M15 5h.02M9 12h.02M15 12h.02M9 19h.02M15 19h.02" stroke-width="3.1"/>',
  rxCopy:'<rect x="8" y="8" width="12.5" height="13" rx="2.5"/><path d="M15.5 5V4c0-.8-.9-1.5-2-1.5H5a2.5 2.5 0 0 0-2.5 2.6V14A2 2 0 0 0 5 16h.5"/>',
  rxReset:'<path d="M4 11a8.2 8.2 0 1 1 2.4 7M4 4v7h7"/>',
  rxSwitch:'<path d="M3 7h17l-4-4m5 14H4l4 4"/>',
  rxWave:'<path d="M3 10v4m4.5-8v12M12 3v18m4.5-14v10M21 9v6"/>',
  rxFold:'<path d="M3 7h5l2 2h11v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 8V5a2 2 0 0 1 2-2h5l2 2h6a2 2 0 0 1 2 2"/>',
  rxCheck:'<path d="m4 12 5 5L20 6"/>',
  rxArrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  rxFind:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  rxClose:'<path d="m5 5 14 14M19 5 5 19"/>',
  rxAttach:'<path d="M12 3v12m-5-5 5 5 5-5M3 14v4a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-4"/>',
  rxImport:'<path d="M12 15V3m-5 5 5-5 5 5M3 14v4a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-4"/>'
});
const rackSignatures={
  filter:'M3 23C9 23 10 23 14 13S20 6 24 6H55Q61 6 64 15T75 23',
  eq:'M3 16C12 16 11 22 20 22S30 4 40 4S49 17 58 17S67 10 75 10',
  compressor:'M5 25 34 11 73 4M5 12H73M34 25V11',
  deesser:'M3 9H37C44 9 43 24 50 24S56 9 62 9H75M46 5H54',
  plosive:'M3 15H10L14 11 18 19 22 3 27 25 32 9 36 18 40 13 45 15H75M48 4V12m-4-4 4 4 4-4',
  resonance:'M3 19H15Q20 19 22 10T29 10Q31 19 36 19H42C46 19 46 7 50 7S54 19 58 19H75M18 4H32M43 3H57M22 24H29M46 24H54',
  drive:'M3 21C18 21 22 21 26 17L34 8Q37 5 41 5H52Q57 5 60 10L70 22H75',
  doubler:'M3 20Q10 1 18 14T33 14T48 14T63 14T75 14M3 14Q11 0 18 8T33 8T48 8T63 8T75 8',
  reverb:'M4 24V4m6 20V7m6 17V5m6 19V9m6 15V7m6 17V13m6 11v-9m6 9V13m6 11v-7m6 7v-5m6 5v-6m6 6v-3m5 3v-2',
  delay:'M5 23V4h4v19m12 0V9h4v14m12 0V13h4v10m12 0v-6h4v6m12 0v-3h4v3',
  chorus:'M3 13C10-2 16 0 23 13S36 26 44 13S58 0 66 13L75 20M3 17C13 4 19 6 26 17S42 26 49 16S64 3 75 17',
  lofi:'M3 21H12V14H20V7H31V11H40V17H50V22H61V11H68V7H75',
  tremolo:'M3 14C9 0 16 0 22 14S34 28 40 14S52 0 58 14S69 28 75 14',
  gate:'M3 24h19l10-18h20l9 18h14M3 13h12m49 0h11',
  limiter:'M3 19C11 19 12 7 18 7h12c7 0 6 16 13 16s7-16 14-16h6q6 0 12 13M3 3H75',
  pitch:'M3 23H18V17H33V11H48V5H62M58 19H73m-7-7 7 7-7 7',
  formant:'M3 22Q8 22 11 11T20 11Q24 21 29 21C36 21 33 3 41 3S46 20 53 20C60 20 59 10 65 10S68 22 75 22',
  vibrato:'M3 14Q7 12 11 14T19 14Q23 7 27 14T35 14C40 -1 44 -1 48 14S56 29 60 14Q64 5 68 14T75 14',
  flanger:'M3 5H9Q12 5 13 15T17 24Q20 24 21 14T25 5H32Q35 5 36 15T40 24Q43 24 44 14T48 5H55Q58 5 59 15T63 24Q66 24 67 14T71 5H75',
  phaser:'M3 9C17 9 13 23 26 23C37 23 41 5 52 5S63 19 75 19M3 19Q13 19 20 9T36 9M42 19Q50 29 58 19T75 9',
  autopan:'M5 14H73M13 6 5 14l8 8M65 6l8 8-8 8M39 4V24M25 10v8m28-8v8',
  ringmod:'M3 14H12M12 14a11 11 0 1 0 22 0 11 11 0 1 0-22 0M17 8l12 12M17 20 29 8M34 14H43l4-7 6 14 6-14 6 14 5-7H75',
  autowah:'M3 22C15 22 12 8 21 8S27 22 39 22M36 22C47 22 45 3 54 3S60 22 75 22M29 9H42l-4-4m4 4-4 4',
  parametric:'M3 19H22C34 19 32 4 39 4S44 19 56 19H75M25 25H53M25 22v3m28-3v3',
  tilt:'M3 23H15C35 23 43 5 63 5H75M3 5H15Q26 5 33 10M45 18Q53 23 63 23H75M39 10v8',
  exciter:'M4 23H74M8 19V13m8 6V5m8 14V9m8 10V14m8 5v-3m8 3v-8m8 8V8m8 11V5m8 14v-7M44 7 67 2',
  tape:'M17 14a10 10 0 1 0 20 0 10 10 0 1 0-20 0M41 14a10 10 0 1 0 20 0 10 10 0 1 0-20 0M27 11v6m-3-3h6m21-3v6m-3-3h6M27 24H51M5 14H12M66 14H73',
  wavefold:'M3 22 12 5 21 22 30 5 39 22 48 5 57 22 66 5 75 22M3 5H6M72 5H75',
  cabinet:'M17 3H61V25H17ZM22 8h9m-9 5h9m-9 5h9m7-4a8 8 0 1 0 16 0 8 8 0 1 0-16 0M45 14h2',
  width:'M5 14 39 3 73 14 39 25 5 14ZM19 14H59M39 3V25',
  haas:'M3 9H10l4-6 5 12 4-6H50M27 19H47l4-6 5 12 4-6H75M15 19H22M56 9H63',
  slap:'M3 22H10V5h5v17H43V11h5v11H75M20 8h17l-4-4m4 4-4 4',
  multitap:'M4 14H74M9 14V3h4v11m12 0V25h4V14m12 0V6h4v8m12 0v7h4v-7m7 0V9h4v5',
  resonator:'M3 23H10Q14 23 16 11T22 11Q24 23 28 23H32Q36 23 38 14T44 14Q46 23 50 23H54Q58 23 60 17T66 17Q68 23 75 23',
  slicer:'M3 23V5H14V23H21V5H27V23H34V5H48V23H55V5H61V23H68V5H75'
};
function rackGlyph(type){
  return '<svg aria-hidden="true" class="rxGlyph" viewBox="0 0 78 28" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="'+rackSignatures[type]+'"/></svg>';
}
function rackRound(p,value){
  const number=Math.round((value-p.min)/p.step)*p.step+p.min;
  return clamp(+number.toFixed(6),p.min,p.max);
}
function rackRatio(p,v){
  return clamp(p.log?Math.log(v/p.min)/Math.log(p.max/p.min):(v-p.min)/(p.max-p.min),0,1);
}
function rackValue(p,r){
  const ratio=clamp(r,0,1);
  return rackRound(p,p.log?p.min*(p.max/p.min)**ratio:p.min+ratio*(p.max-p.min));
}
function rackFormatted(p,v){
  if(p.options)return p.options[v];
  if(p.unit==='Hz'&&v>=1000)return +(v/1000).toFixed(2)+' kHz';
  return (v>0&&p.min<0?'+':'')+v+(p.unit&&p.unit!=='%'&&p.unit!=='∶1'?' ':'')+p.unit;
}
function rackKnobMarkup(p){
  const l=esc(p.label);
  return '<div class="rxParam" data-dial="'+p.key+'"><span class="rxParamName">'+l+'</span>'+
    '<div class="rxKnob" role="slider" aria-label="'+l+'" aria-valuemin="'+p.min+'" aria-valuemax="'+p.max+'" aria-orientation="vertical" tabindex="0" title="上下拖动调节 · 按住 Shift 微调 · 双击复位">'+
    '<svg viewBox="0 0 80 80" class="rxDial" aria-hidden="true"><circle class="rxRail" pathLength="360" cx="40" cy="40" r="35" stroke-dasharray="280 80" transform="rotate(130 40 40)"/><circle class="rxArc" pathLength="360" cx="40" cy="40" r="35"/></svg>'+
    '<span class="rxCap"><i></i></span></div>'+
    (p.options?'<select class="rxValue" aria-label="'+l+'选项">'+p.options.map((item,i)=>'<option value="'+i+'">'+esc(item)+'</option>').join('')+'</select>':
      '<button class="rxValue" type="button" title="输入精确数值" aria-label="输入'+l+'数值"></button>')+'</div>';
}
function paintRackDials(device){
  const root=$('rackDials');if(!device||!root)return;
  const s=rackSession,t=s?.track;
  const applied=t&&vfEnabled(t)&&vfHasFront(t.voiceFit)&&device.enabled
    ?vfRackAt(s.working,t,state.time).devices.find(d=>d.id===device.id)?.params:null;
  for(const p of rackTypes[device.type].params){
    const el=root.querySelector('[data-dial="'+p.key+'"]');if(!el)continue;
    const dial=el.querySelector('.rxKnob'),v=device.params[p.key],ratio=rackRatio(p,v),base=p.min<0&&p.max>0?rackRatio(p,0):0;
    dial.style.setProperty('--degree',(ratio*280-140)+'deg');
    const arc=el.querySelector('.rxArc'),angle=Math.abs(ratio-base)*280;
    arc.setAttribute('transform','rotate('+(130+Math.min(ratio,base)*280)+' 40 40)');
    arc.setAttribute('stroke-dasharray',angle+' '+(360-angle));arc.style.opacity=angle?1:0;
    dial.setAttribute('aria-valuenow',v);dial.setAttribute('aria-valuetext',rackFormatted(p,v));
    const out=el.querySelector('.rxValue');
    if(!out)continue;
    if(p.options)out.value=v;else out.textContent=rackFormatted(p,v);
    const actual=applied?.[p.key];
    if(Number.isFinite(actual)&&Math.abs(actual-v)>.02){
      el.dataset.fitted='适配 '+rackFormatted(p,vfRound(actual));
      dial.setAttribute('aria-valuetext','基础 '+rackFormatted(p,v)+'，'+el.dataset.fitted);
    }else delete el.dataset.fitted;
  }
}
function paintRackQuick(device){
  const choices=rackQuickChoices[device.type];
  for(const el of $('rackQuick').children){
    const params=choices[+el.dataset.flavor][1];
    const current=(!rackCutType(device.type)||!!device.depthDb)&&Object.keys(params).every(k=>params[k]===device.params[k]);
    if(el.getAttribute('aria-pressed')!==String(current))el.setAttribute('aria-pressed',current);
  }
}
function bindRackQuick(device){
  const root=$('rackQuick'),choices=rackQuickChoices[device.type],s=rackSession;
  root.replaceChildren();
  for(const [i,[name,params]] of choices.entries()){
    const button=document.createElement('button');
    button.type='button';button.textContent=name;button.dataset.flavor=i;
    button.title='只调整当前的'+rackTypes[device.type].name+'，可撤回';
    button.onclick=()=>{
      if(state.busy||s!==rackSession||s.gesture||s.drag||device!==s.selected)return;
      if(s.origin&&button.getAttribute('aria-pressed')==='true')return;
      historyAction('设置'+rackTypes[device.type].name+' · '+name,()=>{
        Object.assign(device,rackDepthSpec(device.type));
        Object.assign(device.params,rackDeviceParams(device.type,params));saveRackState(s);
      });
      syncRackSound(s.track);paintRackHeader();paintRackValues();
      if(!device.enabled)rackNotice('已调整「'+name+'」，点设备电源可听到变化。');
      else if(rackBypassed(s))rackNotice('已调整「'+name+'」，恢复效果后可听到变化。');
      else if(!s.working.mix)rackNotice('当前干湿比为 0%，调高干湿比可听到变化。');
    };
    root.append(button);
  }
  paintRackQuick(device);
}
function bindRackDials(device){
  const root=$('rackDials'),specs=rackTypes[device.type].params;
  root.innerHTML=specs.map(rackKnobMarkup).join('');root.style.setProperty('--n',specs.length);
  for(const p of specs){
    const wrap=root.querySelector('[data-dial="'+p.key+'"]'),dial=wrap.querySelector('.rxKnob'),value=wrap.querySelector('.rxValue');
    const edit=(v,phase='change')=>rackGesture(p.key,v,phase);
    let pointer=null;
    const finish=cancel=>{
      if(!pointer)return;
      const id=pointer.id;pointer=null;
      if(dial.hasPointerCapture(id))dial.releasePointerCapture(id);
      edit(device.params[p.key],cancel?'cancel':'end');dial.classList.remove('turning');
    };
    dial.onpointerdown=e=>{
      if(e.button!==0||pointer||rackSession?.gesture)return;
      e.preventDefault();dial.focus({preventScroll:true});dial.setPointerCapture(e.pointerId);
      pointer={id:e.pointerId,x:e.clientX,y:e.clientY,ratio:rackRatio(p,device.params[p.key])};
      edit(device.params[p.key],'begin');dial.classList.add('turning');
    };
    dial.onpointermove=e=>{
      if(pointer?.id!==e.pointerId)return;
      const distance=(pointer.y-e.clientY)+(e.clientX-pointer.x)*.55;
      pointer.x=e.clientX;pointer.y=e.clientY;
      pointer.ratio=clamp(pointer.ratio+distance/(e.shiftKey?1050:168),0,1);
      edit(rackValue(p,pointer.ratio),'input');
    };
    dial.onpointerup=e=>{if(pointer?.id===e.pointerId)finish(false)};
    dial.onpointercancel=dial.onlostpointercapture=()=>finish(true);
    dial.ondblclick=e=>{e.preventDefault();edit(p.default)};
    dial.onwheel=e=>{
      if(document.activeElement!==dial||pointer||!e.deltaY)return;
      e.preventDefault();edit(clamp(device.params[p.key]+p.step*(e.deltaY<0?1:-1),p.min,p.max));
    };
    dial.onkeydown=e=>{
      if(e.key==='Escape'&&pointer){e.preventDefault();e.stopPropagation();finish(true);return}
      const direction={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1,PageUp:10,PageDown:-10}[e.key];
      if(!direction&&!['Home','End','Enter','0'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      if(direction)edit(device.params[p.key]+p.step*direction*(e.shiftKey?10:1));
      else if(e.key==='Home')edit(p.min);
      else if(e.key==='End')edit(p.max);
      else if(e.key==='Enter')value.click();else edit(p.default);
    };
    if(p.options)value.onchange=()=>edit(+value.value);
    else value.onclick=()=>{
      if(wrap.querySelector('input'))return;
      const input=document.createElement('input');input.type='number';input.className='rxNumber';input.value=device.params[p.key];
      input.min=p.min;input.max=p.max;input.step=p.step;input.setAttribute('aria-label',p.label+' '+p.unit);
      value.hidden=true;wrap.append(input);input.focus();input.select();
      let cancelled=false;
      input.onblur=()=>{if(!cancelled&&input.value!==''&&Number.isFinite(input.valueAsNumber))edit(input.valueAsNumber);input.remove();value.hidden=false};
      input.onkeydown=e=>{
        if(e.key==='Enter'||e.key==='Escape'){cancelled=e.key==='Escape';e.preventDefault();e.stopPropagation();input.blur();value.focus()}
      };
    };
  }
  paintRackDials(device);
}
function bindRackOrder(s){
  const host=$('rackChain');
  let suppressClick=false;
  function mark(){
    const d=s.drag;if(!d?.moved)return;
    const rect=host.getBoundingClientRect();
    const x=clamp(d.x,rect.left+3,rect.right-3);
    d.ghost.style.left=clamp(d.x-d.offset,rect.left-4,rect.right-d.width+4)+'px';
    const cards=all('.rxPedal',host);
    let to=cards.findIndex(card=>card.getBoundingClientRect().right+6>=x);
    if(to<0)to=cards.length-1;
    if(to===d.to)return;
    d.to=to;
    for(const [index,card] of cards.entries()){
      card.classList.toggle('insertBefore',to===index&&to<d.from);
      card.classList.toggle('insertAfter',to===index&&to>d.from);
    }
  }
  function scroll(){
    const d=s.drag;if(!d?.moved)return;
    const r=host.getBoundingClientRect(),speed=d.x<r.left+34?-7:d.x>r.right-34?7:0;
    if(speed){host.scrollLeft+=speed;mark()}
    d.raf=requestAnimationFrame(scroll);
  }
  function end(cancel){
    const d=s.drag;if(!d)return;
    s.drag=null;
    if(host.hasPointerCapture(d.id))host.releasePointerCapture(d.id);
    if(!d.moved)return;
    suppressClick=true;cancelAnimationFrame(d.raf);d.ghost.remove();
    d.card.classList.remove('lifted');
    for(const el of all('.rxPedal',host))el.classList.remove('insertBefore','insertAfter');
    if(!cancel&&d.to!==d.from)rackMove(d.from,d.to);
    else if(cancel)host.scrollLeft=d.scroll;
  }
  s.cancelDrag=()=>end(true);
  host.onpointerdown=e=>{
    suppressClick=false;
    const card=e.target.closest('.rxPedal');
    if(!card||e.button!==0||s.drag||s.gesture||e.target.closest('[data-power]'))return;
    if(e.pointerType==='touch'&&!e.target.closest('.rxGrip'))return;
    const r=card.getBoundingClientRect();
    s.drag={card,id:e.pointerId,from:+card.dataset.slot,to:+card.dataset.slot,x:e.clientX,start:e.clientX,
      offset:e.clientX-r.left,width:r.width,moved:false,scroll:host.scrollLeft};
    card.setPointerCapture(e.pointerId);
  };
  host.onpointermove=e=>{
    const d=s.drag;if(!d||d.id!==e.pointerId)return;
    d.x=e.clientX;
    if(!d.moved){
      if(Math.abs(d.x-d.start)<5)return;
      d.moved=true;
      host.setPointerCapture(e.pointerId);
      const r=d.card.getBoundingClientRect(),ghost=d.ghost=d.card.cloneNode(true);
      ghost.classList.add('rxGhost');ghost.inert=true;ghost.setAttribute('aria-hidden','true');
      Object.assign(ghost.style,{top:(r.top-6)+'px',width:r.width+'px',height:r.height+'px'});
      $('rackStudio').append(ghost);d.card.classList.add('lifted');scroll();
    }
    mark();
  };
  host.onpointerup=e=>{
    if(!s.drag||s.drag.id!==e.pointerId)return;
    const d=s.drag;end(false);
    if(!d.moved){suppressClick=true;rackSelect(d.from)}
  };
  host.onpointercancel=()=>end(true);
  host.onlostpointercapture=e=>{if(e.target===host&&s.drag?.id===e.pointerId)end(true)};
  host.onclick=e=>{
    if(suppressClick&&e.detail){suppressClick=false;return}
    const card=e.target.closest('[data-slot]');if(!card)return;
    const index=+card.dataset.slot;
    if(e.target.closest('[data-power]'))rackOnOff(index);
    else rackSelect(index);
  };
  host.onkeydown=e=>{
    const card=e.target.closest('[data-slot]');
    if(!card||!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();const index=+card.dataset.slot,next=index+(e.key==='ArrowLeft'?-1:1);
    if(next<0||next>=s.working.devices.length)return;
    if(e.altKey)rackMove(index,next);else rackSelect(next);
    host.querySelector('[data-slot="'+next+'"] .rxChoose')?.focus({preventScroll:true});
  };
  host.onwheel=e=>{
    if(host.scrollWidth>host.clientWidth&&Math.abs(e.deltaY)>Math.abs(e.deltaX)&&!e.ctrlKey){
      const old=host.scrollLeft;host.scrollLeft+=e.deltaY;
      if(old!==host.scrollLeft)e.preventDefault();
    }
  };
}
