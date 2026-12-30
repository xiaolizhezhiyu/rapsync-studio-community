$('libraryBtn').onclick=()=>libraryAlbumPanel();
$('undoBtn').onclick=$('roomUndo').onclick=$('panelUndo').onclick=historyUndo;
$('redoBtn').onclick=$('roomRedo').onclick=$('panelRedo').onclick=historyRedo;historyUpdateUI();
async function startStudio(){
  const controls=['play','producerBtn','projectsBtn','libraryBtn','importBtn','record','mixBtn','exportBtn','editBtn','takesBtn','railRecord','railRack','projectSave','trackSummary'];
  controls.forEach(id=>$(id).disabled=true);
  paintRate();paintVolume();
  try{
    try{await restoreSingles()}catch{toast('个人曲库暂时不可用，请检查本机存储空间。')}
    await calibrateRack66();
    const first=librarySongs()[0];
    if(first)await loadLibrarySong(first,{initial:true,at:0});
    else startBlankStudio(true);
  }catch(e){
    console.error(e);
    startBlankStudio(true);
    toast('曲库加载失败，可重新选曲或导入本地歌曲。');
  }finally{controls.forEach(id=>$(id).disabled=false)}
}
initLibraryWords();
bindLocalProjects();
startStudio().then(()=>{scanRescues(true);ingestBoot().catch(()=>toast('导入队列暂不可用，请检查本机存储。'))});
