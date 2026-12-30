using System;
using System.IO;
using System.Reflection;
using System.Diagnostics;
using System.Drawing;
using System.Text;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly:AssemblyTitle("RapSync 合拍")]
[assembly:AssemblyProduct("RapSync")]
[assembly:AssemblyVersion("7.1.0.0")]
[assembly:AssemblyFileVersion("7.1.0.0")]

static class RapSync {
    internal static readonly string Root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"RapSyncCommunity");
    internal static string Deps{get{return Path.Combine(ProfileRoot,"desktop-runtime","7.1.0");}}
    internal static string ProfileRoot{get{return Verify?CheckPath+"-test":Root;}}
    internal static readonly string CheckPath=Path.Combine(Path.GetTempPath(),"RapSync-check-"+Process.GetCurrentProcess().Id);
    internal static bool Verify,ProbeMcp,ProbeLibrary;
    internal static string ProbeVst;
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern IntPtr LoadLibraryEx(string file,IntPtr reserved,uint flags);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [STAThread] static void Main(string[] args) {
        if(args.Length>0&&args[0]=="--mcp"){McpStdio.Run(args);return;}
        Verify=Array.IndexOf(args,"--self-test")>=0;
        ProbeMcp=Verify&&Array.IndexOf(args,"--probe-mcp")>=0;
        ProbeLibrary=Verify&&Array.IndexOf(args,"--probe-library")>=0;
        if(Verify)foreach(string arg in args)if(System.Text.RegularExpressions.Regex.IsMatch(arg,@"\A--probe-vst=[a-f0-9]{64}\z"))ProbeVst=arg.Substring(12);
        try {
            try{SetProcessDpiAwarenessContext(new IntPtr(-4));}catch(EntryPointNotFoundException){}
            Directory.CreateDirectory(Deps);
            Extract("WebView2Loader","WebView2Loader.dll");
            var audio=Extract("WindowsAudio","RapSyncAudio.dll");
            if(LoadLibraryEx(audio,IntPtr.Zero,0x00000100|0x00000800)==IntPtr.Zero)
                throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
            AppDomain.CurrentDomain.AssemblyResolve+=(s,e)=>{
                string name=new AssemblyName(e.Name).Name;
                if(name=="Microsoft.Web.WebView2.Core")return Assembly.Load(Bytes("WebView2Core"));
                if(name=="Microsoft.Web.WebView2.WinForms")return Assembly.Load(Bytes("WebView2WinForms"));
                return null;
            };
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using(var form=new RapSyncForm())Application.Run(form);
        }catch(Exception e){Failure(e.ToString());}
    }
    internal static void Failure(string text){
        Environment.ExitCode=1;
        if(Verify)File.WriteAllText(CheckPath+".json",new JavaScriptSerializer().Serialize(new {ok=false,error=text}));
        else MessageBox.Show("桌面版未能启动，请检查 WebView2 Runtime 和 Windows 音频服务。\n"+text,"RapSync 合拍",MessageBoxButtons.OK,MessageBoxIcon.Error);
    }
    internal static byte[] Bytes(string name){
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using(var memory=new MemoryStream()){stream.CopyTo(memory);return memory.ToArray();}
    }
    internal static string Extract(string resource,string name){
        byte[] data=Bytes(resource);
        var path=Path.Combine(Deps,name);
        if(File.Exists(path)&&System.Linq.Enumerable.SequenceEqual(File.ReadAllBytes(path),data))return path;
        string temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{
            File.WriteAllBytes(temp,data);
            if(File.Exists(path))File.Replace(temp,path,null);else File.Move(temp,path);
        }catch(IOException){
            if(!File.Exists(path)||!System.Linq.Enumerable.SequenceEqual(File.ReadAllBytes(path),data))throw;
        }finally{if(File.Exists(temp))File.Delete(temp);}
        return path;
    }
}

// Keep the WinForms adapter in charge of controller visibility and bounds.
// A minimized top-level HWND can move to (-32000,-32000) without changing
// its child's location. Re-publish the final frame on the next UI turn so
// WebView2 refreshes the compositor and its accessibility coordinate origin.
sealed class StudioSurface71:WebView2 {
    internal void SyncFrame(){
        if(IsDisposed||!IsHandleCreated||!Visible)return;
        base.OnSizeChanged(EventArgs.Empty);
        Invalidate(true);
    }
}
class StudioWindow71:Form {
    const int WM_SIZE=0x0005,WM_SHOWWINDOW=0x0018,WM_DISPLAYCHANGE=0x007e;
    const int WM_EXITSIZEMOVE=0x0232,WM_DPICHANGED=0x02e0,SIZE_MINIMIZED=1;
    protected readonly StudioSurface71 view=new StudioSurface71();
    bool minimized71,refreshQueued71,refocus71;
    protected override void WndProc(ref Message m){
        base.WndProc(ref m);
        if(view==null||IsDisposed||Disposing||view.IsDisposed||!IsHandleCreated)return;
        if(m.Msg==WM_SIZE&&m.WParam.ToInt64()==SIZE_MINIMIZED){
            if(!minimized71){
                minimized71=true;refocus71=view.ContainsFocus;
                view.Visible=false;
            }
            return;
        }
        if(!(minimized71&&(m.Msg==WM_SIZE||m.Msg==WM_SHOWWINDOW))&&
           m.Msg!=WM_DPICHANGED&&m.Msg!=WM_DISPLAYCHANGE&&m.Msg!=WM_EXITSIZEMOVE)return;
        if(refreshQueued71)return;
        refreshQueued71=true;
        try{BeginInvoke(new Action(RefreshSurface71));}
        catch(InvalidOperationException){refreshQueued71=false;}
    }
    void RefreshSurface71(){
        refreshQueued71=false;
        if(IsDisposed||Disposing||view.IsDisposed||!IsHandleCreated||!Visible||
           WindowState==FormWindowState.Minimized||ClientSize.Width<=0||ClientSize.Height<=0)return;
        bool restore=minimized71;
        minimized71=false;
        if(restore)view.Visible=true;
        PerformLayout();
        view.SyncFrame();
        // The WebView2 WinForms control subscribes to this form's
        // LocationChanged to call NotifyParentWindowPositionChanged.
        base.OnLocationChanged(EventArgs.Empty);
        if(restore&&refocus71&&ActiveForm==this&&view.CanFocus&&!view.ContainsFocus)view.Focus();
        refocus71=false;
    }
}

sealed class RapSyncForm:StudioWindow71 {
    const string Page="https://rapsync.local/RapSync.html";
    readonly System.Windows.Forms.Timer watch=new System.Windows.Forms.Timer{Interval=400};
    DesktopAudio audio;
    DesktopProjects projects;
    DesktopLibrary library;
    DesktopVst vst;
    McpBridge mcp;
    CoreWebView2 core;
    bool closeRequested,closing,allowClose,loaded,verified;
    int revision;
    public RapSyncForm(){
        Text="合拍 · RapSync Community"; StartPosition=FormStartPosition.CenterScreen;
        BackColor=Color.FromArgb(14,16,19);MinimumSize=new Size(760,520);
        var bounds=Screen.PrimaryScreen.WorkingArea;
        float scale;
        using(var display=Graphics.FromHwnd(IntPtr.Zero))scale=display.DpiX/96f;
        Size=new Size(Math.Min((int)(bounds.Width*.95),(int)(1440*scale)),
                      Math.Min((int)(bounds.Height*.95),(int)(940*scale)));
        if(!RapSync.Verify&&(bounds.Width/scale<1120||bounds.Height/scale<720))
            WindowState=FormWindowState.Maximized;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        if(RapSync.Verify){Opacity=0;ShowInTaskbar=false;}
        view.DefaultBackgroundColor=BackColor;view.Dock=DockStyle.Fill;Controls.Add(view);
        Shown+=async(s,e)=>await OpenPage();
        FormClosing+=ClosingWindow;
        watch.Tick+=(s,e)=>{
            if(audio==null||closing)return;
            var current=DesktopAudio.Revision();
            if(revision!=current){revision=current;audio.Notify();}
        };
    }
    protected override void WndProc(ref Message m){
        if(audio!=null&&loaded&&!closing)audio.Midi.Dispatch(ref m);
        base.WndProc(ref m);
    }
    internal static bool LocalPage(string url){
        return url==Page||(url!=null&&url.StartsWith(Page+"#",StringComparison.Ordinal));
    }
    async Task<bool> FinishProjectSave(){
        // Keep the WebView message bridge alive while the page streams its
        // final project. A stalled renderer should still allow a close prompt.
        var deadline=Task.Delay(15000);
        var begin=core.ExecuteScriptAsync("typeof window.projectsBeforeClose==='function' ? !!window.projectsBeforeClose() : false");
        if(await Task.WhenAny(begin,deadline)!=begin)return false;
        var started=await begin;
        if(started=="false")return true;
        if(started!="true")return false;
        while(!deadline.IsCompleted){
            var check=core.ExecuteScriptAsync("window.projectsClosingState");
            if(await Task.WhenAny(check,deadline)!=check)return false;
            var state=await check;
            if(state=="\"ready\"")return true;
            if(state=="\"error\"")return false;
            await Task.WhenAny(Task.Delay(100),deadline);
        }
        return false;
    }
    async void ClosingWindow(object sender,FormClosingEventArgs e){
        if(allowClose)return;
        e.Cancel=true;if(closeRequested||closing)return;
        closeRequested=true;
        if(loaded&&core!=null&&!RapSync.Verify){
            bool dirty=true;
            try{
                bool saved=await FinishProjectSave();
                var script=core.ExecuteScriptAsync("!!(state.recording||state.unsavedTakes||room.trackDirty||state.busy||window.projectsClosingState==='saving'||window.projectsClosingState==='error')");
                if(await Task.WhenAny(script,Task.Delay(1800))==script)
                    dirty=!saved||audio.Saving||(projects!=null&&projects.Saving)||await script!="false";
            }catch{}
            if(dirty&&MessageBox.Show(this,"录音、工程修改或导出尚未完成，仍要关闭合拍吗？","合拍",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){
                closeRequested=false;return;
            }
        }
        closing=true;
        watch.Stop();
        if(mcp!=null)mcp.Dispose();
        if(library!=null)library.Dispose();
        if(vst!=null)vst.Dispose();
        if(projects!=null)await projects.Shutdown();
        if(audio!=null)await audio.Shutdown();
        allowClose=true;
        if(IsHandleCreated)BeginInvoke(new Action(Close));
    }
    async Task OpenPage(){
        try{
            CoreWebView2Environment.SetLoaderDllFolderPath(RapSync.Deps);
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(RapSync.ProfileRoot,"WebView2"));
            if(closing||IsDisposed)return;
            await view.EnsureCoreWebView2Async(env);
            if(closing||IsDisposed)return;
            core=view.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsSwipeNavigationEnabled=false;
            // Drop handlers only stage files for review. Top-level and frame navigation stay blocked.
            view.AllowExternalDrop=true;
            core.NavigationStarting+=(s,e)=>{if(!LocalPage(e.Uri)||loaded)e.Cancel=true;};
            core.FrameNavigationStarting+=(s,e)=>e.Cancel=true;
            var wordLinks=new JavaScriptSerializer().Deserialize<string[]>(Encoding.UTF8.GetString(RapSync.Bytes("LyricPages")));
            core.NewWindowRequested+=(s,e)=>{
                e.Handled=true;
                if(!e.IsUserInitiated||!LocalPage(core.Source)||!loaded||RapSync.Verify||
                   Array.IndexOf(wordLinks,e.Uri)<0||!e.Uri.StartsWith("https://",StringComparison.Ordinal))return;
                try{Process.Start(new ProcessStartInfo(e.Uri){UseShellExecute=true});}
                catch{MessageBox.Show(this,"无法打开系统浏览器，请检查默认浏览器设置。","合拍");}
            };
            core.DownloadStarting+=(s,e)=>e.Cancel=true;
            core.PermissionRequested+=(s,e)=>{
                if(!LocalPage(core.Source)||!e.Uri.StartsWith("https://rapsync.local/",StringComparison.Ordinal)||RapSync.Verify)
                    e.State=CoreWebView2PermissionState.Deny;
                else if(e.PermissionKind==CoreWebView2PermissionKind.Camera)
                    e.State=CoreWebView2PermissionState.Allow;
                else if(e.PermissionKind==CoreWebView2PermissionKind.Microphone||e.PermissionKind==CoreWebView2PermissionKind.MidiSystemExclusiveMessages)
                    e.State=CoreWebView2PermissionState.Deny;
            };
            // Only embedded assets and current job outputs are served. No user
            // profile folder, project directory or loopback server is exposed.
            core.AddWebResourceRequestedFilter("https://rapsync.local/*",CoreWebView2WebResourceContext.All);
            library=new DesktopLibrary(core);
            vst=new DesktopVst(this,core,env);
            core.WebResourceRequested+=(s,e)=>{
                if(RapSync.ProbeLibrary&&e.Request.Method=="GET"&&e.Request.Uri=="https://rapsync.local/library-probe"){
                    var fixture=File.OpenRead(Path.Combine(Path.GetTempPath(),"RapSync-test-input.flac"));
                    e.Response=env.CreateWebResourceResponse(fixture,200,"OK","Content-Type: audio/flac\r\nCache-Control: no-store");
                    return;
                }
                const string vstPrefix="https://rapsync.local/plugin-print/";
                if(e.Request.Method=="GET"&&e.Request.Uri.StartsWith(vstPrefix,StringComparison.Ordinal)){
                    Stream printed=null;
                    try{printed=vst.Printed(e.Request.Uri.Substring(vstPrefix.Length));}catch(IOException){}
                    e.Response=printed==null?env.CreateWebResourceResponse(null,404,"Not Found",""):
                        env.CreateWebResourceResponse(printed,200,"OK","Content-Type: audio/wav\r\nContent-Length: "+printed.Length+"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
                    return;
                }
                const string ingestPrefix="https://rapsync.local/ingest/";
                if(e.Request.Method=="GET"&&e.Request.Uri.StartsWith(ingestPrefix,StringComparison.Ordinal)){
                    Stream asset=null;
                    try{asset=library.Media(e.Request.Uri.Substring(ingestPrefix.Length));}catch(IOException){}
                    e.Response=asset==null?env.CreateWebResourceResponse(null,404,"Not Found",""):
                        env.CreateWebResourceResponse(asset,200,"OK","Content-Type: audio/mpeg\r\nContent-Length: "+asset.Length+"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
                    return;
                }
                // Only compiled, named resources are readable. No path ever
                // reaches the file system, including on malformed requests.
                const string mediaPrefix="https://rapsync.local/local-media/";
                if(e.Request.Method=="GET"&&e.Request.Uri.StartsWith(mediaPrefix,StringComparison.Ordinal)){
                    string key=e.Request.Uri.Substring(mediaPrefix.Length);
                    if(System.Text.RegularExpressions.Regex.IsMatch(key,@"\Aalbum_[a-z0-9_]{1,45}_[0-9]{2}\.(bed|vocal|high|low)\z")){
                        var media=Assembly.GetExecutingAssembly().GetManifestResourceStream("LocalMedia."+key);
                        if(media!=null){
                            e.Response=env.CreateWebResourceResponse(media,200,"OK",
                                "Content-Type: audio/mpeg\r\nContent-Length: "+media.Length+"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
                            return;
                        }
                    }
                    e.Response=env.CreateWebResourceResponse(null,404,"Not Found","");return;
                }
                if(!LocalPage(e.Request.Uri)||e.Request.Method!="GET"){
                    e.Response=env.CreateWebResourceResponse(null,404,"Not Found","");return;
                }
                var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("Studio");
                e.Response=env.CreateWebResourceResponse(stream,200,"OK",
                    "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'none'; script-src 'unsafe-inline' data: blob:; style-src 'unsafe-inline'; worker-src blob: data:; img-src data: blob:; media-src data: blob:; connect-src 'self' blob: data:; base-uri 'none'; frame-ancestors 'none'");
            };
            audio=new DesktopAudio(env,core,this);
            projects=new DesktopProjects(env,core);
            mcp=new McpBridge(this,core);
            DesktopMixer.Attach(this,core);
            DesktopWorkspace.Attach(this,core);
            core.WebMessageReceived+=async(s,e)=>{
                if(closing||!LocalPage(e.Source)||!LocalPage(core.Source))return;
                try{
                    var raw=e.WebMessageAsJson;
                    if(raw!=null&&raw.StartsWith("{\"desk68\"",StringComparison.Ordinal))return;
                    if(RapSync.Verify&&raw.Contains("\"selfTestReport\"")){
                        var report=new JavaScriptSerializer().DeserializeObject(raw) as System.Collections.Generic.Dictionary<string,object>;
                        if(report!=null&&report.ContainsKey("selfTestReport")){
                            await CompleteCheck(report["selfTestReport"]);return;
                        }
                    }
                    if(library.Message(raw)||mcp.Message(raw)||await vst.Message(raw))return;
                    if(!await projects.Message(raw))await audio.Message(raw);
                }catch(Exception ex){if(RapSync.Verify&&!verified){RapSync.Failure(ex.ToString());Close();}}
            };
            core.ProcessFailed+=(s,e)=>{
                if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited||e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited){
                    if(closing)return;
                    loaded=false;RapSync.Failure("应用内核意外退出，请重新启动。");Close();
                }
            };
            core.NavigationCompleted+=async(s,e)=>{
                if(!e.IsSuccess){if(!loaded){RapSync.Failure("无法加载应用资源。"+e.WebErrorStatus);Close();}return;}
                if(loaded||!LocalPage(core.Source))return;
                loaded=true;watch.Start();
                if(RapSync.Verify)await core.ExecuteScriptAsync((RapSync.ProbeMcp?"window.__probeMcp=true;":"")+(RapSync.ProbeLibrary?"window.__probeLibrary=true;":"")+(RapSync.ProbeVst!=null?"window.__probeVst=true;":"")+Encoding.UTF8.GetString(RapSync.Bytes("SelfTest")));
            };
            await core.AddScriptToExecuteOnDocumentCreatedAsync("if (location.href==='https://rapsync.local/RapSync.html') Object.defineProperty(window,'__rapsyncDesktop',{value:true});");
            core.Navigate(Page);
            if(RapSync.Verify){
                // The isolated check decodes every stem of every installed edition.
                await Task.Delay(RapSync.ProbeLibrary?540000:300000);
                if(!verified&&!closing&&!IsDisposed){
                    var status=await core.ExecuteScriptAsync("JSON.stringify({ready:document.readyState,bridge:!!window.__rapsyncDesktop,loaded:typeof state,err:document.getElementById('roomError')?.innerText,stage:window.__selfTestReport?.stage,tracks:window.__selfTestReport?.personalTracks})");
                    RapSync.Failure("自检超时 "+status);Close();
                }
            }
        }catch(Exception ex){if(!closing){RapSync.Failure(ex.Message);Close();}}
    }
    async Task CompleteCheck(object result){
        if(verified)return;verified=true;
        var json=new JavaScriptSerializer().Serialize(result);
        File.WriteAllText(RapSync.CheckPath+".json",json);
        Environment.ExitCode=json.Contains("\"ok\":true")?0:1;
        try{using(var image=File.Create(RapSync.CheckPath+".png"))
            await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,image);}catch{}
        Close();
    }
}
