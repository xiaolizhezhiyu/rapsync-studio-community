// Local review uses the same render and fitting functions as the bridge.
// The dialog keeps its draft in a closure. It never grants MCP access or
// adds an externally addressable plan, even with a connected read-only client.
function reviewTable71(row,match,external=false){
  const a=row.before,b=row.after,r=row.reference;
  const fmt=n=>Number.isFinite(n)?n.toFixed(1):'—';
  const values=(key,label,fn=m=>m[key])=>'<tr><th scope="row">'+label+'</th>'+
    [a,b,...(r?[r]:[])].map(m=>'<td>'+fmt(fn(m))+'</td>').join('')+'</tr>';
  return '<table><thead><tr><th scope="col">单轨</th><th scope="col">'+(match?'原设置':external?'A':'干声')+
    '</th><th scope="col">'+(match?'候选':external?'B':'效果后')+'</th>'+(r?'<th scope="col">参考</th>':'')+'</tr></thead><tbody>'+
    values('lufs','响度 · LUFS')+values('truePeakDb','真峰值 · dBTP')+values('dynamicRangeDb','动态 · dB')+
    values('widthPct','宽度 · %')+'</tbody></table>';
}
function reviewResult71(out,match,external=false){
  const fmt=n=>Number.isFinite(n)?n.toFixed(1):'—',stamp=w=>fmt(w.start)+' – '+fmt(w.end)+' 秒';
  const rows=out.sections||[out];
  const score=rows.filter(s=>s.accepted).length;
  let html='<div class="reviewTop71"><strong>'+(match?score+' / '+rows.length+' 段有改善':'同一时段对比')+
    '</strong><span>'+stamp(out.window)+'</span></div>';
  let first=true;
  for(const row of rows){
    if(row.skipped){html+='<small>'+stamp(row)+' · '+esc(row.skipped)+'</small>';continue}
    const m=row.afterMinusReference?.meanBandErrorDb,old=row.beforeMinusReference?.meanBandErrorDb;
    const text=m==null?'':'与参考的平均频段偏差　'+(old!=null?fmt(old)+' → ':'')+fmt(m)+' dB';
    let body=reviewTable71(row,match,external)+(text?'<div class="reviewDelta71">'+text+'</div>':'');
    if(rows.length>1){
      body='<details'+(first?' open':'')+'><summary>'+stamp(row)+' · '+(row.accepted?'建议采用':'保留原设置')+'</summary>'+body+'</details>';
    }
    html+=body;first=false;
  }
  if(out.mix){
    const b=out.mix.after;
    html+='<div class="reviewMaster71"><span>叠加伴奏 · 导出</span><b>'+fmt(b.lufs)+' LUFS　'+fmt(b.truePeakDb)+' dBTP</b></div>';
    if(b.attenuationDb>.05)html+='<small>母带限幅最多衰减 '+fmt(b.attenuationDb)+' dB</small>';
  }
  if(out.reason)html+='<small>'+esc(out.reason)+'</small>';
  for(const warning of out.warnings||[])html+='<small>'+esc(warning)+'</small>';
  return html;
}
function bindCompare71(){
  const source=$('analysisStudio')?.querySelector('.anSource');if(!source)return;
  const panel=document.createElement('div');panel.id='mixReview71';source.append(panel);
  panel.innerHTML='<div class="anHead"><h3>混音复测</h3><span>本机离线 · 不播放</span></div>'+
    '<div class="reviewPick71"><label>录音轨<select id="reviewTake71"></select></label>'+
    '<label>参考人声<select id="reviewRef71"></select></label></div>'+
    '<div class="reviewPick71"><label>分析范围<select id="reviewSpan71"><option value="auto">自动选段 · 最多 15 秒</option>'+
    '<option value="cursor">从播放头开始</option><option value="range">时间线选区</option><option value="manual">指定起止秒数</option></select></label>'+
    '<div id="reviewTimes71" hidden><label>开始<input aria-label="开始秒数" id="reviewStart71" type="number" min="0" step=".01"></label>'+
    '<label>结束<input aria-label="结束秒数" id="reviewEnd71" type="number" min="0" step=".01"></label></div></div>'+
    '<div class="reviewActions71"><button type="button" class="chip" id="reviewRun71">对比干湿声</button>'+
    '<button type="button" class="chip" id="reviewMatch71">匹配参考</button>'+
    '<button type="button" class="link" id="reviewCancel71" hidden>取消分析</button></div>'+
    '<div id="reviewStatus71" role="status"></div><div id="reviewOutput71" hidden></div>'+
    '<button type="button" class="primary" id="reviewApply71" hidden>应用匹配方案</button>';
  const take=$('reviewTake71'),ref=$('reviewRef71'),span=$('reviewSpan71'),from=$('reviewStart71'),end=$('reviewEnd71');
  const run=$('reviewRun71'),match=$('reviewMatch71'),apply=$('reviewApply71'),cancel=$('reviewCancel71');
  const output=$('reviewOutput71'),note=$('reviewStatus71'),all=[take,ref,span,from,end];
  let draft=null,busy=false,job=null;
  const byId=sel=>state.tracks.find(t=>String(t.id)===sel.value);
  const put=(sel,rows,id,empty)=>{
    sel.replaceChildren();
    for(const t of rows)sel.add(new Option((t.guide?'参考 · ':'')+t.name,String(t.id)));
    if(empty)sel.add(new Option(empty,''));
    if([...sel.options].some(x=>x.value===String(id)))sel.value=String(id);
  };
  function controls(){
    for(const el of all)el.disabled=busy;
    run.disabled=busy||!take.value;cancel.hidden=!busy;
    match.disabled=busy||!take.value||!ref.value||editLocked(byId(take));
    apply.hidden=busy||!draft;
    $('reviewTimes71').hidden=span.value!=='manual';
    span.querySelector('[value="range"]').disabled=!vfSelection();
  }
  function clear(){
    draft=null;output.hidden=true;output.replaceChildren();controls();
    note.textContent=!take.value?'先录制一条人声，或将音频作为主唱加入时间线。':editLocked(byId(take))?'本轨已锁定，可以对比干声和效果声。':
      !ref.value?'可对比干湿声。添加独立参考人声后，可分段匹配。':'先预览再应用。只处理同一时间有重叠的人声，整组可撤回。';
  }
  function references(reset=false){
    const picks=[...vfGuides(),...state.tracks.filter(vfIsTake)].filter(t=>t!==byId(take)&&!t.score68);
    const value=!reset&&ref.options.length?ref.value:(picks.find(t=>t.guide)?.id??'');
    put(ref,picks,value,'不使用参考轨');clear();
  }
  panel.refresh71=()=>{
    const rows=state.tracks.filter(t=>vfIsTake(t)&&!t.score68);
    put(take,rows,byId(take)?.id??mcpStatus71().suggestedTrackId,rows.length?'':'暂无录音轨');
    references();
  };
  function reveal(){
    // Keep the measured values and the action in the same visible scroll area.
    requestAnimationFrame(()=>{
      if(!panel.isConnected||!$('panel').open)return;
      const box=$('panelContent'),rect=box.getBoundingClientRect(),target=panel.getBoundingClientRect();
      if(target.bottom>rect.bottom-20||target.top<rect.top)
        box.scrollTop+=Math.max(0,Math.min(target.top-rect.top-5,target.bottom-rect.bottom+22));
    });
  }
  panel.showMcp71=()=>{
    if(busy)return;
    const review=mcpLocal.review71;
    if(!review||review.grant!==mcpLocal.session||review.rev!==projects.session.rev){paintMcp71();return}
    const out=review.out,t=state.tracks.find(t=>t.id===out.trackId);
    if(!t)return;
    const header=out.sections?'分段匹配':out.planId?(out.againstPlanId?'方案 A 与方案 B':'当前设置与方案 B'):out.againstPlanId?'方案 A 与当前设置':'当前效果与参考';
    if([...take.options].some(x=>x.value===String(t.id))){
      take.value=String(t.id);references(true);ref.value=out.referenceTrackId==null?'':String(out.referenceTrackId);
      span.value='manual';from.value=String(mixRound71(out.window.start));end.value=String(mixRound71(out.window.end));
    }
    draft=null;controls();
    note.textContent='AI 复测 · '+t.name+' · '+header+'。仅显示测量结果。';
    output.innerHTML=reviewResult71(out,!!out.sections,true);output.hidden=false;reveal();
  };
  const selection=vfSelection();
  from.value=(selection?.start??state.time).toFixed(2);end.value=(selection?.end??Math.min(state.duration,state.time+15)).toFixed(2);
  if(selection&&selection.end-selection.start<=90)span.value='range';
  take.onchange=()=>references(true);
  for(const el of [ref,span,from,end])el.oninput=clear;
  cancel.onclick=()=>{if(job){job.cancelled=true;note.textContent='正在停止本次分析…';cancel.disabled=true}};
  async function analyze(fit){
    if(busy)return;clear();busy=true;controls();cancel.disabled=false;
    const active=()=>panel.isConnected&&$('panel').open;
    try{
      const t=mixLane71(byId(take)?.id,fit),r=reference71(byId(ref)?.id,t);
      let range={};
      if(span.value==='range'){range=vfSelection();mixRequire71(range,'请先在时间线上选择范围。')}
      else if(span.value==='cursor'){range={start:state.time,end:Math.min(state.time+15,state.duration)}}
      else if(span.value==='manual')range={start:from.valueAsNumber,end:end.valueAsNumber};
      const w=mixWindow71(t,range,fit?90:120);
      job=mixJob71(fit?'local-match':'local-compare',()=>mixRequire71(active(),'对比窗口已关闭。'));
      job.onProgress=s=>{note.textContent=s+'…'};
      let out;
      if(fit){
        out=await matchMix71(t,r,range,job,(lane,patch,kind,detail)=>{
          draft=mixDraft71(lane,patch,kind);return detail;
        });
      }else{
        job.progress('对比干声与轨道效果');
        const before=(await measure71(mixRaw71(t,w),job)).summary,after=(await trackMeter71(mixShadow71(t),w,job)).summary;
        out={window:w,before,after,warnings:matchWarning71(t)};
        if(r){
          const reference=(await measure71(mixRaw71(r,w),job)).summary;
          if(!reference.silent)Object.assign(out,{reference,beforeMinusReference:difference71(before,reference),afterMinusReference:difference71(after,reference)});
          else out.warnings.push('这段参考轨没有声音。');
        }
        if(mcpLane71(t).routed){
          job.progress('检查叠加伴奏后的导出峰值');
          out.mix={after:await masterMeter71(t,w,job)};
        }
      }
      job.check();output.innerHTML=reviewResult71(out,fit);output.hidden=false;reveal();
      note.textContent=draft?'已生成方案，5 分钟内可以应用。原轨尚未改动。':fit?'复测完成，已保留原设置。':'复测完成，工程未改动。';
    }catch(e){
      draft=null;if(active())note.textContent=job?.cancelled?'已取消，工程未改动。':e.message;
    }finally{job?.finish();job=null;busy=false;if(active())controls()}
  }
  run.onclick=()=>analyze(false);match.onclick=()=>analyze(true);
  apply.onclick=()=>{
    try{
      mixApplyPlan71(draft);draft=null;
      note.textContent='已应用到本轨，按 Ctrl+Z 可一次撤回。';controls();toast('已应用分段人声匹配');
    }catch(e){if(!mixCurrent71(draft))draft=null;note.textContent=e.message;controls()}
  };
  panel.refresh71();
}
