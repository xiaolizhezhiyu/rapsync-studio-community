// Fit independent sections on the project timeline. The guide contributes only
// measurements; no guide samples can be mixed, saved or copied into the take.
function matchWindows71(t,a){
  if(a.sections!==undefined){
    mixRequire71(a.start===undefined&&a.end===undefined&&Array.isArray(a.sections)&&a.sections.length>0&&a.sections.length<=8,
      '请使用起止时间，或提供 1 到 8 个独立区间。');
    const list=a.sections.map(s=>{
      mixKeys71(s,['start','end']);mixRequire71(Object.hasOwn(s,'start')&&Object.hasOwn(s,'end'),'每个区间都要给出起止时间。');
      return mixWindow71(t,s,90);
    });
    mixRequire71(list.every((w,i)=>w.duration>=.6&&(!i||w.start>=list[i-1].end))&&list.at(-1).end-list[0].start<=90.00001,
      '请按时间顺序提供不重叠的区间，每段至少 0.6 秒，总跨度不超过 90 秒。');
    return list;
  }
  const w=mixWindow71(t,a,90);
  mixRequire71(w.duration>=.6,'参考匹配至少需要 0.6 秒。');
  const points=[w.start];
  for(const p of state.vocalPlan?.enabled?state.vocalPlan.rows:[]){
    if(p.start-points.at(-1)>=.6&&w.end-p.start>=.6)points.push(p.start);
  }
  mixRequire71(points.length<=8,'这个区间跨过八个以上的演唱段落，请缩小范围或明确指定 sections。');
  points.push(w.end);
  return points.slice(1).map((end,i)=>seconds71(points[i],end));
}
function matchLoss71(measured,ref){
  const d=difference71(measured,ref);
  if(d.meanBandErrorDb==null||d.lufs==null)return Infinity;
  // Loudness is an independent term; increasing gain cannot improve the
  // normalized spectral distance. Penalize excess peaks and poor mono fold.
  return d.meanBandErrorDb+.22*Math.abs(d.lufs)+.105*Math.abs(d.dynamicRangeDb)+.028*Math.abs(d.widthPct)
    +1.15*Math.max(0,measured.truePeakDb+1)+Math.max(0,-(measured.correlation??0))*2;
}
function matchOverlap71(t,r,w){
  const source=arrangedBuffer(t),ref=arrangedBuffer(r);
  function active(b,offset){
    const a=b.getChannelData(0),c=b.getChannelData(Math.min(1,b.numberOfChannels-1)),p=[];
    const n=Math.round(w.duration*48000),base=Math.round((w.start-offset)*48000);
    let peak=0;
    for(let i=0;i<n;i+=3840){
      let sum=0;
      for(let j=Math.max(base+i,0);j<Math.min(base+i+3840,base+n,b.length);j+=6)sum+=a[j]*a[j]+c[j]*c[j];
      peak=Math.max(peak,sum);p.push(sum);
    }
    return p.map(x=>x>Math.max(1e-5,peak*.004));
  }
  const x=active(source,t.offset),y=active(ref,r.offset);
  return x.reduce((s,v,i)=>s+Number(v&&y[i]),0)*.08;
}
function nextFit71(parent,dry,measured,ref,opts,step,bed){
  const m=measured.traits,r=ref.traits,first=step===0;
  const fit=parent?.on&&parent.amount?vfSafeFit(parent,true):vfSafeFit({v:1,amount:100,eq:[0,0,0,0],center:dry.center,level:0});
  const delta=vfRefineMatch(vfSuggest(dry,m,r,opts),m,r,dry);
  const front=first?vfDesign(dry,r,bed,opts,ref.width):null,prior=fit.front;
  const strength=fit.amount/100;
  // Do not double the inherited profile. Front-end changes are modest on the
  // first pass; every subsequent correction is based on what was rendered.
  if(first&&!prior){
    for(const k of Object.keys(VF_FRONT_LIMITS))front[k]=vfRound(front[k]*.58);
    fit.front=front;
  }
  const rate=first ? .78 : step===1 ? .73 : .48;
  fit.mode='match';fit.reference=opts.reference;fit.seconds=vfRound(Math.min(15,dry.active));
  if(!parent?.amount){fit.center=delta.center;fit.mud=true;fit.duck=opts.duck}
  fit.eq=fit.eq.map((v,i)=>vfRound(clamp(v+rate*delta.eq[i]/Math.max(.45,strength),-3.5,3.5)));
  fit.cut=vfRound(clamp(fit.cut+clamp((m.low-r.low)*.13,-.42,.62),0,3));
  fit.ess=vfRound(clamp(fit.ess+clamp((m.ess-r.ess)*.31,-.65,1.1),0,3.5));
  fit.level=vfRound(clamp(fit.level+clamp((m.range-r.range)*.16,-.45,.8),0,2));
  if(fit.front){
    const widthDelta=(ref.width-measured.width)*100,front=fit.front;
    front.width=vfRound(clamp(front.width+widthDelta*.67,-20,20));
    front.space=vfRound(clamp(front.space+widthDelta*.055,-3,3));
    front.ratio=vfRound(clamp(front.ratio+(m.range-r.range)*.054,-1.15,1.15));
  }
  // Do not normalize a whispered take up to a heavily limited master.
  const gain=clamp(ref.summary.lufs-measured.summary.lufs,-4,2.2);
  const headroom=-1.2-measured.summary.truePeakDb;
  fit.trim=vfRound(clamp(fit.trim+Math.min(.81*gain,headroom),-12,2));
  return vfSafeFit(fit,true);
}
async function matchMix71(t,r,a,job,save=mixSave71){
  mixRequire71(r&&vfIsTake(t)&&!t.score68&&!r.score68&&!r.master&&r.role!=='伴奏'&&r.role!=='成品混音',
    '请为正式人声指定一条独立的参考人声轨。');
  const count=a.passes===undefined?3:a.passes;
  mixRequire71(Number.isInteger(count)&&count>=1&&count<=4,'迭代次数为 1 到 4。');
  const patch=mixBase71(t,a.basePlanId),trial=mixShadow71(t,patch);
  mixRequire71(!state.fxBypass&&!trial.fxBypass&&trial.volume>0,'请先解除旁通并打开目标轨推杆。');
  mixRequire71(trial.voiceFit?.on!==false,'本轨的智能混音已暂停，请先确认是否要恢复。');
  const windows=matchWindows71(trial,a),span=seconds71(windows[0].start,windows.at(-1).end);
  const warnings=matchWarning71(trial),segments=[],results=[];
  const fixed=state.vocalPlan?.enabled&&r.guide?safeSinger(t.singer):'';
  const needMix=!t.guide&&mcpLane71(trial).routed;
  job.progress('测量应用前的总线峰值');
  const beforeMix=needMix?await masterMeter71(trial,span,job):null;
  // Preserve a dry track as dry outside these ranges, even with a global rack.
  if(trial.profile==='dry'){
    mixRequire71(!trial.voiceFit?.amount&&!trial.voiceFit?.ranges?.length,
      '这条原声轨还保留着已旁通的智能混音。请先在本轨选择是否保留旧适配，避免影响其他段落。');
    trial.profile='';trial.pluginChain=[];
  }
  await prepareTrackAudio(trial);job.check();
  const raw=arrangedBuffer(trial),baseFit=trial.voiceFit;
  let chosen=baseFit;
  const beds=planTracks70(state.tracks.filter(x=>!x.guide),mix40SideConfig(null)).routed.filter(x=>x.role==='伴奏'&&!mcpLane71(x).groupMuted);
  for(const [i,w] of windows.entries()){
    const row=state.vocalPlan?.enabled?vocalRowAt(w.start+w.duration*.5):null;
    const where={start:w.start,end:w.end,kind:row?.kind??null,singer:row?.singer??null};
    const skip=reason=>segments.push({...where,skipped:reason});
    job.progress('检查第 '+(i+1)+' / '+windows.length+' 段重叠人声');
    if(fixed&&vfPartSpans(r).some(part=>part.start<w.end&&part.end>w.start&&!part.row.together&&part.row.singer!==fixed)){
      skip('参考段落属于其他歌手');continue;
    }
    if(!trackIntersects(trial,w.start,w.end)||!trackIntersects(r,w.start,w.end)||
       matchOverlap71(trial,r,w)<Math.min(.4,w.duration*.35)){
      skip('同一时段内缺少重叠人声');continue;
    }
    let dry;
    try{dry=vfDryTraits(raw,w.start-trial.offset,w.duration)}catch{skip('录音有效时长不足');continue}
    const ref=await measure71(mixRaw71(r,w,a.referenceGainDb),job);
    if(!ref.traits||ref.summary.lufs===null){skip('参考人声不够清晰');continue}
    const before=await trackMeter71(trial,w,job);
    if(!before.traits||before.summary.lufs===null){skip('推杆或自动化使本段无有效人声');continue}
    const activeBeds=beds.filter(x=>trackIntersects(x,w.start,w.end));
    let bed=null;
    if(activeBeds.length){
      await prepareBatch70(activeBeds);job.check();
      bed=vfBedTraits(await vfRenderSection(activeBeds,w,[],true));job.check();
    }
    const opts={mode:'match',amount:100,mud:true,duck:bed ? .5 : 0,reference:String(r.name).slice(0,90)};
    const initial=matchLoss71(before.summary,ref.summary),scores=[mixRound71(initial)];
    let best=initial,bestFit=null,bestMeasure=before,prior=vfAtTime(baseFit,w.start+w.duration*.5),metric=before;
    for(let step=0;step<count;step++){
      job.progress('第 '+(i+1)+' 段 · 第 '+(step+1)+' / '+count+' 次渲染校对');
      const fit=nextFit71(prior,dry,metric,ref,opts,step,bed);
      const candidate={...trial,voiceFit:vfInsertRange(baseFit,fit,w)};
      const measured=await trackMeter71(candidate,w,job);
      const loss=matchLoss71(measured.summary,ref.summary);
      scores.push(mixRound71(loss));
      if(!Number.isFinite(loss))break;
      if(loss<best-.005){
        best=loss;bestFit=fit;bestMeasure=measured;
      }
      if(loss<.045||loss>best+1.6)break;
      prior=fit;metric=measured;
    }
    const report={...where,before:before.summary,after:bestMeasure.summary,reference:ref.summary,
      beforeMinusReference:difference71(before.summary,ref.summary),afterMinusReference:difference71(bestMeasure.summary,ref.summary),
      accepted:!!bestFit,scores};
    segments.push(report);
    if(bestFit){
      chosen=vfInsertRange(chosen,bestFit,w);results.push({report,w,ref,before,fit:bestFit});
    }
  }
  mixRequire71(segments.some(s=>s.before),'所选位置没有足够的同一歌手重叠人声，未移到其他乐句。');
  const out={revision:projects.session.rev,trackId:t.id,referenceTrackId:r.id,referenceGainDb:a.referenceGainDb??0,window:span,sections:segments,warnings};
  if(!results.length)return {...out,improved:false,planId:null,reason:'复测后保留当前设置，未写入工程。'};
  const make=()=>({...trial,voiceFit:chosen});
  job.progress('合并各段，复查总线与导出峰值');
  let afterMix=needMix?await masterMeter71(make(),span,job):null;
  const excess=()=>afterMix?Math.max(0,(afterMix.preLimiterPeakDb??-160)-Math.max(beforeMix.preLimiterPeakDb??-160,afterMix.ceilingDb)):0;
  if(excess()>.08){
    const reduce=Math.min(4,excess()+.25);
    for(const x of results){
      x.fit={...x.fit,trim:vfRound(Math.max(-12,x.fit.trim-reduce))};
      chosen=vfInsertRange(chosen,x.fit,x.w);
    }
    warnings.push('叠加伴奏后出现额外峰值，已尝试降低候选增益并重新测量。');
    afterMix=await masterMeter71(make(),span,job);
  }
  let accepted=0;
  for(const x of results){
    const y=await trackMeter71(make(),x.w,job),score=matchLoss71(y.summary,x.ref.summary);
    x.report.finalScore=mixRound71(score);
    if(score>=matchLoss71(x.before.summary,x.ref.summary)-.005){
      x.report.accepted=false;x.report.after=x.before.summary;x.report.afterMinusReference=x.report.beforeMinusReference;
    }else{
      accepted++;x.report.after=y.summary;x.report.afterMinusReference=difference71(y.summary,x.ref.summary);
      x.report.adjustments={eqDb:x.fit.eq,trimDb:x.fit.trim,deEssDb:x.fit.ess,levelDb:x.fit.level,front:x.fit.front};
    }
  }
  if(!accepted)return {...out,improved:false,planId:null,reason:'合并后没有测得改善，保留原轨。'};
  if(accepted!==results.length){
    chosen=baseFit;
    for(const x of results)if(x.report.accepted)chosen=vfInsertRange(chosen,x.fit,x.w);
    afterMix=needMix?await masterMeter71(make(),span,job):null;
  }
  if(needMix)out.mix={before:beforeMix,after:afterMix};
  if(excess()>.15)return {...out,improved:false,planId:null,reason:'伴奏叠加峰值增加，未生成可写入的方案。可降低轨道推杆后重新试算。'};
  if(!needMix)warnings.push('目标未送入正式混音，仅比较单轨，未校验叠加峰值。');
  job.check();
  patch.voiceFit=chosen;
  if((patch.profile??t.profile)==='dry'){patch.profile='';patch.pluginChain=[]}
  mcpLocal.summary71='已复测 '+segments.length+' 段 · '+accepted+' 段可应用';
  return save(t,patch,'match',{...out,improved:true,acceptedSections:accepted});
}
