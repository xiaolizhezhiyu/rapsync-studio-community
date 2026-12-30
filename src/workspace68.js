// Layout is a local UI preference. Nodes holding devices, selections and video
// are mounted once. A dock operation only changes CSS placement and tab state.
var workspace68=(()=>{
  const root=$('recordRoom'),main=root.querySelector('.rs-main'),desk=root.querySelector('.rs-console');
  const devices={input:'输入',cue:'提词',setup:'录音设置',mix:'调音台'};
  const zones={left:'左侧',top:'顶部',right:'右侧',bottom:'底部'};
  const ids=Object.keys(devices),edges=Object.keys(zones);
  const names=['经典','录制','剪辑','混音'],key='workspace.68',base={left:318,right:320,top:189,bottom:205};
  const defaults=i=>({
    where:i===2?{input:'',cue:'top',setup:'',mix:'right'}:i===3?{input:'left',cue:'',setup:'left',mix:'bottom'}:{input:'left',cue:'top',setup:i?'left':'right',mix:''},
    sizes:{...base,top:i===2?127:189},order:i===3?['mix','setup','cue','input']:ids.slice(),lock:false
  });
  const pref=studioPreference(key,{}),valid=v=>Number.isInteger(v)&&v>=0&&v<=3;
  const layouts=names.map((_,i)=>{
    const a=defaults(i),raw=pref?.layouts?.[i];if(!raw)return a;
    for(const id of ids)if([...edges,''].includes(raw.where?.[id]))a.where[id]=raw.where[id];
    for(const z of edges)if(Number.isFinite(raw.sizes?.[z]))a.sizes[z]=clamp(raw.sizes[z],96,750);
    if(Array.isArray(raw.order)&&raw.order.length===4&&ids.every(id=>raw.order.includes(id)))a.order=raw.order;
    a.lock=raw.lock===true;return a;
  });
  let profile=valid(pref?.profile)?pref.profile:0,focus='',active=false,gesture=null,frame=0,probe=0,warned=false;
  let groups={},visible={},limits={},resizePending=0,applied='',bindings=new Map(),lastRows=null,popup=null,stage=null;
  const screens={cue:'',mixer:''},bridge=nativeDesktop?window.chrome.webview:null;
  for(const k in screens)if(typeof pref?.screens?.[k]==='string')screens[k]=pref.screens[k].slice(0,64);
  motionMode68=['smooth','eco'].includes(pref?.motion)?pref.motion:'auto';
  const layout=()=>layouts[profile],isSide=z=>z==='left'||z==='right';
  function save(){
    if(!storeStudioPreference(key,{profile,layouts,screens,motion:motionMode68})&&!warned){
      warned=true;toast('本次布局仅在当前窗口有效，请检查本机存储。');
    }
  }
  function add(tag,cls,parent,html=''){
    const n=document.createElement(tag);n.className=cls;n.innerHTML=html;parent.append(n);return n;
  }
  const logo='<svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="3" width="16" height="14" rx="2"/><path d="M8 3v14m0-8h10"/></svg>';
  const trigger=add('button','',root.querySelector('.rs-brand'),logo+'<span>工作区</span>');
  trigger.id='deskButton68';trigger.title='工作区布局与多屏 (Alt+W)';trigger.setAttribute('aria-label','工作区布局与多屏');
  trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls','deskMenu68');
  const glyphs=[
    'M2 11h32M12 2v9m12-9v9','M12 2v19m0-11h22','M25 2v19M2 8h23','M2 12h32M12 2v10m-4 4h2m5 0h2m5 0h2'
  ];
  const menu=add('aside','',root,
    '<div class="w68-title"><strong>工作区</strong><button data-wcmd="reset">恢复默认</button><button data-wcmd="close" aria-label="关闭工作区菜单">×</button></div>'+
    '<div class="w68-presets">'+names.map((name,i)=>'<button data-preset68="'+i+'" title="Alt + '+(i+1)+'"><svg viewBox="0 0 36 23" fill="none" stroke="currentColor" stroke-width="1.45"><rect x="2" y="2" width="32" height="19" rx="2"/><path d="'+glyphs[i]+'"/></svg>'+name+'</button>').join('')+'</div>'+
    '<div class="w68-head"><b>面板停靠</b><button data-wcmd="focus" title="Alt + 0">专注时间线</button><button data-wcmd="lock">锁定布局</button></div>'+
    '<div class="w68-positions">'+ids.map(id=>'<label><span>'+devices[id]+'</span><select aria-label="'+devices[id]+'停靠位置" data-pos68="'+id+'">'+Object.entries(zones).map(([z,label])=>'<option value="'+z+'">'+label+'</option>').join('')+'<option value="">隐藏</option></select></label>').join('')+'</div>'+
    '<small id="deskNote68"></small>'+
    '<div class="w68-head"><b>独立窗口</b>'+(bridge?'<button data-wcmd="screens">刷新屏幕</button>':'')+'</div>'+
    ['cue','mixer'].map(k=>'<div class="w68-out" data-out68="'+k+'"><span>'+(k==='cue'?'同步提词':'调音台')+'</span><select aria-label="'+(k==='cue'?'提词':'调音台')+'目标屏幕"><option value="">自动 · 优先副屏</option></select><button data-wcmd="'+k+'">打开</button><button data-wcmd="stop-'+k+'" aria-label="关闭独立'+(k==='cue'?'提词':'调音台')+'" hidden>×</button></div>').join('')+
    '<div class="w68-head"><b>画面刷新</b><output id="hz68"></output></div>'+
    '<div class="w68-mode"><button data-rate68="auto">跟随屏幕</button><button data-rate68="smooth">高流畅</button><button data-rate68="eco">节能</button></div><small id="hzHint68"></small>');
  menu.id='deskMenu68';menu.hidden=true;menu.setAttribute('role','dialog');menu.setAttribute('aria-label','工作区设置');
  const mixer=add('section','bank68',desk);mixer.setAttribute('aria-label','停靠调音台');
  const panels={input:desk.querySelector('.rs-input'),cue:desk.querySelector('.rs-cues'),setup:desk.querySelector('.rs-setup'),mix:mixer};
  const panes={},grips={};
  for(const id of ids){
    const p=panels[id],wrap=panes[id]=document.createElement('div');wrap.className='pane68';wrap.dataset.pane68=id;
    p.before(wrap);add('div','panelBar68',wrap);wrap.append(p);
  }
  for(const z of edges){
    const grip=grips[z]=add('div','split68',main);grip.dataset.split68=z;grip.tabIndex=0;
    grip.setAttribute('role','separator');grip.setAttribute('aria-orientation',isSide(z)?'vertical':'horizontal');
    grip.setAttribute('aria-label','调整'+zones[z]+'面板大小');grip.title='拖动调整大小 · 双击还原 · 方向键微调';
  }
  const overlay=add('div','targets68',root,edges.map(z=>'<div data-edge68="'+z+'">'+zones[z]+'</div>').join(''));overlay.hidden=true;
  const count=add('output','',root);count.id='count68';count.hidden=true;
  function paintCount(){
    const source=$('countdown');count.hidden=source.hidden||!root.hasAttribute('data-dock68')||!!visible.cue;
    if(!count.hidden)count.textContent=source.textContent;
  }
  new MutationObserver(paintCount).observe($('countdown'),{childList:true,attributes:true,attributeFilter:['hidden']});
  function setFocus(id){
    focus=focus===id?'':id;
    render();close();
  }
  function front(id){
    const a=layout();a.order=[id,...a.order.filter(x=>x!==id)];
  }
  function place(id,z){
    if(!ids.includes(id)||![...edges,''].includes(z)||layout().lock)return;
    if(!profile)choose(1);
    if(root.dataset.view==='sing')setConsoleView(profile===2?'edit':'studio');
    focus='';layout().where[id]=z;if(z)front(id);save();render();
  }
  function choose(n){
    if(!valid(n)||room.editDrag||room.selectingRange)return;
    profile=n;focus='';save();
    const v=n===2?'edit':'studio';
    if(root.dataset.view!==v)setConsoleView(v);else render();
  }
  function limit(z,n){const bounds=limits[z];return bounds?clamp(n,bounds[0],bounds[1]):n}
  function measure(){
    const w=main.clientWidth,h=main.clientHeight;
    // Keep the saved geometry in CSS pixels. Temporary window constraints
    // merge panels into tab groups, without changing the saved locations.
    const a=layout(),bucket={},single=w<1020,oneSide=w<1390;
    for(const id of a.order){
      let z=a.where[id];if(!z||focus&&focus!==id)continue;
      if(focus)z='top';
      else if(single)z='top';
      else if(oneSide&&isSide(z))z=a.where[a.order.find(x=>isSide(a.where[x]))];
      if(!focus&&h<645&&z==='bottom'&&Object.values(a.where).includes('top'))z='top';
      (bucket[z]??=[]).push(id);
    }
    groups=bucket;visible={};
    for(const [z,list] of Object.entries(groups))visible[list[0]]=z;
    const sides=+!!groups.left + +!!groups.right,rows=+!!groups.top + +!!groups.bottom;
    const sx=Math.min(610,Math.floor((w-690)/Math.max(1,sides))),sy=Math.min(575,Math.floor((h-(editing63()?305:238))/Math.max(1,rows)));
    limits={};
    for(const z of edges)limits[z]=isSide(z)?[275,Math.max(275,sx)]:[95,Math.max(98,sy)];
  }
  function geometry(){
    const size=z=>{
      const v=Math.round(limit(z,layout().sizes[z])),g=grips[z];
      g.setAttribute('aria-valuenow',v);g.setAttribute('aria-valuemin',limits[z][0]);g.setAttribute('aria-valuemax',limits[z][1]);
      return v+'px';
    };
    const l=groups.left?size('left')+' 8px':'0px 0px',r=groups.right?'8px '+size('right'):'0px 0px';
    const t=groups.top?size('top')+' 8px':'0px 0px',b=groups.bottom?'8px '+size('bottom'):'0px 0px';
    const rows=focus&&focus!=='timeline'?'minmax(0,1fr) 0 0 0 0':t+' minmax(0,1fr) '+b;
    const columns=l+' minmax(0,1fr) '+r;
    if(main.style.getPropertyValue('--cols68')!==columns)main.style.setProperty('--cols68',columns);
    if(main.style.getPropertyValue('--rows68')!==rows)main.style.setProperty('--rows68',rows);
  }
  function render(){
    const custom=active&&(profile>0||!!focus)&&(root.dataset.view!=='sing'||!!focus);
    root.toggleAttribute('data-dock68',custom);root.toggleAttribute('data-solo68',custom&&!!focus&&focus!=='timeline');
    root.toggleAttribute('data-lock68',!!layout().lock);
    root.querySelector('.rs-session').inert=!!(custom&&focus&&focus!=='timeline');
    trigger.setAttribute('aria-pressed',String(!!custom));trigger.querySelector('span').textContent=focus?'还原布局':'工作区';
    trigger.title=focus?'还原工作区 (Alt+0)':'工作区布局与多屏 (Alt+W)';
    if(!custom){
      visible={};groups={};applied='';bindings.clear();lastRows=null;mixer.replaceChildren();
      for(const p of Object.values(panes)){p.removeAttribute('data-away');p.removeAttribute('data-zone68')}
    }else{
      measure();geometry();
      for(const z of edges)grips[z].hidden=!groups[z]||!!focus||layout().lock;
      const signature=JSON.stringify([groups,layout().lock,focus]);
      if(applied!==signature){
        applied=signature;
        for(const id of ids){
          const p=panes[id],z=visible[id];p.toggleAttribute('data-away',!z);if(!z)continue;
          p.dataset.zone68=z;
          const head=p.firstElementChild;
          head.innerHTML='<div class="panelTabs68">'+groups[z].map(k=>'<button data-tab68="'+k+'" aria-pressed="'+(k===id)+'" title="'+devices[k]+' · '+(layout().lock?'布局已锁定':'拖放停靠，双击放大')+'"><i></i>'+devices[k]+'</button>').join('')+'</div>'+
            (id==='cue'||id==='mix'?'<button data-tools68="pop" title="独立窗口" aria-label="独立打开'+devices[id]+'">↗</button>':'')+
            '<button data-tools68="full" title="放大或还原当前面板" aria-label="放大或还原'+devices[id]+'">'+(focus?'⊡':'⛶')+'</button>'+
            (!layout().lock?'<button data-tools68="hide" title="隐藏面板" aria-label="隐藏'+devices[id]+'">×</button>':'');
        }
      }
      mix();
    }
    paintCount();sync();
  }
  function mix(){
    if(!visible.mix){if(lastRows){mixer.replaceChildren();bindings.clear();lastRows=null}return}
    if(lastRows!==room.rows){
      lastRows=room.rows;bindings.clear();const nodes=document.createDocumentFragment();
      for(const row of room.rows){
        const t=row.track;if(!t)continue;
        const card=add('div','channel68',nodes,'<button data-channel68="jump"></button><input type="range" min="0" max="150"><output></output><button data-channel68="mute" title="静音">M</button><button data-channel68="solo" title="独听">S</button>');
        const [jump,fader,label,mute,solo]=card.children;
        card.style.setProperty('--track68',clipColor(t));jump.textContent=t.name;jump.title='定位到 '+t.name;
        jump.onclick=()=>{if(focus){focus='';render()}row.el.scrollIntoView({block:'nearest'});row.el.querySelector('.rs-trackname')?.focus({preventScroll:true})};
        fader.setAttribute('aria-label',t.name+' 停靠音量');
        const forward=type=>{
          if(lastRows!==room.rows||!room.active)return;
          const source=row.el.querySelector('.rs-fader input');
          if(!source||source.disabled)return;
          source.value=fader.value;source.dispatchEvent(new Event(type,{bubbles:true}));
        };
        fader.oninput=()=>forward('input');fader.onchange=()=>forward('change');
        fader.ondblclick=()=>{fader.value='100';forward('input');forward('change')};
        for(const [key,b] of [['mute',mute],['solo',solo]]){
          b.setAttribute('aria-label',t.name+(key==='mute'?' 静音':' 独听'));
          b.onclick=()=>row.el.querySelector('[data-rs="'+key+'"]')?.click();
        }
        bindings.set(t,{fader,label,mute,solo});
      }
      mixer.replaceChildren(nodes);
    }
    for(const [t,c] of bindings){
      gain(t);for(const k of ['mute','solo'])c[k].setAttribute('aria-pressed',String(!!t[k]));
    }
  }
  function gain(t){
    const c=bindings.get(t);if(!c)return;
    c.fader.value=Math.round(t.volume*100);rangeFill(c.fader);c.label.textContent=volumeDb(t.volume)+' dB';
  }
  function sync(){
    trigger.setAttribute('aria-expanded',String(!menu.hidden));if(menu.hidden)return;
    const a=layout();
    for(const b of menu.querySelectorAll('[data-preset68]'))b.setAttribute('aria-pressed',String(+b.dataset.preset68===profile));
    for(const b of menu.querySelectorAll('[data-rate68]'))b.setAttribute('aria-pressed',String(b.dataset.rate68===motionMode68));
    for(const s of menu.querySelectorAll('[data-pos68]')){
      s.value=a.where[s.dataset.pos68];s.disabled=!!a.lock||!profile;
    }
    const lock=menu.querySelector('[data-wcmd="lock"]');
    lock.setAttribute('aria-pressed',String(a.lock));lock.disabled=!profile;
    menu.querySelector('[data-wcmd="focus"]').textContent=focus?'还原布局':'专注时间线';
    menu.querySelector('[data-wcmd="reset"]').disabled=!profile;
    $('deskNote68').textContent=!profile?'选择录制、剪辑或混音后，可自由停靠面板。':a.lock?'布局已锁定，可切换标签或临时放大。':'拖动标签停靠，双击放大。小窗口自动合并面板。';
    $('hzHint68').textContent=({auto:'播放头跟随屏幕，时间和提词每秒最多更新 30 次。',smooth:'播放头跟随屏幕，时间和提词每秒最多更新 60 次。',eco:'播放画面最高 60 帧，降低界面负载。音频时钟不变。'})[motionMode68];
    for(const r of menu.querySelectorAll('[data-out68]')){
      const k=r.dataset.out68,on=k==='cue'?!!stage:!!floating46;
      r.querySelector('select').hidden=!bridge;r.querySelector('button').textContent=on?'定位':k==='mixer'&&!bridge?'停靠':'打开';
      r.lastElementChild.hidden=!on;
      r.querySelector('button').disabled=k==='mixer'&&!!(state.recording||state.busy);
    }
  }
  function refresh(){
    if(bridge)bridge.postMessage({desk68:'screens'});
  }
  function open(){
    if(!active||$('panel').open||room.editDrag||!menu.hidden)return;
    hideCue62();closeClipMenu();
    menu.hidden=false;sync();refresh();
    const b=trigger.getBoundingClientRect();
    menu.style.left=clamp(b.left,8,Math.max(8,innerWidth-menu.offsetWidth-8))+'px';
    menu.style.top=Math.min(b.bottom+7,Math.max(8,innerHeight-menu.offsetHeight-8))+'px';
    menu.querySelector('[data-preset68][aria-pressed=true]').focus({preventScroll:true});
    cancelAnimationFrame(probe);
    let start=null,n=0;$('hz68').textContent='测量中…';
    function sample(stamp){
      if(menu.hidden)return;
      if(start==null)start=stamp;
      else n++;
      if(stamp-start>=550){
        $('hz68').textContent='当前约 '+Math.round(1000*n/(stamp-start))+' 帧/秒';
        start=stamp;n=0;
      }
      probe=requestAnimationFrame(sample);
    }
    probe=requestAnimationFrame(sample);
  }
  function close(back=false){
    if(menu.hidden)return;
    menu.hidden=true;cancelAnimationFrame(probe);sync();if(back)trigger.focus({preventScroll:true});
  }
  trigger.onclick=()=>{if(focus){focus='';render()}else if(menu.hidden)open();else close(true)};
  menu.onchange=e=>{
    const el=e.target;
    if(el.dataset.pos68)place(el.dataset.pos68,el.value);
    else if(el.closest('[data-out68]')){
      const k=el.closest('[data-out68]').dataset.out68;screens[k]=el.value;save();
      if(k==='cue'&&stage)showCueWindow();else if(k==='mixer'&&floating46)openFloat46();
    }
  };
  function detach(k){
    if(k==='cue')showCueWindow();
    else if(bridge)openFloat46();
    else{if(!profile)choose(3);if(!layout().lock)place('mix',layout().where.mix||'bottom');else toast('请先解锁布局。')}
    sync();
  }
  menu.onclick=e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    const {preset68,rate68,wcmd}=b.dataset;
    if(preset68!=null)choose(+preset68);
    if(rate68){motionMode68=rate68;resetMotion();save();sync()}
    if(wcmd==='lock'&&profile){layout().lock=!layout().lock;save();render()}
    if(wcmd==='focus')setFocus('timeline');
    if(wcmd==='reset'&&profile){layouts[profile]=defaults(profile);choose(profile)}
    if(wcmd==='close')close(true);
    if(wcmd==='cue'||wcmd==='mixer')detach(wcmd);
    if(wcmd==='stop-cue')stopCue();
    if(wcmd==='stop-mixer')closeFloat46();
    if(wcmd==='screens')refresh();
  };
  document.addEventListener('pointerdown',e=>{
    if(!menu.hidden&&!menu.contains(e.target)&&!trigger.contains(e.target))close();
  },true);
  function setSize(z,n,commit=true){
    layout().sizes[z]=limit(z,Math.round(n));geometry();if(commit)save();
  }
  function edgeAt(e){
    const r=main.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)return '';
    const x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
    if(x<.26)return 'left';if(x>.74)return 'right';return y<.5?'top':'bottom';
  }
  function dragFrame(){
    frame=0;const g=gesture;if(!g||!g.moved)return;
    if(g.id){
      overlay.hidden=false;
      for(const el of overlay.children)el.classList.toggle('hot',el.dataset.edge68===g.dest);
    }else setSize(g.z,g.initial+g.delta,false);
  }
  function finish(cancel=false){
    const g=gesture;if(!g)return;
    gesture=null;cancelAnimationFrame(frame);frame=0;overlay.hidden=true;
    if(g.el.hasPointerCapture(g.pointer))g.el.releasePointerCapture(g.pointer);
    root.classList.remove('moving68');
    if(!g.moved)return;
    if(g.id){
      if(!cancel&&g.dest)place(g.id,g.dest);
      g.el.dataset.moved='1';setTimeout(()=>delete g.el.dataset.moved,50);
    }else{
      if(cancel){layout().sizes[g.z]=g.original;geometry()}
      else setSize(g.z,g.initial+g.delta);
    }
  }
  main.addEventListener('pointerdown',e=>{
    const el=e.target.closest('[data-tab68],[data-split68]');
    if(!el||!e.isPrimary||e.button!==0||layout().lock||focus||gesture||room.editDrag)return;
    const {tab68:id,split68:z}=el.dataset;
    gesture={el,id,z,x:e.clientX,y:e.clientY,original:layout().sizes[z],initial:+el.getAttribute('aria-valuenow'),pointer:e.pointerId};
    el.setPointerCapture(e.pointerId);
  });
  main.addEventListener('pointermove',e=>{
    const g=gesture;if(!g||e.pointerId!==g.pointer)return;
    const dx=e.clientX-g.x,dy=e.clientY-g.y;
    if(!g.moved&&dx*dx+dy*dy<16)return;
    if(!g.moved){g.moved=true;root.classList.add('moving68')}
    if(g.id)g.dest=edgeAt(e);
    else g.delta=(isSide(g.z)?dx:dy)*(['left','top'].includes(g.z)?1:-1);
    if(!frame)frame=requestAnimationFrame(dragFrame);
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])main.addEventListener(event,e=>{
    if(e.pointerId!==gesture?.pointer)return;
    if(gesture.id&&event==='pointerup')gesture.dest=edgeAt(e);
    finish(event!=='pointerup');
  });
  main.addEventListener('click',e=>{
    const b=e.target.closest('[data-tab68],[data-tools68]');if(!b||b.dataset.moved)return;
    const id=b.closest('[data-pane68]').dataset.pane68,k=b.dataset.tab68;
    if(k&&k!==id){front(k);save();render();panes[k].querySelector('[data-tab68]')?.focus({preventScroll:true})}
    if(b.dataset.tools68==='hide')place(id,'');
    if(b.dataset.tools68==='full')setFocus(id);
    if(b.dataset.tools68==='pop')detach(id==='cue'?'cue':'mixer');
  });
  main.addEventListener('dblclick',e=>{
    const tab=e.target.closest('[data-tab68]'),z=e.target.dataset.split68;
    if(tab)setFocus(tab.dataset.tab68);
    if(z)setSize(z,defaults(profile).sizes[z]);
  });
  window.addEventListener('blur',()=>finish(true));
  window.addEventListener('keydown',e=>{
    if(!room.active||e.isComposing||$('panel').open||room.editDrag||room.selectingRange)return;
    const k=e.key.toLowerCase(),z=e.target.dataset?.split68;
    const consume=()=>{e.preventDefault();e.stopImmediatePropagation()};
    if(k==='escape'&&(gesture||!menu.hidden||focus)){
      consume();if(gesture)finish(true);else if(!menu.hidden)close(true);else{focus='';render()}return;
    }
    if(z&&k.startsWith('arrow')){
      consume();const n=(k==='arrowright'||k==='arrowdown'?1:-1)*(z==='right'||z==='bottom'?-1:1);
      setSize(z,+e.target.getAttribute('aria-valuenow')+n*(e.shiftKey?32:8));return;
    }
    if(e.altKey&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey&&/^[w0-4]$/.test(k)){
      consume();if(e.repeat)return;
      if(k==='w')menu.hidden?open():close(true);
      else if(k==='0')setFocus('timeline');else{choose(+k-1);close(true)}
      return;
    }
    if(!menu.hidden&&menu.contains(e.target)){
      if(k==='tab'){
        const els=[...menu.querySelectorAll('button:enabled,select:enabled')].filter(el=>el.getClientRects().length);
        if(e.target===els[e.shiftKey?0:els.length-1]){consume();els[e.shiftKey?els.length-1:0].focus()}
      }
      if(!e.ctrlKey&&!e.metaKey)e.stopImmediatePropagation();
    }
  },true);
  const observer=new ResizeObserver(()=>{
    if(!active||!profile||resizePending)return;
    resizePending=requestAnimationFrame(()=>{resizePending=0;if(active&&!gesture)render()});
  });
  observer.observe(main);
  window.addEventListener('resize',()=>{if(!menu.hidden)close();if(gesture)finish(true)});
  function watchDpi(){
    const mq=matchMedia('(resolution: '+devicePixelRatio+'dppx)');
    mq.addEventListener?.('change',()=>{
      resetMotion();watchDpi();requestAnimationFrame(()=>{if(room.active)sizeLanes();else drawWave(true)});
    },{once:true});
  }
  watchDpi();
  // One-way prompter. No project data, file handles or audio graph in the
  // second window. Token + session checks close it when leaving this project.
  function snapshot(){
    const text=id=>$(id).textContent.slice(0,420);
    if(document.hidden&&state.playing)showCue();
    return {title:String(state.title||'合拍').slice(0,100),now:text('cueNow'),next:text('cueNext'),
      part:[text('cueSection'),text('cueChord'),text('cueHigh'),text('cueLow')].filter(Boolean).join('   ·   ').slice(0,280),
      status:text('roomStatus').slice(0,80),clock:mmss(state.time),live:root.dataset.stage==='live',
      count:$('countdown').hidden?'':text('countdown').slice(0,8),beat:Math.floor(beatIndex(state.time))%4,
      progress:Math.round(clamp(state.time/(state.duration||1),0,1)*1000)};
  }
  function stopCue(remote=false){
    const s=stage;if(!s)return;
    stage=null;clearInterval(s.timer);clearTimeout(s.wait);
    if(!remote&&bridge)bridge.postMessage({desk68:'close',token:s.token});
    if(popup&&!popup.closed)popup.close();popup=null;sync();
  }
  function sendCue(show=false){
    const s=stage;if(!s)return;
    if(!room.active||projects.session!==s.session||(!bridge&&(!popup||popup.closed)))return stopCue();
    const data=snapshot(),value=JSON.stringify(data);if(!show&&s.sent===value)return;s.sent=value;
    if(bridge){bridge.postMessage({desk68:show?'open':'sync',token:s.token,display:screens.cue,...data});return}
    const d=popup.document;
    for(const key of ['title','part','status','clock','now','next','count'])d.getElementById(key).textContent=data[key];
    d.getElementById('fill').style.width=data.progress/10+'%';
    d.body.style.setProperty('--accent',data.live?'#ff758b':'#c1f769');
    [...d.querySelectorAll('i')].forEach((n,i)=>n.classList.toggle('on',i===data.beat));
  }
  function showCueWindow(){
    if(stage&&(stage.session!==projects.session||!bridge&&popup?.closed))stopCue();
    if(!stage){
      if(!bridge){
        popup=window.open('about:blank','_blank','popup,width=960,height=600');
        if(!popup){toast('独立窗口被浏览器拦截，请允许弹出窗口。');return}
        const d=popup.document;d.title='合拍 · 同步提词';
        d.body.innerHTML='<style>*{box-sizing:border-box}body{margin:0;background:#10141c;color:#f4f7fd;display:flex;flex-direction:column;height:100dvh;padding:4vw 6vw;font:600 clamp(12px,2vw,24px) system-ui;overflow:hidden}header,footer{display:flex;align-items:center;gap:20px;color:#aeb8ca}#title{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}#status{margin-left:auto;color:var(--accent);white-space:nowrap}main{margin:auto;text-align:center;overflow:auto;width:100%}#now,#next,#part{overflow-wrap:anywhere}#now{font-size:clamp(23px,min(5.5vw,10vh),130px);font-weight:800;margin:.55em 0}#next{font-size:clamp(16px,min(3.4vw,6vh),82px);color:#a0abc2}#part,#count{color:var(--accent)}#count{font-size:8vh}i{width:3vw;height:6px;background:#323e50;border-radius:4px}.on,#fill{background:var(--accent)}#fill{height:6px;position:absolute;bottom:0;left:0}button{color:inherit;background:#232b38;padding:8px 12px;border:0;border-radius:7px;cursor:pointer;margin-left:auto}</style>'+
          '<header><span id="title"></span><span id="status"></span><b id="clock"></b></header><main><div id="count"></div><div id="part"></div><div id="now"></div><div id="next"></div></main><footer><i></i><i></i><i></i><i></i><button>全屏</button></footer><div id="fill"></div>';
        d.querySelector('button').onclick=()=>{if(d.fullscreenElement)d.exitFullscreen();else d.documentElement.requestFullscreen().catch(()=>{})};
      }
      stage={token:'p'+Date.now().toString(36),session:projects.session};
      stage.timer=setInterval(()=>{try{sendCue()}catch{stopCue()}},65);
      if(bridge)stage.wait=setTimeout(()=>{stopCue();toast('提词窗未响应，请重新打开。')},4000);
    }
    if(popup)popup.focus();sendCue(true);sync();
  }
  if(bridge)bridge.addEventListener('message',e=>{
    const m=e.data;if(!m?.workspace68)return;
    if(m.workspace68==='screens'&&Array.isArray(m.list)){
      for(const row of menu.querySelectorAll('[data-out68]')){
        const k=row.dataset.out68,select=row.querySelector('select');select.length=1;
        for(const item of m.list)select.add(new Option(item.label,item.id));
        select.value=screens[k];if(select.selectedIndex<0)select.selectedIndex=0;
      }
    }else if(stage&&m.token===stage.token){
      if(m.workspace68==='ready')clearTimeout(stage.wait);
      if(['closed','error'].includes(m.workspace68)){stopCue(true);if(m.workspace68==='error')toast('未能打开提词窗。')}
    }
  });
  function leave(){active=false;finish(true);close();stopCue();focus='';render()}
  window.addEventListener('pagehide',leave);
  $('panel').addEventListener('close',()=>{if(room.active&&active)sync()});
  sync();
  return {mix,gain,sync,target:k=>screens[k]||'',hasLayer:()=>!!(gesture||!menu.hidden||focus),
    enter(restored){active=true;focus='';if(!restored&&profile===2&&root.dataset.view==='studio')setConsoleView('edit');else render()},
    view(v){if(active){focus='';render()}},leave};
})();
