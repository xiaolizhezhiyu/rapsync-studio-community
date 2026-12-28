using System;
using System.IO;
using System.Text;
using System.Globalization;
using System.Diagnostics;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

// One job per WebView. Never accept a source path, destination, executable,
// arbitrary argument or URL from JavaScript. Only selected bytes cross the bridge.
internal sealed class DesktopLibrary : IDisposable {
    readonly string home=Path.Combine(RapSync.Root,"LibraryEngine");
    readonly CoreWebView2 core;
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=1048576};
    FileStream source;
    Process worker;
    string folder,token,operation;
    long expected;
    string Python() {
        var cfg=json.Deserialize<Dictionary<string,string>>(File.ReadAllText(Path.Combine(home,"engine.json")));
        string python=cfg["python"];
        if(!Path.IsPathRooted(python)||!File.Exists(python)||!String.Equals(Path.GetFileName(python),"python.exe",StringComparison.OrdinalIgnoreCase)||
            !File.Exists(cfg["ffmpeg"])||!Path.IsPathRooted(cfg["ffmpeg"]))throw new IOException();
        return python;
    }
    internal DesktopLibrary(CoreWebView2 view){core=view;}
    internal Stream Media(string id){
        if(worker==null||!worker.HasExited||worker.ExitCode!=0||operation!="split")return null;
        foreach(var name in new[]{"bed","vocal","high","low"}){
            if(id!=token+"/"+name)continue;
            return new FileStream(Path.Combine(folder,name+".mp3"),FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete);
        }
        return null;
    }
    object Read(string name){
        using(var stream=new FileStream(Path.Combine(folder,name+".json"),FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete)){
            if(stream.Length>1024*1024)throw new IOException();
            using(var reader=new StreamReader(stream,Encoding.UTF8))return json.DeserializeObject(reader.ReadToEnd());
        }
    }
    object Command(Dictionary<string,object> req){
        var op=(string)req["ingest"];
        if(op=="capabilities"){
            bool split=false,words=false;
            try{
                Python();
                split=File.Exists(Path.Combine(home,"5c90dfd2-34c22ccb.th"))&&Directory.Exists(Path.Combine(home,"deps","demucs"));
                words=Directory.Exists(Path.Combine(home,"speech-deps","qwen_asr"))&&File.Exists(Path.Combine(home,"asr","config.json"));
            }catch{}
            return new {split=split,words=words};
        }
        if(op=="begin"){
            if(folder!=null)throw new IOException();
            var size=Convert.ToInt64(req["size"]);
            var mode=(string)req["mode"];
            if(size<1||size>536870912||(mode!="split"&&mode!="words"))throw new IOException();
            token=Guid.NewGuid().ToString("N");operation=mode;expected=size;
            folder=Path.Combine(RapSync.ProfileRoot,"LibraryTemp",token);
            try{
                Directory.CreateDirectory(folder);
                source=new FileStream(Path.Combine(folder,"source.bin"),FileMode.CreateNew,FileAccess.Write,FileShare.None);
                return token;
            }catch{Dispose();throw;}
        }
        if(token==null||!String.Equals(token,req["token"] as string,StringComparison.Ordinal))throw new IOException();
        if(op=="end"){Dispose();return true;}
        if(op=="append"){
            byte[] data=Convert.FromBase64String((string)req["chunk"]);
            if(source==null||data.Length==0||data.Length>393216||source.Position!=Convert.ToInt64(req["offset"])||source.Position+data.Length>expected)throw new IOException();
            source.Write(data,0,data.Length);return source.Position;
        }
        if(op=="run"){
            if(source==null||source.Position!=expected||worker!=null)throw new IOException();
            double bpm=Convert.ToDouble(req["bpm"],CultureInfo.InvariantCulture);
            if(bpm!=0&&!(bpm>=30&&bpm<=300))throw new IOException();
            source.Dispose();source=null;
            RapSync.Extract("LibraryFeatures","library_features.py");
            var script=RapSync.Extract("LibraryWorker","library_worker.py");
            var args="-I -X utf8 -u \""+script+"\" "+operation+" "+bpm.ToString("0.###",CultureInfo.InvariantCulture);
            var info=new ProcessStartInfo(Python(),args){WorkingDirectory=folder,UseShellExecute=false,CreateNoWindow=true,
                RedirectStandardOutput=true,RedirectStandardError=true};
            worker=Process.Start(info);
            // GUI launches have no console handles. Drain output without logging media.
            worker.BeginOutputReadLine();worker.BeginErrorReadLine();
            try{worker.PriorityClass=ProcessPriorityClass.BelowNormal;}catch{}
            return true;
        }
        if(op=="poll"&&worker!=null){
            if(!worker.HasExited){
                object status=null;
                try{status=Read("status");}catch(IOException){}
                return new {done=false,status=status};
            }
            if(worker.ExitCode!=0){
                object diagnostic=null;
                if(RapSync.Verify)try{diagnostic=Read("failure");}catch{}
                return new {done=true,failed=true,diagnostic=diagnostic,code=worker.ExitCode};
            }
            return new {done=true,result=Read("result")};
        }
        throw new IOException();
    }
    internal bool Message(string raw){
        if(!raw.StartsWith("{\"ingest\":",StringComparison.Ordinal))return false;
        int id=0;
        try{
            var req=json.Deserialize<Dictionary<string,object>>(raw);
            id=Convert.ToInt32(req["id"]);
            var result=Command(req);
            core.PostWebMessageAsJson(json.Serialize(new {ingestReply=id,value=result}));
        }catch{
            core.PostWebMessageAsJson(json.Serialize(new {ingestReply=id,error="本机处理失败，请检查引擎、文件格式和磁盘空间。"}));
        }
        return true;
    }
    public void Dispose(){
        if(source!=null){source.Dispose();source=null;}
        if(worker!=null){
            try{if(!worker.HasExited){worker.Kill();worker.WaitForExit(1500);}}catch{}
            worker.Dispose();worker=null;
        }
        if(folder!=null){
            // Only remove files owned by this operation. Do not follow any directories.
            foreach(string f in new[]{"source.bin","bed.mp3","vocal.mp3","high.mp3","low.mp3","result.json","status.json","status.json.tmp","result.json.tmp","failure.json","failure.json.tmp"}){
                try{File.Delete(Path.Combine(folder,f));}catch{}
            }
            try{Directory.Delete(folder,false);}catch{}
        }
        folder=null;token=null;
    }
}
