using System;
using System.IO;
using System.Text;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

// Only a native SaveFileDialog can choose a destination. Script provides a
// suggested name, then streams fixed-size blocks into a separate buffer.
// The existing project is left intact until the last byte has been flushed.
internal sealed class DesktopFile:IDisposable {
    const int Capacity=2*1024*1024;
    readonly Form owner;
    readonly CoreWebView2Environment env;
    readonly CoreWebView2 core;
    CoreWebView2SharedBuffer transfer;
    byte[] block;
    FileStream file;
    string destination,temp;
    bool overwrite;
    internal bool Saving{get{return file!=null;}}
    internal DesktopFile(Form owner,CoreWebView2Environment env,CoreWebView2 core){
        this.owner=owner;this.env=env;this.core=core;
    }
    bool Begin(string name){
        if(Saving)throw new IOException("已有文件正在写入。");
        if(string.IsNullOrEmpty(name)||name.IndexOfAny(Path.GetInvalidFileNameChars())>=0)
            throw new IOException("文件名无效，请修改曲名后保存。");
        var ext=Path.GetExtension(name).ToLowerInvariant();
        if(Array.IndexOf(new[]{".rapsync",".mid",".wav",".zip",".mp4",".lrc",".json"},ext)<0)
            throw new IOException("不支持此文件格式。");
        if(name.Length>160)name=Path.GetFileNameWithoutExtension(name).Substring(0,140)+ext;
        if(RapSync.Verify){
            if(name.StartsWith("CancelCheck",StringComparison.Ordinal))return false;
            destination=RapSync.CheckPath+"-"+Guid.NewGuid().ToString("N")+ext;
        }else{
            using(var picker=new SaveFileDialog()){
                picker.Title=ext==".rapsync"?"保存合拍工程":"导出文件";
                picker.FileName=name;picker.DefaultExt=ext.Substring(1);
                picker.Filter=(ext==".rapsync"?"合拍工程":ext==".json"?"合拍效果器预设":ext.Substring(1).ToUpperInvariant())+" (*"+ext+")|*"+ext;
                picker.OverwritePrompt=true;picker.RestoreDirectory=true;
                if(picker.ShowDialog(owner)!=DialogResult.OK)return false;
                destination=picker.FileName;
                if(!String.Equals(Path.GetExtension(destination),ext,StringComparison.OrdinalIgnoreCase))
                    throw new IOException("请保留文件扩展名 "+ext+"。");
            }
        }
        if(transfer==null){
            transfer=env.CreateSharedBuffer(Capacity);
            block=new byte[Capacity];
            core.PostSharedBufferToScript(transfer,CoreWebView2SharedBufferAccess.ReadWrite,"{\"view\":\"file\"}");
        }
        overwrite=File.Exists(destination);
        temp=Path.Combine(Path.GetDirectoryName(destination),".RapSync-"+Guid.NewGuid().ToString("N")+".tmp");
        file=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None,65536,true);
        return true;
    }
    void Abort(){
        var stream=file;file=null;
        if(stream!=null)try{stream.Dispose();}catch{}
        if(temp!=null)try{File.Delete(temp);}catch{}
        temp=null;destination=null;
    }
    internal async Task<bool> Handle(string op,string data){
        if(op=="saveBegin"){
            // Show modal Windows UI outside WebView2's message handler.
            await Task.Yield();
            return Begin(data);
        }
        if(op=="saveAbort"){Abort();return true;}
        if(!Saving)throw new IOException("请重新选择保存位置。");
        try{
            long length;
            if(!long.TryParse(data,out length)||length<0)throw new IOException("无效的文件长度。");
            if(op=="saveData"&&length>0&&length<=Capacity){
                Marshal.Copy(transfer.Buffer,block,0,(int)length);
                await file.WriteAsync(block,0,(int)length);
                return true;
            }
            if(op!="saveEnd"||file.Position!=length)throw new IOException("文件数据不完整，原文件未改动。");
            await file.FlushAsync();
            file.Dispose();file=null;
            if(overwrite)File.Replace(temp,destination,null);
            else File.Move(temp,destination);
            temp=null;
            if(RapSync.Verify){
                try{
                    bool isPreset=Path.GetExtension(destination).Equals(".json",StringComparison.OrdinalIgnoreCase);
                    if(isPreset){
                        if(length>65536||new FileInfo(destination).Length!=length||
                           !File.ReadAllText(destination,Encoding.UTF8).Contains("\"RapSync-Rack\""))
                            throw new IOException("预设文件自检失败。");
                    }else using(var f=File.OpenRead(destination)){
                        var head=new byte[8];
                        if(f.Length!=length||f.Read(head,0,head.Length)!=8||Encoding.ASCII.GetString(head)!="RAPSYNC1")
                            throw new IOException("工程文件自检失败。");
                        using(var reader=new BinaryReader(f)){
                            int n=reader.ReadInt32();
                            if(n<=0||n>f.Length-12||!Encoding.UTF8.GetString(reader.ReadBytes(n)).Contains("\"tracks\""))
                                throw new IOException("工程元数据自检失败。");
                        }
                    }
                    // The isolated self-test reloads the exact on-disk bytes
                    // through the ordinary project decoder, then discards them.
                    if(length>16*1024*1024)throw new IOException("测试工程过大。");
                    var saved=File.ReadAllBytes(destination);
                    using(var snapshot=env.CreateSharedBuffer((ulong)saved.Length)){
                        Marshal.Copy(saved,0,snapshot.Buffer,saved.Length);
                        core.PostSharedBufferToScript(snapshot,CoreWebView2SharedBufferAccess.ReadOnly,
                            isPreset?"{\"view\":\"checkPreset\"}":"{\"view\":\"checkProject\"}");
                    }
                }finally{File.Delete(destination);}
            }
            destination=null;
            return true;
        }catch{Abort();throw;}
    }
    public void Dispose(){
        Abort();
        if(transfer!=null){transfer.Dispose();transfer=null;}
    }
}
