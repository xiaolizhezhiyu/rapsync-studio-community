// The bridge carries ticks and summaries only. A plan never grants access
// to files, raw samples, a different project or a different edit revision.
Object.assign(mcpNames,{hepai_engine_status:'检查音频引擎',hepai_arrangement:'查看编曲',
  hepai_midi_notes:'读取音符',hepai_midi_preview:'预览编曲',hepai_midi_apply:'写入编曲'});
function scoreSummary70(t){
  const x=t.score68;
  return x?{kind:x.kind,bars:x.bars,grid:x.grid,swing:x.swing,repeat:x.repeat,
    notes:x.notes.length,ppq:scorePPQ,writable:scoreWritable(t)}:undefined;
}
function scoreStamp70(t){
  return JSON.stringify([projects.session.rev,state.bpm,state.beatOffset,state.tempoMap,
    state.duration,state.freeTimeline,t?.id,t?.offset,t?.score68]);
}
async function scoreTool70(tool,a,fields,verify){
  const bad=()=>{throw Error('请检查轨道、音符、操作类型和数值范围。')};
  const page=a.start??0;
  if(!Number.isSafeInteger(page)||page<0||a.start===null)bad();
  const index=id=>state.tracks.find(t=>t.id===id);
  if(tool==='hepai_engine_status'){fields('session');return engineState70()}
  if(tool==='hepai_arrangement'){
    fields('session','start');
    const tracks=state.tracks.slice(page,page+32).map(t=>({...mcpTrackInfo(t),
      regions:t.regions?.length??(trackFrames(t)?1:0),group:autoGroup64(t)}));
    return {bpm:state.bpm,beatOffset:state.beatOffset,tempoMap:state.tempoMap?.slice(0,128),
      tempoPoints:state.tempoMap?.length||0,beatsPerBar:4,ppq:scorePPQ,drumPitches:scoreKit,
      instruments:scoreVoices,tracks,next:page+32<state.tracks.length?page+32:null};
  }
  if(tool==='hepai_midi_notes'){
    fields('session','trackId','start');
    const t=index(a.trackId);if(!t?.score68)bad();
    const {notes,...parameters}=t.score68;
    return {trackId:t.id,offset:t.offset,parameters,ppq:scorePPQ,total:notes.length,
      notes:notes.slice(page,page+128).map(n=>({...n})),next:page+128<notes.length?page+128:null};
  }
  if(tool==='hepai_midi_preview'){
    fields('session','trackId','operation','kind','bars','repeat','grid','swing','attack','release','brightness','offset','notes','transpose','quantize');
    const t=index(a.trackId),op=a.operation;
    if(op==='create'?a.trackId!==undefined:!['replace','append','transform'].includes(op)||!scoreWritable(t))bad();
    if(op==='transform'?a.notes!==undefined:!Array.isArray(a.notes)||!a.notes.length||a.notes.length>64)bad();
    const raw=t?scoreValidate(t.score68):scoreDefault();
    if(a.kind!==undefined)raw.kind=a.kind;
    if(raw.kind==='sample'&&!t?.scoreSample68)bad();
    for(const k of ['bars','repeat','grid','swing','attack','release','brightness'])if(a[k]!==undefined)raw[k]=a[k];
    if(a.notes){
      if(a.notes.some(n=>!n||typeof n!=='object'||Object.keys(n).some(k=>!['p','t','d','v'].includes(k))))bad();
      raw.notes=op==='append'?raw.notes.concat(a.notes):a.notes;
    }
    if(a.quantize!==undefined&&typeof a.quantize!=='boolean')bad();
    if(a.transpose!==undefined&&(!Number.isInteger(a.transpose)||Math.abs(a.transpose)>24))bad();
    const draft=scoreValidate(raw);
    if(!draft.notes.length)bad();
    for(const n of draft.notes){
      n.p+=a.transpose||0;
      if(a.quantize){
        n.t=Math.min(draft.bars*scoreBar-draft.grid,Math.round(n.t/draft.grid)*draft.grid);
        n.d=Math.min(n.d,draft.bars*scoreBar-n.t);
      }
    }
    const x=scoreValidate(draft),offset=a.offset===undefined?t?.offset??0:a.offset;
    const {duration,events}=scoreSchedule(x,offset);
    if(offset+duration>(state.freeTimeline?3600:state.duration)+.00001)throw Error('编曲超出工程范围。');
    const planId=crypto.randomUUID();
    clearTimeout(mcpLocal.scoreTimer70);
    mcpLocal.scoreTimer70=setTimeout(()=>{if(mcpLocal.scorePlan70?.planId===planId)mcpLocal.scorePlan70=null},300000);
    mcpLocal.scorePlan70={planId,x,t,offset,stamp:scoreStamp70(t),source:t?.buffer,sample:t?.scoreSample68,until:performance.now()+300000};
    return {planId,operation:op,trackId:t?.id,offset,duration,kind:x.kind,notes:x.notes.length,triggers:events.length,
      ppq:scorePPQ,bars:x.bars,grid:x.grid,swing:x.swing,repeat:x.repeat,firstNotes:x.notes.slice(0,16),expiresInSec:300};
  }
  fields('session','planId','confirm');
  const plan=mcpLocal.scorePlan70;
  if(!plan||a.confirm!==true||plan.planId!==a.planId||plan.applying)throw Error('请先预览编曲，再确认写入。');
  const {x,t,offset,sample}=plan;
  const valid=()=>mcpLocal.scorePlan70===plan&&performance.now()<plan.until&&scoreStamp70(t)===plan.stamp&&
    (!t||scoreWritable(t)&&t.buffer===plan.source&&t.scoreSample68===sample);
  plan.applying=true;
  try{
    if(!valid())throw Error('工程已有变动，请重新预览。');
    const buffer=await scoreRender(x,offset,sample,{valid});
    verify();mcpCanEdit();
    if(!valid())throw Error('工程已有变动，请重新预览。');
    const track=scoreCommit(x,sample,buffer,offset,t,null,true);
    return {track:mcpTrackInfo(track),undo:'hepai_undo'};
  }finally{if(mcpLocal.scorePlan70===plan)mcpLocal.scorePlan70=null}
}
