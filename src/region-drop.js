// Windows Explorer and HTML file drops share this path. Decode the full
// batch before touching the timeline so one invalid file cannot split an edit.
function extendForSources(tracks){
  const end=tracks.reduce((n,t)=>Math.max(n,t.offset+trackDuration(t)),0);
  if(end<=state.duration+.000001)return false;
  if(!state.freeTimeline)return true;
  if(end>3600)throw Error('导入后将超过 60 分钟，请缩短音频或向前移动落点。');
  state.duration=Math.ceil(end);
  state.groups=parseLyrics(state.raw,state.duration);
  paintSong();
  return false;
}
function roomCanDrop(){
  return room.active&&!state.recording&&!state.busy&&!room.editDrag&&!$('panel').open;
}
async function importLaneFiles(files,target,at){
  if(!roomCanDrop()||!files.length)return;
  const invalid=files.find(f=>!f.size||!(/^audio\//i.test(f.type)||/\.(mp3|wav|wave|m4a|ogg|oga|opus|aac|flac|mp4|webm|aif|aiff|wma)$/i.test(f.name)));
  if(invalid)return toast('请拖入本地音频文件 · 无法读取「'+invalid.name+'」');
  if(target){
    const why=canPlaceRegion(target,at);if(why)return toast(why);
  }
  pause();state.busy=true;roomTransport();
  try{
    const batch=[];
    for(const file of files){
      const name=base(file).slice(0,100)||'本地音频',role=inferStemRole(name);
      const trackData=track(name,role,await decode(file),.85,false,at);
      batch.push(trackData);
    }
    let clipped=false;
    historyAction('拖入 '+batch.length+' 个音频文件',()=>{
      const first=batch[0];
      if(target&&first.buffer.sampleRate!==target.buffer.sampleRate)throw Error('采样率不一致，请重新导入。');
      clipped=extendForSources(batch);
      let after=target||state.tracks.at(-1);
      for(const next of batch){
        if(target&&next===first)continue;
        insertLane(next,after);after=next;
      }
      if(target){
        const c={id:1,at:0,from:0,frames:first.buffer.length,label:Array.from(first.name).slice(0,32).join('')};
        placeRegion({t:first,c},target,at,true);
      }
      refreshRoom();
      if(!target)selectPiece(first,trackPieces(first)[0]);
      revealLane(target||first);
      lastPixel=-1;
    });
    toast('已拖入 '+batch.length+' 个音频 · '+timeText(at)+(clipped?' · 歌曲结束后的部分不播放':''));
  }catch(err){toast(err.message||'导入失败，请检查所选文件。')}
  finally{state.busy=false;roomTransport()}
}
function bindLaneFileDrop(host){
  let hint,hover,timer;
  function clear(){
    clearTimeout(timer);hint?.remove();hint=null;
    hover?.classList.remove('rs-file-ok','rs-file-bad');hover=null;
  }
  function locate(e){
    const lane=e.target.closest?.('.rs-lane[data-track]');
    const t=lane&&state.tracks.find(x=>x.id===+lane.dataset.track);
    const rect=$('rulerArea').getBoundingClientRect();
    let at=e.clientX<=rect.left+5?0:viewTime(e.clientX);
    if(room.snap||e.shiftKey)at=snapTrackOffset(at,t);
    at=clamp(at,0,Math.max(0,state.duration-1/ac.sampleRate));
    return {t,at,lane,error:t&&canPlaceRegion(t,at)};
  }
  function intercept(e){
    if(!e.dataTransfer?.types.includes('Files'))return false;
    e.preventDefault();e.stopPropagation();
    if(roomCanDrop())return true;
    e.dataTransfer.dropEffect='none';clear();return false;
  }
  host.addEventListener('dragover',e=>{
    if(!intercept(e))return;
    const {t,at,lane,error}=locate(e);
    const next=lane||host;
    if(hover!==next)clear();
    if(!hint){
      hover=next;hint=document.createElement('div');hint.className='rs-file-cue';
      hint.append(document.createElement('span'));
      (lane?.querySelector('.rs-strip')||host).append(hint);
    }
    hover.classList.toggle('rs-file-ok',!error);hover.classList.toggle('rs-file-bad',!!error);
    const strip=hint.parentElement.getBoundingClientRect();
    const x=clamp(e.clientX-strip.left,0,strip.width);
    if(!t)hint.style.top=clamp(e.clientY-strip.top-24,0,Math.max(0,strip.height-50))+host.scrollTop+'px';
    hint.style.left=(t?clamp(ratioAt(at),0,1)*strip.width:x)+'px';
    hint.classList.toggle('rs-file-right',x>strip.width*.55);
    hint.firstChild.textContent=error||timeText(at)+' · '+(t?'放入 '+t.name:'新建音轨');
    e.dataTransfer.dropEffect=error?'none':'copy';
    clearTimeout(timer);timer=setTimeout(clear,700);
  });
  host.addEventListener('drop',e=>{
    if(!intercept(e))return;
    const {t,at,error}=locate(e);clear();
    if(error)return toast(error);
    importLaneFiles(Array.from(e.dataTransfer.files),t,at);
  });
  host.addEventListener('dragleave',e=>{if(!e.relatedTarget||!host.contains(e.relatedTarget))clear()});
  window.addEventListener('blur',clear);
}
