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
    const wait=ms=>new Promise(done=>setTimeout(done,ms));
    const require=(ok,m)=>{if(!ok)throw Error(m)};
    const limit=async(fn,ms)=>{
      const end=performance.now()+ms;
      while(!fn()){if(performance.now()>end)throw Error('MCP timeout');await wait(40)}
    };
    const report=result;
    await wait(150);
    if(window.__probeMcp){
      report.stage='mcp';require(mcpLocal.mode==='off','接口必须默认关闭');
      const buffer=ac.createBuffer(1,48000*6,48000),x=buffer.getChannelData(0);
      for(let i=0;i<x.length;i++)if(i%24000<2400)x[i]=.2*Math.sin(.12*i);
      const file=new File([makeWav(buffer)],'检测单曲.wav',{type:'audio/wav'});
      const id=++mcpLocal.next;mcpLocal.imports.set(id,{id,name:'检测单曲',file});
      mcpSetMode('read');
      await limit(()=>mcpLocal.log.some(s=>s.includes('查看临时素材')),15000);
      mcpSetMode('edit');
      await limit(()=>mcpLocal.log.some(s=>s.includes('补全曲库单曲 · 成功')),15000);
      await wait(200);
      const single=[...singleRecords.values()][0];
      require(single?.fields.artist==='合拍测试'&&single.fields.bpm===120,'单曲分析补全错误');
      mcpSetMode('off');await wait(120);
      report.mcpBridge=true;
    }
    Object.assign(result,{ok:true,tracks:state.tracks.length,presets:profiles.length});
  }catch(e){result.error=String(e)}
  chrome.webview.postMessage({selfTestReport:result});
})();
