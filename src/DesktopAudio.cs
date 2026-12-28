using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

// The application surface can enumerate, open or close endpoints. The only
// shell actions allowed here are the two explicit Windows settings buttons.
internal sealed class DesktopAudio {
    const int Size=524544;
    const string Lib="RapSyncAudio.dll";
    [UnmanagedFunctionPointer(CallingConvention.StdCall,CharSet=CharSet.Unicode)]
    delegate void Visitor(int input,string id,string name,string group,int state,int isDefault);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern int rs_devices(Visitor add);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl,CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern int rs_open(int input,string id,int session,IntPtr memory,int size,int selfTest);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern void rs_close(int input);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl,CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern int rs_volume(string id,out int level,out int muted);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern int rs_watch();
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern void rs_unwatch();
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl,EntryPoint="rs_revision")] internal static extern int Revision();
    readonly CoreWebView2 core;
    readonly DesktopFile files;
    internal readonly DesktopMidi Midi;
    readonly SemaphoreSlim fileLock=new SemaphoreSlim(1,1),midiLock=new SemaphoreSlim(1,1);
    internal bool Saving{get{return files.Saving;}}
    readonly CoreWebView2SharedBuffer memory;
    readonly IntPtr address;
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=32768,RecursionLimit=8};
    readonly SemaphoreSlim serial=new SemaphoreSlim(1,1);
    bool closing,shared;
    int next,asioIn,asioOut;
    string asioName;
    EngineWorker asio;
    readonly CoreWebView2Environment environment;
    static List<string> AsioNames(){
        var names=new List<string>();
        string file=System.IO.Path.Combine(RapSync.Root,@"LibraryEngine\asio-deps\_sounddevice_data\portaudio-binaries\libportaudio64bit-asio.dll");
        if(!System.IO.File.Exists(file))return names;
        using(var key=Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SOFTWARE\ASIO")){
            if(key!=null)foreach(string name in key.GetSubKeyNames()){
                using(var d=key.OpenSubKey(name)){
                    var text=d==null?null:d.GetValue("Description") as string;
                    if(!String.IsNullOrWhiteSpace(text)&&text.Length<200&&!names.Contains(text))names.Add(text);
                }
            }
        }
        return names;
    }
    async Task AsioChange(string name,int input,int output){
        if(RapSync.Verify||!AsioNames().Contains(name))throw new Exception("请检查 ASIO 驱动及合拍音频引擎。");
        if(asio!=null&&asio.Running&&asioName==name&&input==asioIn&&output==asioOut)return;
        AsioClose();
        if(output==0)return;
        await Task.Run(()=>{rs_close(1);rs_close(0);});
        var worker=asio=new EngineWorker();
        try{
            await worker.Start(memory,new Dictionary<string,object>{{"kind","asio"},{"input",input},{"output",output},{"driver",name}});
            asioName=name;asioIn=input;asioOut=output;
        }catch{AsioClose();throw new Exception("ASIO 未能打开。请检查声卡是否支持 48 kHz、是否被占用，或切回 WASAPI。");}
    }
    void AsioClose(){
        if(asio==null)return;
        asio.Dispose();asio=null;asioName=null;asioIn=asioOut=0;
        Marshal.WriteInt32(address,8,0);Marshal.WriteInt32(address,40,0);
    }
    internal DesktopAudio(CoreWebView2Environment env,CoreWebView2 c,System.Windows.Forms.Form owner){
        files=new DesktopFile(owner,env,c);
        Midi=new DesktopMidi(owner,Send);
        environment=env;core=c;memory=env.CreateSharedBuffer(Size);address=memory.Buffer;
        rs_watch();
    }
    List<object> Devices(){
        var list=new List<object>();
        Visitor visitor=(input,id,name,group,state,def)=>list.Add(new {
            kind=input!=0?"audioinput":"audiooutput",deviceId=id,label=name,groupId=group,
            status=state,systemDefault=def!=0
        });
        var hr=rs_devices(visitor);GC.KeepAlive(visitor);
        if(hr<0)Marshal.ThrowExceptionForHR(hr);
        try{
            foreach(string name in AsioNames())foreach(string kind in new[]{"audioinput","audiooutput"}){
                list.Add(new {kind=kind,deviceId="asio:"+name,label="ASIO · "+name,groupId="asio:"+name,status=1,systemDefault=false});
            }
        }catch{}
        return list;
    }
    void Send(object message){
        if(!closing&&RapSyncForm.LocalPage(core.Source))core.PostWebMessageAsJson(json.Serialize(message));
    }
    internal void Notify(){Send(new {audioEvent="devices"});}
    public class Request{
        public string op{get;set;}
        public int seq{get;set;}
        public string device{get;set;}
    }
    internal async Task Message(string raw){
        if(closing||raw==null||raw.Length>2048)return;
        Request msg;
        try{msg=json.Deserialize<Request>(raw);}catch{return;}
        if(msg==null||msg.seq<1||string.IsNullOrEmpty(msg.op))return;
        if(msg.op=="saveBegin"||msg.op=="saveData"||msg.op=="saveEnd"||msg.op=="saveAbort"){
            await fileLock.WaitAsync();
            try{
                if(closing)return;
                var saved=await files.Handle(msg.op,msg.device);
                Send(new {reply=msg.seq,value=saved});
            }catch(Exception ex){Send(new {reply=msg.seq,error=ex.Message});}
            finally{fileLock.Release();}
            return;
        }
        if(msg.op=="midiList"||msg.op=="midiInput"||msg.op=="midiTest"){
            await midiLock.WaitAsync();
            try{
                if(closing)return;
                object value=true;
                if(msg.op=="midiList")value=await Task.Run(()=>Midi.List());
                else if(msg.op=="midiInput")await Task.Run(()=>Midi.Open(msg.device??""));
                else Midi.Test();
                Send(new {reply=msg.seq,value=value});
            }catch(Exception ex){Send(new {reply=msg.seq,error=ex.Message});}
            finally{midiLock.Release();}
            return;
        }
        await serial.WaitAsync();
        try{
            if(closing)return;
            var id=msg.device??"";
            if(id.Length>512||id.Contains("\0"))throw new Exception("设备编号无效。");
            object result=true;
            switch(msg.op){
                case "hello":
                    if(!shared){
                        core.PostSharedBufferToScript(memory,CoreWebView2SharedBufferAccess.ReadWrite,"{\"view\":\"worklet\"}");
                        core.PostSharedBufferToScript(memory,CoreWebView2SharedBufferAccess.ReadWrite,"{\"view\":\"status\"}");
                        shared=true;
                    }
                    break;
                case "engineStatus":
                    result=asio==null||asio.Running;
                    if(asio!=null&&!asio.Running)AsioClose();
                    break;
                case "performance":{
                    long working=0;double cpuMs=0;
                    var ids=new HashSet<int>();
                    using(var me=Process.GetCurrentProcess())ids.Add(me.Id);
                    try{foreach(var p in environment.GetProcessInfos())ids.Add((int)p.ProcessId);}catch{}
                    EngineWorker.IncludeWorkers(ids);
                    foreach(var pid in ids){
                        try{using(var p=Process.GetProcessById(pid)){
                            working+=p.WorkingSet64;cpuMs+=p.TotalProcessorTime.TotalMilliseconds;
                        }}catch{}
                    }
                    result=new {working=working,cpuMs=cpuMs,cores=Environment.ProcessorCount,
                        asio=asio!=null&&asio.Running,drivers=AsioNames()};
                    break;
                }
                case "devices":
                    result=await Task.Run(()=>Devices());break;
                case "volume":{
                    result=await Task.Run<object>(()=>{
                        int level,muted;
                        if(rs_volume(id,out level,out muted)<0)return null;
                        return new {level=level,muted=muted!=0};
                    });break;
                }
                case "input":
                case "output":{
                    if(!shared)throw new Exception("音频引擎尚未就绪。");
                    var capture=msg.op=="input"?1:0;
                    var token=++next;
                    if(id.StartsWith("asio:",StringComparison.Ordinal)){
                        var driver=id.Substring(5);
                        if(capture==1){
                            if(asioName!=driver||asioOut==0)throw new Exception("请在制作台同时选择同一 ASIO 输入和输出。");
                            await AsioChange(driver,token,asioOut);
                        }else await AsioChange(driver,asioName==driver?asioIn:0,token);
                        result=token;break;
                    }
                    if(asio!=null){
                        if(asioIn!=0||capture==1)throw new Exception("请停止监听，再将输入和输出切换到同一类设备。");
                        AsioClose();
                    }
                    int hr=await Task.Run(()=>rs_open(capture,id,token,address,Size,RapSync.Verify?1:0));
                    if(hr<0){
                        string text=capture==1?"Windows 无法打开这个麦克风，请检查麦克风权限及设备连接。":"Windows 无法打开这个输出，请检查耳机连接或更换输出。";
                        if(unchecked((uint)hr)==0x8889000A)text="设备被其他程序独占，请关闭独占录音或播放后重试。";
                        if(unchecked((uint)hr)==0x80070005)text="Windows 未允许设备访问，请在隐私设置中允许桌面应用使用麦克风。";
                        throw new Exception(text+" (0x"+hr.ToString("X8")+")");
                    }
                    result=token;break;
                }
                case "stopInput":
                    if(asio!=null&&asioIn!=0)await AsioChange(asioName,0,asioOut);
                    else await Task.Run(()=>rs_close(1));
                    break;
                case "stopOutput":
                    if(asio!=null){if(asioIn!=0)throw new Exception("请先结束 ASIO 录音。");AsioClose();}
                    else await Task.Run(()=>rs_close(0));
                    break;
                case "bluetooth":
                case "sound":
                    if(!RapSync.Verify)Process.Start(new ProcessStartInfo("ms-settings:"+msg.op){UseShellExecute=true});
                    break;
                default:throw new Exception("不支持的音频操作。");
            }
            Send(new {reply=msg.seq,value=result});
        }catch(Exception e){Send(new {reply=msg.seq,error=e.Message});}
        finally{serial.Release();}
    }
    internal async Task Shutdown(){
        if(closing)return;
        closing=true;rs_unwatch();
        await midiLock.WaitAsync();
        try{await Task.Run(()=>Midi.Dispose());}finally{midiLock.Release();}
        await fileLock.WaitAsync();
        try{files.Dispose();}finally{fileLock.Release();}
        await serial.WaitAsync();
        try{
            await Task.Run(()=>{rs_close(1);rs_close(0);});
            AsioClose();memory.Dispose();
        }finally{serial.Release();}
    }
}
