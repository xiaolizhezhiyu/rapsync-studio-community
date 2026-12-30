function keyLabel65(k){return keyRootNames[k.root]+(k.scale==='minor'?' 小调':' 大调')}
function keyRangeMap65(selected,range){
  const [start,end]=range,after=autoToneKey(end),base=autoToneKey(0);
  const rows=songKeyMap65()||[{start:0,key:base.label,scale:base.scale,confidence:state.keyConfidence}];
  const parts=[...rows.filter(r=>r.start<start),{start,key:keyRootNames[selected.root],scale:selected.scale,confidence:1}];
  if(end<state.duration){
    parts.push({start:end,key:after.label,scale:after.scale,confidence:rows.findLast(r=>r.start<=end)?.confidence||0});
    parts.push(...rows.filter(r=>r.start>end));
  }
  return parts.filter((r,i)=>!i||autoToneRoot(r.key)!==autoToneRoot(parts[i-1].key)||r.scale!==parts[i-1].scale);
}
function keyLab65(){
  if($('keyLab65')||state.recording||state.busy)return;
  const tracks=keySources65();
  if(!tracks.length)return toast('先添加伴奏或录音，再识别调式。');
  const ticket=++songKeyDetection,dialog=document.createElement('dialog'),now=state.time;
  const selection=room.active&&room.range?.[1]>room.range?.[0]?room.range.slice():null;
  const scopes=[{name:'整首分析',range:[0,state.duration],full:true}];
  if(selection)scopes.push({name:'时间线选区',range:selection});
  if(state.duration>18){
    const pos=clamp(now-8,0,state.duration-16);
    scopes.push({name:'播放头附近',range:[pos,pos+16]});
  }
  const saved=songKeyMap65();
  saved?.forEach((r,i)=>{
    const end=saved[i+1]?.start??state.duration;
    if(end>r.start)scopes.push({name:'原分段 '+(i+1)+' · '+keyLabel65(autoToneKey(r.start)),range:[r.start,end]});
  });
  const active=state.key?keyLabel65(autoToneKey()):'待确认';
  dialog.id='keyLab65';dialog.setAttribute('aria-labelledby','key65Title');
  dialog.innerHTML='<header><div><small>KEY ANALYSIS</small><h2 id="key65Title">调式识别</h2></div>'+
    '<span>当前　'+active+'</span><button type="button" aria-label="关闭" id="k65Close">×</button></header>'+
    '<div class="k65Body"><div class="k65Inputs"><label>分析音轨<select id="k65Source">'+tracks.map((t,i)=>
    '<option value="'+i+'">'+esc(t.name||t.role)+(t.name===t.role?'':'　·　'+esc(t.role))+'</option>').join('')+'</select></label>'+
    '<label>识别范围<select id="k65Scope">'+scopes.map((s,i)=>'<option value="'+i+'">'+s.name+(s.full?'':'　'+s.range.map(mmss).join(' – '))+'</option>').join('')+'</select></label></div>'+
    '<div id="k65Result" aria-live="polite"></div></div>'+
    '<footer><span id="k65Tip">仅分析，工程保持原样</span><button type="button" id="k65Cancel">取消</button>'+
    '<button type="button" id="k65Apply" disabled>应用全曲</button></footer>';
  document.body.append(dialog);
  const result=$('k65Result'),apply=$('k65Apply'),tip=$('k65Tip'),source=$('k65Source'),scope=$('k65Scope');
  const stale=()=>!dialog.open||ticket!==songKeyDetection;
  let generation=0;
  function close(){generation++;dialog.close();dialog.remove()}
  dialog.onkeydown=e=>e.stopPropagation();
  dialog.oncancel=e=>{e.preventDefault();close()};
  dialog.onclose=()=>dialog.remove();
  $('k65Close').onclick=$('k65Cancel').onclick=close;
  function empty(text){
    apply.disabled=true;apply.onclick=null;tip.textContent='没有改动工程';
    result.innerHTML='<p class="k65Empty">'+esc(text)+'</p>';
  }
  async function scan(){
    const id=++generation,t=tracks[+source.value],s=scopes[+scope.value],offset=t.offset||0,regions=t.regions,pcm=t.buffer;
    const cancelled=()=>stale()||generation!==id;
    apply.disabled=true;apply.onclick=null;apply.textContent=s.full?'应用全曲':'只应用到此段';
    tip.textContent='仅分析，工程保持原样';
    result.innerHTML='<div class="k65Empty">正在分析音高与和声走向…<progress max="1" aria-label="识别进度"></progress></div>';
    const progress=result.querySelector('progress');
    await new Promise(done=>setTimeout(done,10));
    if(cancelled())return;
    try{
      const audio=arrangedBuffer(t),from=Math.max(0,s.range[0]-offset),to=Math.min(audio.duration,s.range[1]-offset);
      if(to-from<.42)return empty('此时间范围内的音频太短，请扩大选区或更换音轨。');
      const a=await estimateAudioKey(audio,{from,to,cancelled,progress:x=>progress.value=x});
      if(cancelled())return;
      if(!a||a.notes<2)return empty('没有足够的稳定音高。请选择带和声的伴奏，或延长分析范围。');
      const messages={short:'片段太短，建议至少选择两小节。',sparse:'音符种类较少，单个和弦不足以确定整首调式。',
        weak:'音高依据较弱，建议换用和声更清晰的伴奏。',tie:'前两项接近，请结合乐句落音选择。',tuning:'整体偏音接近半音边界，请核对相邻调。',
        change:'检测到可能的转调。可使用下方分段，也可选一个调式。'};
      const candidates=a.candidates,parts=s.full?a.segments.map((r,i)=>({start:i?r.start+offset:0,key:keyRootNames[r.root],scale:r.scale,confidence:r.confidence})):[];
      const segments=safeKeyMap65(parts,state.duration);
      const detail=a.reason==='change'&&!s.full?'此段可能含转调，建议缩小选区。':messages[a.reason]||'按主音、和弦走向和音阶匹配综合排序。';
      const peak=Math.max(...a.bins),tuning=a.focus>.23?(a.cents>0?'+':'')+a.cents+' 音分':'不稳定';
      const uncertain=!a.reliable;
      result.innerHTML='<div class="k65Headline"><b>'+(uncertain?'需要确认':'建议调式')+'</b><span>'+detail+'</span></div>'+
        '<div class="k65Choices">'+candidates.map((c,i)=>'<button type="button" data-k65="'+i+'" aria-pressed="false"><small>'+
          ['第一候选','第二候选','第三候选'][i]+'</small><strong>'+keyLabel65(c)+'</strong></button>').join('')+'</div>'+
        (segments?'<button class="k65Parts" data-k65="map" aria-pressed="false"><b>按段落跟随</b><span>'+segments.map(r=>
          '<span>'+mmss(r.start)+'　'+r.key+(r.scale==='minor'?'m':'')+'</span>').join('')+'</span></button>':'')+
        '<div class="k65Plot"><div><b>音级分布</b><span>'+a.seconds.toFixed(1)+' 秒有效采样　·　偏音 '+tuning+'</span></div>'+
        '<div class="k65Bars" aria-label="十二音级相对强度">'+a.bins.map((v,i)=>'<span title="'+keyRootNames[i]+' '+Math.round(100*v)+'%">'+
          '<i style="height:'+Math.max(2,Math.round(46*v/peak))+'px"></i>'+keyRootNames[i]+'</span>').join('')+'</div></div>';
      // Boundary estimates are in project time, editable before commit.
      if(segments){
        const edit=document.createElement('div');edit.className='k65Boundaries';edit.hidden=true;
        edit.innerHTML=segments.slice(1).map((r,i)=>'<label>第 '+(i+2)+' 段起点 <input type="number" min="0.01" step="0.01" max="'+
          (state.duration-.01).toFixed(2)+'" value="'+r.start+'" data-k65-boundary="'+(i+1)+'"> 秒</label>').join('');
        result.querySelector('.k65Parts').after(edit);
        edit.oninput=()=>{
          for(const n of all('[data-k65-boundary]',edit))segments[+n.dataset.k65Boundary].start=n.valueAsNumber;
          const valid=!!safeKeyMap65(segments,state.duration);
          apply.disabled=!valid;
          tip.textContent=valid?'按工程时间切换，应用后可撤回':'分界须按时间递增，且在工程范围内';
          const cells=all('.k65Parts>span>span',dialog);
          if(valid)segments.forEach((r,i)=>cells[i].textContent=mmss(r.start)+'　'+r.key+(r.scale==='minor'?'m':''));
        };
      }
      const buttons=all('[data-k65]',dialog);
      const rangeReady=s.full||!!state.key||s.range[0]===0&&s.range[1]===state.duration;
      let chosen=null;
      function choose(btn){
        for(const b of buttons)b.setAttribute('aria-pressed',String(btn===b));
        chosen=btn?.dataset.k65??null;
        const edit=result.querySelector('.k65Boundaries');
        if(edit)edit.hidden=chosen!=='map';
        apply.disabled=chosen===null||!rangeReady||chosen==='map'&&!safeKeyMap65(segments,state.duration);
        apply.textContent=chosen==='map'?'应用分段调式':s.full?'应用全曲':'只应用到此段';
        tip.textContent=!rangeReady?'先设定全曲调式，才能保留选区外的音阶':chosen===null?'请选择候选，或取消保留原调式':
          !s.full?'选区以外保留原调式':chosen==='map'?'可微调分界时间，应用后可撤回':songKeyMap65()?'将替换当前分段调式':'只影响跟随歌曲调式的轨道';
        const c=chosen!==null&&chosen!=='map'?candidates[+chosen]:null;
        all('.k65Bars i',dialog).forEach((bar,i)=>{bar.className=c&&c.root===i?'root':c&&autoToneIntervals[c.scale].includes((i-c.root+12)%12)?'in':''});
      }
      buttons.forEach(btn=>btn.onclick=()=>choose(btn));
      choose(a.reliable?buttons[0]:null);
      apply.onclick=()=>{
        if(cancelled()||state.busy||state.recording||!state.tracks.includes(t)||pcm!==t.buffer||regions!==t.regions||offset!==(t.offset||0))
          return empty('音轨或工程已经变化，请关闭后重新识别。');
        if(chosen===null||!rangeReady)return;
        const c=candidates[+chosen],map=chosen==='map'?segments:s.full?null:keyRangeMap65(c,s.range);
        if(map?.length>1&&!safeKeyMap65(map,state.duration))return empty('分段过多或边界无效。请减少分段后再试。');
        const root=map?autoToneRoot(map[0].key):c.root,scale=map?map[0].scale:c.scale;
        close();
        setSongKey(root,scale,'confirmed',1,map);
        roomTransport();
        toast(map?.length>1?'分段调式已应用 · '+map.length+' 段':'已应用 '+keyLabel65({root,scale}));
      };
    }catch(e){if(!cancelled())empty('无法分析此音轨，请更换音轨或手动选择调式。')}
  }
  source.onchange=scope.onchange=scan;
  dialog.showModal();scan();
}
