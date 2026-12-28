// Keep personal corrections separate from the shipped words and from saved projects.
const originalWords=new Map();
const wordKey=song=>'lyrics.v1.'+song.id;
function initLibraryWords(songs=demo.library){
  for(const song of songs){
    originalWords.set(song,{lyrics:song.lyrics,lyricStatus:song.lyricStatus});
    const raw=studioPreference(wordKey(song),null);
    if(typeof raw!=='string'||!raw.trim()||raw.length>2097152)continue;
    try{
      if(parseLyrics(raw,song.duration).length)Object.assign(song,{lyrics:raw,lyricStatus:'local'});
    }catch{} // Corrupt local data must never prevent the library from opening.
  }
}
function libraryWordLabel(song){
  return {unverified:'歌词待校时',synced:'同步歌词',local:'本机歌词',draft:'转写歌词',partial:'片段歌词'}[song.lyricStatus]||
    (song.lyrics?.trim()?'有歌词':'需补歌词');
}
function libraryWordTimes(song){
  if(!originalWords.has(song))return [];
  if(song.lyricTimes?.length)return song.lyricTimes;
  return parseLyrics(originalWords.get(song).lyrics||'',song.duration).map(g=>g.time);
}
function prepareLibraryWords(song,raw){
  if(raw.length>2097152)throw Error('歌词太长，请控制在 2 MB 内。');
  const timed=/\[\d{1,4}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(raw);
  const groups=parseLyrics(raw,song.duration);
  if(!groups.length)throw Error('请添加实际歌词。空行和未填写的模板行会自动跳过。');
  const times=libraryWordTimes(song);
  const draft=!timed&&song.transcriptReview&&originalWords.has(song)?parseLyrics(originalWords.get(song).lyrics,song.duration).map(g=>g.time):[];
  const grid=draft.length===groups.length?draft:times;
  const matched=!timed&&grid.length===groups.length;
  if(matched)groups.forEach((g,i)=>g.time=grid[i]);
  return {raw:toLRC(groups),count:groups.length,timed,matched};
}
function librarySourceLink(song){
  if(!originalWords.has(song)||!song.lyricsSource)return '';
  const kind=song.lyricPageKind;
  const label=kind==='video'?'查看歌词视频':kind==='reference'?'查看参考歌词':kind==='text'?'查看歌词页':song.metadataOnly?'查看资料页':'查看发行页';
  const title=song.lyricPageNote||'在系统浏览器中打开《'+song.title+'》'+(song.editionLabel||'')+'的公开页面';
  return '<a class="libFile" href="'+esc(song.lyricsSource)+'" target="_blank" rel="noopener noreferrer" title="'+esc(title)+'">'+icon('music')+'<span>'+label+'</span></a>';
}
// The draft index is in milliseconds. A user's replacement text or retimed
// lines must never be marked just because they occupy the same line number.
function draftReviewLines(raw,original,times){
  const rows=value=>[...value.matchAll(/^\[(\d+):([0-5]\d)(?:[.:](\d{1,3}))?\](?:\[[^\]\r\n]+\])?([^\r\n]+)/gm)]
    .map(m=>({ms:(+m[1]*60+ +m[2])*1000+Number((m[3]||'').padEnd(3,'0')),start:m.index+m[0].length-m[4].length,end:m.index+m[0].length,text:m[4].trim()}));
  const flagged=new Set(times),source=rows(original).filter(r=>flagged.has(r.ms));
  return rows(raw).filter(r=>source.some(o=>Math.abs(o.ms-r.ms)<=10&&r.text===o.text));
}
function libraryWordsEditor(song,back){
  const shipped=originalWords.get(song),times=libraryWordTimes(song);
  if(!shipped)return;
  const same=song.id===state.libraryId;
  const editing=!!song.lyrics;
  const review=song.transcriptReview,marked=review?draftReviewLines(song.lyrics,shipped.lyrics,review.times):[];
  modal('《'+song.title+'》歌词','<div class="stack libraryWords">'+
    '<div class="row wrapRow"><button class="chip" id="wordsImport">'+icon('upload')+'导入 LRC / TXT</button>'+
    '<input type="file" id="wordsFile" hidden accept=".lrc,.txt">'+librarySourceLink(song)+
    (song.lyricBackup?'<a class="libFile" target="_blank" rel="noopener noreferrer" href="'+esc(song.lyricBackup)+'">发行页</a>':'')+
    (song.lyricTemplate?'<button class="chip" id="wordsTemplate">'+icon('download')+'下载模板</button>':'')+'</div>'+
    (review&&song.lyricStatus==='draft'?'<p class="hint">本机人声转写，共 '+review.lines+' 句。'+(review.localOnly?'尚未校对，':'已对照同版歌词页，')+marked.length+' 句建议复核。'+(review.omitted?'另有 '+review.omitted+' 处没听清，保留空缺。':'')+'</p>':'')+
    (song.lyricPageNote?'<p class="hint">'+esc(song.lyricPageNote)+'</p>':'')+
    (!review&&song.lyricTimeSource==='reference'?'<p class="hint">已备好本版的 '+times.length+' 个参考时间点。请去掉制作名单、分段标题和单独的歌手名，再预览校时。</p>':'')+
    '<p class="hint">粘贴你有权使用的歌词，每行一句。'+(review&&review.lines!==times.length?'保留 '+review.lines+' 行可沿用转写时间，'+times.length+' 行则匹配参考时间。':times.length?'纯文本正好 '+times.length+' 句时自动套用本曲时间。':'')+'带时间的 LRC 按原时间显示。</p>'+
    '<textarea id="wordsText" aria-label="曲库歌词" spellcheck="false" placeholder="每行一句，也可以粘贴带时间的 LRC"></textarea>'+
    '<div class="between wrapRow"><small class="hint" role="status" id="wordsCount"></small>'+
    (marked.length?'<button class="chip" id="wordsReview">定位待校对句 · '+marked.length+'</button>':'')+
    '<button class="chip" id="wordsPreview">预览时间标签</button></div>'+
    '<p class="hint">歌词只保存在这台设备的当前应用中。'+(same?'保存后同步到当前提词，录音和播放位置不变。':'不会切换当前工程。')+'</p>'+errBox+
    '<div class="foot wrapRow">'+(song.lyricStatus==='local'?'<button class="link" id="wordsRestore" style="margin-right:auto">恢复内置内容</button>':'')+
    '<button class="secondary" id="wordsBack">返回</button><button class="primary" id="wordsSave">保存到曲库</button></div></div>',true);
  const editor=$('wordsText');
  editor.value=song.lyrics||'';
  function check(){
    $('err').textContent='';
    try{
      const w=prepareLibraryWords(song,editor.value);
      $('wordsCount').textContent=w.count+' 句 · '+(w.timed?'沿用时间标签':w.matched?'已匹配逐句时间':'句数不匹配，将按全曲时长均分');
      $('wordsSave').disabled=$('wordsPreview').disabled=false;
      return w;
    }catch(e){
      $('wordsCount').textContent=editor.value.trim()?e.message:'等待添加歌词';
      $('wordsSave').disabled=$('wordsPreview').disabled=true;
    }
  }
  function apply(next){
    const raw=next.lyrics?libraryMergeLyrics(next.lyrics,libraryRaw(song),song.duration,next.lyricStatus==='partial'):libraryRaw(song);
    const groups=same?parseLyrics(raw,state.duration):null;
    if(!storeStudioPreference(wordKey(song),next===shipped?null:next.lyrics))throw Error('无法保存到本机，请检查存储空间或浏览器权限。');
    Object.assign(song,next);
    if(same)historyAction('更新曲库歌词',()=>{
      state.raw=raw;state.groups=groups;state.filter='';state.loop=false;paintSong();
    });
    back();toast(next===shipped?'已恢复内置内容':'已保存《'+song.title+'》的歌词');
  }
  editor.oninput=check;
  if($('wordsReview')){
    let position=-1;
    $('wordsReview').onclick=()=>{
      const rest=draftReviewLines(editor.value,shipped.lyrics,review.times);
      if(!rest.length){$('wordsReview').textContent='没有待定位的原句';return}
      const index=Math.max(0,rest.findIndex(r=>r.start>position)),row=rest[index];
      position=row.start;
      editor.focus();
      editor.setSelectionRange(row.start,row.end);
      const line=editor.value.slice(0,row.start).split('\n').length-1;
      editor.scrollTop=Math.max(0,line*parseFloat(getComputedStyle(editor).lineHeight)-editor.clientHeight/3);
      $('wordsReview').textContent='下一处 · '+(index+1)+' / '+rest.length+' · '+mmss(row.ms/1000);
    };
  }
  $('wordsPreview').onclick=()=>{const w=check();if(w){editor.value=w.raw;check();editor.focus();editor.setSelectionRange(0,0);editor.scrollTop=0}};
  $('wordsImport').onclick=()=>$('wordsFile').click();
  $('wordsFile').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    try{const raw=await textFile(file);if(editor.isConnected){editor.value=raw;check()}}
    catch(err){if(editor.isConnected)fail(err.message)}
    finally{e.target.value=''}
  };
  if($('wordsTemplate'))$('wordsTemplate').onclick=()=>download(new Blob([song.lyricTemplate],{type:'text/plain;charset=utf-8'}),song.title+'_歌词模板.lrc');
  $('wordsBack').onclick=back;
  if($('wordsRestore'))$('wordsRestore').onclick=()=>{
    if(!confirm('要删除这首歌在本机保存的歌词，恢复内置内容吗？'))return;
    try{apply(shipped)}catch(e){fail(e.message)}
  };
  $('wordsSave').onclick=()=>{
    const w=check();if(!w)return;
    try{apply({lyrics:w.raw,lyricStatus:'local'})}catch(e){fail(e.message)}
  };
  check();if(!editing)editor.focus();
}
