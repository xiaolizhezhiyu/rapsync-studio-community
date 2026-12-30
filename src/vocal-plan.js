// All cue positions use the unshifted song clock. Performer assignments and
// musical form are independent: a singer may cross a chorus or enter mid-verse.
const vocalKinds={verse:'主歌',chorus:'副歌',bridge:'桥段',intro:'前奏',outro:'尾奏'};
const vocalControls={
  level:['人声电平',-6,6,0,'dB'],tone:['明亮度',-5,5,0,'dB'],control:['压缩深度',-6,6,0,'dB'],
  space:['混响发送',-18,8,0,'dB'],echo:['延迟发送',-18,8,0,'dB'],width:['左右宽度',0,180,100,'%'],double:['双轨厚度',-18,6,0,'dB']
};
const vocalDefaults={
  verse:[0,-.3,-.5,-2.5,-3,75,-4],chorus:[.65,.9,.7,1.4,1.2,130,1],
  bridge:[-.3,-.5,-.8,.4,1.1,101,-2.5],intro:[-.5,-.7,-.8,-1.5,-2,75,-4],outro:[-.65,-.5,-1,1,.3,105,-3]
};
function activeVocalSong(){return demo.library.find(s=>s.id===state.libraryId)||singleRecords.get(state.libraryId)?.song||null}
function vocalMacro(kind){
  return Object.fromEntries(Object.keys(vocalControls).map((k,i)=>[k,(vocalDefaults[kind]||vocalDefaults.verse)[i]]));
}
function safeSinger(id,plan=state.vocalPlan){return plan?.players.some(p=>p.id===id)?id:''}
function safeVocalPlan(raw,duration,song){
  // Pre-1.9 projects retain their exact fixed mix until the user opts in.
  const fallback=()=>{
    if(!song?.vocalPlan||!Number.isFinite(duration)||duration<=0)return null;
    const plan=historyClone(song.vocalPlan);
    plan.rows=plan.rows.filter(r=>r.start<duration);
    plan.enabled=false;plan.legacy=true;
    return plan.rows.length?safeVocalPlan(plan,duration,null):null;
  };
  if(!raw||raw.version!==1||!Array.isArray(raw.players)||raw.players.length<1||raw.players.length>4||
      !Array.isArray(raw.rows)||!raw.rows.length||raw.rows.length>128)return fallback();
  const players=raw.players.map((v,i)=>({
    id:'ABCD'[i],name:typeof v?.name==='string'&&v.name.trim()?v.name.trim().slice(0,32):voiceById(v?.base)?.artist||'',base:voiceById(v?.base)?.id||'',chorus:voiceById(v?.chorus)?.id||'',bridge:voiceById(v?.bridge)?.id||''
  }));
  if(players.some(p=>!p.base))return fallback();
  const plan={version:1,enabled:raw.enabled===true,players,rows:[],note:String(raw.note||'').slice(0,210),inputs:{}};
  if(raw.legacy===true&&!plan.enabled)plan.legacy=true;
  if(raw.parkedRack)plan.parkedRack=safeRack(raw.parkedRack);
  for(const key of ['mono','left','right'])plan.inputs[key]=safeSinger(raw.inputs?.[key],plan);
  for(const row of raw.rows){
    if(!Number.isFinite(row?.start)||row.start<0||row.start>=duration||
        (plan.rows.length?row.start-plan.rows.at(-1).start<.099999:row.start!==0))return fallback();
    const kind=Object.hasOwn(vocalKinds,row.kind)?row.kind:'verse';
    const clean={start:row.start,kind,singer:safeSinger(row.singer,plan)||'A',name:String(row.name||vocalKinds[kind]).slice(0,54)};
    for(const [k,[,min,max,def]] of Object.entries(vocalControls))clean[k]=Number.isFinite(row[k])?clamp(row[k],min,max):def;
    if(players.length>=2&&row.together===true)clean.together=true;
    if(voiceById(row.specific))clean.specific=row.specific;
    if(players.length===2&&row.other&&typeof row.other==='object'){
      clean.other={};
      for(const [k,[,min,max]] of Object.entries(vocalControls))clean.other[k]=Number.isFinite(row.other[k])?clamp(row.other[k],min,max):clean[k];
      if(voiceById(row.other.specific))clean.other.specific=row.other.specific;
    }
    if(players.length>2){
      clean.voices={};
      for(const p of players){
        if(p.id===clean.singer)continue;
        const src=row.voices?.[p.id],values={};
        for(const [k,[,min,max]] of Object.entries(vocalControls))values[k]=Number.isFinite(src?.[k])?clamp(src[k],min,max):clean[k];
        if(voiceById(src?.specific))values.specific=src.specific;
        clean.voices[p.id]=values;
      }
    }
    plan.rows.push(clean);
  }
  return plan;
}
function initialVocalPlan(){
  const song=activeVocalSong();
  if(song?.vocalPlan)return safeVocalPlan(song.vocalPlan,state.duration,song);
  const base=voiceById(state.mixProfile)?.id||profiles[0].id;
  return {version:1,enabled:false,note:'在换人或进入副歌的位置插入分段。每条音轨可以独立锁定歌手。',inputs:{mono:'',left:'',right:''},
    players:[{id:'A',name:'歌手 A',base,chorus:'',bridge:''}],rows:[{start:0,name:'主歌',kind:'verse',singer:'A',...vocalMacro('verse')}]};
}
function playerOf(id,plan=state.vocalPlan){return plan?.players.find(p=>p.id===id)||plan?.players[0]}
function playerName(player){return player?.name||voiceById(player?.base)?.artist||'未指定'}
function vocalPartName(row,plan=state.vocalPlan){
  if(row.together&&plan?.players.length>=2)return '合唱 · '+row.singer+' 领唱';
  return playerName(playerOf(row.singer,plan));
}
function duetInputs(){
  const p=state.vocalPlan;
  return !!(p?.enabled&&!state.fx.rack&&p.players.length>=2&&p.inputs.left&&p.inputs.right&&p.inputs.left!==p.inputs.right);
}
function vocalRowIndex(t,plan=state.vocalPlan){
  if(!plan)return 0;
  let a=-1,b=plan.rows.length;
  while(b-a>1){const i=(a+b)>>1;if(plan.rows[i].start<=t+1e-8)a=i;else b=i}
  return Math.max(0,a);
}
function vocalRowAt(t,plan=state.vocalPlan){return plan?.rows[vocalRowIndex(t,plan)]}
function vocalValues(row,slot){
  if(!slot||row.singer===slot)return row;
  // The second take inherits the passage contour, never the lead's one-off preset.
  return row.voices?.[slot]||row.other||vocalAmounts(row);
}
function vocalAmounts(row){return Object.fromEntries(Object.keys(vocalControls).map(k=>[k,row[k]]))}
function splitVocalValues(row,slot,plan=state.vocalPlan){
  if(plan?.players.length>2){
    if(!slot||row.singer===slot)return row;
    row.voices??={};
    return row.voices[slot]??=vocalAmounts(row);
  }
  if(plan?.players.length>1&&!row.other)row.other=vocalAmounts(row);
  return row.singer===slot||!slot?row:row.other;
}
function assignVocalSinger(row,to,plan=state.vocalPlan){
  if(row.singer===to)return;
  const before={...vocalAmounts(row),specific:row.specific||''};
  if(row.voices||plan?.players.length>2){
    row.voices??={};
    const next=row.voices[to]||vocalAmounts(row);
    row.voices[row.singer]=before;
    delete row.voices[to];
    Object.assign(row,next,{specific:next.specific||'',singer:to});
    return;
  }
  if(row.other){Object.assign(row,row.other,{specific:row.other.specific||''});row.other=before}
  else if(row.specific){row.other=before;delete row.specific}
  row.singer=to;
}
function vocalRecipe(row,locked='',plan=state.vocalPlan,standard=false){
  const player=playerOf(locked||row?.singer,plan);
  if(!player||!row)return null;
  const oneOff=standard?null:voiceById(vocalValues(row,locked).specific);
  return oneOff||voiceById((row.kind==='chorus'?player.chorus:row.kind==='bridge'?player.bridge:'')||player.base);
}
function followsVocalPlan(t){
  return !!(state.vocalPlan?.enabled&&voiceEligible(t)&&!t.profile&&!rackForTrack(t));
}
function selectedVoice(t,at=state.time){
  if(!voiceEligible(t)||t.profile==='dry')return null;
  if(t.profile)return voiceById(t.profile);
  if(followsVocalPlan(t))return vocalRecipe(vocalRowAt(at),t.singer);
  if(safeSinger(t.singer))return voiceById(playerOf(t.singer).base);
  return voiceById(state.mixProfile);
}
function vocalRouteName(t,at=state.time){
  const p=selectedVoice(t,at);
  if(!p)return '原声';
  if(!followsVocalPlan(t))return p.artist+' · '+p.style;
  const row=vocalRowAt(at),slot=t.singer||row.singer;
  return (state.vocalPlan.players.length>1?slot+' · ':'')+playerName(playerOf(slot))+' · '+vocalKinds[row.kind];
}
function inputSinger(ch){
  const plan=state.vocalPlan;
  if(!plan?.enabled||state.fx.rack)return '';
  return safeSinger(plan.inputs[$('micRoute').value==='pair'?(ch?'right':'left'):'mono']);
}
function routeTrack(ch){return {role:'主唱',singer:inputSinger(ch)}}
function vocalSelection(t){return t.rack?'__rack__':t.profile|| (safeSinger(t.singer)?'@'+t.singer:'')}
function vocalChoice(value,t){
  if(value==='__rack__'||value.startsWith('harmony:'))return {profile:t.profile||'',singer:safeSinger(t.singer)};
  if(value.startsWith('@'))return {profile:'',singer:safeSinger(value.slice(1))};
  return {profile:value==='dry'?'dry':voiceById(value)?.id||'',singer:''};
}
function vocalTrackOptions(t){
  const p=state.vocalPlan,auto=!!p?.enabled&&!state.fx.rack;
  const follow=state.fx.rack?'跟随全曲 DIY':auto?'自动 · 跟随分段':'跟随全曲';
  return '<option value="">'+follow+'</option>'+(t.rack?'<option value="__rack__">DIY · '+esc(t.rack.name)+'</option>':'')+
    harmonyTrackOptions()+
    (p?.players.length>1?'<optgroup label="固定歌手">'+p.players.map(v=>'<option value="@'+v.id+'">'+v.id+' · '+esc(playerName(v))+(p.enabled?' · 随段落':' · 固定')+'</option>').join('')+'</optgroup>':'')+
    '<option value="dry">原声</option><optgroup label="固定预设 · 全程一致">'+profiles.map(p=>'<option value="'+p.id+'">'+esc(p.artist+' · '+p.style)+'</option>').join('')+'</optgroup>';
}
function mixNoteProfiles(){
  const ids=new Set([state.mixProfile,...state.tracks.map(t=>t.profile)]);
  for(const p of state.vocalPlan?.players||[])for(const key of ['base','chorus','bridge'])ids.add(p[key]);
  for(const r of state.vocalPlan?.rows||[]){ids.add(r.specific);ids.add(r.other?.specific);for(const v of Object.values(r.voices||{}))ids.add(v.specific)}
  return [...ids].map(voiceById).filter(Boolean);
}
// Send one processed voice to the output at a time. Ramping before the send
// preserves reverb and delay tails from the preceding singer. The source is
// never restarted at a cue. The short ramps are sampled at the seek position.
function vocalSegments(t,from,end){
  if(!followsVocalPlan(t))return null;
  const rows=state.vocalPlan.rows,first=vocalRowIndex(from),out=[];
  for(let i=Math.max(0,first-1);i<rows.length;i++){
    const row=rows[i];
    if(i>first&&row.start>end)break;
    const prev=rows[i-1],next=rows[i+1];
    const blend=prev?Math.min(.065,(row.start-prev.start)*.4,(next?next.start-row.start:1)*.4):0;
    const values=vocalValues(row,t.singer);
    out.push({row:values,profile:vocalRecipe(row,t.singer),start:row.start,blend});
  }
  return out;
}
function vocalCurve(param,segments,when,from,rate,read){
  let old=read(segments[0]),first=old;
  for(let i=1;i<segments.length;i++){
    const cue=segments[i],v=read(cue);
    if(cue.start>from)break;
    first=cue.blend&&from<cue.start+cue.blend?old+(v-old)*(from-cue.start)/cue.blend:v;
    old=v;
  }
  param.setValueAtTime(first,when);
  old=read(segments[0]);
  for(let i=1;i<segments.length;i++){
    const cue=segments[i],v=read(cue),finish=cue.start+cue.blend;
    if(finish>from&&Math.abs(v-old)>1e-8){
      if(cue.start>from)param.setValueAtTime(old,when+(cue.start-from)/rate);
      param.linearRampToValueAtTime(v,when+(finish-from)/rate);
    }
    old=v;
  }
}
// When converting to a DIY rack the editor starts at the current passage.
// Editing the rack takes priority. Reverting reveals the original plan.
function vocalRackSnapshot(t,at=state.time){
  const p=selectedVoice(t,at),fx=safeFX(state.fx);
  if(!p||!followsVocalPlan(t))return {p,fx};
  const source=vocalRowAt(at),row={...source,...vocalValues(source,t.singer)};
  for(const k of ['tone','control','space','echo'])if(fx[k]!==-36)fx[k]=clamp(fx[k]+row[k],...fxLimits[k]);
  fx.width=clamp(fx.width*row.width/100,...fxLimits.width);
  return {p,fx,row};
}
