using System;
using System.IO;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

// The renderer never receives a file handle or a command line. Only the
// application's own worker receives a duplicate of one shared audio mapping.
internal sealed class EngineWorker : IDisposable {
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool DuplicateHandle(IntPtr from,IntPtr source,IntPtr to,out IntPtr copy,uint access,bool inherit,uint options);
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=1048576};
    Process child;
    static readonly HashSet<int> children=new HashSet<int>();
    internal static void IncludeWorkers(HashSet<int> ids){lock(children)ids.UnionWith(children);}
    public bool Running{get{try{return child!=null&&!child.HasExited;}catch{return false;}}}
    internal async Task Start(CoreWebView2SharedBuffer buffer,Dictionary<string,object> request){
        string home=Path.Combine(RapSync.Root,"LibraryEngine");
        var config=Path.Combine(home,"vst.json");
        if(!Object.Equals(request["kind"],"vst")||!File.Exists(config))config=Path.Combine(home,"engine.json");
        string exe=json.Deserialize<Dictionary<string,string>>(File.ReadAllText(config))["python"];
        if(!Path.IsPathRooted(exe)||!File.Exists(exe)||!String.Equals(Path.GetFileName(exe),"python.exe",StringComparison.OrdinalIgnoreCase))throw new IOException();
        string script=RapSync.Extract("EngineWorker","engine_worker.py");
        var psi=new ProcessStartInfo(exe,"-I -X utf8 -u \""+script+"\""){
            UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=RapSync.Deps,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        try{
            var proc=child=Process.Start(psi);
            lock(children)children.Add(proc.Id);
            proc.BeginErrorReadLine();
            IntPtr handle;
            using(var self=Process.GetCurrentProcess()){
                if(!DuplicateHandle(self.Handle,buffer.FileMappingHandle.DangerousGetHandle(),proc.Handle,out handle,0,false,2))throw new IOException();
            }
            request["mapping"]=handle.ToInt64();request["size"]=buffer.Size;
            // Use a single ASCII line even when the system code page is GBK.
            proc.StandardInput.WriteLine(Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(json.Serialize(request))));
            var read=proc.StandardOutput.ReadLineAsync();
            if(await Task.WhenAny(read,Task.Delay(10800))!=read||await read!="READY"||!Running)throw new IOException();
        }catch{Dispose();throw;}
    }
    public void Dispose(){
        var proc=child;child=null;
        if(proc==null)return;
        try{proc.StandardInput.Close();if(!proc.HasExited)proc.Kill();proc.WaitForExit(500);}catch{}
        lock(children)children.Remove(proc.Id);
        proc.Dispose();
    }
}
