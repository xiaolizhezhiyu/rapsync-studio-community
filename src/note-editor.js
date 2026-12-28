// Per-clip pitch editor. Drafts across several clips form one project history
// entry. Undo inside this surface never consumes a recording or a track edit.
let noteSession=null;
const npName=n=>keyRootNames[((Math.round(n)%12)+12)%12]+(Math.floor(Math.round(n)/12)-1);
const npCents=n=>{const x=Math.round(n*100);return (x>0?'+':x<0?'−':'')+Math.abs(x)};
const npLive=(s,job=s.job)=>noteSession===s&&s.job===job&&$('panel').open&&!!$('noteEditor');
const npClock=(s,frame)=>timeText(Math.max(0,s.at+frame/s.sr));
const npOptions=s=>s.items[s.index];
const npSnapNote=(s,n,frame)=>{
  const cfg=s.cfg,sec=frame/s.sr;
  if(cfg.chord44)return npClampNote(autoToneTarget(n,{...cfg,mode:'scale'},sec));
  const part=cfg.keyMap?.findLast(r=>r.start<=sec+cfg.keyOrigin);
  return npClampNote(autoToneScaleTarget(n,autoToneRoot(part?.key||cfg.key),toneIntervals(cfg,part?.scale||cfg.scale)));
};
function npIcon(type){
  const lines={drag:'<path d="m4 3 5 17 3-7 7-3zM13 13l6 6"/>',draw:'<path d="M2 19c4-14 6 8 9-5s4-6 8-10m-2-1 4 1-1 4"/>',
    split:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8 8 12 12M8 16 20 4"/>',
    join:'<path d="M3 5v14m18-14v14M3 12h7l-3-3m3 3-3 3m14-3h-7l3 3m-3-3 3-3"/>',
    piano:'<rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="M9 4v16M15 4v16"/><path d="M8 4v9h2V4m4 0v9h2V4"/>',
    wave:'<path d="M2 13h2l2-7 3 12 3-15 3 18 3-12 2 4h2"/>',
    magnet:'<path d="M3 4h5v9a4 4 0 0 0 8 0V4h5v9a9 9 0 0 1-18 0zM3 8h5m8 0h5"/>',
    minus:'<path d="M5 12h14"/>',right:'<path d="m9 5 7 7-7 7"/>',up:'<path d="m5 15 7-7 7 7"/>',fit:'<path d="M3 4v16M21 4v16M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3"/>'};
  return lines[type]?'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">'+lines[type]+'</svg>':icon(type);
}
function npButton(id,symbol,text,title,extra=''){
  return '<button type="button" id="'+id+'" class="npBtn '+extra+'" title="'+esc(title)+'" aria-label="'+esc(title)+'">'+(symbol?npIcon(symbol):'')+(text?'<span>'+text+'</span>':'')+'</button>';
}
function npMarkup(){
  const b=npButton;
  const slider=(id,name,hint,lower,upper,step)=>'<label class="npParam" title="'+hint+'"><span>'+name+'<output id="'+id+'Read"></output></span><input type="range" id="'+id+'" min="'+lower+'" max="'+upper+'" step="'+step+'"></label>';
  return '<section id="noteEditor" aria-label="可视化修音">'+
   '<div id="npEmpty" hidden><span class="npEmblem">'+npIcon('piano')+'</span><h3>先选一条自己的录音</h3><p>录下主唱或导入独立人声后，就可以拖动音符、画滑音和微调音准。</p><p>伴奏和曲库参考轨会保持原样。</p><button id="npGo" class="primary">'+icon('mic')+(room.active?'回到录音台':'去录音台')+'</button></div>'+
   '<div id="npWorkspace">'+
   '<div class="npTop"><label class="npTake"><span>人声片段</span><select id="npTake" aria-label="选择人声片段"></select></label>'+
   '<label class="npKey"><span>调式</span><select id="npKey" aria-label="片段吸附与本轨修音调式"></select></label>'+
   '<label class="npMode"><span>本轨其他音符</span><select id="npMode" aria-label="本轨其他音符处理"><option value="local">保留原声</option><option value="scale">按调修音</option><option value="midi">键盘引导</option></select></label>'+
   '<div class="npUndo npGroup">'+b('npUndo','undo','撤回','撤回本次编辑（Ctrl + Z）')+b('npRedo','redo','重做','重做本次编辑（Ctrl + Y）')+'</div></div>'+
   '<div class="npTools"><div class="npGroup npActions" role="group" aria-label="音高工具">'+
   b('npDrag','drag','选择','拖动音高，按住 Shift 可微调音分（V）')+b('npDraw','draw','画线','按住鼠标画目标音高（P）')+b('npSplit','split','分割','点击音符拆成两段（S）')+'</div>'+
   b('npJoin','join','合并','合并所选的相邻音符（J）')+b('npSnap','magnet','调内吸附','拖动时自动吸附到调内音高，按住 Shift 暂停吸附')+
   '<span class="npPush"></span><div class="npLegend"><span>原音高</span><span>目标曲线</span></div>'+
   '<div class="npGroup npZoom">'+b('npOut','minus','','缩小时间轴')+b('npIn','plus','','放大时间轴')+b('npFit','fit','','显示整个片段')+'</div></div>'+
   '<div class="npWork"><div class="npMain">'+
   '<div class="npCanvasHost" id="npHost"><canvas id="npCanvas" tabindex="0" role="application" aria-label="音高钢琴卷帘。左右选择音符，上下移动半音，按住 Shift 微调。空格试听。"></canvas>'+
   '<div class="npShade" id="npShade" role="status"></div><span id="npTip" hidden></span></div>'+
   '<div class="npOverview"><canvas id="npOverview" aria-label="点击或拖动波形定位可见区间" title="拖动框选范围来平移视图，两侧可缩放"></canvas></div>'+
   '<div class="npUnder"><span id="npSpan"></span><span id="npGesture"></span></div></div>'+
   '<aside class="npInspector" aria-label="选中音符"><div class="npInspectorHead"><strong id="npSelLabel">音符</strong><div class="npGroup">'+b('npPrev','back','','上一个音符（←）')+b('npNext','right','','下一个音符（→）')+'</div></div>'+
   '<div class="npPitchRead"><div><small>原音</small><strong id="npActual">—</strong></div><span class="npArrow">→</span><div><small>目标</small><strong id="npTarget">—</strong></div>'+
   '<div class="npNudge">'+b('npUp','up','','升高一个半音')+b('npDown','down','','降低一个半音')+'</div></div>'+
   '<div class="npFine" id="npFineHint"></div>'+
   slider('npCents','音分微调','在目标音附近偏移，100 音分等于一个半音',-50,50,1)+
   slider('npAmount','修正力度','控制靠近目标音高的程度',0,100,1)+
   slider('npKeep','保留起伏','保留颤音和音符内的音高变化',0,100,1)+
   slider('npGlide','过渡时间','在每个音符的起止位置保留自然滑音',0,180,1)+
   '<label class="npEase44">滑音曲线<select id="npEase44" aria-label="选中音符的滑音曲线"><option value="smooth">平滑 S 形</option><option value="linear">匀速</option><option value="early">快速贴音</option><option value="late">慢入慢出</option></select></label>'+
   '<div class="npFixes">'+b('npTune','focus','对准选中','将音符的中心对准调内音高，保留原来的起伏')+
   b('npDry','wave','保留原声','让这些音符跳过自动和手动修音')+b('npReset',null,'还原选中','移除所选音符的手动修改（Delete）')+'</div></aside></div>'+
   '<div class="npMeta"><span class="npState" id="npState" role="status" aria-live="polite"></span><span class="npPush"></span>'+b('npAll',null,'全选音符','选中片段里所有音符（Ctrl + A）')+b('npClear',null,'清空本段修音','移除本片段的手动修音和分割，保留本轨默认修音')+'</div>'+
   '<footer class="npFoot"><div class="npAudition">'+b('npPlay','play','循环试听','循环试听同一句（空格）','npPlay')+
   '<div class="npGroup npAB">'+b('npA',null,'A  原声','对比未修音的人声（A）')+b('npB',null,'B  修正','对比修正后的人声（B）')+'</div>'+
   '<select id="npLoop" aria-label="试听范围"><option value="notes">选中音符</option><option value="view">当前视图</option><option value="point">从光标开始</option></select>'+
   '<label title="试听本轨现有预设与智能混音"><input type="checkbox" id="npFx">带混音</label><label><input type="checkbox" id="npBed">伴奏</label></div>'+
   '<div class="npSubmit">'+b('npCancel',null,'取消','取消并放弃这次编辑')+b('npApply',null,'应用修音','应用所有改动，可在工程中撤回','npApply')+'</div></footer></div></section>';
}
function npInfo(s,text,warn=false){
  if(!npLive(s))return;
  $('npState').textContent=text;$('npState').classList.toggle('warn',!!warn);
}
function npDirtyCount(s){return s.drafts.size}
function npMark(s){
  if(!npLive(s))return;
  $('npUndo').disabled=!s.past.length||s.loading;
  $('npRedo').disabled=!s.future.length||s.loading;
  $('npApply').disabled=!npDirtyCount(s)||s.loading;
  $('npApply').querySelector('span').textContent=npDirtyCount(s)>1?'应用 '+s.drafts.size+' 轨修改':'应用修音';
  for(const [i,option] of Array.from($('npTake').options).entries()){
    const item=s.items[i],changed=s.drafts.get(item.t)?.pieces.has(item.c.id);
    option.textContent=(changed?'●  ':'')+item.label;
  }
}
function npTrackConfig(t){
  const c=autoToneConfig(t);
  return {enabled:c.enabled,mode:c.mode,localOnly:c.localOnly||!c.enabled||!c.strength,followSong:c.followSong,key:c.key,scale:c.scale,
    speed:c.speed,strength:c.strength||92};
}
function npRead(s){
  const {t,c}=npOptions(s),draft=s.drafts.get(t),piece=draft?.pieces.get(c.id);
  s.edits=piece?.edits||npLocalEdits(c);s.cuts=piece?.cuts||npLocalCuts(c);
  s.tone=draft?.tone||npTrackConfig(t);
  npSetConfig(s);
}
function npSetConfig(s){
  const {t,c}=npOptions(s),draft={...t,autoTone:{...t.autoTone,...s.tone,enabled:true}};
  s.cfg=npClipConfig(draft,c,autoToneConfig(draft));
  const {label,scale}=autoToneKey(s.at);
  $('npKey').options[0].textContent='跟随 · '+label+(scale==='minor'?' 小调':' 大调');
  $('npKey').value=s.tone.followSong?'song':s.tone.key+'|'+s.tone.scale;
  $('npMode').value=s.tone.localOnly?'local':s.tone.mode;
}
function npRemember(s,drafts=s.drafts){
  return {drafts,index:s.index,selection:s.selection.slice(),cursor:s.cursor,left:s.left,span:s.span,top:s.top};
}
function npCommitChange(s,label,before=null){
  if(!npLive(s)||s.loading)return;
  const prev=before||npRemember(s),{t,c}=npOptions(s);
  const draft=s.drafts.get(t),pieces=new Map(draft?.pieces||[]);
  const different=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
  const saved={edits:npLocalEdits(c),cuts:npLocalCuts(c)},base=npTrackConfig(t);
  const value={edits:s.edits,cuts:s.cuts};
  const next=new Map(s.drafts);
  if(!different(value,draft?.pieces.get(c.id)||saved)&&!different(s.tone,draft?.tone||base)){
    npMark(s);npRefresh(s);return;
  }
  if(different(value,saved))pieces.set(c.id,value);else pieces.delete(c.id);
  if(pieces.size||different(s.tone,base))next.set(t,{tone:s.tone,pieces});else next.delete(t);
  s.past.push({...prev,label});if(s.past.length>72)s.past.shift();
  s.future=[];s.drafts=next;npMark(s);npRefresh(s);npPreviewChanged(s);
}
function npUndo(s,redo=false){
  const a=redo?s.future:s.past,b=redo?s.past:s.future;
  if(!a.length||s.loading||s.drag)return;
  const item=a.pop();b.push({...npRemember(s),label:item.label});s.drafts=item.drafts;
  if(item.index!==s.index){npOpenPiece(s,item.index,item);return}
  npRead(s);for(const k of ['selection','cursor','left','span','top'])s[k]=item[k];
  npRefresh(s);npMark(s);npPreviewChanged(s);
}
function npMode(s,tool){
  s.tool=tool;
  for(const [id,name] of [['npDrag','drag'],['npDraw','draw'],['npSplit','split']])$(id).setAttribute('aria-pressed',tool===name);
  $('npCanvas').dataset.tool=tool;
  $('npGesture').textContent=tool==='drag'?'上下拖动修音 · Shift 微调或多选 · 滚轮缩放':tool==='draw'?'按住画出目标音高 · 不改气声和停顿':'点击音符分割 · 拖框多选后可以合并';
}
function npChosen(s){const selected=new Set(s.selection);return s.notes.filter(n=>selected.has(n.a))}
function npSelect(s,list,reveal=false){
  s.selection=[...new Set(list.map(n=>n.a))].sort((a,b)=>a-b);
  if(reveal&&list.length){
    const n=list[0],x=(n.a+n.b)/2/s.sr,m=npGoal(s,n);
    if(x<s.left+.09*s.span||x>s.left+.91*s.span)s.left=clamp(x-s.span*.4,0,Math.max(0,s.buffer.duration-s.span));
    if(m>s.top-1||m<s.top-s.rows+2)s.top=clamp(Math.round(m+s.rows*.5),NP_MIN+s.rows-1,NP_MAX);
    s.cursor=n.a/s.sr;
  }
  npPaint(s);npInspector(s);if(s.playing&&$('npLoop').value==='notes')npPreviewChanged(s);
}
function npStep(s,by){
  if(!s.notes.length)return;
  const i=s.notes.findIndex(n=>n.a===s.selection[0]);
  npSelect(s,[s.notes[clamp(i+by,0,s.notes.length-1)]],true);
}
function npGoal(s,n){
  if(n.edit)return n.edit.kind==='dry'?n.base:n.edit.note;
  if(s.cfg.localOnly||!s.cfg.strength)return n.base;
  const a=Math.max(0,Math.ceil(n.a/s.analysis.hop-.5)),b=Math.min(s.analysis.pitch.length,Math.ceil(n.b/s.analysis.hop-.5)),values=[];
  for(let i=a;i<b;i++)if(s.curve?.[i])values.push(npMidi(s.curve[i]));
  return values.length?npMiddle(values):n.base;
}
function npRefresh(s){
  if(!s.analysis||!npLive(s))return;
  s.notes=npNoteRows(s.analysis,s.detected,s.edits,s.cuts);
  s.curve=npCurve(s.analysis,s.sr,s.cfg,s.edits).target;
  const available=new Set(s.notes.map(n=>n.a));s.selection=s.selection.filter(f=>available.has(f));
  npInspector(s);npPaint(s);
}
function npInspector(s){
  const chosen=npChosen(s),n=chosen[0],enabled=!!n,edit=n?.edit,goal=n?npGoal(s,n):0;
  const values=edit&&edit.kind!=='dry'?edit:s.defaults;
  $('npSelLabel').textContent=chosen.length>1?'已选 '+chosen.length+' 个音符':n?'选中音符':'音符参数';
  $('npActual').textContent=enabled?npName(n.base):'—';$('npTarget').textContent=enabled?npName(goal):'—';
  $('npFineHint').textContent=n?(edit?.kind==='dry'?'原声保护 · 跳过修音':npCents(n.base-Math.round(n.base))+' 音分  ·  '+Math.round((n.b-n.a)*1000/s.sr)+' ms'+(edit?.line?'  ·  手绘':'')):'在图中选择音符';
  for(const [id,val,unit] of [['npCents',enabled?Math.round(100*(goal-Math.round(goal))):0,' 音分'],['npAmount',values.amount,'%'],['npKeep',values.keep,'%'],['npGlide',values.glide,' ms']]){
    if(s.slider?.id!==id)$(id).value=val;
    $(id+'Read').textContent=(id==='npCents'&&+$(id).value>0?'+':'')+$(id).value+unit;
    rangeFill($(id));$(id).disabled=!enabled;
  }
  $('npEase44').value=values.ease44||'smooth';$('npEase44').disabled=!enabled;
  for(const id of ['npTune','npDry','npReset','npUp','npDown'])$(id).disabled=!enabled;
  $('npJoin').disabled=chosen.length<2;$('npClear').disabled=!(s.edits.length||s.cuts.length);
  $('npPrev').disabled=!s.notes.length||n===s.notes[0];$('npNext').disabled=!s.notes.length||n===s.notes.at(-1);
  $('npAll').disabled=!s.notes.length;$('npPlay').disabled=!s.analysis;
  $('npDry').setAttribute('aria-pressed',!!n&&chosen.every(x=>x.edit?.kind==='dry'));
  $('npSpan').textContent=npClock(s,s.left*s.sr)+' – '+npClock(s,(s.left+s.span)*s.sr);
  $('npSnap').setAttribute('aria-pressed',s.snap);
  if(!s.loading){
    const msg=s.notes.length?s.notes.length+' 个音符  ·  '+s.edits.length+' 处手动修改'+(s.tone.localOnly?'  ·  其余保留原声':'  ·  其余跟随'+(s.tone.mode==='midi'?'键盘':'调式')):'未检测到稳定音高，请选清晰的独唱片段。';
    const bypass=s.notes.length&&s.edits.length&&!autoToneConfig(npOptions(s).t).enabled&&hasPitchEdits(npOptions(s).t);
    npInfo(s,msg+(bypass?'  ·  本轨已旁通，应用修改后启用修音':''),!s.notes.length);
  }
}
function npSurface(el){
  const rect=el.getBoundingClientRect(),w=Math.max(2,rect.width),h=Math.max(2,rect.height),dpi=Math.min(2,devicePixelRatio||1);
  const iw=Math.round(w*dpi),ih=Math.round(h*dpi);
  if(el.width!==iw||el.height!==ih){el.width=iw;el.height=ih}
  const ctx=el.getContext('2d');ctx.setTransform(iw/w,0,0,ih/h,0,0);ctx.clearRect(0,0,w,h);
  return {ctx,w,h};
}
function npBox(ctx,x,y,w,h,r,fill,border){
  if(w<=0||h<=0)return;
  ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(w/2,h/2,r));
  if(fill){ctx.fillStyle=fill;ctx.fill()}
  if(border){ctx.strokeStyle=border;ctx.lineWidth=1;ctx.stroke()}
}
function npFormat(t,small=false){
  if(t<0)return '−'+npFormat(-t,small);
  return mmss(t)+(small?'.'+Math.min(9,Math.floor((t%1)*10+.0001)):'');
}
function npPaint(s){
  if(!s.analysis||!npLive(s))return;
  const el=$('npCanvas'),{ctx:g,w,h}=npSurface(el),p=w<540?45:59,ruler=30,row=(h-ruler)/s.rows;
  const zoom=(w-p)/s.span,x=t=>p+(t-s.left)*zoom,y=m=>ruler+(s.top-m+.5)*row;
  const end=s.left+s.span;
  const accent=getComputedStyle(el).getPropertyValue('--lime').trim()||'#c1f769';
  s.grid={w,h,p,ruler,row,zoom,x,y};
  const at=s.left+s.span*.5,keyMap=s.cfg.keyMap?.findLast(k=>k.start<=at+s.cfg.keyOrigin);
  const root=autoToneRoot(keyMap?.key||s.cfg.key),scale=toneIntervals(s.cfg,keyMap?.scale||s.cfg.scale);
  const selected=new Set(s.selection),focus=npChosen(s)[0];
  const active=focus?Math.round(npGoal(s,focus)):null;
  const text=(str,px,py,color='white',font='11px "Segoe UI",sans-serif',align='left')=>{
    g.textAlign=align;g.textBaseline='middle';g.font=font;g.fillStyle=color;g.fillText(str,px,py);
  };
  const line=(x1,y1,x2,y2,color,width=1)=>{
    g.beginPath();g.strokeStyle=color;g.lineWidth=width;g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();
  };
  g.fillStyle='#13171f';g.fillRect(0,0,w,h);
  for(let i=0;i<s.rows;i++){
    const note=s.top-i,top=ruler+i*row,k=(note+12)%12,isBlack=[1,3,6,8,10].includes(k),ok=scale.includes((note-root+120)%12);
    g.fillStyle=note===active?'#25322b':ok?(k===root?'#202630':'#1a1f28'):'#141820';
    g.fillRect(p,top,w-p,row);
    line(p,Math.round(top)+.5,w,Math.round(top)+.5,k===11?'#414958':'#ffffff0b');
    g.fillStyle=note===active?accent:isBlack?'#181d25':'#333b49';
    g.fillRect(0,Math.round(top),p-1,Math.ceil(row));
    if(isBlack&&note!==active){
      g.fillStyle='#2a313d';g.fillRect(p-11,top,10,row);
      g.fillStyle='#11141b';g.fillRect(0,top+1,p-10,Math.max(1,row-2));
    }
    line(0,Math.round(top)+.5,p-1,Math.round(top)+.5,'#0a0e1499');
    if(row>12||k===0||note===active)text(npName(note),isBlack?p*.4:p*.47,top+row/2,note===active?'#162010':k===0?'#fff':isBlack?'#909bae':'#d1d8e6',
      (k===0||note===active?'700 ':'500 ')+clamp(Math.floor(row*.58),9,12)+'px "Segoe UI",sans-serif','center');
  }
  g.fillStyle='#1b2029';g.fillRect(0,0,w,ruler-1);line(p,0,p,h,'#070c12');
  text('音高',p/2,ruler/2,'#9ca8ba','11px "Microsoft YaHei UI",sans-serif','center');
  g.save();g.beginPath();g.rect(p+1,0,w-p-1,h);g.clip();
  const inc=[.025,.05,.1,.2,.25,.5,1,2,5,10,15,20,30,60,120,240,480,960].find(x=>x*zoom>68)||1200;
  const beatSize=60/bpmAt(Math.max(0,s.at+at)),sub=beatSize*zoom>18?beatSize:inc/2;
  const anchor=clockAt(Math.max(0,s.at+at))?.anchor??state.beatOffset??0;
  const tick0=anchor+Math.floor((s.at+s.left-anchor)/sub)*sub;
  let n=0;
  for(let ts=tick0;ts<=end+s.at+.001&&n++<300;ts+=sub){
    const px=Math.round(x(ts-s.at))+.5;
    if(px<p)continue;
    const down=Math.abs(((ts-anchor)/sub)/4-Math.round((ts-anchor)/sub/4))<.001;
    line(px,ruler,px,h,down?'#ffffff16':'#ffffff0a');
  }
  for(let a=Math.ceil((s.left+s.at)/inc-.00001);a*inc<=end+s.at+.00001;a++){
    const pos=x(a*inc-s.at);
    line(pos,22,pos,30,'#6e7887');text(timeText(Math.max(0,a*inc)).slice(0,inc<.1?8:inc<1?7:5),pos+5,14,'#aab5c6','11px "Consolas",monospace');
  }
  if(room.active&&room.range){
    for(const point of room.range){const px=x(point-s.at);line(px,ruler,px,h,'#bd9aff77',1.5)}
  }
  g.save();g.beginPath();g.rect(p+1,ruler,w-p-1,h-ruler);g.clip();
  const hits=[],visible=[];
  for(const note of s.notes){
    if(note.b/s.sr<s.left||note.a/s.sr>end)continue;
    const goal=npGoal(s,note),py=y(goal),a=x(note.a/s.sr),b=x(note.b/s.sr),on=selected.has(note.a),locked=note.edit?.kind==='dry',edited=!!note.edit;
    const low=py-row*.4,height=Math.max(6,row*.8),len=Math.max(2,b-a-1.8);
    const color=on?accent:locked?'#c1a1f7':edited?'#79dfc2':'#8cabc9';
    const band=on?'#a4d85836':locked?'#c299fe25':edited?'#4fdbb32b':'#5b90c230';
    if(on){g.fillStyle='#c0fa6609';g.fillRect(a,ruler,b-a,h-ruler)}
    if(py<ruler-row/2||py>h+row/2){
      const up=py<ruler,dx=clamp((a+b)*.5,p+6,w-5);
      text(up?'▲':'▼',dx,up?ruler+7:h-7,color,'10px sans-serif','center');
      continue;
    }
    hits.push({note,x:a,y:py,w:b-a,h:height});
    npBox(g,a+1,low,len,height,Math.min(5,row*.25),band,on?color:edited?'#71d5ae91':'#779bc864');
    if(on||edited){npBox(g,a+2,low+2,2.3,Math.max(2,height-4),1,color)}
    visible.push({note,goal,py,a,b,on,locked,edited,len,color});
  }
  s.hits=hits;
  const pitchLine=(seq,color,thickness,pattern=[],difference=false)=>{
    const {hop}=s.analysis,from=Math.max(0,Math.floor(s.left*s.sr/hop)-1),to=Math.min(seq.length,Math.ceil(end*s.sr/hop)+1);
    const stride=Math.max(1,Math.floor((to-from)/(w*2)));
    g.strokeStyle=color;g.lineWidth=thickness;g.lineJoin='round';g.lineCap='round';g.setLineDash(pattern);g.beginPath();
    let last=0,lastIndex=-1;
    for(let i=from;i<to;i+=stride){
      if(!seq[i]||difference&&Math.abs(seq[i]-s.analysis.pitch[i])<.018){last=0;continue}
      const midi=npMidi(seq[i]),px=x((i+.5)*hop/s.sr),py=y(midi);
      if(!last||Math.abs(midi-last)>3.4||i-lastIndex>stride*2)g.moveTo(px,py);
      else g.lineTo(px,py);
      last=midi;lastIndex=i;
    }
    g.stroke();g.setLineDash([]);
  };
  pitchLine(s.analysis.pitch,'#77c2fb',1.65);
  pitchLine(s.curve,accent,2.05,[],true);
  for(const {note,goal,py,a,b,len,color,on,locked} of visible){
    if(len<54||row<14)continue;
    const label=(locked?'◇ ':'')+npName(goal),pos=Math.max(p+5,a+6);
    if(pos+32>b)continue;
    npBox(g,pos-2,py-6.5,locked?40:30,13,3,on?'#222f24':'#1a2330f2');
    text(label,pos+1,py+.5,color,'600 10px "Segoe UI",sans-serif');
  }
  const d=s.drag;
  if(d?.kind==='draw'&&d.points.length){
    g.strokeStyle='#f5d398';g.lineWidth=2.3;g.lineJoin='round';g.beginPath();
    d.points.forEach(([frame,m],i)=>{if(i)g.lineTo(x(frame/s.sr),y(m));else g.moveTo(x(frame/s.sr),y(m))});g.stroke();
  }
  if(d?.kind==='rect'){
    const w=Math.abs(d.x-d.ox),h=Math.abs(d.y-d.oy);
    npBox(g,Math.min(d.x,d.ox),Math.min(d.y,d.oy),w,h,3,'#b0ed6c16','#c1f76994');
  }
  g.restore();
  if(s.cursor>=s.left&&s.cursor<=end){
    const cx=x(s.cursor);line(cx,23,cx,h,'#f5f8ffe0',1);
    g.fillStyle='#f2f6ff';g.beginPath();g.moveTo(cx-5,18);g.lineTo(cx+5,18);g.lineTo(cx+5,23);g.lineTo(cx,28);g.lineTo(cx-5,23);g.fill();
  }
  g.restore();
  npOverview(s,accent);
  $('npSpan').textContent=npClock(s,s.left*s.sr)+' – '+npClock(s,(s.left+s.span)*s.sr);
}
function npOverview(s,accent){
  const {ctx:g,w,h}=npSurface($('npOverview')),b=s.buffer,duration=b.duration;
  if(!s.overview){
    const bars=1600,peaks=new Float32Array(bars),n=b.length;
    let max=.000001;
    for(let ch=0;ch<Math.min(2,b.numberOfChannels);ch++){
      const data=b.getChannelData(ch);
      for(let i=0;i<bars;i++){
        const a=Math.floor(i*n/bars),end=Math.max(a+1,Math.floor((i+1)*n/bars)),step=Math.max(1,Math.floor((end-a)/180));
        for(let k=a;k<end;k+=step)peaks[i]=Math.max(peaks[i],Math.abs(data[k]||0));
        max=Math.max(max,peaks[i]);
      }
    }
    s.overview=peaks.map(x=>Math.sqrt(x/max));
  }
  const left=s.left/duration*w,right=(s.left+s.span)/duration*w;
  g.fillStyle='#11151c';g.fillRect(0,0,w,h);
  for(let x=0;x<w;x+=2){
    const a=Math.max(1,s.overview[Math.min(s.overview.length-1,Math.floor(x/w*s.overview.length))]*h*.76);
    g.fillStyle=x<left||x>right?'#414e61':'#86abc7';g.fillRect(x,(h-a)/2,1.4,a);
  }
  npBox(g,left+.6,.75,Math.max(2,right-left-1.2),h-1.5,4,'#a6eb7111',accent);
  for(const x of [left+2,right-4])npBox(g,x,h*.29,2,h*.42,1,accent);
  g.fillStyle='#f8fafc';g.fillRect(s.cursor/duration*w,0,1,h);
  $('npOut').disabled=s.span>=b.duration-.0001;$('npIn').disabled=s.span<=Math.min(b.duration,.35)+.00001;
}
function npZoom(s,factor,pivot=.5){
  if(!s.analysis)return;
  const prev=s.span;s.span=clamp(prev*factor,Math.min(.35,s.buffer.duration),s.buffer.duration);
  s.left=clamp(s.left+(prev-s.span)*pivot,0,Math.max(0,s.buffer.duration-s.span));
  npPaint(s);
}
function npBounds(s){
  const chosen=npChosen(s),d=s.buffer.duration,mode=$('npLoop').value;
  let a=s.left,b=Math.min(d,s.left+s.span);
  if(mode==='notes'&&chosen.length){
    a=Math.max(0,chosen[0].a/s.sr-.25);b=Math.min(d,chosen.at(-1).b/s.sr+.36);
  }else if(mode==='point'){a=clamp(s.cursor,0,Math.max(0,d-.35));b=Math.min(d,a+8)}
  if(b-a>20)b=a+20;
  if(b-a<.3){a=Math.max(0,a-.15);b=Math.min(d,b+.15)}
  // Pre-roll introduced by latency compensation can lie before project zero.
  // All preview paths must crop it identically, including the dry A source.
  a=Math.max(a,-s.at);
  return {a,b};
}
function npHold(s,n,target=undefined){
  if(n.edit&&n.edit.kind!=='dry')return {...n.edit};
  const note=target??npSnapNote(s,n.base,n.a);
  return {a:n.a,b:n.b,kind:'note',note:npRound(npClampNote(note)),base:n.base,...s.defaults};
}
function npTranslate(e,note){
  const next=npRound(npClampNote(note)),delta=next-e.note;
  const copy={...e,note:next};
  if(e.line)copy.line=e.line.map(([x,y])=>[x,npRound(npClampNote(y+delta))]);
  return copy;
}
function npAdjust(s,selected,editList,change){
  const selectedStarts=new Set(selected.map(n=>n.a));
  const next=editList.filter(e=>!selectedStarts.has(e.a));
  for(const n of selected){const e=change(n);if(e)next.push(e)}
  s.edits=next.sort((a,b)=>a.a-b.a);
}
function npAction(s,what,step=0){
  if(!npLive(s)||!s.analysis||s.loading||s.drag)return;
  const list=npChosen(s),before=npRemember(s);
  if(!list.length&&what!=='clear')return;
  if(what==='clear'){s.edits=[];s.cuts=[];s.selection=[]}
  if(what==='reset')npAdjust(s,list,s.edits,()=>null);
  if(what==='dry')npAdjust(s,list,s.edits,n=>({kind:'dry',a:n.a,b:n.b}));
  if(what==='snap')npAdjust(s,list,s.edits,n=>{
    const e=npHold(s,n);return {a:n.a,b:n.b,kind:'note',base:n.base,note:npSnapNote(s,n.base,n.a),amount:e.amount,keep:e.keep,glide:e.glide,ease44:e.ease44};
  });
  if(what==='ease')npAdjust(s,list,s.edits,n=>({...npHold(s,n),ease44:$('npEase44').value}));
  if(what==='nudge')npAdjust(s,list,s.edits,n=>{
    const current=npGoal(s,n),e=npHold(s,n,current);
    return npTranslate(e,Math.abs(step)>=1?Math.round(current)+step:current+step);
  });
  if(what==='join'){
    if(list.length<2)return;
    const a=list[0].a,b=list.at(-1).b;
    if(s.notes.filter(n=>n.a>=a&&n.b<=b).length!==list.length||list.some((n,i)=>i&&n.a-list[i-1].b>s.sr*.45)){
      npInfo(s,'请选择相邻的音符，停顿超过 450 毫秒的两句请分开处理。',true);return;
    }
    const base=npPitchStats(s.analysis,a,b).base;
    const e={a,b,base,kind:'note',note:npRound(s.snap?npSnapNote(s,base,a):base),...s.defaults};
    s.edits=npReplace(s.edits,a,b,e);s.cuts=s.cuts.filter(p=>p<=a||p>=b);s.selection=[a];
  }
  npCommitChange(s,({clear:'清空本段修音',reset:'还原选中音符',dry:'保留原声',snap:'对准音高',ease:'调整滑音曲线',nudge:'调整音高',join:'合并音符'})[what],before);
  if(what==='nudge'){
    const n=npChosen(s)[0];if(!n)return;
    const goal=npGoal(s,n);
    if(goal>s.top-.25||goal<s.top-s.rows+1){s.top=clamp(Math.round(goal+s.rows/2),NP_MIN+s.rows-1,NP_MAX);npPaint(s)}
  }
}
function npSplitNote(s,n,frame){
  const a=n.a,b=n.b,min=Math.round(s.sr*.033),at=Math.round(frame/s.analysis.hop)*s.analysis.hop;
  if(at-a<min||b-at<min)return npInfo(s,'请在音符内部切开，左右至少各保留 33 毫秒。',true);
  const before=npRemember(s);
  s.cuts=[...new Set([...s.cuts,at])].sort((a,b)=>a-b);
  if(n.edit){
    const halves=[[a,at],[at,b]].map(([x,y])=>npSliceEdit(n.edit,x,y));
    s.edits=s.edits.flatMap(e=>e.a===a?halves:e);
  }
  s.selection=[at];s.cursor=at/s.sr;
  npCommitChange(s,'分割音符',before);npMode(s,'drag');
}
function npBindSliders(s){
  const ids={npCents:'cents',npAmount:'amount',npKeep:'keep',npGlide:'glide'};
  for(const [id,key] of Object.entries(ids)){
    const el=$(id);
    const start=()=>{
      if(s.slider?.id===id||s.loading)return;
      s.slider={id,prev:npRemember(s),list:npChosen(s).map(n=>({...n,goal:npGoal(s,n)})),edits:s.edits};
    };
    el.oninput=()=>{
      start();const d=s.slider;if(!d?.list.length)return;
      const val=+el.value;
      npAdjust(s,d.list,d.edits,n=>{
        const e=npHold(s,n);
        if(key==='cents')return npTranslate(e,Math.round(n.goal)+val/100);
        return {...e,[key]:val};
      });
      if(key!=='cents')s.defaults={...s.defaults,[key]:val};
      d.changed=true;npRefresh(s);npPreviewChanged(s);
    };
    el.onchange=el.onblur=()=>{
      const d=s.slider;if(!d||d.id!==id)return;s.slider=null;
      if(d.changed)npCommitChange(s,'调整音符参数',d.prev);
    };
  }
}
function npPoint(s,e){
  const rect=$('npCanvas').getBoundingClientRect(),px=e.clientX-rect.left,py=e.clientY-rect.top;
  const {w,p,h,ruler,zoom,row}=s.grid;
  const frame=clamp(Math.round((s.left+(px-p)/zoom)*s.sr),0,s.buffer.length);
  const note=clamp(s.top+.5-(py-ruler)/row,NP_MIN,NP_MAX);
  return {x:px,y:py,frame,note,inside:px>=p&&py>=ruler&&px<=w&&py<=h};
}
function npHit(s,p){
  return s.hits?.findLast(h=>p.x>=h.x-1&&p.x<h.x+h.w+1&&Math.abs(p.y-h.y)<=Math.max(h.h/2+2,6))?.note;
}
function npDrawEdit(s,d){
  const points=d.points.slice().sort((a,b)=>a[0]-b[0]);
  const line=[];
  for(const [frame,m] of points){
    const p=[frame,npRound(m)];
    if(line.length&&line.at(-1)[0]===frame)line[line.length-1]=p;
    else line.push(p);
  }
  if(line.length<2||line.at(-1)[0]-line[0][0]<s.sr*.032){npInfo(s,'按住鼠标横向画一段音高线，至少 32 毫秒。',true);return false}
  const a=line[0][0],b=line.at(-1)[0],stat=npPitchStats(s.analysis,a,b);
  if(stat.voiced<4){npInfo(s,'这段没有稳定的人声音高，请沿着蓝线附近绘制。',true);return false}
  const curve=line.length>500?Array.from({length:500},(_,i)=>line[Math.round(i*(line.length-1)/499)]):line;
  const center=npMiddle(curve.map(p=>p[1]));
  const e={kind:'line',a,b,base:stat.base,note:npRound(center),amount:100,keep:0,glide:Math.min(24,s.defaults.glide),line:curve};
  s.edits=npReplace(s.edits,a,b,e);s.selection=[a];s.cursor=a/s.sr;
  npCommitChange(s,'画音高线',d.before);return true;
}
function npBindCanvas(s){
  const el=$('npCanvas'),overview=$('npOverview'),tip=$('npTip');
  const hint=(p,msg)=>{
    tip.textContent=msg;tip.hidden=false;
    tip.style.left=clamp(p.x+12,4,Math.max(4,s.grid.w-tip.offsetWidth-7))+'px';
    tip.style.top=clamp(p.y-40,4,Math.max(4,s.grid.h-34))+'px';
  };
  el.onpointerdown=e=>{
    if(s.loading||!s.grid||s.drag||e.button>1)return;
    e.preventDefault();el.focus({preventScroll:true});
    const p=npPoint(s,e),n=npHit(s,p),before=npRemember(s);
    const d={id:e.pointerId,ox:p.x,oy:p.y,x:p.x,y:p.y,before,top:s.top,left:s.left,edits:s.edits,origin:p.frame};
    if(p.y<s.grid.ruler){
      d.kind='time';s.cursor=p.frame/s.sr;$('npLoop').value='point';npPaint(s);
    }else if(p.x<s.grid.p||e.button===1||e.altKey){
      d.kind='pan';
    }else if(s.tool==='draw'){
      d.kind='draw';d.points=[[p.frame,p.note]];tip.hidden=true;
    }else if(s.tool==='split'){
      if(n)npSplitNote(s,n,p.frame);else npInfo(s,'在想切开的音符块上单击。');return;
    }else if(n){
      d.kind='move';d.note=n;d.toggle=e.shiftKey||e.ctrlKey||e.metaKey;
      d.wasSelected=s.selection.includes(n.a);
      if(!d.wasSelected)npSelect(s,d.toggle?[...npChosen(s),n]:[n]);
      d.list=npChosen(s).map(x=>({...x,goal:npGoal(s,x)}));
      d.noteGoal=npGoal(s,n);s.cursor=n.a/s.sr;npPaint(s);
    }else{
      d.kind='rect';d.extra=e.shiftKey||e.ctrlKey||e.metaKey;
      if(!d.extra)s.selection=[];
      s.cursor=p.frame/s.sr;tip.hidden=true;npInspector(s);
    }
    s.drag=d;el.setPointerCapture(e.pointerId);npPaint(s);
  };
  el.onpointermove=e=>{
    if(s.loading||!s.grid)return;
    const p=npPoint(s,e),d=s.drag;
    if(!d){
      const note=npHit(s,p);el.style.cursor=p.y<s.grid.ruler?'ew-resize':p.x<s.grid.p||e.altKey?'grab':s.tool==='drag'?(note?'ns-resize':'crosshair'):'crosshair';
      if(note&&p.inside){
        const m=npGoal(s,note);hint(p,npName(m)+'  '+npCents(m-Math.round(m))+' 音分  ·  '+Math.round((note.b-note.a)*1000/s.sr)+' ms');
      }else tip.hidden=true;
      return;
    }
    if(d.id!==e.pointerId)return;
    d.x=p.x;d.y=p.y;const dx=p.x-d.ox,dy=p.y-d.oy;
    if(Math.hypot(dx,dy)>2)d.moved=true;
    if(d.kind==='draw'){
      const last=d.points.at(-1),next=[p.frame,p.note];
      if(d.points.length>1){
        const dir=Math.sign(last[0]-d.points[0][0]);
        if(dir>0)while(d.points.length>1&&d.points.at(-1)[0]>=p.frame)d.points.pop();
        if(dir<0)while(d.points.length>1&&d.points.at(-1)[0]<=p.frame)d.points.pop();
      }
      d.points.push(next);hint(p,npName(p.note)+' '+npCents(p.note-Math.round(p.note))+' 音分');
    }
    if(d.kind==='pan'){
      s.top=clamp(Math.round(d.top+dy/s.grid.row),NP_MIN+s.rows-1,NP_MAX);
      s.left=clamp(d.left-dx/s.grid.zoom,0,Math.max(0,s.buffer.duration-s.span));
    }
    if(d.kind==='rect'&&d.moved){
      const a=Math.min(d.ox,p.x),b=Math.max(d.ox,p.x),lo=Math.min(d.oy,p.y),hi=Math.max(d.oy,p.y);
      const hits=s.hits.filter(h=>h.x+h.w>=a&&h.x<=b&&h.y+h.h*.5>=lo&&h.y-h.h*.5<=hi);
      s.selection=[...new Set([...(d.extra?d.before.selection:[]),...hits.map(h=>h.note.a)])];
      npInspector(s);
    }
    if(d.kind==='time')s.cursor=p.frame/s.sr;
    if(d.kind==='move'&&d.moved&&Math.abs(dy)>=1){
      const fine=e.shiftKey,delta=-dy/s.grid.row*(fine ? .22 : 1),raw=d.noteGoal+delta;
      const dest=fine?npRound(raw):s.snap?npSnapNote(s,raw,d.note.a):Math.round(raw);
      const diff=dest-d.noteGoal;
      npAdjust(s,d.list,d.edits,n=>npTranslate(npHold(s,n,n.goal),n.goal+diff));d.changed=true;
      npRefresh(s);hint(p,npName(dest)+'  '+npCents(dest-Math.round(dest))+' 音分');return;
    }
    npPaint(s);
  };
  const end=(e,cancel=false)=>{
    const d=s.drag;if(!d||e.pointerId!==d.id)return;
    s.drag=null;tip.hidden=true;
    if(el.hasPointerCapture(d.id))el.releasePointerCapture(d.id);
    if(cancel){
      s.edits=d.edits;s.selection=d.before.selection;s.top=d.top;s.left=d.left;s.cursor=d.before.cursor;npRefresh(s);return;
    }
    if(d.kind==='draw'){npDrawEdit(s,d);npPaint(s);return}
    if(d.kind==='move'&&d.changed){npCommitChange(s,'拖动音高',d.before);return}
    if(d.kind==='move'&&!d.moved&&d.wasSelected&&d.toggle)s.selection=s.selection.filter(a=>a!==d.note.a);
    if(d.kind==='move'&&!d.moved&&d.wasSelected&&!d.toggle)s.selection=[d.note.a];
    if(d.kind==='rect'&&!d.moved)$('npLoop').value='point';
    if(d.kind==='move'||d.kind==='rect'&&d.moved)$('npLoop').value='notes';
    npInspector(s);npPaint(s);if(s.playing)npPreviewChanged(s);
  };
  el.onpointerup=e=>end(e);el.onpointercancel=el.onlostpointercapture=e=>end(e,true);
  el.onpointerleave=()=>{tip.hidden=true};
  el.ondblclick=e=>{if(s.tool==='drag'&&npHit(s,npPoint(s,e)))npAction(s,'snap')};
  el.onwheel=e=>{
    if(!s.grid||s.drag)return;
    e.preventDefault();const pos=npPoint(s,e);
    if(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))s.left=clamp(s.left+(e.deltaX||e.deltaY)*s.span/1300,0,Math.max(0,s.buffer.duration-s.span));
    else if(e.altKey||pos.x<s.grid.p)s.top=clamp(s.top-Math.sign(e.deltaY)*2,NP_MIN+s.rows-1,NP_MAX);
    else npZoom(s,e.deltaY>0?1.28:1/1.28,clamp((pos.x-s.grid.p)/(s.grid.w-s.grid.p),0,1));
    npPaint(s);
  };
  const fraction=e=>clamp((e.clientX-overview.getBoundingClientRect().left)/Math.max(1,overview.getBoundingClientRect().width),0,1);
  overview.onpointerdown=e=>{
    if(!s.analysis||s.loading||e.button!==0)return;e.preventDefault();
    const dur=s.buffer.duration,at=fraction(e)*dur,r=s.left+s.span,tolerance=dur*9/overview.clientWidth;
    const edge=Math.abs(at-s.left)<tolerance?'left':Math.abs(at-r)<tolerance?'right':'move';
    if(edge==='move'&&(at<s.left||at>r))s.left=clamp(at-s.span/2,0,Math.max(0,dur-s.span));
    s.pan={at,left:s.left,right:s.left+s.span,edge,id:e.pointerId};overview.setPointerCapture(e.pointerId);npPaint(s);
  };
  overview.onpointermove=e=>{
    if(!s.pan)return;
    const d=s.pan,dur=s.buffer.duration,at=fraction(e)*dur,min=Math.min(.35,dur);
    if(d.edge==='left'){s.left=clamp(at,0,d.right-min);s.span=d.right-s.left}
    else if(d.edge==='right')s.span=clamp(at-d.left,min,dur-d.left);
    else s.left=clamp(d.left+at-d.at,0,Math.max(0,dur-s.span));
    npPaint(s);
  };
  overview.onpointerup=overview.onpointercancel=overview.onlostpointercapture=()=>{s.pan=null};
}
function npSliceAudio(b,a,z){
  const n=z-a;if(!a&&n===b.length)return b;
  const out=ac.createBuffer(b.numberOfChannels,n,b.sampleRate);
  for(let c=0;c<b.numberOfChannels;c++)out.copyToChannel(b.getChannelData(c).subarray(a,z),c);
  return out;
}
function npStop(s){
  if(!s)return;
  ++s.listenTicket;clearTimeout(s.previewTimer);s.previewTimer=0;s.playing=false;s.preparing=false;
  cancelAnimationFrame(s.raf);vfReleaseNodes(s.nodes,ac.currentTime);s.nodes=null;s.preview=null;
  if(npLive(s)){
    $('npPlay').innerHTML=icon('play')+'<span>循环试听</span>';$('npPlay').setAttribute('aria-pressed','false');
    const head=$('npPlayLine');if(head)head.hidden=true;
  }
}
function npConnect(s,restart=false){
  if(!npLive(s)||!s.playing||!s.preview)return;
  const {dry,wet,bed,a,b}=s.preview,at=ac.currentTime+.025;
  if(!s.nodes||restart)s.playOrigin=at;
  const offset=Math.max(0,(at-s.playOrigin)%(b-a)),voice=s.listen==='a'?dry:wet,{t}=npOptions(s);
  const nodes=[];
  for(const [buf,level] of [[voice,s.preview.level],[bed,s.preview.bedLevel]]){
    if(!buf)continue;
    const src=ac.createBufferSource(),g=ac.createGain();src.buffer=buf;src.loop=true;
    src.connect(g);g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(level,at+.016);
    if(buf===voice)connectTrack(ac,g,bus,t);else g.connect(bus);
    src.onended=()=>{src.disconnect();g.disconnect();g._stripPan?.disconnect()};
    src.start(at,Math.min(offset,Math.max(0,buf.duration-.0001)));nodes.push({src,gain:g});
  }
  vfReleaseNodes(s.nodes,at);s.nodes=nodes;
}
function npLiveHead(s){
  if(!npLive(s)||!s.playing||!s.preview)return;
  const p=s.preview,t=p.a+Math.max(0,(ac.currentTime-s.playOrigin)%(p.b-p.a));
  if(s.grid){
    const el=$('npPlayLine'),left=s.grid.x(t);
    el.hidden=left<s.grid.p||left>s.grid.w;el.style.transform='translateX('+left+'px)';
  }
  s.raf=requestAnimationFrame(()=>npLiveHead(s));
}
function npAuditionTrack(s,buffer,startFrame){
  const {t,c}=npOptions(s);
  const sr=s.sr,fade=Math.min(Math.max(1,Math.round(sr*.002)),Math.floor(c.frames/3));
  const b=ac.createBuffer(buffer.numberOfChannels,buffer.length,sr),level=regionLevel(c),source=pieceSource(t,c);
  const left=(!c.fadeIn||c.fadeInSkip)&&(c.reverse?c.from+c.frames<source.length:c.from>0);
  const right=(!c.fadeOut||c.fadeOutSkip)&&(c.reverse?c.from>0:c.from+c.frames<source.length);
  for(let ch=0;ch<b.numberOfChannels;ch++){
    const a=buffer.getChannelData(ch),d=b.getChannelData(ch);
    for(let i=0;i<a.length;i++){
      const j=startFrame+i;
      let gain=regionGain(c,j,level);
      if(left&&j<fade)gain*=(j+1)/(fade+1);
      if(right&&c.frames-j<=fade)gain*=(c.frames-j)/(fade+1);
      d[i]=a[i]*gain;
    }
  }
  return {...t,buffer:b,offset:s.at+startFrame/sr,regions:null,_arrangement:null,autoTone:{enabled:false},gain:null};
}
async function npPreview(s){
  if(!npLive(s)||!s.analysis||!s.playing)return;
  const serial=++s.listenTicket,valid=()=>npLive(s)&&s.listenTicket===serial&&s.playing;
  const {a,b}=npBounds(s),sr=s.sr,hop=s.analysis.hop;
  if(b-a<1/sr){npStop(s);npInfo(s,'所选音符在工程起点之前，请换一段试听。',true);return}
  const w={start:s.at+a,end:s.at+b,duration:b-a},fx=$('npFx').checked;
  const beds=$('npBed').checked?vfBedTracks().filter(t=>trackIntersects(t,w.start,w.end)):[];
  try{
    s.preparing=true;
    $('npPlay').setAttribute('aria-pressed','true');
    $('npPlay').innerHTML=icon('stop')+'<span>'+(s.nodes?'停止试听':'准备中…')+'</span>';
    const monitor=ensureMonitorOutput();
    const from=Math.max(0,Math.floor((a-(fx?3:.4))*sr/hop)*hop);
    const end=Math.min(s.buffer.length,Math.ceil((b+.15)*sr/hop)*hop);
    const raw=npSliceAudio(s.buffer,from,end);
    const data={pitch:s.analysis.pitch.slice(from/hop,Math.ceil(end/hop)),hop};
    const cfg={...s.cfg,keyOrigin:s.cfg.keyOrigin+from/sr,events:s.cfg.events.map(e=>({...e,time:e.time-from/sr}))};
    const edits=npIntersect(s.edits,from,end).map(e=>npRemap(e,x=>x-from));
    const [tuned]=await Promise.all([npRenderClip(raw,data,cfg,edits),monitor]);
    if(!valid())return;
    const aTrack=npAuditionTrack(s,raw,from),bTrack=npAuditionTrack(s,tuned,from);
    const crop=t=>vfCopyInterval(t.buffer,a-from/sr,b-a);
    const [dry,wet,bed]=await Promise.all([
      fx?vfRenderSection([aTrack],w):crop(aTrack),fx?vfRenderSection([bTrack],w):crop(bTrack),
      beds.length?vfRenderSection(beds,w,fx?[bTrack]:[],true):null]);
    if(!valid())return;
    const volume=bTrack.volume>0?bTrack.volume:1,ceiling=Math.max(vfMeter(dry).peak,vfMeter(wet).peak)*volume*(bTrack.pan?Math.SQRT2:1)+(bed?vfMeter(bed).peak:0);
    const safe=Math.min(1,.92/Math.max(.0001,ceiling));
    const same=s.preview&&Math.abs(s.preview.a-a)<.001&&Math.abs(s.preview.b-b)<.001;
    s.preview={dry,wet,bed,a,b,level:safe*volume,bedLevel:safe};s.preparing=false;
    npConnect(s,!same);cancelAnimationFrame(s.raf);npLiveHead(s);
    $('npPlay').innerHTML=icon('stop')+'<span>停止试听</span>';
    if(state.muted||!state.level)npInfo(s,'总监听已静音，请先在录音台恢复音量。',true);
    else npInfo(s,'正在循环 '+npClock(s,a*sr)+' – '+npClock(s,b*sr)+'  ·  A / B 同步切换');
  }catch(e){if(valid()){npStop(s);npInfo(s,e.message||'无法试听，请检查录音台输出设备。',true)}}
}
function npPreviewChanged(s){
  if(!s.playing)return;
  ++s.listenTicket;clearTimeout(s.previewTimer);
  s.previewTimer=setTimeout(()=>npPreview(s),135);
}
function npTogglePreview(s){
  if(s.playing){npStop(s);npInspector(s);return}
  if(!s.analysis||s.loading)return;
  s.playing=true;npPreview(s);
}
function npAB(s,k){
  s.listen=k;$('npA').setAttribute('aria-pressed',k==='a');$('npB').setAttribute('aria-pressed',k==='b');
  npConnect(s);
}
function npDetach(){
  const s=noteSession;if(!s)return;
  npStop(s);s.job++;s.watcher?.disconnect();s.events.abort();noteSession=null;
}
function npReturn(s){
  const origin=s.origin,t=s.original;
  npDetach();
  if(origin==='mix')mixPanel();
  else if(origin==='track'&&t&&state.tracks.includes(t))editRoomTrack(t);
  else closePanel();
}
function npApply(s){
  if(!npLive(s)||s.loading||!s.drafts.size)return;
  try{
    const changes=[];
    for(const [t,draft] of s.drafts){
      if(!state.tracks.includes(t))throw Error('音轨已经改变，请重新打开音高编辑。');
      const current=trackPieces(t);
      const pieces=current.map(c=>{
        const patch=draft.pieces.get(c.id);if(!patch)return c;
        return npWritePiece(c,patch.edits,patch.cuts);
      });
      const explicit=t.regions||pieces.some(c=>c.pitchEdits||c.pitchCuts);
      const regions=explicit?pieces:null,has=hasPitchEdits({regions});
      const tone={...autoToneDefaults(),...t.autoTone,...draft.tone,enabled:has||!draft.tone.localOnly};
      if(!has&&tone.localOnly){tone.enabled=false;tone.localOnly=false}
      changes.push({t,regions,tone});
    }
    npStop(s);
    historyAction('编辑人声音高',()=>{
      for(const {t,regions,tone} of changes){
        if(regions&&!t.regions&&!Number.isFinite(t.clipOrigin))t.clipOrigin=t.offset;
        t.regions=regions;t.autoTone=tone;clearAutoTone(t);
        if(state.takes.some(take=>take.track===t))state.unsavedTakes=true;
      }
      room.trackDirty=true;room.liveDirty=true;
    });
    for(const {t} of changes)autoToneChanged(t);
    if(room.active)refreshRoom();
    npReturn(s);toast('已应用 '+changes.length+' 轨音高修改，干声保留，可撤回。');
  }catch(e){npInfo(s,e.message||'无法应用修音。',true)}
}
async function npOpenPiece(s,index,saved=null){
  npStop(s);const job=++s.job;
  s.buffer=null;s.index=index;s.loading=true;s.selection=[];s.edits=[];s.notes=[];s.analysis=null;s.overview=null;s.grid=null;s.hits=[];s.drag=null;s.slider=null;
  const {t,c}=npOptions(s);
  s.at=pieceStart(t,c);s.sr=t.buffer.sampleRate;
  $('npTake').value=index;$('npTip').hidden=true;$('npShade').hidden=false;$('npShade').textContent='正在分析人声音高…';
  $('npWorkspace').classList.add('npLoading');$('npPlay').disabled=true;
  $('npCanvas').getContext('2d').clearRect(0,0,$('npCanvas').width,$('npCanvas').height);
  $('npOverview').getContext('2d').clearRect(0,0,$('npOverview').width,$('npOverview').height);
  npRead(s);npMark(s);npInfo(s,'仅在本机分析，请稍候…');
  try{
    await delayTask();if(!npLive(s,job))return;
    const buffer=npClipAudio(t,c),analysis=await toneAnalysis(buffer);
    if(!npLive(s,job))return;
    s.buffer=buffer;s.analysis=analysis;s.detected=npDetect(analysis,buffer.length,s.sr);
    s.rows=19;s.span=Math.min(8.5,buffer.duration);
    const center=clamp(state.time-s.at,0,Math.max(0,buffer.duration-.05));
    const sel=room.active&&room.range&&room.range[1]>s.at&&room.range[0]<s.at+buffer.duration?room.range:null;
    let at=sel?clamp(sel[0]-s.at,0,buffer.duration):center;
    if(sel)s.span=Math.min(buffer.duration,Math.max(1,Math.min(20,sel[1]-sel[0]+.55)));
    let first=s.detected.find(n=>n.b/s.sr>=at-.02&&n.a/s.sr<at+s.span*.75);
    if(!first){first=s.detected.find(n=>n.a/s.sr>=at)||s.detected[0];if(first)at=first.a/s.sr}
    s.left=clamp(at-(sel ? .18 : s.span*.15),0,Math.max(0,buffer.duration-s.span));
    s.cursor=clamp(at,0,buffer.duration);
    const inside=s.detected.filter(n=>n.b/s.sr>s.left&&n.a/s.sr<s.left+s.span);
    const middle=npMiddle((inside.length?inside:s.detected).map(n=>n.base))||60;
    s.top=clamp(Math.round(middle+s.rows*.5),NP_MIN+s.rows-1,NP_MAX);
    s.loading=false;$('npWorkspace').classList.remove('npLoading');
    s.notes=npNoteRows(analysis,s.detected,s.edits,s.cuts);
    let pick=s.notes.find(n=>n.b/s.sr>=at&&n.a/s.sr<=at+s.span*.72)||s.notes[0];
    if(sel){
      const within=s.notes.filter(n=>n.b/s.sr+s.at>sel[0]&&n.a/s.sr+s.at<sel[1]);
      s.selection=within.map(n=>n.a);
    }
    if(!s.selection.length&&pick)s.selection=[pick.a];
    if(saved)for(const k of ['selection','cursor','left','span','top'])s[k]=saved[k];
    $('npShade').hidden=!!s.notes.length;
    $('npShade').textContent='没有检测到稳定的音高，请选择一段更清晰的独唱。';
    $('npBed').disabled=!vfBedTracks().some(x=>trackIntersects(x,s.at,s.at+buffer.duration));
    if($('npBed').disabled)$('npBed').checked=false;
    npRefresh(s);npMark(s);
  }catch(e){
    if(!npLive(s,job))return;
    s.loading=false;$('npWorkspace').classList.remove('npLoading');$('npShade').hidden=false;$('npShade').textContent='音高分析未完成。';
    npInfo(s,e.message||'请换一条人声轨道。',true);npMark(s);
  }
}
function npKeyDown(s,e){
  if(!npLive(s)||e.altKey||e.isComposing)return;
  const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
  if(e.target.matches('input,select,textarea,[contenteditable]')&&!(ctrl&&(k==='z'||k==='y')&&e.target.matches('input[type=range],select')))return;
  if(k==='escape'||!s.analysis)return;
  const actions=ctrl?{z:()=>npUndo(s,e.shiftKey),y:()=>npUndo(s,true),a:()=>npSelect(s,s.notes)}:{
    ' ':()=>npTogglePreview(s),v:()=>npMode(s,'drag'),p:()=>npMode(s,'draw'),s:()=>npMode(s,'split'),j:()=>npAction(s,'join'),
    a:()=>npAB(s,'a'),b:()=>npAB(s,'b'),delete:()=>npAction(s,'reset'),backspace:()=>npAction(s,'reset'),
    arrowleft:()=>npStep(s,-1),arrowright:()=>npStep(s,1),arrowup:()=>npAction(s,'nudge',e.shiftKey ? .1 : 1),arrowdown:()=>npAction(s,'nudge',e.shiftKey?-.1:-1),
    '+':()=>npZoom(s,1/1.5),'-':()=>npZoom(s,1.5)};
  if(!actions[k])return;
  if(k===' '&&e.target.matches('button')&&e.target.id!=='npPlay')return;
  e.stopPropagation();e.preventDefault();if(s.loading||e.repeat&&k===' ')return;
  actions[k]();
}
function openNoteEditor(t=null,origin='room'){
  if(state.recording||state.busy)return;
  pause();stopVoiceAudition();
  const items=[];
  for(const tr of state.tracks.filter(vfIsTake)){
    const list=trackPieces(tr).slice().sort((a,b)=>a.at-b.at);
    for(const [i,c] of list.entries()){
      if(!c.frames)continue;
      const name=tr.name+(list.length>1?' · '+(c.label||'片段 '+(i+1)):'');
      items.push({t:tr,c,label:name+'  ·  '+timeText(Math.max(0,pieceStart(tr,c)))});
    }
  }
  const track=t||state.tracks.find(x=>x.id===room.selectedClip?.track&&vfIsTake(x))||room.last.find(x=>items.some(y=>y.t===x))||items[0]?.t;
  const selected=items.find(x=>x.t===track&&room.selectedClip?.track===track.id&&room.selectedClip?.id===x.c.id)||
    items.find(x=>x.t===track&&pieceStart(track,x.c)<=state.time&&pieceEnd(track,x.c)>state.time)||items.find(x=>x.t===track)||items[0];
  modal('音高编辑',npMarkup(),true);
  const s=noteSession={origin,original:t,index:0,items,selection:[],notes:[],drafts:new Map(),past:[],future:[],job:0,listenTicket:0,
    defaults:{amount:95,keep:55,glide:38},snap:true,tool:'drag',events:new AbortController()};
  $('npWorkspace').hidden=!items.length;$('npEmpty').hidden=!!items.length;
  $('npGo').onclick=()=>{const active=room.active;npDetach();closePanel();if(!active)recordPanel(state.time)};
  if(!items.length)return;
  const picker=$('npTake');items.forEach((item,i)=>picker.add(new Option(item.label,String(i))));
  const key=$('npKey');key.add(new Option('跟随歌曲','song'));
  for(const [scale,name] of [['major','大调'],['minor','小调']]){
    const group=document.createElement('optgroup');group.label=name;
    for(const k of keyRootNames)group.appendChild(new Option(k+' '+name,k+'|'+scale));
    key.appendChild(group);
  }
  picker.onchange=()=>npOpenPiece(s,+picker.value);
  key.onchange=$('npMode').onchange=()=>{
    if(s.loading)return;
    const before=npRemember(s),follow=key.value==='song',pair=key.value.split('|'),mode=$('npMode').value;
    s.tone={...s.tone,enabled:true,mode:mode==='local'?s.tone.mode:mode,localOnly:mode==='local',followSong:follow,
      key:follow?autoToneKey(s.at).label:pair[0],scale:follow?autoToneKey(s.at).scale:pair[1]};
    npSetConfig(s);npCommitChange(s,'调整本轨修音方式',before);
  };
  for(const [id,mode] of [['npDrag','drag'],['npDraw','draw'],['npSplit','split']])$(id).onclick=()=>npMode(s,mode);
  for(const [id,act,by] of [['npUp','nudge',1],['npDown','nudge',-1],['npClear','clear'],['npReset','reset'],['npDry','dry'],['npTune','snap'],['npJoin','join']])$(id).onclick=()=>npAction(s,act,by);
  $('npEase44').onchange=()=>npAction(s,'ease');
  $('npSnap').onclick=()=>{s.snap=!s.snap;$('npSnap').setAttribute('aria-pressed',s.snap)};
  $('npUndo').onclick=()=>npUndo(s);$('npRedo').onclick=()=>npUndo(s,true);
  $('npPrev').onclick=()=>npStep(s,-1);$('npNext').onclick=()=>npStep(s,1);$('npAll').onclick=()=>npSelect(s,s.notes);
  $('npIn').onclick=()=>npZoom(s,1/1.55);$('npOut').onclick=()=>npZoom(s,1.55);
  $('npFit').onclick=()=>{if(!s.buffer)return;s.left=0;s.span=s.buffer.duration;npPaint(s)};
  $('npPlay').onclick=()=>npTogglePreview(s);$('npA').onclick=()=>npAB(s,'a');$('npB').onclick=()=>npAB(s,'b');
  $('npBed').onchange=$('npFx').onchange=$('npLoop').onchange=()=>npPreviewChanged(s);
  $('npCancel').onclick=()=>npReturn(s);$('npApply').onclick=()=>npApply(s);
  const marker=document.createElement('i');marker.id='npPlayLine';marker.hidden=true;$('npHost').appendChild(marker);
  document.addEventListener('keydown',e=>npKeyDown(s,e),{capture:true,signal:s.events.signal});
  npBindCanvas(s);npBindSliders(s);npMode(s,'drag');npAB(s,'b');
  s.watcher=new ResizeObserver(()=>{if(npLive(s)&&s.analysis)npPaint(s)});s.watcher.observe($('npHost'));
  npOpenPiece(s,Math.max(0,items.indexOf(selected)));
}
