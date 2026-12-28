// Runs only under --self-test in an isolated WebView2 profile.
(async()=>{
  const result={ok:false};
  try{
    const deadline=performance.now()+15000;
    while(typeof state==='undefined'||$('record').disabled||!state.tracks.length){
      if(performance.now()>deadline)throw Error('Studio startup timed out');
      await new Promise(done=>setTimeout(done,50));
    }
    if(!nativeDesktop||demo.library.length||!state.freeTimeline||state.tracks.length!==3||
       !state.tracks.every(t=>t.blank)||!$('welcomeImport')||!$('welcomeRecord'))throw Error('Expected a blank project');
    $('welcomeImport').click();
    if(!$('musicFile')||!$('panel').open)throw Error('Import unavailable');
    $('panel').close();
    $('libraryBtn').click();
    if(!$('addSingle')||!$('panel').open)throw Error('Empty library unavailable');
    $('panel').close();
    Object.assign(result,{ok:true,tracks:state.tracks.length,presets:profiles.length});
  }catch(e){result.error=String(e)}
  chrome.webview.postMessage({selfTestReport:result});
})();
