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
      // Expose only an isolated synthetic three-lane session to the stdio
      // harness. The blank project is restored after permission is revoked.
      const original=historySnapshot(),position=state.time;
      const length=48000*6,voice=ac.createBuffer(1,length,48000),guide=ac.createBuffer(1,length,48000);
      const bed=ac.createBuffer(2,length,48000),v=voice.getChannelData(0),g=guide.getChannelData(0);
      const left=bed.getChannelData(0),right=bed.getChannelData(1);
      for(let i=0;i<length;i++){
        const phase=2*Math.PI*i/48000,env=.65+.28*Math.sin(phase*1.3);
        const base=.11*Math.sin(phase*212)+.053*Math.cos(phase*636)+.019*Math.cos(phase*1272);
        v[i]=env*(base+.007*Math.sin(phase*3180));
        g[i]=env*(1.17*base+.023*Math.sin(phase*3180)+.005*Math.sin(phase*6784));
        left[i]=.038*Math.sin(phase*95)+.009*Math.sin(phase*370);
        right[i]=.035*Math.sin(phase*95)+.009*Math.sin(phase*398);
      }
      const backing=track('MCP · 合成伴奏','伴奏',bed,.86),lead=track('MCP · 合成主唱','主唱',voice,.72);
      const ref=track('MCP · 合成参考','主唱',guide,1,true);
      ref.guide=true;lead.profile='dry';ref.profile='dry';
      beginLocalSession();resetProjectHistory();
      setSong({title:'MCP · 静默混音测试',artist:'RapSync',demo:false,tracks:[backing,lead,ref],
        raw:'',duration:6,time:0,bpm:120,key:'C',scale:'major',keySource:'manual',
        takes:[{track:lead,serial:5,batch:5}],fx:safeFX({chain:[]})});
      const buffer=ac.createBuffer(1,48000*6,48000),x=buffer.getChannelData(0);
      for(let i=0;i<x.length;i++)if(i%24000<2400)x[i]=.2*Math.sin(.12*i);
      const file=new File([makeWav(buffer)],'检测单曲.wav',{type:'audio/wav'});
      const id=++mcpLocal.next;mcpLocal.imports.set(id,{id,name:'检测单曲',file});
      mcpSetMode('read');
      await limit(()=>mcpLocal.log.some(s=>s.includes('查看临时素材')),35000);
      mcpSetMode('edit');
      await limit(()=>mcpLocal.log.some(s=>s.includes('补全曲库单曲 · 成功')),65000);
      await wait(200);
      const single=[...singleRecords.values()][0];
      require(single?.fields.artist==='合拍测试'&&single.fields.bpm===120,'单曲分析补全错误');
      require(!state.playing&&!state.recording&&!mcpLocal.render71,'离线测试误启动了传输或遗留任务');
      require(state.tracks.length===3&&state.tracks[1].buffer===voice&&!state.tracks[1].rack&&
        state.tracks[2].buffer===guide&&state.tracks[2].guide&&state.tracks[2].mute,'混音测试覆盖原轨或未正确撤回');
      mcpSetMode('off');await wait(120);
      clearTimeout(projects.timer);if(projects.session.saving)await projects.session.saving;
      state.time=position;historyRestore(original);resetProjectHistory();
      report.mcpBridge=true;report.mcpMix71={synthetic:true,originalPreserved:true,guideMuted:true,silent:true};
    }
    Object.assign(result,{ok:true,tracks:state.tracks.length,presets:profiles.length});
  }catch(e){result.error=String(e)}
  chrome.webview.postMessage({selfTestReport:result});
})();
