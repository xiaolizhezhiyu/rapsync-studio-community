// A disposable editor executes no project, file, device or playback actions.
// The transport, stdio proxy and WebView host are the production classes.
using System;
using System.IO;
using System.IO.Pipes;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Map=System.Collections.Generic.Dictionary<string,object>;

static class McpProbe71 {
    static readonly BlockingCollection<Action> ui=new BlockingCollection<Action>();
    static McpBridge bridge;
    static int writes,serial;
    static string permission;
    static Action held;
    static string Token{get{return "probe-"+serial;}}
    static void Grant(string mode){
        permission=mode;serial++;
        bridge.Message(McpStdio.Json().Serialize(new {rapMcp="mode",mode=mode,ticket=serial}));
    }
    static void Post(string json){
        var request=McpStdio.Json().DeserializeObject(json) as Map;
        if((string)request["rapMcp"]=="ready"){
            if(request["error"]!=null)throw new Exception(request["error"].ToString());
            Console.WriteLine(request["mode"]+" "+Token);return;
        }
        string tool=(string)request["tool"];
        var args=(Map)request["args"];bool read;
        if(!McpStdio.TryTool(tool,out read))throw new Exception("Unregistered tool dispatched");
        bool stale=tool!="hepai_status"&&Token!=McpStdio.Get(args,"session") as string;
        if(!read&&!stale)writes++;
        string option=McpStdio.Get(args,"probe") as string;
        if(option=="drop"){Grant("off");return;}
        if(!stale&&tool=="hepai_project_switch")serial++;
        var value=McpStdio.Get(args,"value") as string;
        object data=stale?(object)new {code="stale_session",message="旧会话"}:
            new {session=Token,mode=permission,tool=tool,writes=writes,chars=value==null?0:value.Length};
        int seq=(int)request["seq"];
        Action reply=()=>bridge.Message(McpStdio.Json().Serialize(new {rapMcp="result",seq=seq,error=stale,data=data}));
        if(option=="hold"){held=reply;Console.WriteLine("held "+seq);return;}
        reply();
    }
    static void Serve(){
        using(bridge=new McpBridge(a=>ui.Add(a),Post)){
            Grant("read");
            Task.Run(()=>{
                while(true){
                    string cmd=Console.ReadLine();
                    if(cmd=="exit"||cmd==null){ui.CompleteAdding();return;}
                    ui.Add(()=>{
                        if(cmd=="release"){var last=held;held=null;if(last!=null)last();Console.WriteLine("released");}
                        else if(cmd=="read"||cmd=="edit"||cmd=="off")Grant(cmd);
                        else throw new Exception("Unexpected command");
                    });
                }
            });
            foreach(var a in ui.GetConsumingEnumerable())a();
        }
    }
    static void Legacy(int pid,string tool){
        using(var pipe=new NamedPipeClientStream(".",McpStdio.Pipe(pid),PipeDirection.InOut)){
            pipe.Connect(2000);
            var w=new StreamWriter(pipe,McpStdio.Utf8){AutoFlush=true};
            var r=new StreamReader(pipe,McpStdio.Utf8);
            w.WriteLine(McpStdio.Json().Serialize(new {tool=tool,args=new {}}));
            string reply=r.ReadLine();w.WriteLine("OK");Console.WriteLine(reply);
        }
    }
    [STAThread] static void Main(string[] args){
        Console.OutputEncoding=McpStdio.Utf8;
        if(args[0]=="--mcp"){McpStdio.Run(args);return;}
        if(args[0]=="host"){Serve();return;}
        if(args[0]=="legacy"){Legacy(int.Parse(args[1]),args[2]);return;}
        if(args[0]=="surface"){
            Application.EnableVisualStyles();
            using(var win=new FrameProbe71())Application.Run(win);
            return;
        }
        throw new InvalidOperationException();
    }
}

// Hidden dedicated WebView2 with a local solid-colour page. There is no
// keyboard, mouse, microphone or connection to the installed application.
sealed class FrameProbe71:StudioWindow71 {
    protected override bool ShowWithoutActivation{get{return true;}}
    protected override CreateParams CreateParams{
        get{var cp=base.CreateParams;cp.ExStyle|=0x08000000;return cp;}
    }
    internal FrameProbe71(){
        Opacity=0;ShowInTaskbar=false;StartPosition=FormStartPosition.Manual;Location=new Point(8,8);Size=new Size(820,542);
        view.Dock=DockStyle.Fill;Controls.Add(view);Shown+=async (s,e)=>await Probe();
    }
    async Task Probe(){
        try{
            string dir=AppDomain.CurrentDomain.BaseDirectory;
            CoreWebView2Environment.SetLoaderDllFolderPath(dir);
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(dir,"probe-view"));
            await view.EnsureCoreWebView2Async(env);
            var core=view.CoreWebView2;
            var ready=new TaskCompletionSource<bool>();
            core.NavigationCompleted+=(s,e)=>ready.TrySetResult(e.IsSuccess);
            core.NavigateToString("<!doctype html><body style='background:#31b773'><script>window.marker71='still here'</script>");
            if(!await ready.Task)throw new Exception("WebView initialization failed");
            await core.ExecuteScriptAsync(File.ReadAllText(Path.Combine(dir,"delay71.js"))+";window.testDelay71=delayTask;");
            int moved=0;LocationChanged+=(s,e)=>moved++;
            await Task.Delay(350);
            var original=await Pixel(core);
            if(original.G<100||original.G<original.R+40)
                throw new Exception("Initial frame failed: "+original);
            for(int i=0;i<3;i++){
                WindowState=FormWindowState.Minimized;
                await Task.Delay(100);
                if(view.Visible)throw new Exception("Minimized surface remained visible");
                if(i==0)await BackgroundRender(core);
                int before=moved;
                WindowState=FormWindowState.Normal;
                await Task.Delay(150);
                if(!view.Visible||view.ClientSize!=ClientSize||moved<=before)throw new Exception("Frame not refreshed");
                string value=await core.ExecuteScriptAsync("String(window.marker71)+'|'+(innerWidth>0)+'|'+(!document.hidden)+'|'+(Math.abs(innerWidth*devicePixelRatio-"+view.ClientSize.Width+")<3)");
                if(value!="\"still here|true|true|true\"")throw new Exception("Bad content, size or visibility: "+value);
                var c=await Pixel(core);
                if(c.ToArgb()!=original.ToArgb())throw new Exception("Frame "+i+" did not repaint: "+c+", original: "+original);
            }
            Console.WriteLine("restored 3");
        }catch(Exception e){Console.Error.WriteLine(e);Environment.ExitCode=1;}
        finally{Close();}
    }
    static async Task BackgroundRender(CoreWebView2 core){
        // Synthetic pulse fixtures are rendered only to an OfflineAudioContext.
        // Report timings and validation flags, never PCM or a live audio stream.
        await core.ExecuteScriptAsync(@"(()=>{
          window.result71='waiting';
          const start=performance.now();
          let ticks=0,done=false;
          function tick(){setTimeout(()=>{ticks++;if(!done&&ticks<32)tick()},0)}
          tick();
          (async()=>{
            if(!document.hidden)throw Error('webview did not hide');
            const ctx=new OfflineAudioContext(2,48000*12,48000);
            const source=ctx.createBufferSource(),b=ctx.createBuffer(1,ctx.length,48000);
            for(let n=0;n<b.length;n+=4800)b.getChannelData(0)[n]=.25;
            source.buffer=b;source.connect(ctx.destination);source.start(0);
            const out=await ctx.startRendering();
            for(let i=0;i<32;i++)await window.testDelay71();
            if(out.length!==576000||out.getChannelData(0)[4800]!==.25)throw Error('invalid offline output');
            done=true;window.result71='ok|'+Math.round(performance.now()-start)+'|'+ticks;
          })().catch(e=>window.result71='error '+e.message);
        })()");
        for(int i=0;i<64;i++){
            await Task.Delay(65);
            string result=(await core.ExecuteScriptAsync("window.result71")).Trim('"');
            if(result=="waiting")continue;
            if(!result.StartsWith("ok|",StringComparison.Ordinal))throw new Exception(result);
            var parts=result.Split('|');
            Console.WriteLine("Hidden 12 s silent render and 32 task yields: "+parts[1]+" ms, background timer ticks: "+parts[2]);
            return;
        }
        throw new TimeoutException("Hidden offline render/yields stalled");
    }
    static async Task<Color> Pixel(CoreWebView2 core){
        using(var png=new MemoryStream()){
            await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,png);
            png.Position=0;
            using(var img=new Bitmap(png))return img.GetPixel(img.Width/2,img.Height/2);
        }
    }
}
