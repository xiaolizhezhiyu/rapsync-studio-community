// All edits render into a fresh clip source. A cancelled job never writes a
// partial arrangement. Existing take PCM, clipboard and undo remain shared.
function folderName50(v){
  return typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,32).replace(/[\ud800-\udbff]$/,'').trim():'';
}
function editReady46(t){
  return !!t&&state.tracks.includes(t)&&!state.busy&&!state.recording&&!room.editDrag&&!editLocked(t);
}
function editMarkup46(t){
  if(!t)return '<p class="edEmpty46">请先选择一条轨道。</p>';
  const parts=trackPieces(t),range=vfSelection(),has=range&&trackIntersects(t,range.start,range.end);
  const pick=getClipSelection(),chosen=(pick?.t===t&&pick.c)||pieceAt(t,state.time)||parts[0];
  const folders=[...new Set(state.tracks.map(x=>folderName50(x.folder50)).filter(Boolean))];
  const name=folderName50(t.folder50),options=parts.map((c,i)=>
    '<option value="'+c.id+'" '+(chosen?.id===c.id?'selected':'')+'>'+esc((i+1)+' · '+(c.label||t.name)+' · '+timeText(pieceStart(t,c))+' – '+timeText(pieceEnd(t,c)))+'</option>').join('');
  const effects=labNames45.map(k=>'<option value="'+k+'">'+esc(labTypes45[k][0])+'</option>').join('')+
    labPresetList45().map((p,i)=>'<option value="saved:'+i+'">'+esc('配方 · '+p.name)+'</option>').join('');
  const channels=state.tracks.map(x=>{
    const locked=editLocked(x),group=folderName50(x.folder50);
    return '<label class="edLane46"><input type="checkbox" data-ed-lane="'+x.id+'" '+(locked?'disabled ':x===t||name&&group===name?'checked ':'')+'>'+
      '<span>'+esc(x.name)+'</span><small>'+esc(locked?'锁定':group||x.role)+'</small></label>';
  }).join('');
  return '<section id="edit46" class="edRoot46" data-ed-track="'+t.id+'">'+
    '<section class="edBlock46"><header><b>片段编辑</b><small>'+esc(editLocked(t)?'当前轨已锁定':parts.length?parts.length+' 个片段 · 源文件保留':'轨道为空')+'</small></header>'+
    '<fieldset id="edTools46" '+(!parts.length||editLocked(t)?'disabled':'')+'>'+
    '<div class="edRow46"><select id="edScope46" aria-label="编辑范围"><option value="clip">单个片段</option>'+
      (has?'<option value="range" selected>时间线选区 · '+timeText(range.start)+' – '+timeText(range.end)+'</option>':'')+
      '</select><select id="edPiece46" aria-label="目标片段" '+(has?'disabled':'')+'>'+options+'</select></div>'+
    '<div class="edOverview46" '+(parts.length?'':'hidden')+'><svg id="edTrace46" viewBox="0 0 480 66" preserveAspectRatio="none" aria-hidden="true"></svg>'+
      '<div><small id="edSourceTime46"></small><small id="edTargetTime46"></small></div></div>'+
    '<div class="edRow46"><select id="edFX46" aria-label="片段效果器">'+effects+'</select>'+
      '<label>干湿比 <input id="edWet46" type="number" min="1" max="100" value="80" step="1"> %</label>'+
      '<button id="edApplyFX46" class="chip">应用片段 FX</button></div>'+
    '<div class="edRow46"><label>目标时长 <input id="edRatio46" type="number" value="110" min="50" max="200" step="1"> %</label>'+
      '<label><input type="checkbox" id="edRipple46" checked> 后续片段跟随</label><button id="edStretch46" class="chip">保音高拉伸</button></div>'+
    '<div class="edRow46"><button id="edCross46" class="chip">交叠处交叉淡化</button><small id="edInfo46"></small></div>'+
    '</fieldset><div class="edProgress46" hidden><progress max="1" value="0"></progress><button id="edCancel46" class="chip">取消处理</button></div></section>'+
    '<section class="edBlock46"><header><b>轨道文件夹</b><small id="edCount46"></small></header>'+
    '<fieldset id="edGroupTools46"><div class="edRow46"><select id="edFolder46" aria-label="选择文件夹"><option value="">手动勾选</option>'+
      folders.map(n=>'<option value="'+esc(n)+'" '+(name===n?'selected':'')+'>'+esc(n)+'</option>').join('')+
    '</select><input id="edName46" type="text" maxlength="32" placeholder="文件夹名称" aria-label="文件夹名称" value="'+esc(name)+'">'+
      '<button id="edJoin46" class="chip">移入文件夹</button><button id="edLeave46" class="chip">移出</button></div>'+
    '<div class="edTracks46">'+channels+'</div>'+
    '<div class="edRow46"><label>音量变化 <input type="number" min="-24" max="12" step=".5" value="0" id="edDb46"> dB</label>'+
      '<label>声像偏移 <input type="number" min="-100" max="100" step="1" value="0" id="edPan46"></label>'+
      '<button class="chip" id="edMix46">批量调音</button></div>'+
    '<div class="edRow46"><select id="edTone46" aria-label="批量修音预设"><option value="off">关闭自动修音</option>'+toneOptions(tonePresets)+'</select>'+
      '<button id="edTune46" class="chip">批量修音</button><button id="edMute46" class="chip">静音</button><button id="edHear46" class="chip">取消静音</button></div></fieldset></section></section>';
}
function editRange46(t,id,scope){
  const parts=trackPieces(t),sr=t.buffer.sampleRate,c=parts.find(x=>x.id===id);
  const w=scope==='range'?vfSelection():null;
  if(scope==='range'&&!w)throw Error('请在录音台时间尺上拖选范围。');
  if(!w&&!c)throw Error('请选择一个有效片段。');
  const a=w?Math.round((w.start-t.offset)*sr):c.at,b=w?Math.round((w.end-t.offset)*sr):c.at+c.frames;
  const list=w?parts.filter(p=>p.at<b&&p.at+p.frames>a):[c];
  if(!list.length||b<=a)throw Error('当前选区未覆盖本轨片段。');
  return {parts,a,b,sr,id,all:!!w,list};
}
// Draw just the chosen source interval. Sampling the clip buffers directly
// avoids a full-track allocation and stays bounded on long multitrack songs.
function editTrace46(t,plan){
  const {a,b,sr,list}=plan,n=240,peak=new Float32Array(n),span=b-a;
  let level=.001;
  const budget=Math.min(28,Math.max(1,Math.floor(32000/(n*list.length))));
  for(const c of list){
    const src=pieceSource(t,c),left=src.getChannelData(0),right=src.numberOfChannels>1?src.getChannelData(1):left;
    const lo=Math.max(0,Math.floor(n*(c.at-a)/span)),hi=Math.min(n,Math.ceil(n*(c.at+c.frames-a)/span));
    for(let k=lo;k<hi;k++){
      const start=Math.max(0,Math.floor(a-c.at+span*k/n)),end=Math.min(c.frames,Math.ceil(a-c.at+span*(k+1)/n));
      const hop=Math.max(1,Math.ceil((end-start)/budget));
      for(let j=start;j<end;j+=hop){
        const at=c.from+(c.reverse?c.frames-j-1:j);
        peak[k]=Math.max(peak[k],Math.abs(left[at]),Math.abs(right[at]));
      }
      level=Math.max(level,peak[k]);
    }
  }
  const shape=Array.from(peak,(v,i)=>{
    const h=(v*28/level).toFixed(1);
    return 'M'+(2*i+1)+' '+(31-h)+'v'+(2*h);
  }).join('');
  $('edTrace46').innerHTML='<path stroke="#ffffff1f" d="M0 31h480M120 0v62M240 0v62M360 0v62"/>'+
    '<path stroke="#99deda" stroke-width="1.35" d="'+shape+'"/><path stroke="#c4f454" stroke-width="2" d="M1 0v62M479 0v62"/>';
  $('edSourceTime46').textContent=timeText(t.offset+a/sr)+' – '+timeText(t.offset+b/sr);
}
function editCross46(plan){
  const p=[...plan.parts].sort((a,b)=>a.at-b.at||a.id-b.id),pairs=[];
  let prior=-Infinity;
  for(let i=1;i<p.length;i++){
    const a=p[i-1],b=p[i],end=a.at+a.frames,overlap=end-b.at;
    // A pair must have a clear incoming and outgoing side. A third take in
    // the overlap or a nested insert would need two independent envelopes.
    if(a.at<b.at&&overlap>1&&end<b.at+b.frames&&prior<=b.at&&(!p[i+1]||p[i+1].at>=end)&&
      (plan.all?b.at>=plan.a&&end<=plan.b:a.id===plan.id||b.id===plan.id)){
      pairs.push([a.id,b.id,overlap-1]);
    }
    prior=Math.max(prior,end);
  }
  if(!pairs.length)throw Error('需要两个首尾交叠的片段。选区须覆盖完整交叠处，嵌套或三轨重叠请先整理。');
  const out=new Map(plan.parts.map(c=>[c.id,{...c}]));
  for(const [a,b,n] of pairs){
    const left=out.get(a),right=out.get(b);
    left.fadeOut=right.fadeIn=n;delete left.fadeOutSkip;delete right.fadeInSkip;
    delete left.fadeOutCurve;delete right.fadeInCurve;
  }
  return {parts:[...out.values()],id:pairs[0][1],count:pairs.length,delta:0};
}
function editRaw46(t,c){
  const input=pieceSource(t,c);
  if(input.numberOfChannels>2)throw Error('片段处理支持单声道或立体声。');
  const out=ac.createBuffer(input.numberOfChannels,c.frames,input.sampleRate);
  for(let i=0;i<out.numberOfChannels;i++){
    const dst=out.getChannelData(i);dst.set(input.getChannelData(i).subarray(c.from,c.from+c.frames));
    if(c.reverse)dst.reverse();
  }
  return out;
}
function editSource46(c,source,label){
  const frames=source.length,scale=f=>Math.round(f*frames/c.frames);
  const part={...c,source,frames,from:0,label:Array.from((c.label?c.label+' · ':'')+label).slice(0,32).join('')};
  delete part.reverse;delete part.pitchEdits;delete part.pitchCuts;
  const cuts=npSafeCuts(npLocalCuts(c).map(scale),frames);
  const edits=npSafeEdits(npLocalEdits(c).map(e=>npRemap(e,scale)),frames);
  if(edits.length)part.pitchEdits=edits;
  if(cuts.length)part.pitchCuts=cuts;
  for(const k of ['fadeIn','fadeOut','fadeInSkip','fadeOutSkip'])if(part[k]!=null)part[k]=scale(part[k]);
  return part;
}
// Stereo-linked waveform similarity overlap-add. Choose one alignment on
// the channel with most energy so antiphase microphones don't cancel out.
async function editWSOLA46(input,sr,frames,tick){
  const n=input[0].length;
  if(frames===n)return input.map(x=>x.slice());
  if(n<8||frames<8)throw Error('选段太短，无法保留音高。');
  const out=input.map(()=>new Float32Array(frames));
  const hop=Math.max(2,Math.min(Math.round(sr*.022),Math.floor(Math.min(n,frames)/3)));
  const window=2*hop,search=Math.min(Math.round(.012*sr),Math.floor(hop*.65)),rise=new Float32Array(hop);
  for(let i=0;i<hop;i++)rise[i]=.5-.5*Math.cos(Math.PI*i/(hop-1));
  let ref=0,peak=-1;
  input.forEach((x,c)=>{
    let p=0;for(let i=0;i<x.length;i+=11)p+=x[i]*x[i];
    if(p>peak){peak=p;ref=c}
    out[c].set(x.subarray(0,window));
  });
  const x=input[ref],y=out[ref],step=Math.max(1,Math.round(sr/8000));
  const coarse=Math.max(1,Math.round(sr/9000));
  const score=(at,base,goal)=>{
    let xy=0,xx=0,yy=0;
    for(let j=0;j<hop;j+=step){
      const a=x[base+j],b=y[at+j];xy+=a*b;xx+=a*a;yy+=b*b;
    }
    return xy/Math.sqrt(1e-14+xx*yy)-.075*((base-goal)/Math.max(1,search))**2;
  };
  for(let at=hop,count=0;at+hop<frames;at+=hop,count++){
    const size=Math.min(window,frames-at),goal=Math.max(0,Math.min(n-size,Math.round(at*(n-hop)/(frames-hop))));
    const lo=Math.max(0,goal-search),hi=Math.min(n-size,goal+search);
    let chosen=goal,best=score(at,goal,goal);
    const probe=pos=>{const value=score(at,pos,goal);if(value>best){best=value;chosen=pos}};
    for(let pos=lo;pos<=hi;pos+=coarse)probe(pos);
    const center=chosen;
    for(let pos=Math.max(lo,center-coarse);pos<=Math.min(hi,center+coarse);pos++)probe(pos);
    for(let ch=0;ch<input.length;ch++){
      const a=input[ch],dest=out[ch];
      for(let j=0;j<hop;j++)dest[at+j]+=(a[chosen+j]-dest[at+j])*rise[j];
      dest.set(a.subarray(chosen+hop,chosen+size),at+hop);
    }
    if(!(count%12))await tick(at/frames);
  }
  // Reconnect to the source's actual end on an internal cut.
  const edge=Math.min(hop,Math.ceil(.006*sr));
  for(let ch=0;ch<out.length;ch++)for(let j=0;j<edge;j++){
    const k=frames-1-j,v=out[ch][k],a=.5+.5*Math.cos(Math.PI*j/edge);
    out[ch][k]=v+(input[ch][n-1-j]-v)*a;
  }
  await tick(1);return out;
}
async function editStretch46(raw,frames,signal,notify){
  const sr=raw.sampleRate,copy=()=>Array.from({length:raw.numberOfChannels},(_,i)=>raw.getChannelData(i).slice());
  const cancel=()=>new DOMException('处理已取消','AbortError');
  if(signal.aborted)throw cancel();
  let result=null;
  if(typeof Worker==='function'&&typeof URL.createObjectURL==='function'){
    const source=editWSOLA46.toString()+
      '\nself.onmessage=async({data})=>{try{const output=await editWSOLA46(data.input,data.sr,data.frames,async p=>self.postMessage({p}));self.postMessage({output},output.map(x=>x.buffer))}catch(e){self.postMessage({error:e.message})}}';
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    let worker,stop;
    try{
      worker=new Worker(url);
      result=await new Promise((resolve,reject)=>{
        stop=()=>reject(cancel());
        signal.addEventListener('abort',stop,{once:true});
        worker.onmessage=({data})=>{if(data.error)reject(Error(data.error));else if(data.output)resolve(data.output);else notify(data.p)};
        worker.onerror=e=>{e.preventDefault();reject(Error(e.message||'无法启动拉伸处理线程。'))};
        worker.onmessageerror=()=>reject(Error('拉伸处理返回格式错误。'));
        const input=copy();worker.postMessage({input,sr,frames},input.map(x=>x.buffer));
      });
    }catch(e){if(worker||signal.aborted)throw e}
    finally{if(stop)signal.removeEventListener('abort',stop);worker?.terminate();URL.revokeObjectURL(url)}
  }
  if(!result)result=await editWSOLA46(copy(),sr,frames,async p=>{if(signal.aborted)throw cancel();notify(p);await toneYield()});
  if(signal.aborted)throw cancel();
  const output=ac.createBuffer(result.length,frames,sr);
  result.forEach((x,i)=>output.copyToChannel(x,i));
  return output;
}
function editEdges46(src,out,wet,part){
  const n=out.length,edge=Math.max(2,Math.min(Math.round(.004*out.sampleRate),Math.floor(n/4)));
  // A partial fade can be longer than the newly rendered source. Bake that
  // envelope alone to avoid changing its phase on project validation.
  const fade={frames:n};
  for(const k of ['fadeIn','fadeOut'])if(part[k]>n||part[k+'Skip']){
    fade[k]=part[k];fade[k+'Skip']=part[k+'Skip'];delete part[k];delete part[k+'Skip'];
  }
  for(let ch=0;ch<out.numberOfChannels;ch++){
    const a=src.getChannelData(Math.min(ch,src.numberOfChannels-1)),dest=out.getChannelData(ch);
    for(let i=0;i<n;i++){
      if(wet!=null){
        const g=Math.min(1,i/edge,(n-1-i)/edge)*wet;
        dest[i]=a[i]+(dest[i]-a[i])*g;
      }
      if(fade.fadeIn||fade.fadeOut)dest[i]*=regionGain(fade,i,1);
    }
  }
}
async function editRender46(t,plan,settings,signal,notify){
  const {parts,a,b,sr,list}=plan,stretch=settings.kind==='stretch',ratio=stretch?settings.ratio:1;
  if(!Number.isFinite(ratio)||ratio<.5||ratio>2||stretch&&ratio===1)throw Error('目标时长可设为 50% 至 200%，请调整到不同于 100% 的值。');
  if(!stretch&&(!settings.recipe?.units?.some(d=>d.on)||!(settings.wet>0&&settings.wet<=1)))throw Error('请选择启用的效果，干湿比应在 1% 到 100% 之间。');
  const target=new Set(list.map(c=>c.id)),delta=Math.round((b-a)*ratio)-(b-a);
  const warp=x=>a+Math.round((x-a)*ratio);
  const slices=list.map(c=>regionSlice(c,Math.max(0,a-c.at),Math.min(c.frames,b-c.at)));
  const budget=slices.reduce((n,c)=>n+c.frames,0),min=sr*(stretch?.06:.02);
  if(slices.some(c=>c.frames<min))throw Error(stretch?'请将每个待拉伸片段选到至少 60 毫秒。':'选区内含不足 20 毫秒的片段，请稍微调整边界。');
  if(budget>sr*60||slices.length>128)throw Error('一次最多处理 60 秒或 128 个片段，请缩短选区。');
  const next=[],work=[];
  let serial=nextPieceNumber(parts),chosen=null;
  for(const c of parts){
    const end=c.at+c.frames;
    if(!target.has(c.id)){
      next.push(stretch&&settings.ripple&&c.at>=b?{...c,at:c.at+delta}:c);
      continue;
    }
    const lo=Math.max(c.at,a),hi=Math.min(end,b);
    if(c.at<lo)next.push({...regionSlice(c,0,lo-c.at),id:serial++});
    const cut=regionSlice(c,lo-c.at,hi-c.at),at=warp(lo),frames=warp(hi)-at;
    if(chosen===null||c.id===plan.id)chosen=c.id;
    work.push({cut,at,frames});
    if(end>hi)next.push({...regionSlice(c,hi-c.at,c.frames),id:serial++,at:warp(hi)});
  }
  if(next.length+work.length>10000||serial>2**31+1)throw Error('片段数量过多，请减少后重试。');
  const before=Math.max(trackFrames(t),Math.ceil((state.duration-t.offset)*sr));
  if(next.some(c=>c.at+c.frames>before)||work.some(c=>c.at+c.frames>before))
    throw Error('拉伸或后移会超出工程结尾。请缩短目标时长，或关闭后续跟随。');
  let done=0;
  for(const {cut,at,frames} of work){
    if(signal.aborted)throw new DOMException('处理已取消','AbortError');
    const src=editRaw46(t,cut),progress=p=>notify((done+p*cut.frames)/budget);
    const out=stretch?await editStretch46(src,frames,signal,progress):
      await labRender45(src,settings.recipe,t.offset+cut.at/sr,signal,progress);
    const piece=editSource46(cut,out,stretch?'拉伸 '+Math.round(100*ratio)+'%':settings.label);
    piece.videoMap46=clipVideoWindow46(t,cut);
    editEdges46(src,out,stretch?null:settings.wet,piece);
    next.push({...piece,at});done+=cut.frames;
  }
  // Preserve the caller's stacking order for clips sharing the same position.
  const order=new Map(parts.map((c,i)=>[c.id,i]));
  next.sort((x,y)=>x.at-y.at||(order.get(x.id)??serial)-(order.get(y.id)??serial));
  return {parts:next,id:chosen,delta,count:work.length};
}
function editCommit46(t,plan,output,label){
  if(!editReady46(t))throw Error('轨道已锁定或工程正在录音，请稍后再试。');
  const origin=output.parts.reduce((n,c)=>Math.min(c.at,n),Infinity),sr=t.buffer.sampleRate;
  const checked=validatePieces(output.parts.map(c=>({...c,at:c.at-origin})),t.buffer,state.duration);
  historyAction(label,()=>{
    replacePieces(t,checked.map(c=>({...c,at:c.at+origin})));
    if(plan.all&&output.delta&&room.range)room.range=[room.range[0],Math.min(state.duration,room.range[1]+output.delta/sr)];
    selectPiece(t,trackPieces(t).find(c=>c.id===output.id));clearAutoTone(t);finishRegionChange(t);
  });
  if(room.active)refreshRoom();
  refreshVoice();paintTrackSummary();
}
function editBatch46(tracks,action,settings={}){
  const selected=[...new Set(tracks)].filter(editReady46);
  if(!selected.length)throw Error('请勾选至少一条未锁定的轨道。');
  const folder=folderName50(settings.name),db=settings.db,pan=settings.pan;
  const labels={join:'移入轨道文件夹',leave:'移出轨道文件夹',mix:'批量调音',mute:'批量静音',hear:'批量取消静音',tune:'批量修音'};
  if(!Object.hasOwn(labels,action))throw Error('请选择批量操作。');
  if(action==='join'&&!folder)throw Error('请填写文件夹名称。');
  if(action==='mix'&&(!Number.isFinite(db)||db< -24||db>12||!Number.isFinite(pan)||Math.abs(pan)>100||!db&&!pan))
    throw Error('请设置音量变化（−24 到 +12 dB）或声像偏移（−100 到 +100）。');
  const tone=settings.tone;
  if(action==='tune'&&tone!=='off'&&!tonePresets.some(x=>x.id===tone))throw Error('请选择有效的修音预设。');
  const group=action==='tune'?selected.filter(t=>voiceEligible(t)&&!t.master&&!t.guide):selected;
  if(!group.length)throw Error('勾选的轨道中没有可修音的人声。');
  historyAction(labels[action],()=>{
    for(const t of group){
      if(action==='join'||action==='leave')t.folder50=action==='join'?folder:'';
      else if(action==='mix'){
        t.volume=clamp(t.volume*10**(db/20),0,1.5);t.pan=clamp((t.pan||0)+pan,-100,100);
      }else if(action==='tune'){
        const values=tonePresetSettings(tone);
        t.autoTone=tone==='off'?{...t.autoTone,enabled:false}:
          {...autoToneDefaults(),...t.autoTone,blend44:undefined,...values,enabled:true,localOnly:false,mode:'scale'};
        clearAutoTone(t);
      }else t.mute=action==='mute';
    }
    room.liveDirty=room.trackDirty=true;
  });
  setLaneMix();refreshVoice();if(room.active)refreshRoom();paintTrackSummary();
  return group.length;
}
function bindEdit46(t,status=()=>{}){
  const root=$('edit46');
  if(!root||!t||+root.dataset.edTrack!==t.id)return;
  const scope=$('edScope46'),target=$('edPiece46');
  const lanes=()=>all('[data-ed-lane]',root);
  const selected=()=>lanes().filter(el=>el.checked&&!el.disabled).map(el=>state.tracks.find(x=>x.id===+el.dataset.edLane)).filter(Boolean);
  const report=msg=>{if(root.isConnected)status(msg)};
  const count=()=>{$('edCount46').textContent='已勾选 '+selected().length+' / '+lanes().length+' 轨'};
  const estimate=()=>{
    const s=$('edRatio46').valueAsNumber/100;
    const duration=+$('edInfo46').dataset.duration;
    $('edTargetTime46').textContent=Number.isFinite(duration)&&s>=.5&&s<=2?'拉伸后 '+(duration*s).toFixed(2)+' 秒':'';
  };
  const inspect=()=>{
    target.disabled=scope.value==='range';
    if(!target.options.length)return;
    const plan=editRange46(t,+target.value,scope.value);
    $('edInfo46').textContent=plan.list.length+' 段 · '+((plan.b-plan.a)/plan.sr).toFixed(2)+' 秒';
    $('edInfo46').dataset.duration=(plan.b-plan.a)/plan.sr;
    editTrace46(t,plan);estimate();
  };
  const repaint=(ids=null)=>{
    if(!root.isConnected||!state.tracks.includes(t))return;
    const fields=['edScope46','edPiece46','edFX46','edWet46','edRatio46','edTone46'];
    const saved=fields.map(k=>[k,$(k).value]),ripple=$('edRipple46').checked;
    const pick=$('s50Track');
    if(pick&&typeof trackSelect50==='function'){
      const fresh=document.createElement('template');
      fresh.innerHTML=trackSelect50(t,'edUpdatedTrack46');
      pick.replaceChildren(...fresh.content.firstElementChild.children);pick.value=String(t.id);
    }
    root.outerHTML=editMarkup46(t);
    for(const [k,value] of saved){
      const el=$(k);
      if(!el.options||Array.from(el.options).some(o=>o.value===value))el.value=value;
    }
    $('edRipple46').checked=ripple;
    if(ids)for(const el of all('[data-ed-lane]',$('edit46')))el.checked=!el.disabled&&ids.includes(+el.dataset.edLane);
    bindEdit46(t,status);
  };
  let job=null;
  const run=async kind=>{
    if(job)return;
    let observer;
    try{
      if(!editReady46(t))throw Error('当前轨已锁定或无法编辑。');
      const plan=editRange46(t,+target.value,scope.value);
      const source=t.buffer,prior=t.regions,offset=t.offset,range=room.range?.slice(),trackList=state.tracks;
      const id=$('edFX46').value,preset=id.startsWith('saved:')?labPresetList45()[+id.split(':')[1]]:null;
      const settings={kind,ratio:$('edRatio46').valueAsNumber/100,ripple:$('edRipple46').checked,
        recipe:preset?.recipe||(labNames45.includes(id)?labRecipe45(id):null),label:preset?.name||labTypes45[id]?.[0],wet:$('edWet46').valueAsNumber/100};
      if(!preset&&settings.recipe)settings.recipe.units[0].mix=1;
      const progress=root.querySelector('.edProgress46'),bar=progress.querySelector('progress');
      job=new AbortController();
      observer=new MutationObserver(()=>{if(!root.isConnected||!$('panel').open)job?.abort()});
      observer.observe($('panel'),{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
      $('edTools46').disabled=$('edGroupTools46').disabled=true;progress.hidden=false;
      const label=kind==='stretch'?'保音高拉伸':kind==='cross'?'交叉淡化':'片段 FX';
      const result=kind==='cross'?editCross46(plan):await editRender46(t,plan,settings,job.signal,p=>{bar.value=p});
      if(job.signal.aborted||!root.isConnected||!$('panel').open)return;
      if(!editReady46(t)||trackList!==state.tracks||source!==t.buffer||prior!==t.regions||offset!==t.offset||
        plan.all&&(range?.[0]!==room.range?.[0]||range?.[1]!==room.range?.[1]))throw Error('目标片段已变化，请重新选择。');
      const ids=selected().map(x=>x.id);
      editCommit46(t,plan,result,label);
      repaint(ids);status(label+'已应用 · '+result.count+(kind==='cross'?' 处交叠':' 个片段')+'，可撤回。');
    }catch(e){report(e.name==='AbortError'?'处理已取消，原片段保持不变。':e.message||'片段处理失败。')}
    finally{
      observer?.disconnect();job=null;
      if(root.isConnected){
        root.querySelector('.edProgress46').hidden=true;
        $('edTools46').disabled=editLocked(t)||!target.options.length;$('edGroupTools46').disabled=false;
      }
    }
  };
  target.onchange=scope.onchange=inspect;$('edRatio46').oninput=estimate;
  $('edCancel46').onclick=()=>job?.abort();
  $('edApplyFX46').onclick=()=>run('fx');$('edStretch46').onclick=()=>run('stretch');$('edCross46').onclick=()=>run('cross');
  $('edFolder46').onchange=e=>{
    const name=e.target.value;
    $('edName46').value=name;
    for(const el of lanes()){
      const lane=state.tracks.find(x=>x.id===+el.dataset.edLane);
      el.checked=!el.disabled&&!!name&&folderName50(lane?.folder50)===name;
    }
    count();
  };
  for(const el of lanes())el.onchange=()=>{$('edFolder46').value='';count()};
  for(const action of ['join','leave','mix','tune','mute','hear']){
    const key='ed'+action[0].toUpperCase()+action.slice(1)+'46';
    $(key).onclick=()=>{
      if(job)return;
      try{
        if(!state.tracks.includes(t))throw Error('当前工程已切换，请重新打开编辑面板。');
        const rows=selected();
        const total=editBatch46(rows,action,{name:$('edName46').value,db:$('edDb46').valueAsNumber,pan:$('edPan46').valueAsNumber,tone:$('edTone46').value});
        repaint(rows.map(x=>x.id));status('已更新 '+total+' 条轨道，锁定轨保持不变。可一次撤回。');
      }catch(e){report(e.message)}
    };
  }
  inspect();count();
}
