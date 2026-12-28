// A print contains only ordinary project audio and a human-readable recipe.
// Code paths and vendor binaries are never serialized into projects.
let vstSeq42=0,vstSession42=null;
const vstJobs42=new Map();
function safePrint42(x){
  if(!x||typeof x.name!=='string')return undefined;
  const params=Object.entries(x.params||{}).filter(([k,v])=>k.length<=180&&Number.isFinite(v)&&v>=0&&v<=1).slice(0,768);
  return {name:x.name.slice(0,110),maker:String(x.maker||'').slice(0,110),wet:clamp(Number(x.wet)||0,0,1),
    tail:clamp(Number(x.tail)||0,0,8),instrument:!!x.instrument,params:Object.fromEntries(params)};
}
if(nativeDesktop)window.chrome.webview.addEventListener('message',e=>{
  const id=e.data?.vstReply,callback=vstJobs42.get(id);
  if(callback){vstJobs42.delete(id);callback(e.data)}
});
function vstCall42(vst,args={}){
  return new Promise((resolve,reject)=>{
    const id=++vstSeq42,timer=setTimeout(()=>{vstJobs42.delete(id);reject(Error('插件等待超时，请重试。'))},vst==='choose'?300000:30000);
    vstJobs42.set(id,m=>{clearTimeout(timer);if(m.error)reject(Error(m.error));else resolve(m.value)});
    window.chrome.webview.postMessage({vst,id,...args});
  });
}
function vstStop42(){
  const s=vstSession42;if(!s)return;
  vstSession42=null;vstSilence42(s);if(nativeDesktop)vstCall42('forget').catch(()=>{});
}
function vstSilence42(s){
  if(s.src){try{s.src.stop();s.src.disconnect()}catch{}s.src=null}
  if($('p42VstListen'))$('p42VstListen').textContent='试听结果';
}
function vstMidi42(note,velocity){
  const s=vstSession42;
  if(!s?.armed||!$('panel').open||!$('p42VstKeys'))return false;
  if(s.notes.length>=12000)return true;
  s.start??=performance.now();
  const time=(performance.now()-s.start)/1000;
  if(time>600)return true;
  s.notes.push([roundTime(time),note,velocity]);
  $('p42VstMidiCount').textContent=s.notes.filter(e=>e[2]).length+' 个音符 · '+time.toFixed(1)+' 秒';
  return true;
}
function vstMarkup42(t){
  const last=safePrint42(t.pluginPrint);
  return '<section class="p42Block"><div class="p42Line"><h3>VST3 · 独立进程</h3><button class="chip" id="vstResume47" hidden>恢复实时参数</button><button class="chip" id="vstLiveOff" hidden>卸载实时插件</button><button id="p42VstChoose" class="secondary" disabled>选择插件</button></div>'+
    '<small>仅选择可信的 Windows x64 插件。插件拥有当前用户的文件权限。若是目录包，进入 Contents → x86_64-win 选择 .vst3 文件。</small>'+
    (last?'<p class="p42Caption">此轨由 '+esc(last.maker+' · '+last.name)+' 渲染，干湿比 '+Math.round(last.wet*100)+'%。打开工程不会加载插件。</p>':'')+
    '<div class="p42Line"><select id="p42VstClass" aria-label="插件类型" hidden></select><b id="p42VstName"></b></div>'+
    '<div id="p42VstControls" hidden><input id="p42ParamSearch" type="search" placeholder="筛选插件参数"><div id="p42VstParams"></div>'+
    '<div id="p42VstKeys" hidden><div class="p42Line"><button id="p42VstConnect" class="chip">连接 MIDI</button><button id="p42VstArm" aria-pressed="false" class="chip">记录琴键</button>'+
    '<button class="link" id="p42VstReset">清除音符</button><span id="p42VstMidiCount"></span></div></div>'+
    '<div class="p42Line"><label id="p42VstBlend" class="field">干湿比 (%)<input type="number" id="p42Wet" min="0" max="100" value="100"></label>'+
    '<label class="field">尾音 (秒)<input type="number" id="p42Tail" min="0" max="8" value="1" step=".1"></label>'+
    '<label id="vstChainLabel47"><input type="checkbox" id="vstPrintChain47"> 渲染包含本轨修音与效果</label><button class="primary" id="vstLiveGo">实时插入</button><button class="chip" id="vstLivePlay">播放工程</button><button class="secondary" id="p42VstRender">离线渲染</button><button class="chip" id="p42VstListen" disabled>试听结果</button>'+
    '<button class="primary" id="p42VstApply" disabled>写到新轨</button></div></div>'+
    '<div class="p42Line"><output id="p42VstStatus" role="status">正在检查运行环境…</output><button class="link" id="p42VstCancel" hidden>停止处理</button></div>'+
    '<small>实时插入用于当前工程回放，一次一路效果器，改参数后可重新插入。导出前请用离线渲染写到新轨，关闭软件后不会自动加载。离线渲染可选择保留本轨处理，最长 10 分钟。新轨保留位置、音量和声像，原轨会静音，可以撤回。乐器使用录下的 MIDI 音符。结果随工程保存。</small></section>';
}
async function vstRun42(s,op,data={},blob=null){
  const token=await vstCall42('begin',{bytes:blob?.size||0}),valid=()=>{if(vstSession42!==s||s.cancel)throw Error('处理已取消')};
  s.token=token;
  try{
    valid();
    if(blob){
      for(let at=0;at<blob.size;at+=393216){
        valid();
        const bytes=new Uint8Array(await blob.slice(at,at+393216).arrayBuffer());
        let block='';
        if(bytes.toBase64)block=bytes.toBase64();
        else{
          for(let i=0;i<bytes.length;i+=16384)block+=String.fromCharCode(...bytes.subarray(i,i+16384));
          block=btoa(block);
        }
        if(await vstCall42('chunk',{token,at,block})!==at+bytes.length)throw Error('音频传输中断。');
        if(vstSession42===s)$('p42VstStatus').textContent='传输选中音轨 · '+Math.round((at+bytes.length)/blob.size*100)+'%';
      }
    }
    valid();await vstCall42(op,{token,...data});
    const until=Date.now()+(op==='render'?180000:60000);
    while(Date.now()<until){
      await new Promise(r=>setTimeout(r,180));valid();
      const result=await vstCall42('poll',{token});valid();
      if(result.pending)continue;
      if(op==='render'){
        const response=await fetch('/plugin-print/'+token,{cache:'no-store'});
        if(!response.ok)throw Error('无法读取处理结果。');
        const buffer=await ac.decodeAudioData(await response.arrayBuffer());valid();
        if(Math.abs(buffer.duration-result.frames/result.sampleRate)>.01||!result.peak)throw Error('渲染结果无声或时长异常，请检查参数。');
        return {buffer,...result};
      }
      return result;
    }
    throw Error('插件超时，已停止本次处理。');
  }finally{s.token=null;await vstCall42('finish',{token}).catch(()=>{})}
}
async function bindVst42(t){
  const s=vstSession42={track:t,notes:[],armed:false,src:null,params:Object.create(null)},status=$('p42VstStatus'),choose=$('p42VstChoose'),
    pick=$('p42VstClass'),controls=$('p42VstControls'),apply=$('p42VstApply'),listen=$('p42VstListen'),render=$('p42VstRender'),stop=$('p42VstCancel');
  if(!nativeDesktop){status.textContent='请使用合拍 Windows 桌面版加载插件。';return}
  try{if(!await vstCall42('available')){status.textContent='未找到插件宿主，请安装本机 VST3 依赖。';return}}
  catch(e){status.textContent=e.message;return}
  if(s!==vstSession42)return;
  choose.disabled=false;status.textContent='已就绪 · 选择插件后再调节参数。';
  function clear(){vstSilence42(s);s.print=null;apply.disabled=listen.disabled=true}
  async function job(fn){
    if(s.busy)return;
    s.cancel=false;s.busy=true;clear();stop.hidden=false;choose.disabled=render.disabled=pick.disabled=true;
    controls.inert=true;
    try{await fn()}catch(e){status.textContent=s.cancel?'已停止，原轨未改变。':e.message}
    finally{s.busy=false;controls.inert=false;stop.hidden=true;choose.disabled=render.disabled=pick.disabled=false}
  }
  bindLive47(s,job,pick);
  stop.onclick=()=>{s.cancel=true;if(s.token)vstCall42('finish',{token:s.token}).catch(()=>{})};
  const inspect=async(restored=null)=>{
    controls.hidden=true;s.armed=false;
    const plugin=restored?.plugin||await vstRun42(s,'inspect',{name:pick.value});if(s!==vstSession42)return;
    s.plugin=plugin;s.params=Object.create(null);
    $('vstLiveGo').hidden=!!plugin.instrument;
    $('p42VstName').textContent=plugin.maker+' · '+plugin.name+(plugin.instrument?' / 乐器':' / 效果器');
    $('vstChainLabel47').hidden=!!plugin.instrument;
    $('vstPrintChain47').checked=!!restored;
    const saved=restored||safePrint42(t.pluginPrint);
    const match=saved?.name===plugin.name&&saved.maker===plugin.maker;
    $('p42VstParams').replaceChildren();
    for(const c of plugin.controls){
      const label=document.createElement('label'),slider=document.createElement('input'),val=document.createElement('output'),name=document.createElement('span');
      name.textContent=c.label;slider.type='range';slider.min='0';slider.max='1';slider.step='0.001';slider.value=match&&Number.isFinite(saved.params[c.key])?saved.params[c.key]:c.value;
      if(match&&Number.isFinite(saved.params[c.key]))s.params[c.key]=+slider.value;
      val.textContent=Object.hasOwn(s.params,c.key)?(+slider.value*100).toFixed(1)+'%':c.text;
      label.append(name,slider,val);$('p42VstParams').append(label);
      slider.oninput=()=>{clear();s.params[c.key]=+slider.value;val.textContent=(+slider.value*100).toFixed(1)+'%'};
    }
    $('p42Wet').value=match?Math.round(saved.wet*100):100;$('p42Tail').value=match?saved.tail:1;
    $('p42ParamSearch').value='';$('p42VstKeys').hidden=!plugin.instrument;$('p42VstBlend').hidden=plugin.instrument;
    s.notes=(t.autoTone?.events||[]).filter(e=>Number.isFinite(e.time)&&Number.isInteger(e.note)&&Number.isInteger(e.velocity))
      .map(e=>[roundTime(e.time-(t.autoTone?.midiOrigin??t.offset)),e.note,e.velocity]).filter(e=>e[0]>=0&&e[0]<=600);
    $('p42VstMidiCount').textContent=s.notes.filter(e=>e[2]).length+' 个音符';
    $('p42VstArm').textContent='记录琴键';$('p42VstArm').setAttribute('aria-pressed','false');controls.hidden=false;
    status.textContent=plugin.controls.length+' 个可调参数 · 延迟 '+plugin.latency+' 个采样 · 滑杆使用归一化范围';
  };
  choose.onclick=()=>job(async()=>{
    const file=await vstCall42('choose');if(!file||s!==vstSession42)return;
    controls.hidden=true;pick.hidden=true;status.textContent='正在识别 '+file;
    const result=await vstRun42(s,'scan');
    pick.replaceChildren(...result.names.map(name=>new Option(name,name)));pick.hidden=result.names.length<2;await inspect();
  });
  pick.onchange=()=>job(inspect);
  const resume=$('vstResume47');
  resume.hidden=live47?.id!==t.id;
  resume.onclick=()=>job(async()=>{
    const current=live47;
    if(!current||current.id!==t.id)throw Error('当前音轨没有实时插件。');
    await vstCall42('resumeLive');
    if(current!==live47||vstSession42!==s)return;
    pick.replaceChildren(new Option(current.type,current.type));pick.hidden=true;
    await inspect({...current,maker:current.plugin.maker});
  });
  $('p42ParamSearch').oninput=e=>{for(const l of all('#p42VstParams label'))l.hidden=!l.firstChild.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase())};
  $('p42VstConnect').onclick=()=>midiConnect();
  $('p42VstReset').onclick=()=>{clear();s.notes=[];s.start=null;$('p42VstMidiCount').textContent='0 个音符'};
  $('p42VstArm').onclick=e=>{
    clear();s.armed=!s.armed;
    if(s.armed){s.notes=[];s.start=null;$('p42VstMidiCount').textContent='等待琴键输入'}
    e.target.textContent=s.armed?'结束记录':'记录琴键';e.target.setAttribute('aria-pressed',s.armed);
  };
  $('vstPrintChain47').onchange=$('p42Wet').oninput=$('p42Tail').oninput=clear;
  render.onclick=()=>job(async()=>{
    if(t.locked||!state.tracks.includes(t)||state.recording)throw Error('请选择可编辑音轨。');
    const wet=s.plugin.instrument?1:$('p42Wet').valueAsNumber/100,tail=$('p42Tail').valueAsNumber;
    if(!(wet>=0&&wet<=1&&tail>=0&&tail<=8))throw Error('请检查干湿比和尾音长度。');
    if(s.armed)throw Error('请先结束琴键记录。');
    if(s.plugin.instrument&&!s.notes.some(e=>e[2]))throw Error('没有录入 MIDI 音符。');
    const dry=s.plugin.instrument?null:arrangedBuffer(t);
    if(dry&&(!dry.length||dry.duration>600))throw Error('请选择 10 分钟以内的音轨。');
    status.textContent='插件处理中…';
    const meta=safePrint42({...s.plugin,wet,tail,params:s.params});
    const chain=!!dry&&$('vstPrintChain47').checked,key=chain?freezeKey(t):null;
    const check=()=>{if(s!==vstSession42||s.cancel||!state.tracks.includes(t)||freezeKey(t)!==key)throw Error('处理取消或音轨已改变。')};
    const input=chain?await vstChainInput47(t,tail,check):dry;
    const printed=await vstRun42(s,'render',{name:pick.value,params:s.params,tail,wet,events:s.plugin.instrument?s.notes:[]},input?makeWav(input):null);
    if(s!==vstSession42)return;
    s.print={...printed,dry,meta,key};listen.disabled=apply.disabled=false;
    status.textContent='渲染完成 · '+printed.buffer.duration.toFixed(2)+' 秒'+(printed.gain<1?' · 已衰减峰值':'');
  });
  listen.onclick=async()=>{
    if(s.src){vstSilence42(s);return}
    try{
      pause();const print=s.print;await ensureMonitorOutput();if(s!==vstSession42||s.print!==print)return;
      const src=s.src=ac.createBufferSource();src.buffer=print.buffer;
      const level=ac.createGain();level.gain.value=.72;src.connect(level);level.connect(bus);
      src.onended=()=>{level.disconnect();if(s.src===src)vstSilence42(s)};
      const start=clamp((room.range?.[0]??state.time)-t.offset,0,Math.max(0,src.buffer.duration-.5));
      src.start(0,start,Math.min(12,src.buffer.duration-start));listen.textContent='停止试听';
    }catch(e){status.textContent=e.message}
  };
  apply.onclick=()=>{
    const p=s.print;
    if(!p||t.locked||!state.tracks.includes(t)||state.recording||state.busy||p.dry&&arrangedBuffer(t)!==p.dry||p.key&&freezeKey(t)!==p.key){
      status.textContent='音轨已变化，请再次渲染。';return;
    }
    if(typeof live47!=='undefined'&&live47?.id===t.id)liveStop47();
    vstSilence42(s);
    const lane=track((t.name+' · '+p.meta.name).slice(0,100),p.meta.instrument?'乐器':t.role,p.buffer,t.volume,false,t.offset);
    lane.pan=t.pan;lane.pluginPrint=p.meta;lane.profile='dry';lane.solo=!!t.solo;
    if(p.key&&t.automation)lane.automation=safeAutomation({gain:t.automation.gain,pan:t.automation.pan},state.duration);
    if(p.meta.instrument)lane.autoTone.events=s.notes.map(([time,note,velocity])=>({time:time+t.offset,note,velocity}));
    let clipped;
    historyAction('VST3 · 写入新轨',()=>{
      if(!p.meta.instrument){t.mute=true;t.solo=false}
      clipped=extendForSources([lane]);insertLane(lane,t);
    });
    $('panel').close();mcpRepaint();toast(clipped?'新轨已写入，超出歌曲时长的尾音保留在素材中。':'已写入 '+lane.name);
  };
}
