'use strict';
const $ = id => document.getElementById(id);
const all = (s,root=document)=>Array.from(root.querySelectorAll(s));
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const base=f=>f.name.replace(/\.[^.]+$/,'');
const pad=n=>String(n).padStart(2,'0');
const mmss=t=>pad(Math.floor(Math.max(0,t)/60))+':'+pad(Math.floor(Math.max(0,t)%60));
const stamp=t=>{let cs=Math.round(Math.max(0,t)*100);return '['+mmss(cs/100)+'.'+pad(cs%100)+']'};
const iconPaths={
  vinyl:'<circle cx="12" cy="12" r="9.4"/><circle cx="12" cy="12" r="3.1"/><path d="M5.7 12A6.3 6.3 0 0 1 12 5.7m6.3 6.3a6.3 6.3 0 0 1-6.3 6.3"/>',
  albums:'<rect x="3" y="8" width="18" height="13" rx="2.5"/><path d="M5 5h14M8 2h8"/><circle cx="12" cy="14.5" r="3.25"/>',
  fxBox:'<rect x="2.5" y="3" width="19" height="18" rx="4"/><path d="M6 12h2l2-5 4 10 2-5h2"/>',
  focus:'<path d="M6 9V6h3m6 0h3v3M6 15v3h3m6 0h3v-3M2 12h20"/>',
  heart:'<path d="M20.4 5.8a5.35 5.35 0 0 0-7.6 0l-.8.88-.86-.88a5.36 5.36 0 0 0-7.58 7.58L12 21l8.4-7.62a5.35 5.35 0 0 0 0-7.58Z"/>',
  star:'<path d="m12 2 3.04 6.37 6.96.95-5.08 4.9 1.26 6.93L12 17.8l-6.18 3.35 1.26-6.93L2 9.32l6.96-.95Z"/>',
  search:'<circle cx="10.3" cy="10.3" r="6.9"/><path d="m15.6 15.6 5.5 5.5"/>',
  forward:'<path d="m9 5 7 7-7 7"/>',
  settings:'<circle cx="12" cy="12" r="3.2"/><path d="m9.6 4.1.7-2h3.4l.7 2 2.3 1.3 2-.4 1.8 3.1-1.45 1.6v4.6l1.45 1.6L18.7 19l-2-.4-2.3 1.3-.7 2h-3.4l-.7-2-2.3-1.3-2 .4-1.8-3.1 1.45-1.6V9.7L3.5 8.1 5.3 5l2 .4Z"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list:'<path d="M9 5h12M9 12h12M9 19h12M3 5h.5M3 12h.5M3 19h.5"/>',
  copy:'<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15 5.5A2 2 0 0 0 13 3H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1"/>',
  paste:'<rect x="8" y="3" width="8" height="4" rx="1.5"/><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M8 12h8m-8 4h6"/>',
  scissors:'<circle cx="5.5" cy="6" r="3"/><circle cx="5.5" cy="18" r="3"/><path d="m8 8 13 12M8 16 21 4"/>',
  locked:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  unlocked:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0m-4 7v3"/>',
  range:'<path d="M8 4H4v16h4M16 4h4v16h-4M8 12h8M10 9l-2 3 2 3m4-6 2 3-2 3"/>',
  back:'<path d="m14.5 5-7 7 7 7"/>',
  undo:'<path d="m9 4-6 6 6 6M3 10h11a6 6 0 0 1 6 6v3"/>',
  redo:'<path d="m15 4 6 6-6 6m6-6H10a6 6 0 0 0-6 6v3"/>',
  save:'<path d="M4 3.5h12l4.5 4.6V20a1 1 0 0 1-1 1h-15A1.5 1.5 0 0 1 3 19.5v-15a1 1 0 0 1 1-1ZM7 4v6h9V4M7 21v-7h10v7"/>',
  headphones:'<path d="M3 14v-2a9 9 0 1 1 18 0v2"/><rect x="3" y="12" width="4.8" height="9" rx="2"/><rect x="16.2" y="12" width="4.8" height="9" rx="2"/>',
  meters:'<path d="M3 9v6m4.5-9v12M12 3v18m4.5-14v10M21 9v6"/>',
  magnet:'<path d="M3 4h5v9a4 4 0 0 0 8 0V4h5v9a9 9 0 0 1-18 0zM3 8h5m8 0h5"/>',
  fit:'<path d="M3 5v14M21 5v14M6 12h12M9 9l-3 3 3 3m6-6 3 3-3 3"/>',
  minus:'<path d="M4 12h16"/>',
  rewind:'<path d="M3.5 5v14M20 5.6 8 12l12 6.4Z" fill="currentColor"/>',
  redoTake:'<path d="M3 10a9 9 0 1 1 1.7 7M3 4v6h6"/>',
  dots:'<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.75"/><circle cx="12" cy="12" r="1.75"/><circle cx="19" cy="12" r="1.75"/></g>',
  layers:'<path d="m3 7 9-4.5L21 7l-9 4.5zM3 12l9 4.5 9-4.5M3 17l9 4.5 9-4.5"/>',
  tuning:'<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',
  upload:'<path d="M12 15V3m-5 5 5-5 5 5M4 14v5c0 1 .9 2 2 2h12a2 2 0 0 0 2-2v-5"/>',
  mixer:'<path d="M5 3v10m0 4v4m7-18v4m0 4v10m7-18v9m0 4v5"/><circle cx="5" cy="15" r="2.1"/><circle cx="12" cy="9" r="2.1"/><circle cx="19" cy="14" r="2.1"/>',
  expand:'<path d="M9 4H4v5m11-5h5v5M9 20H4v-5m16 0v5h-5"/>',
  shrink:'<path d="M4 9h5V4m11 5h-5V4M4 15h5v5m11-5h-5v5"/>',
  video:'<rect x="2.5" y="5.5" width="13" height="13" rx="3"/><path d="m15.5 10 5.9-3.4v10.8L15.5 14z"/>',
  photo:'<rect x="3" y="3" width="18" height="18" rx="3.5"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="m4 18 5-5 3 3 5-6 4 4"/>',
  edit:'<path d="M12 4H6a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h11a3 3 0 0 0 3-3v-5M10 14l.7-3.6 7.5-7.5a2.1 2.1 0 0 1 3 3l-7.6 7.5z"/>',
  volume:'<path d="M3 9h4.5L13 4v16l-5.5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10.5 10.5 0 0 1 0 14"/>',
  mute:'<path d="M3 9h4.5L13 4v16l-5.5-5H3zM17 9l5 6m-5 0 5-6"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  repeat:'<path d="m15 2.5 4 4-4 4M3 12v-1a4.5 4.5 0 0 1 4.5-4.5H19M9 21.5l-4-4 4-4M21 12v1a4.5 4.5 0 0 1-4.5 4.5H5"/>',
  prev:'<path fill="currentColor" stroke="none" d="M4 5.5a1.5 1.5 0 0 1 3 0v13a1.5 1.5 0 0 1-3 0zM20 5.6v12.8q0 2.1-1.95 1L8.5 13.3q-1.85-1.3 0-2.6l9.55-6.1q1.95-1.1 1.95 1"/>',
  next:'<g transform="translate(24 0) scale(-1 1)"><path fill="currentColor" stroke="none" d="M4 5.5a1.5 1.5 0 0 1 3 0v13a1.5 1.5 0 0 1-3 0zM20 5.6v12.8q0 2.1-1.95 1L8.5 13.3q-1.85-1.3 0-2.6l9.55-6.1q1.95-1.1 1.95 1"/></g>',
  play:'<path fill="currentColor" stroke="none" d="M6 4.7q0-2.75 2.5-1.4l12 7.3q2.2 1.4 0 2.8l-12 7.3Q6 22.1 6 19.3z"/>',
  pause:'<g fill="currentColor" stroke="none"><rect x="5" y="4" width="5.1" height="16" rx="1.6"/><rect x="14" y="4" width="5.1" height="16" rx="1.6"/></g>',
  metro:'<path d="m4 20 5-16h6l1.3 4.1M17.6 13l2.4 7H4zm0 0M10 17 20 4M6 14h5"/><path d="m14.5 8.1 2.8 2.1"/>',
  folder:'<path d="M3 7V5.6C3 4.7 3.7 4 4.6 4h5L12 7h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/><path d="M9 12v3m3-4.5v6m3-4.5v3"/>',
  record:'<circle cx="12" cy="12" r="9.3" stroke-width="2"/><circle fill="currentColor" stroke="none" cx="12" cy="12" r="5"/>',
  stop:'<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
  close:'<path d="M6 6l12 12M6 18 18 6"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  music:'<path d="M9 18V6l12-3v12"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="15" rx="3" ry="2.5"/>',
  mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6"/>',
  trash:'<path d="M3 6h18m-13 0 1-3h6l1 3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>'
};
const icon=n=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+iconPaths[n]+'</svg>';
all('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i));
function btnIcon(id,n,title){
  const button=$(id);
  button.querySelector('i').innerHTML=icon(n);
  if(title){button.title=title;button.setAttribute('aria-label',title)}
}
const demo=JSON.parse($('demoData').textContent);
$('demoData').remove();
const palette=['#c2fc52','#63e7e1','#bd9aff','#ffb254','#ff809d','#7aaeff','#fff086'];
const roleNames=['主唱','和声','Ad-lib','和声高','和声低','叠唱左','叠唱右'];
const colors=new Map(roleNames.map((n,i)=>[n,palette[i]]));
function color(role){
  if(role==='伴奏')return '#e6e8ec';
  if(!colors.has(role))colors.set(role,palette[colors.size%palette.length]);
  return colors.get(role);
}
const state={title:'新建录音',artist:'本地录音',bpm:96,time:0,duration:180,playing:false,rate:1,level:.78,muted:false,key:null,scale:null,keySource:'auto',keyConfidence:0,keyMap65:null,
  tracks:[],mixScenes:[],raw:demo.lyrics,groups:[],shown:[],filter:'',active:-2,loop:false,metro:false,recording:null,cam:null,takes:[],busy:false,demo:false};
let toastHandle;
function toast(s){
  clearTimeout(toastHandle);$('toast').textContent=s;$('toast').hidden=false;
  toastHandle=setTimeout(()=>$('toast').hidden=true,3000);
}
function modal(title,content,wide=false){
  if($('score68'))scoreClose68();
  if($('camStudio'))camPanelDetach();
  if($('polishStudio'))vpDetach();
  if($('automationStudio'))auDetach();
  if($('voiceColorStudio'))vcDetach();
  if($('creativeStudio'))creativeDetach();
  if($('lab45'))labDetach45();
  if($('vocal49Studio'))vocal49Detach();
  if($('studio50'))closeStudio50();
  if($('mix40Studio'))mix40Detach();
  if($('producer42'))producer42Detach();
  if($('noteEditor'))npDetach();
  if($('voiceFitStudio'))detachVoiceFit();
  if($('rackStudio')||$('rackOverview'))detachRackSurface();
  $('rates').hidden=true;
  $('panel').classList.toggle('wide',wide);
  $('panelName').textContent=title;
  $('panelContent').innerHTML=content;
  $('panelHistory').hidden=!$('tracks')&&!$('pluginChain')&&!$('rackStudio')&&!$('vocalEditor');
  if(!$('panelHistory').hidden)historyUpdateUI();
  $('panelContent').scrollTop=0;
  if(!$('panel').open)$('panel').showModal();
  $('close').focus({preventScroll:true});
}
function closePanel(){if(!state.busy)$('panel').close()}
$('close').onclick=closePanel;
$('panel').oncancel=e=>{if(state.busy)e.preventDefault()};
$('panel').onclose=()=>{
  if(!$('panel').open){
    if($('score68'))scoreClose68();
    if($('camStudio'))camPanelDetach();
    if($('polishStudio'))vpDetach();
    if($('automationStudio'))auDetach();
    if($('voiceColorStudio'))vcDetach();
    if($('creativeStudio'))creativeDetach();
    if($('lab45'))labDetach45();
    if($('vocal49Studio'))vocal49Detach();
    if($('studio50'))closeStudio50();
    if($('mix40Studio'))mix40Detach();
    if($('producer42'))producer42Detach();
    if($('noteEditor'))npDetach();
    if($('voiceFitStudio'))detachVoiceFit();
    if($('rackStudio')||$('rackOverview'))detachRackSurface();
    $('panelContent').replaceChildren();
  }
};
$('panel').onclick=e=>{if(e.target===$('panel')){
  let r=e.target.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) closePanel();
}};
function fail(message){if($('err'))$('err').textContent=message;else toast(message)}
function rangeFill(el){el.style.setProperty('--v',((el.value-el.min)/(el.max-el.min)*100)+'%')}
function download(blob,filename){
  const name=filename.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_');
  if(nativeDesktop)return windowsSound.saveFile(blob,name);
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  return true;
}
async function textFile(file){
  if(file.size>2097152)throw Error('歌词文件超过 2 MB，请检查文件。');
  const buf=await file.arrayBuffer();
  try {return new TextDecoder('utf-8',{fatal:true}).decode(buf)}
  catch{return new TextDecoder('gb18030').decode(buf)}
}
function parseLyrics(raw,duration){
  const timed=[],plain=[];
  const off=Number(raw.match(/\[offset:\s*([+-]?\d+)\s*\]/i)?.[1]||0)/1000;
  let invalid=0;
  for(const row of raw.replace(/^\uFEFF/,'').split(/\r?\n/)){
    const line=row.trim();
    if(!line||line.startsWith(';')||/^\[(ar|ti|al|by|offset|length|re|ve):/i.test(line))continue;
    const re=/\[(\d{1,4}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
    const tags=[...line.matchAll(re)];
    if(!tags.length && /^\[\d+[:.]/.test(line))throw Error('有无法识别的时间，请用 [分:秒.百分秒]。');
    let str=line.replace(re,'').trim();
    const part=str.match(/^(?:\[([^\[\]]{1,20})\]|【([^】]{1,20})】|([^：:]{1,12})[:：])\s*/);
    const role=(part?(part[1]||part[2]||part[3]).trim():'')||'主唱';
    const text=str.slice(part?.[0].length||0).trim();
    if(/^（在这里粘贴本[句曲]歌词）$/.test(text))continue;
    if(!text)continue;
    if(text.length>500)throw Error('单句过长，请将歌词拆行后重试。');
    if(!tags.length){plain.push({role,text});continue}
    for(const tag of tags){
      if(Number(tag[2])>=60)throw Error('时间标签中的秒数需小于 60。');
      const time=Math.max(0,Number(tag[1])*60+Number(tag[2])+Number('0.'+(tag[3]||'0'))+off);
      if(time>=duration){invalid++;continue}
      timed.push({time,role,text});
    }
  }
  if((invalid||timed.length)&&plain.length)throw Error('有的句子缺少时间。请给每行加时间，或全部使用纯文本。');
  if(invalid&&!timed.length)throw Error('歌词时间都在歌曲结束之后，请检查时间。');
  if(timed.length+plain.length>4500)throw Error('歌词太长，请将内容控制在 4500 行以内。');
  if(plain.length)plain.forEach((p,i)=>timed.push({...p,time:duration*i/plain.length}));
  timed.sort((a,b)=>a.time-b.time);
  const groups=[];
  for(const t of timed){
    const last=groups.at(-1);
    if(last&&Math.abs(last.time-t.time)<.001)last.parts.push(t);
    else groups.push({time:t.time,parts:[t]});
  }
  return groups;
}
function toLRC(groups,offset=0){return groups.flatMap(g=>g.parts.map(v=>stamp(g.time+offset)+'['+v.role+']'+v.text)).join('\n')}
function lyricRoles(){return [...new Set(state.groups.flatMap(g=>g.parts.map(v=>v.role)))]}
function lineAt(time,list=state.shown){
  let l=-1,r=list.length;
  while(l+1<r){const m=(l+r)>>1;if(list[m].time<=time+.0001)l=m;else r=m}
  return l;
}
function showLyrics(){
  const roles=lyricRoles();
  if(!roles.includes(state.filter)) state.filter='';
  $('roles').innerHTML=['',...roles].map((role,i)=>'<button class="role '+(state.filter===role?'selected':'')+'" aria-pressed="'+(state.filter===role)+'" data-role="'+i+'">'+(role?'<span class="pip" style="--c:'+color(role)+'"></span>'+esc(role):'全部声部')+'</button>').join('');
  all('.role').forEach((el,i)=>el.onclick=()=>{
    if(state.recording)return;
    state.filter=roles[i-1]||'';state.loop=false;paintLoop();showLyrics();
    all('.role')[i]?.scrollIntoView({block:'nearest',inline:'nearest'});
  });
  state.shown=state.groups.map(g=>({time:g.time,parts:g.parts.filter(p=>!state.filter||p.role===state.filter)})).filter(g=>g.parts.length);
  const html=state.shown.map((g,i)=>{
    const primary=g.parts[0];
    const words=g.parts.map((p,k)=>'<span class="word '+(k?'harmony':'mainText')+'" style="--c:'+color(p.role)+'" title="'+esc(p.role)+'">'+(k?'('+esc(p.text)+')':esc(p.text))+'</span>').join('');
    return '<button class="lyric" tabindex="-1" style="--c:'+color(primary.role)+'" data-line="'+i+'"><time class="lineTime" aria-hidden="true">'+mmss(g.time)+'</time><span class="eq"><b></b><b></b><b></b><b></b></span><span class="words">'+words+'</span></button>';
  }).join('');
  const blank=state.freeTimeline&&!state.raw&&!state.takes.length&&state.tracks.every(t=>t.blank);
  $('lyricList').innerHTML=html||(blank?
    '<div class="empty"><strong>从伴奏或人声开始</strong><button class="primary" id="welcomeImport">'+icon('upload')+'导入本地歌曲</button><button class="secondary" id="welcomeRecord">'+icon('record')+'进入录音台</button></div>':
    '<div class="empty"><strong>为这首歌添加歌词</strong><button class="secondary" id="emptyEdit">'+icon('edit')+'导入或粘贴歌词</button></div>');
  if($('welcomeImport'))$('welcomeImport').onclick=()=>$('importBtn').click();
  if($('welcomeRecord'))$('welcomeRecord').onclick=()=>$('railRecord').click();
  if($('emptyEdit'))$('emptyEdit').onclick=editLyrics;
  state.active=-2;focusLine(true);
}
function centerLine(){
  const list=$('lyricList'),row=list.children[Math.max(state.active,0)];
  if(row){
    const h=$('lyrics').clientHeight;
    const anchor=state.shown.length>3?Math.min(.495,.205+Math.max(0,state.active)*.145):.495;
    list.style.transform='translateY('+Math.round(Math.max(h*anchor,Math.min(h*.5,row.offsetHeight*.55+8))-row.offsetTop-row.offsetHeight*.5)+'px)';
  }
}
function focusLine(force=false){
  const idx=lineAt(state.time);
  if(idx===state.active&&!force)return;
  const list=$('lyricList'),prev=state.active;
  list.classList.toggle('jump',force||Math.abs(prev-idx)>3);
  state.active=idx;
  if(state.shown.length){
    const change=new Set([prev-1,prev,prev+1,idx-1,idx,idx+1]);
    if(force||prev===-2)for(let i=0;i<state.shown.length;i++)change.add(i);
    for(const i of change){
      const row=list.children[i];if(!row)continue;
      row.className='lyric '+(i===idx?'active':Math.abs(i-idx)===1?'near':Math.abs(i-idx)>2?'far':'');
    }
    for(const i of [prev-2,prev+2,idx-2,idx+2])if(i>=0&&list.children[i]&&Math.abs(i-idx)>=2)list.children[i].className='lyric '+(Math.abs(i-idx)>2?'far':'');
  }
  centerLine();
}
$('lyricList').onclick=e=>{const item=e.target.closest('.lyric');if(item&&!state.recording)seek(state.shown[+item.dataset.line].time)};
let scrollAt=0,swipeY=0;
$('lyrics').addEventListener('wheel',e=>{
  e.preventDefault();if(Math.abs(e.deltaY)<6||performance.now()-scrollAt<220)return;
  scrollAt=performance.now();stepLine(Math.sign(e.deltaY));
},{passive:false});
$('lyrics').addEventListener('touchstart',e=>swipeY=e.touches[0].clientY,{passive:true});
$('lyrics').addEventListener('touchend',e=>{const d=swipeY-e.changedTouches[0].clientY;if(Math.abs(d)>30)stepLine(Math.sign(d))});
new ResizeObserver(centerLine).observe($('lyrics'));
new ResizeObserver(centerLine).observe($('lyricList'));
