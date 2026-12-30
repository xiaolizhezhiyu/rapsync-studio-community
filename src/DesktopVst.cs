using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

// The native file picker is the only way to select executable code. Neither
// imported projects nor MCP requests can supply a path or auto-load a plug-in.
internal sealed class DesktopVst : IDisposable {
    readonly CoreWebView2 core;
    readonly Form owner;
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=1048576};
    readonly string home=Path.Combine(RapSync.Root,"LibraryEngine");
    readonly CoreWebView2Environment env;
    EngineWorker live;
    CoreWebView2SharedBuffer ring;
    string path,folder,token,mode,livePath;
    void LiveStop(){
        livePath=null;
        if(live!=null){live.Dispose();live=null;}
        if(ring!=null){ring.Dispose();ring=null;}
    }
    Process proc;
    FileStream input;
    long total;
    bool picking;
    internal DesktopVst(Form window,CoreWebView2 view,CoreWebView2Environment env){owner=window;core=view;this.env=env;}
    string Runtime(){
        var config=Path.Combine(home,"vst.json");
        if(!File.Exists(config))config=Path.Combine(home,"engine.json");
        var cfg=json.Deserialize<Dictionary<string,string>>(File.ReadAllText(config));
        string python=cfg["python"];
        if(!Path.IsPathRooted(python)||!File.Exists(python)||!String.Equals(Path.GetFileName(python),"python.exe",StringComparison.OrdinalIgnoreCase)||
           !Directory.Exists(Path.Combine(home,"vst-deps","pedalboard")))throw new IOException();
        return python;
    }
    internal Stream Printed(string key){
        if(token==null||key!=token||mode!="render"||proc==null||!proc.HasExited||proc.ExitCode!=0)return null;
        return new FileStream(Path.Combine(folder,"printed.wav"),FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete);
    }
    void Stop(){
        if(input!=null){input.Dispose();input=null;}
        if(proc!=null){
            try{if(!proc.HasExited){proc.Kill();proc.WaitForExit(800);}}catch{}
            proc.Dispose();proc=null;
        }
        if(folder!=null){
            foreach(var name in new[]{"request.json","result.json","input.wav","printed.wav"}){
                try{File.Delete(Path.Combine(folder,name));}catch{}
            }
            try{Directory.Delete(folder,false);}catch{}
        }
        token=null;folder=null;mode=null;
    }
    void Start(string job,Dictionary<string,object> req){
        if(proc!=null)throw new IOException();
        var config=new Dictionary<string,object>{{"file",path},{"mode",job}};
        foreach(var k in new[]{"name","params","tail","wet","events"})if(req.ContainsKey(k))config[k]=req[k];
        var file=Path.Combine(folder,"request.json");
        File.WriteAllText(file,json.Serialize(config),new UTF8Encoding(false));
        var script=RapSync.Extract("VstWorker","vst_worker.py");
        var psi=new ProcessStartInfo(Runtime(),"-I -X utf8 -u \""+script+"\""){
            WorkingDirectory=folder,UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        mode=job;proc=Process.Start(psi);
        proc.BeginOutputReadLine();proc.BeginErrorReadLine();
    }
    async Task<object> Command(Dictionary<string,object> req){
        var op=(string)req["vst"];
        if(op=="liveStop"){LiveStop();return true;}
        if(op=="resumeLive"){
            if(livePath==null||live==null||!live.Running||picking||proc!=null)throw new IOException();
            path=livePath;return true;
        }
        if(op=="liveHealth")return live!=null&&live.Running;
        if(op=="liveStart"){
            if(path==null||!File.Exists(path)||picking||proc!=null)throw new IOException();
            LiveStop();
            var b=ring=env.CreateSharedBuffer(524544);
            var worker=live=new EngineWorker();livePath=path;
            try{
                await worker.Start(b,new Dictionary<string,object>{{"kind","vst"},{"file",path},{"name",req["name"]},{"params",req["params"]}});
                if(live!=worker)throw new IOException();
                core.PostSharedBufferToScript(b,CoreWebView2SharedBufferAccess.ReadWrite,"{\"view\":\"liveVst\"}");
                return System.Runtime.InteropServices.Marshal.ReadInt32(b.Buffer,20);
            }catch{if(live==worker)LiveStop();throw;}
        }
        if(op=="available"){try{Runtime();return true;}catch{return false;}}
        if(op=="choose"){
            if(picking||proc!=null)throw new IOException();
            if(RapSync.Verify){
                if(RapSync.ProbeVst==null)throw new IOException();
                string test=Path.Combine(Path.GetTempPath(),"RapSync-ADelay.vst3");
                using(var stream=File.OpenRead(test))
                using(var sha=System.Security.Cryptography.SHA256.Create()){
                    if(BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant()!=RapSync.ProbeVst)throw new IOException();
                }
                path=test;return Path.GetFileName(test);
            }
            picking=true;
            try{
                await Task.Yield();
                using(var picker=new OpenFileDialog()){
                    picker.InitialDirectory=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonProgramFiles),"VST3");
                    picker.Filter="VST3 x64 (*.vst3)|*.vst3";
                    picker.Title="选择可信的 VST3 插件 · 插件包请选择 Contents 下的 x86_64-win 文件";
                    picker.CheckFileExists=true;picker.RestoreDirectory=true;
                    if(picker.ShowDialog(owner)!=DialogResult.OK)return null;
                    var selected=Path.GetFullPath(picker.FileName);
                    if(selected.StartsWith(@"\\")||!String.Equals(Path.GetExtension(selected),".vst3",StringComparison.OrdinalIgnoreCase))throw new IOException();
                    path=selected;
                    return Path.GetFileName(selected);
                }
            }finally{picking=false;}
        }
        if(op=="forget"){Stop();path=null;return true;}
        if(op=="begin"){
            if(path==null||!File.Exists(path)||folder!=null||picking)throw new IOException();
            total=Convert.ToInt64(req["bytes"]);
            if(total<0||total>536870912)throw new IOException();
            token=Guid.NewGuid().ToString("N");
            folder=Path.Combine(RapSync.ProfileRoot,"PluginTemp",token);
            try{
                Directory.CreateDirectory(folder);
                if(total>0)input=new FileStream(Path.Combine(folder,"input.wav"),FileMode.CreateNew,FileAccess.Write,FileShare.None);
                return token;
            }catch{Stop();throw;}
        }
        if(token==null||!String.Equals(req["token"] as string,token,StringComparison.Ordinal))throw new IOException();
        if(op=="finish"){Stop();return true;}
        if(op=="chunk"){
            byte[] bytes=Convert.FromBase64String((string)req["block"]);
            if(input==null||bytes.Length<1||bytes.Length>393216||input.Position!=Convert.ToInt64(req["at"])||input.Position+bytes.Length>total)throw new IOException();
            input.Write(bytes,0,bytes.Length);return input.Position;
        }
        if(op=="scan"||op=="inspect"||op=="render"){
            if(input!=null){
                if(input.Position!=total)throw new IOException();
                input.Dispose();input=null;
            }
            Start(op,req);return true;
        }
        if(op=="poll"&&proc!=null){
            if(!proc.HasExited)return new {pending=true};
            if(proc.ExitCode!=0)throw new IOException();
            var file=Path.Combine(folder,"result.json");
            if(new FileInfo(file).Length>1048576)throw new IOException();
            return json.DeserializeObject(File.ReadAllText(file));
        }
        throw new IOException();
    }
    internal async Task<bool> Message(string raw){
        if(!raw.StartsWith("{\"vst\":",StringComparison.Ordinal))return false;
        int id=0;
        try{
            var req=json.Deserialize<Dictionary<string,object>>(raw);
            id=Convert.ToInt32(req["id"]);
            var result=await Command(req);
            core.PostWebMessageAsJson(json.Serialize(new {vstReply=id,value=result}));
        }catch{
            core.PostWebMessageAsJson(json.Serialize(new {vstReply=id,error="插件未能完成处理。请检查 x64 兼容性、授权与音轨格式。"}));
        }
        return true;
    }
    public void Dispose(){LiveStop();Stop();path=null;}
}
