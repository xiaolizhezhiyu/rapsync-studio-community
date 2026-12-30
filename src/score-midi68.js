// Standard MIDI file interchange. Keep the source tick positions, not
// wall-clock seconds. Import merges note events onto the current instrument.
function midiWrite68(raw,bpm){
  const x=scoreValidate(raw),events=[],channel=x.kind==='drums'?9:0;
  const be=(x,n)=>Array.from({length:n},(_,i)=>x>>>((n-1-i)*8)&255);
  const vlq=x=>{const a=[x&127];while((x>>>=7)>0)a.unshift((x&127)|128);return a};
  const track=[0,255,81,3,...be(Math.round(60000000/clamp(bpm,30,300)),3),0,255,88,4,4,2,24,8];
  const length=x.bars*scoreBar;
  for(let i=0;i<x.repeat;i++)for(const n of x.notes){
    const t=i*length+Math.round(scoreSwing(x,n.t));
    events.push([t,0x90+channel,n.p,n.v],[Math.max(t+1,i*length+Math.round(scoreSwing(x,n.t+n.d))),0x80+channel,n.p,0]);
  }
  let at=0;
  for(const [t,cmd,p,v] of events.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){
    track.push(...vlq(t-at),cmd,p,v);at=t;
  }
  track.push(...vlq(Math.max(0,length*x.repeat-at)),255,47,0);
  const header=new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,...be(scorePPQ,2),77,84,114,107,...be(track.length,4)]);
  return new Blob([header,new Uint8Array(track)],{type:'audio/midi'});
}
function midiRead68(bytes,bar=1,drums=false){
  if(!(bytes instanceof Uint8Array)||bytes.length>4*1024*1024||!Number.isInteger(bar)||bar<1||bar>100000)throw Error('MIDI 文件或起始小节无效。');
  let pos=0,end=bytes.length,events=0;
  const error=()=>{throw Error('MIDI 数据不完整，或事件数量超出限制。')};
  const get=()=>pos<end?bytes[pos++]:error(),read=n=>{let x=0;while(n-->0)x=x*256+get();return x};
  const vlq=()=>{let x=0;for(let i=0;i<4;i++){const c=get();x=x*128+(c&127);if(c<128)return x}error()};
  if(read(4)!==0x4d546864)error();
  const head=read(4),type=read(2),tracks=read(2),ppq=read(2);
  if(head<6||type>1||!tracks||tracks>128||!ppq||ppq>=32768)throw Error('请使用带 PPQ 时基的 MIDI 0 或 1 型文件。');
  pos=8+head;const a=(bar-1)*scoreBar,b=a+16*scoreBar,notes=[];let last=0,skip=0;
  const emit=(note,t)=>{
    if(t<=a||note.t>=b)return;
    if(drums&&!scoreKit.some(item=>item[0]===note.p)){skip++;return}
    if(notes.length>=scoreLimit)throw Error('此段超过 2048 个音符，请精简文件。');
    const pos=Math.max(a,note.t);
    notes.push({t:pos-a,p:note.p,d:Math.min(b-pos,Math.max(1,t-pos)),v:note.v});
  };
  for(let k=0;k<tracks;k++){
    end=bytes.length;
    if(read(4)!==0x4d54726b)error();
    const size=read(4);end=pos+size;if(end>bytes.length)error();
    const active=new Map(),pedal=new Set(),held=new Map();let tick=0,run=0,t=0;
    while(pos<end){
      if(++events>160000)error();
      tick+=vlq();t=Math.round(tick*scorePPQ/ppq);last=Math.max(last,t);
      let status=get();
      if(status<128){if(!run)error();pos--;status=run}
      if(status===255||status===240||status===247){
        const meta=status===255?get():-1,len=vlq();if(pos+len>end)error();
        pos+=len;run=0;if(meta===47){pos=end;break}continue;
      }
      if(status>=240)error();run=status;
      const cmd=status>>4,ch=status&15,p=get(),v=(cmd===12||cmd===13)?0:get(),key=ch*128+p;
      if(p>=128||v>=128)error();
      if(cmd===9&&v){
        if(active.has(key))emit(active.get(key),t);
        active.set(key,{t,p,v});
      }else if(cmd===8||cmd===9){
        const n=active.get(key);if(!n)continue;active.delete(key);
        if(pedal.has(ch)){if(!held.has(ch))held.set(ch,[]);held.get(ch).push(n)}else emit(n,t);
      }else if(cmd===11&&p===64){
        if(v>=64)pedal.add(ch);
        else{pedal.delete(ch);for(const n of held.get(ch)||[])emit(n,t);held.delete(ch)}
      }
    }
    for(const n of active.values())emit(n,Math.max(n.t+1,t));
    for(const list of held.values())for(const n of list)emit(n,t);
  }
  if(!notes.length)throw Error(drums?'此区间没有可用的鼓组音符。':'此区间没有音符，请更改导入起点。');
  const bars=Math.min(16,Math.max(1,Math.ceil(Math.max(last-a,...notes.map(n=>n.t+n.d))/scoreBar)));
  return {notes,bars,skip,more:last>b};
}
