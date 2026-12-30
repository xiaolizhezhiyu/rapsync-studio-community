using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

// Each window has one independent, bounded transfer area. Only the host
// chooses file names. Bytes never pass through JSON or the audio buffers.
internal sealed class DesktopProjects {
    readonly CoreWebView2Environment env;
    readonly CoreWebView2 core;
    readonly DesktopProjectStore store;
    readonly SemaphoreSlim gate=new SemaphoreSlim(1,1);
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=16777216,RecursionLimit=10};
    CoreWebView2SharedBuffer transfer;
    byte[] bytes;
    bool closing,writing;
    internal bool Saving{get{return writing||store.Saving;}}
    internal DesktopProjects(CoreWebView2Environment env,CoreWebView2 core){
        this.env=env;this.core=core;
        store=new DesktopProjectStore(RapSync.ProfileRoot);
        store.SyncHistory();
    }
    void Send(object result){
        if(!closing&&RapSyncForm.LocalPage(core.Source))core.PostWebMessageAsJson(json.Serialize(result));
    }
    internal async Task<bool> Message(string raw){
        if(closing||raw==null||raw.Length>65536||raw.IndexOf("\"project",StringComparison.Ordinal)<0)return false;
        DesktopAudio.Request msg;
        try{msg=json.Deserialize<DesktopAudio.Request>(raw);}catch{return false;}
        if(msg==null||msg.seq<=0||msg.op==null||!msg.op.StartsWith("project",StringComparison.Ordinal))return false;
        // These two messages must not queue behind the download they control.
        if(msg.op=="projectHistoryProgress"||msg.op=="projectCancelDownload"){
            if(msg.op=="projectCancelDownload")store.CancelDownload();
            Send(new {reply=msg.seq,value=store.DownloadPercent});
            return true;
        }
        await gate.WaitAsync();
        try{
            if(closing)return true;
            var op=msg.op;
            writing=op=="projectBegin"||op=="projectCommit"||op=="projectRename"||op=="projectArchive"||op=="projectRestore";
            DesktopProjectStore.Args args;
            try{args=json.Deserialize<DesktopProjectStore.Args>(String.IsNullOrEmpty(msg.device)?"{}":msg.device);}
            catch{throw new DesktopProjectStore.Invalid("项目请求格式无效。");}
            if(args==null)throw new DesktopProjectStore.Invalid("项目请求格式无效。");
            if((op=="projectBegin"||op=="projectOpen"||op=="projectOpenVersion")&&transfer==null){
                var memory=env.CreateSharedBuffer(DesktopProjectStore.Capacity);
                try{
                    bytes=new byte[DesktopProjectStore.Capacity];
                    core.PostSharedBufferToScript(memory,CoreWebView2SharedBufferAccess.ReadWrite,"{\"view\":\"projects\"}");
                    transfer=memory;
                }catch{memory.Dispose();throw;}
            }
            if(op=="projectWrite"&&bytes!=null&&args.length>0&&args.length<=bytes.Length)
                Marshal.Copy(transfer.Buffer,bytes,0,args.length);
            object result=await Task.Run(()=>store.Handle(op,args,bytes));
            if(op=="projectRead"&&!closing){
                var piece=result as DesktopProjectStore.TransferPart;
                Marshal.Copy(bytes,0,transfer.Buffer,piece==null?(int)result:piece.length);
            }
            Send(new {reply=msg.seq,value=result});
        }catch(DesktopProjectStore.Invalid e){
            Send(new {reply=msg.seq,error=e.Message});
        }catch(UnauthorizedAccessException){
            Send(new {reply=msg.seq,error="合拍无法访问本机项目库，请检查当前账户的文件权限。"});
        }catch(Exception){
            Send(new {reply=msg.seq,error="本机项目读写失败，请检查可用空间和项目库权限后重试。"});
        }finally{writing=false;gate.Release();}
        return true;
    }
    internal async Task Shutdown(){
        closing=true;
        store.CancelDownload();
        await gate.WaitAsync();
        try{
            await Task.Run(()=>store.Dispose());
            if(transfer!=null){transfer.Dispose();transfer=null;}
        }finally{gate.Release();}
    }
}

// A small manifest is the sole commit point. It references an immutable
// RAPSYNC1 generation, so a rename never copies a large project and a reader
// can finish a previous generation even while another window publishes an edit.
internal sealed class DesktopProjectStore:IDisposable {
    internal const int Capacity=2*1024*1024;
    const long MaxSafe=9007199254740991L;
    const string Conflict="项目已在其他窗口更新，请刷新项目列表，或另存为副本。";
    const string BlockMismatch="项目素材校验失败，原工程已保留。";
    const string Broken="项目内容不完整，原项目未改动。";
    static readonly UTF8Encoding Utf8=new UTF8Encoding(false,true);
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=8000000,RecursionLimit=64};
    readonly string root;
    readonly string cloudProfile;
    readonly Func<string,string,Process> worker;
    readonly object workerLock=new object();
    readonly object downloadLock=new object();
    Process currentDownload;
    volatile bool cancelled;
    volatile int downloaded=-1;
    internal int DownloadPercent{get{return downloaded;}}
    internal void CancelDownload(){
        lock(downloadLock){
            if(currentDownload==null)return;
            cancelled=true;
            try{if(!currentDownload.HasExited)currentDownload.Kill();}catch(Exception){}
        }
    }
    bool syncing,dirty;
    FileStream preview;
    string previewKey,downloadingKey;
    Stream stream;
    FileStream poolLease;
    bool pooled;
    long mapped;
    readonly Dictionary<string,long> verifiedBlocks=new Dictionary<string,long>();
    Entry pending;
    string token,temporary;
    long? expected;
    bool retain;
    const int HistoryLimit=20;
    volatile bool saving;
    internal bool Saving{get{return saving;}}
    internal sealed class Invalid:Exception{internal Invalid(string text):base(text){}}
    public sealed class TransferPart {
        public string hash{get;set;}
        public int length{get;set;}
    }
    public sealed class Args {
        public bool aligned{get;set;}
        public TransferPart[] parts{get;set;}
        public bool deep{get;set;}
        public bool localOnly{get;set;}
        public bool pooled{get;set;}
        public string hash{get;set;}
        public string id{get;set;}
        public string name{get;set;}
        public string artist{get;set;}
        public string coverId{get;set;}
        public string[] tags{get;set;}
        public bool? favorite{get;set;}
        public bool? backup{get;set;}
        public string note{get;set;}
        public string kind{get;set;}
        public double? bpm{get;set;}
        public int? takes{get;set;}
        public int? latencyMs{get;set;}
        public string mixName{get;set;}
        public long? version{get;set;}
        public double duration{get;set;}
        public int tracks{get;set;}
        public long size{get;set;}
        public long? expected{get;set;}
        public bool? archived{get;set;}
        public string token{get;set;}
        public int length{get;set;}
    }
    public sealed class Entry {
        public string id{get;set;}
        public string name{get;set;}
        public string artist{get;set;}
        public string coverId{get;set;}
        public string[] tags{get;set;}
        public bool favorite{get;set;}
        public string note{get;set;}
        public string kind{get;set;}
        public double? bpm{get;set;}
        public int? takes{get;set;}
        public int? latencyMs{get;set;}
        public string mixName{get;set;}
        public long savedAt{get;set;}
        public Entry[] history{get;set;}
        [ScriptIgnore] public bool damaged{get;set;}
        [ScriptIgnore] public bool cloud{get;set;}
        [ScriptIgnore] public bool cloudHistory{get;set;}
        [ScriptIgnore] public bool uploadPending{get;set;}
        [ScriptIgnore] public int? timelineCount{get;set;}
        public Entry Snapshot(){
            var copy=(Entry)MemberwiseClone();
            copy.history=null;
            return copy;
        }
        public double duration{get;set;}
        public int tracks{get;set;}
        public long size{get;set;}
        public long updated{get;set;}
        public bool archived{get;set;}
        public string generation{get;set;}
        public object View(string session=null){
            return new {id,name,artist,duration,tracks,updated,size,coverId,tags,favorite,archived,token=session,
                savedAt,note,kind,bpm,takes,latencyMs,mixName,damaged,cloud,cloudHistory,uploadPending,
                versionCount=timelineCount??(history==null?0:history.Length)};
        }
    }
    internal DesktopProjectStore(string profileRoot,Func<string,string,Process> historyWorker=null){
        root=Path.Combine(profileRoot,"Projects");
        cloudProfile=Path.Combine(profileRoot,"CloudHistory","profile.json");
        worker=historyWorker;
    }
    public sealed class CloudCatalog {
        public Dictionary<string,string> hashes{get;set;}
        public Entry[] revisions{get;set;}
        public bool enabled{get;set;}
    }
    bool Linked{get{return worker!=null&&File.Exists(cloudProfile);}}
    CloudCatalog Catalog(){
        if(!Linked)return null;
        try{
            Regular(cloudProfile);
            using(var file=new FileStream(cloudProfile,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete))
            using(var reader=new StreamReader(file,Utf8)){
                if(file.Length>48000000)throw new InvalidDataException();
                var data=new JavaScriptSerializer{MaxJsonLength=48000000,RecursionLimit=24}.Deserialize<CloudCatalog>(reader.ReadToEnd());
                if(data==null||data.hashes==null||data.revisions==null)throw new InvalidDataException();
                return data;
            }
        }catch(Exception){throw new Invalid("云端版本索引暂时无法读取，当前工程未改动。");}
    }
    internal void SyncHistory(){
        if(!Linked)return;
        lock(workerLock){
            dirty=true;
            if(syncing)return;
            syncing=true;
        }
        Task.Run(()=>{
            for(;;){
                lock(workerLock){dirty=false;}
                try{
                    if(Catalog().enabled)using(var p=worker("sync",null))p.WaitForExit();
                }catch(Exception){/* Keep unverified generations and retry on the next save. */}
                lock(workerLock){if(!dirty){syncing=false;return;}}
            }
        });
    }
    string Key(Entry e){return Path.GetFileName(Data(e));}
    Entry[] Timeline(Entry current,CloudCatalog catalog){
        current.cloudHistory=catalog!=null;
        IEnumerable<Entry> all=current.history;
        if(catalog!=null)all=all.Concat(catalog.revisions.Where(x=>ValidEntry(x,current.id)&&x.savedAt>0&&x.savedAt<current.savedAt));
        var rows=all.GroupBy(x=>x.savedAt).Select(g=>g.First()).OrderByDescending(x=>x.savedAt).ToArray();
        foreach(var row in rows){
            bool local=Intact(row);
            string hash;
            row.cloud=catalog!=null&&catalog.hashes.TryGetValue(Key(row),out hash)&&hash!=null&&hash.Length==64;
            row.uploadPending=catalog!=null&&local&&!row.cloud;
            row.damaged=!local&&!row.cloud;
        }
        current.timelineCount=rows.Length;
        return rows;
    }
    void DropPreview(){
        if(preview!=null)preview.Dispose();
        preview=null;previewKey=null;
    }
    FileStream Fetch(Entry row,CloudCatalog catalog){
        string key=Key(row),sha;
        if(catalog==null||!catalog.hashes.TryGetValue(key,out sha))throw new Invalid(Broken);
        var file=Path.Combine(root,NewId()+".download");
        var output=new FileStream(file,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,65536,
            FileOptions.SequentialScan|FileOptions.DeleteOnClose);
        cancelled=false;
        try{
            using(var p=worker("fetch",key)){
                try{
                    lock(downloadLock){downloaded=0;currentDownload=p;}
                    p.ErrorDataReceived+=(sender,args)=>{
                        int value;
                        if(Int32.TryParse(args.Data,out value)&&value>=0&&value<=100)downloaded=value;
                    };
                    p.BeginErrorReadLine();
                    var copy=p.StandardOutput.BaseStream.CopyToAsync(output,65536);
                    if(!copy.Wait(TimeSpan.FromMinutes(25))||!p.WaitForExit(15000)||p.ExitCode!=0)
                        throw new InvalidDataException();
                    p.WaitForExit();
                    if(cancelled)throw new OperationCanceledException();
                }finally{
                    lock(downloadLock){currentDownload=null;downloaded=-1;}
                    if(!p.HasExited)try{p.Kill();}catch(Exception){}
                }
            }
            output.Position=0;
            using(var hash=SHA256.Create()){
                string actual=BitConverter.ToString(hash.ComputeHash(output)).Replace("-","").ToLowerInvariant();
                if(actual!=sha)throw new InvalidDataException();
            }
            CheckContainer(output,row);
            output.Position=0;
            return output;
        }catch(Exception){
            output.Dispose();
            if(cancelled)throw new Invalid("已取消下载，当前工程未改动。");
            throw new Invalid("暂时无法取回 GitHub 版本。请检查网络、GitHub 登录和 Python 环境，当前工程未改动。");
        }
    }
    static string NewId(){return Guid.NewGuid().ToString("N");}
    static bool ValidId(string id){
        return id!=null&&id.Length==32&&id.All(c=>c>='0'&&c<='9'||c>='a'&&c<='f');
    }
    static string CheckId(string id){
        if(!ValidId(id))throw new Invalid("无效的项目编号。");
        return id;
    }
    static string Label(string value,int max,bool required=false){
        var text=(value??"").Trim();
        if((required&&text.Length==0)||text.Length>max||text.Any(Char.IsControl))
            throw new Invalid(required?"请填写有效的项目名称。":"项目说明过长或含有无效字符。");
        return text;
    }
    static long Now(long previous){
        return Math.Max(previous+1,(DateTime.UtcNow.Ticks-621355968000000000L)/TimeSpan.TicksPerMillisecond);
    }
    static void Regular(string path){
        if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new Invalid("项目库不支持链接文件。");
    }
    string Manifest(string id){return Path.Combine(root,CheckId(id)+".json");}
    string History(string id){return Path.Combine(root,CheckId(id)+".history.json");}
    string Data(Entry entry){return Path.Combine(root,CheckId(entry.id)+"."+CheckId(entry.generation)+".rapsync");}
    string MapFile(Entry entry){return Path.ChangeExtension(Data(entry),".rsmap");}
    string LocalFile(Entry entry){var map=MapFile(entry);return File.Exists(map)?map:Data(entry);}
    string Pool{get{return Path.Combine(root,"MediaPool");}}
    static string Hex(byte[] hash){return BitConverter.ToString(hash).Replace("-","").ToLowerInvariant();}
    static string HashBlock(byte[] data,int count){
        using(var sha=new SHA256Cng())return Hex(sha.ComputeHash(data,0,count));
    }
    string BlockFile(string hash){
        if(hash==null||hash.Length!=64||!ValidId(hash.Substring(0,32))||!ValidId(hash.Substring(32)))throw new Invalid(Broken);
        return Path.Combine(Pool,hash+".block");
    }
    // A reader or writer holds a shared lease, so maintenance cannot remove
    // a block between the reuse check and publishing a new generation.
    FileStream Lease(bool exclusive=false){
        Directory.CreateDirectory(Pool);Regular(Pool);
        var name=Path.Combine(Pool,"access.lock");
        if(File.Exists(name))Regular(name);
        return new FileStream(name,FileMode.OpenOrCreate,FileAccess.ReadWrite,exclusive?FileShare.None:FileShare.ReadWrite);
    }
    sealed class Piece {
        internal string hash;
        internal int length;
    }
    List<Piece> ReadMap(string path,long size,bool checkFiles){
        Regular(path);Regular(Pool);
        var list=new List<Piece>();long remaining=size;
        using(var input=new BinaryReader(new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete))){
            long length=input.BaseStream.Length;
            if(length<76||length>32*1024*1024||(length-8)%68!=0||Encoding.ASCII.GetString(input.ReadBytes(8))!="RSPOOL01")throw new Invalid(Broken);
            while(input.BaseStream.Position<length){
                var hash=Encoding.ASCII.GetString(input.ReadBytes(64));int n=input.ReadInt32();
                if(n<=0||n>Capacity||size>=0&&n>remaining)throw new Invalid(Broken);
                var file=BlockFile(hash);
                if(checkFiles){Regular(file);if(new FileInfo(file).Length!=n)throw new Invalid(Broken);}
                list.Add(new Piece{hash=hash,length=n});remaining-=n;
            }
        }
        if(size>=0&&remaining!=0)throw new Invalid(Broken);
        return list;
    }
    byte[] CheckedBlock(string hash,int length,byte[] reuse=null){
        string path=BlockFile(hash);Regular(path);
        if(new FileInfo(path).Length!=length)throw new Invalid(Broken);
        var data=reuse!=null&&reuse.Length>=length?reuse:new byte[length];
        using(var input=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read,65536,FileOptions.SequentialScan)){
            if(input.Length!=length)throw new Invalid(BlockMismatch);
            for(int at=0;at<length;){
                int count=input.Read(data,at,length-at);
                if(count<=0)throw new Invalid(BlockMismatch);
                at+=count;
            }
        }
        if(HashBlock(data,length)!=hash)throw new Invalid(BlockMismatch);
        return data;
    }
    bool AppendBlock(Args a,byte[] bytes){
        int n=a.length;
        if(n<1||n>Capacity||n>pending.size-mapped||stream.Length>32*1024*1024-68)throw new Invalid(Broken);
        var path=BlockFile(a.hash);
        if(!File.Exists(path)){
            if(bytes==null)return false;
            if(n>bytes.Length||HashBlock(bytes,n)!=a.hash)throw new Invalid(Broken);
            var temp=Path.Combine(Pool,NewId()+".part");
            try{
                using(var file=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                    file.Write(bytes,0,n);file.Flush(true);
                }
                try{File.Move(temp,path);verifiedBlocks[a.hash]=File.GetLastWriteTimeUtc(path).Ticks;}
                catch(IOException){if(!File.Exists(path))throw;}
            }finally{Discard(temp);}
        }
        Regular(path);
        var info=new FileInfo(path);long stamp=info.LastWriteTimeUtc.Ticks,prior;
        if(info.Length!=n)throw new Invalid(Broken);
        if(!verifiedBlocks.TryGetValue(a.hash,out prior)||prior!=stamp){
            CheckedBlock(a.hash,n);verifiedBlocks[a.hash]=stamp;
        }
        var key=Encoding.ASCII.GetBytes(a.hash);stream.Write(key,0,key.Length);
        stream.Write(BitConverter.GetBytes(n),0,4);mapped+=n;return true;
    }
    // Only the current block is resident. Seeking back to the start is
    // required when validating and exporting the standard RAPSYNC1 stream.
    sealed class ProjectReader:Stream {
        readonly DesktopProjectStore store;
        readonly List<Piece> pieces;
        readonly long size;
        FileStream lease;
        long pos;
        int index,offset;
        byte[] data;
        internal ProjectReader(DesktopProjectStore owner,string file,long length){
            store=owner;size=length;lease=owner.Lease();
            try{pieces=owner.ReadMap(file,length,true);}catch{lease.Dispose();throw;}
        }
        public override bool CanRead{get{return true;}}
        public override bool CanSeek{get{return true;}}
        public override bool CanWrite{get{return false;}}
        public override long Length{get{return size;}}
        public override long Position{get{return pos;}set{Seek(value,SeekOrigin.Begin);}}
        internal TransferPart ReadPiece(byte[] buffer){
            if(offset!=0||pos>=size||index>=pieces.Count)throw new Invalid(Broken);
            var p=pieces[index];
            if(buffer==null||buffer.Length<p.length)throw new Invalid(Broken);
            store.CheckedBlock(p.hash,p.length,buffer);
            data=null;pos+=p.length;index++;
            return new TransferPart{hash=p.hash,length=p.length};
        }
        public override long Seek(long at,SeekOrigin origin){
            long target=origin==SeekOrigin.Begin?at:origin==SeekOrigin.End?size+at:pos+at;
            if(target<0||target>size)throw new Invalid(Broken);
            if(target==pos)return pos;
            data=null;index=0;pos=target;
            while(index<pieces.Count&&target>=pieces[index].length)target-=pieces[index++].length;
            offset=(int)target;return pos;
        }
        public override int Read(byte[] buffer,int start,int count){
            int read=0;
            while(read<count&&pos<size){
                var p=pieces[index];
                if(data==null)data=store.CheckedBlock(p.hash,p.length);
                int n=Math.Min(count-read,p.length-offset);
                Buffer.BlockCopy(data,offset,buffer,start+read,n);
                read+=n;offset+=n;pos+=n;
                if(offset==p.length){index++;offset=0;data=null;}
            }
            return read;
        }
        public override void Flush(){}
        public override void SetLength(long n){throw new NotSupportedException();}
        public override void Write(byte[] data,int off,int n){throw new NotSupportedException();}
        protected override void Dispose(bool disposing){if(disposing&&lease!=null){lease.Dispose();lease=null;}base.Dispose(disposing);}
    }
    Stream LocalStream(Entry entry){
        string path=LocalFile(entry);Regular(path);
        if(path==MapFile(entry))return new ProjectReader(this,path,entry.size);
        return new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete,65536,FileOptions.SequentialScan);
    }
    // Fail closed on damaged maps. Only blocks created by this store that
    // have been unreferenced for the grace period are eligible for removal.
    bool swept;
    void SweepPool(){
        if(swept||!Directory.Exists(Pool))return;
        swept=true;
        try{
            using(Lease(true)){
                var used=new HashSet<string>();
                foreach(var map in Directory.EnumerateFiles(root,"*.rsmap"))
                    foreach(var p in ReadMap(map,-1,false))used.Add(p.hash);
                var cutoff=DateTime.UtcNow.AddDays(-2);
                foreach(var file in Directory.EnumerateFiles(Pool,"*.block")){
                    var key=Path.GetFileNameWithoutExtension(file);
                    if(used.Contains(key)||BlockFile(key)!=file)continue;
                    Regular(file);
                    if(File.GetLastWriteTimeUtc(file)<cutoff)Discard(file);
                }
            }
        }catch(Exception){/* Storage maintenance must never prevent a save. */}
    }
    static void Discard(string file){
        if(file!=null)try{File.Delete(file);}catch(IOException){}catch(UnauthorizedAccessException){}
    }
    static string[] Tags(string[] tags){
        return (tags??new string[0]).Where(x=>!String.IsNullOrWhiteSpace(x))
            .Select(x=>Label(x,40)).Distinct(StringComparer.OrdinalIgnoreCase).Take(20).ToArray();
    }
    static bool ValidEntry(Entry entry,string id){
        return entry!=null&&entry.id==id&&ValidId(entry.generation)&&entry.updated>0&&entry.updated<MaxSafe&&
            entry.size>=13&&entry.size<=MaxSafe&&entry.tracks>0&&entry.duration>0&&!Double.IsInfinity(entry.duration);
    }
    static void Normalize(Entry entry){
        entry.name=Label(entry.name,160,true);entry.artist=Label(entry.artist,300);
        if(entry.coverId!=null)entry.coverId=Label(entry.coverId,160);
        entry.tags=Tags(entry.tags);
        if(entry.savedAt<=0||entry.savedAt>entry.updated)entry.savedAt=entry.updated;
        if(entry.note!=null)entry.note=Label(entry.note,120);
        if(entry.kind!=null)entry.kind=Label(entry.kind,24);
        if(entry.mixName!=null)entry.mixName=Label(entry.mixName,100);
    }
    bool Intact(Entry entry){
        try{
            var map=MapFile(entry);
            if(File.Exists(map)){ReadMap(map,entry.size,true);return true;}
            var file=Data(entry);Regular(file);
            return new FileInfo(file).Length==entry.size;
        }catch(IOException){return false;}catch(UnauthorizedAccessException){return false;}catch(Invalid){return false;}
    }
    // A single manifest publishes both the current generation and its bounded
    // history. Never delete a generation until the new manifest is durable.
    void PublishRevision(Entry next,Entry old,bool backup){
        var prior=old==null?new Entry[0]:old.history;
        var rows=new List<Entry>();
        if(old!=null&&backup&&!old.damaged)rows.Add(old.Snapshot());
        rows.AddRange(prior);
        // An offline backlog may exceed the ordinary 20-entry window. Never
        // rotate out an unsynchronized generation. Verified older revisions
        // remain available in the cloud catalog after manifest rotation.
        bool linked=Linked;
        next.cloudHistory=linked;
        next.timelineCount=null;
        next.history=linked?rows.Where((row,i)=>i<HistoryLimit||Intact(row)).ToArray():rows.Take(HistoryLimit).ToArray();
        next.updated=next.savedAt=Now(old==null?0:old.updated);
        next.damaged=false;
        Publish(next,old!=null);
        if(old==null)return;
        if(linked)try{SyncHistory();}catch(Exception){}
        var kept=new HashSet<string>(next.history.Select(x=>x.generation));
        kept.Add(next.generation);
        foreach(var entry in prior.Concat(new[]{old})){
            if(!kept.Contains(entry.generation)&&!entry.damaged&&Intact(entry))Discard(LocalFile(entry));
        }
    }
    static T Locked<T>(string id,Func<T> action){
        // Critical sections run synchronously on a worker. No lock is held
        // while waiting for the next chunk from the web view.
        using(var mutex=new Mutex(false,@"Local\RapSync.Projects."+CheckId(id))){
            bool acquired=false;
            try{
                try{acquired=mutex.WaitOne(5000);}catch(AbandonedMutexException){acquired=true;}
                if(!acquired)throw new Invalid("项目正在另一窗口保存，请稍后重试。");
                return action();
            }finally{if(acquired)mutex.ReleaseMutex();}
        }
    }
    Entry Load(string id,long? version=null,bool recover=false,bool metadataOnly=false){
        var file=Manifest(id);
        if(!File.Exists(file))throw new Invalid("找不到该项目，请刷新项目列表。");
        Regular(file);
        Entry entry;
        try{
            using(var input=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete)){
                if(input.Length<=0||input.Length>524288)throw new Invalid(Broken);
                using(var reader=new StreamReader(input,Utf8))entry=json.Deserialize<Entry>(reader.ReadToEnd());
            }
        }catch(ArgumentException){throw new Invalid(Broken);}
        catch(InvalidOperationException){throw new Invalid(Broken);}
        if(!ValidEntry(entry,id))throw new Invalid(Broken);
        Normalize(entry);
        if(version.HasValue&&version.Value!=entry.updated)throw new Invalid(Conflict);
        if(entry.history==null&&File.Exists(History(id))){
            // Accept a timeline written by the early preview, once.
            var sidecar=History(id);Regular(sidecar);
            if(new FileInfo(sidecar).Length>524288)throw new Invalid(Broken);
            try{entry.history=json.Deserialize<Entry[]>(File.ReadAllText(sidecar,Utf8));}
            catch(ArgumentException){throw new Invalid(Broken);}
            catch(InvalidOperationException){throw new Invalid(Broken);}
        }
        var rows=new List<Entry>();
        foreach(var row in (entry.history??new Entry[0]).Take(Linked?Int32.MaxValue:HistoryLimit)){
            if(!ValidEntry(row,id)||row.updated>=entry.updated)continue;
            try{Normalize(row);}catch(Invalid){continue;}
            row.history=null;
            if(row.savedAt<entry.savedAt&&!rows.Any(v=>v.savedAt==row.savedAt))rows.Add(row);
        }
        entry.history=rows.OrderByDescending(x=>x.savedAt).ToArray();
        entry.cloudHistory=Linked;
        if(metadataOnly)return entry;
        entry.damaged=!Intact(entry);
        if(entry.damaged&&(!recover||entry.history.Length==0&&!Linked))throw new Invalid(Broken);
        return entry;
    }
    // The ordinary list deliberately omits unreadable manifests. An inventory
    // must still account for them, without opening media or fetching history.
    object HealthList(){
        var rows=new List<object>();
        if(!Directory.Exists(root))return rows;
        Regular(root);
        foreach(var path in Directory.EnumerateFiles(root,"*.json",SearchOption.TopDirectoryOnly)){
            var id=Path.GetFileNameWithoutExtension(path);
            if(!ValidId(id))continue;
            try{rows.Add(Load(id,null,false,true).View());continue;}
            catch(Invalid){}catch(IOException){}catch(UnauthorizedAccessException){}
            rows.Add(new {id,name="无法读取的项目 · "+id.Substring(0,8),unreadable=true});
        }
        return rows;
    }
    object PoolStats67(){
        long logical=0,unique=0;int maps=0;
        var sizes=new Dictionary<string,int>();
        if(Directory.Exists(root)){
            Regular(root);
            using(Lease()){
                foreach(var map in Directory.EnumerateFiles(root,"*.rsmap")){
                    foreach(var part in ReadMap(map,-1,false)){
                        int n;
                        if(sizes.TryGetValue(part.hash,out n)){
                            if(n!=part.length)throw new Invalid(Broken);
                        }else{sizes.Add(part.hash,part.length);unique+=part.length;}
                        logical+=part.length;
                    }
                    maps++;
                }
            }
        }
        return new {logical,unique,maps,blocks=sizes.Count};
    }
    object ProjectCapacity(){
        try{
            var drive=new DriveInfo(Path.GetPathRoot(root));
            return new {available=drive.AvailableFreeSpace,total=drive.TotalSize};
        }catch(IOException){}catch(ArgumentException){}catch(UnauthorizedAccessException){}
        return null;
    }
    object Audit(Args a){
        if(!a.expected.HasValue||!ValidId(a.id))throw new Invalid(Conflict);
        Regular(root);
        try{
            // Acquire the generation and its reader together. The reader keeps
            // a pool lease or file handle, not the writer mutex, while hashing.
            Entry entry=null;
            using(var input=Locked<Stream>(a.id,()=>{
                entry=Load(a.id,a.expected,false,true);
                return LocalStream(entry);
            })){
                CheckContainer(input,entry);
                bool hashed=input is ProjectReader;
                if(a.deep&&hashed)input.CopyTo(Stream.Null);
                Load(a.id,a.expected,false,true);
                return new {status="ok",pooled=hashed};
            }
        }catch(Invalid e){
            if(e.Message==Conflict)return new {status="changed"};
            return new {status=e.Message==Broken||e.Message==BlockMismatch?"broken":"unavailable"};
        }
        catch(FileNotFoundException){return new {status="missing"};}
        catch(DirectoryNotFoundException){return new {status="missing"};}
        catch(IOException){return new {status="unavailable"};}
        catch(UnauthorizedAccessException){return new {status="unavailable"};}
    }
    object List(){
        var items=new List<Entry>();
        CloudCatalog catalog=null;
        try{catalog=Catalog();}catch(Invalid){}
        foreach(var file in Directory.EnumerateFiles(root,"*.json",SearchOption.TopDirectoryOnly)){
            var id=Path.GetFileNameWithoutExtension(file);
            if(!ValidId(id))continue;
            // One unreadable entry must never hide the rest of the library.
            try{
                var item=Load(id,null,true);
                if(catalog!=null)item.timelineCount=item.history.Select(x=>x.savedAt)
                    .Concat(catalog.revisions.Where(x=>ValidEntry(x,id)&&x.savedAt>0&&x.savedAt<item.savedAt).Select(x=>x.savedAt)).Distinct().Count();
                items.Add(item);
            }
            catch(Invalid){}catch(IOException){}catch(UnauthorizedAccessException){}
        }
        return items.OrderByDescending(e=>e.updated).ThenBy(e=>e.id,StringComparer.Ordinal).Select(e=>e.View()).ToArray();
    }
    object Versions(Args a){
        return Locked(a.id,()=>{
            var current=Load(a.id,a.expected,true);
            var catalog=Catalog();
            var rows=Timeline(current,catalog);
            // A cloud receipt can coexist with a local copy. Prefer that copy
            // only for the offline recovery picker; keep normal history intact.
            if(a.localOnly)foreach(var row in rows)if(row.cloud&&Intact(row))row.cloud=false;
            return new[]{current}.Concat(rows).Select(x=>x.View()).ToArray();
        });
    }
    Entry Version(Entry current,Args a){
        if(!a.expected.HasValue||!a.version.HasValue)throw new Invalid(Conflict);
        var row=Timeline(current,Catalog()).FirstOrDefault(x=>x.savedAt==a.version.Value);
        if(row==null)throw new Invalid("找不到这个版本，请刷新时间线。");
        if(row.damaged)throw new Invalid("这个备份已损坏，请选择其他版本。");
        return row;
    }
    void PrepareVersion(Args a){
        // A slow download never holds the per-project mutex. Check expected
        // again before reading and immediately before publishing a restore.
        var row=Locked(a.id,()=>Version(Load(a.id,a.expected,true),a));
        if(preview!=null&&previewKey==Key(row))return;
        DropPreview();
        if(Intact(row))return;
        preview=Fetch(row,Catalog());
        previewKey=Key(row);
    }
    object Restore(Args a){
        if(stream!=null)throw new Invalid("请等待当前读写完成。");
        try{
            PrepareVersion(a);
            return Locked(a.id,()=>{
                var current=Load(a.id,a.expected,true);
                if(current.archived)throw new Invalid("请先将项目移出归档。");
                var source=Version(current,a);
                var next=source.Snapshot();
                next.name=current.name;next.tags=current.tags;next.favorite=current.favorite;
                next.kind="restore";next.note=Label(a.note,120);next.archived=false;
                next.cloud=next.uploadPending=false;
                var destination=Data(next);
                bool staged=false;
                try{
                    if(!Intact(source)){
                        if(preview==null||previewKey!=Key(source)||File.Exists(LocalFile(source)))throw new Invalid(Conflict);
                        var restored=Path.Combine(root,NewId()+".restore");
                        try{
                            preview.Position=0;
                            using(var output=new FileStream(restored,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None)){
                                preview.CopyTo(output);output.Flush(true);
                                CheckContainer(output,source);
                            }
                            File.Move(restored,destination);staged=true;
                        }finally{Discard(restored);}
                    }else{
                        using(var input=LocalStream(source)){
                            CheckContainer(input,source);
                            if(input is ProjectReader)input.CopyTo(Stream.Null);
                        }
                    }
                    PublishRevision(next,current,true);
                    staged=false;
                }finally{if(staged)Discard(destination);}
                return next.View();
            });
        }finally{DropPreview();}
    }
    void Publish(Entry entry,bool replace){
        var file=Manifest(entry.id);
        var temp=Path.Combine(root,NewId()+".tmp");
        var data=Utf8.GetBytes(json.Serialize(entry));
        if(data.Length>524288)throw new Invalid("项目索引过大，请缩短标签后重试。");
        using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
            try{output.Write(data,0,data.Length);output.Flush(true);}
            catch{output.Dispose();Discard(temp);throw;}
        }
        try{
            if(replace)File.Replace(temp,file,null);
            else File.Move(temp,file);
        }finally{Discard(temp);}
    }
    object Edit(Args a,bool rename){
        if(!a.expected.HasValue)throw new Invalid(Conflict);
        return Locked(a.id,()=>{
            var entry=Load(a.id,a.expected,true);
            if(rename){
                entry.name=Label(a.name,160,true);
                if(a.tags!=null)entry.tags=Tags(a.tags);
                if(a.favorite.HasValue)entry.favorite=a.favorite.Value;
            }
            else if(a.archived.HasValue)entry.archived=a.archived.Value;
            else throw new Invalid("请指定项目的归档状态。");
            entry.updated=Now(entry.updated);
            Publish(entry,true);
            return entry.View();
        });
    }
    object Begin(Args a){
        if(stream!=null)throw new Invalid("请等待当前项目读写完成。");
        bool create=String.IsNullOrEmpty(a.id);
        if(!create&&!a.expected.HasValue)throw new Invalid(Conflict);
        if(a.size<13||a.size>MaxSafe||a.tracks<1||!(a.duration>0)||Double.IsInfinity(a.duration))throw new Invalid(Broken);
        var id=create?NewId():CheckId(a.id);
        var previous=create?null:Locked(id,()=>Load(id,a.expected));
        if(previous!=null&&previous.archived)throw new Invalid("请先将项目移出归档。");
        var entry=new Entry{id=id,name=Label(a.name,160,true),artist=Label(a.artist,300),
            coverId=String.IsNullOrEmpty(a.coverId)?null:Label(a.coverId,160),
            tags=Tags(a.tags??(previous==null?null:previous.tags)),favorite=a.favorite??(previous!=null&&previous.favorite),
            duration=a.duration,tracks=a.tracks,size=a.size,generation=NewId(),
            note=Label(a.note,120),kind=Label(a.kind,24),bpm=a.bpm,takes=a.takes,
            latencyMs=a.latencyMs,mixName=Label(a.mixName,100)};
        retain=a.backup!=false;
        var temp=Path.Combine(root,NewId()+".part");
        stream=new FileStream(temp,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,65536,FileOptions.SequentialScan);
        temporary=temp;saving=true;pending=entry;expected=create?null:a.expected;token=NewId();
        try{
            if(a.pooled){
                SweepPool();poolLease=Lease();pooled=true;mapped=0;
                stream.Write(Encoding.ASCII.GetBytes("RSPOOL01"),0,8);
            }
            return new {id,token};
        }catch{End();throw;}
    }
    static long Integer(object value){
        if(value is int)return (int)value;
        if(value is long)return (long)value;
        throw new Invalid(Broken);
    }
    void CheckContainer(Stream stream,Entry pending){
        if(stream.Length!=pending.size)throw new Invalid(Broken);
        stream.Position=0;
        try{
            using(var input=new BinaryReader(stream,Utf8,true)){
                if(Encoding.ASCII.GetString(input.ReadBytes(8))!="RAPSYNC1")throw new Invalid(Broken);
                int n=input.ReadInt32();
                if(n<=0||n>8000000||n>stream.Length-12)throw new Invalid(Broken);
                var header=json.DeserializeObject(Utf8.GetString(input.ReadBytes(n))) as Dictionary<string,object>;
                var version=header==null?0:Integer(header["v"]);
                if((version!=1&&version!=2)||!(header["title"] is string)||!(header["raw"] is string))
                    throw new Invalid(Broken);
                var tracks=header["tracks"] as IList;
                var sizes=header["sizes"] as IList;
                if(tracks==null||tracks.Count!=pending.tracks||sizes==null)throw new Invalid(Broken);
                long remaining=stream.Length-12-n;
                foreach(var pair in sizes){
                    var item=pair as IList;
                    if(item==null||item.Count!=2||!(item[1] is string))throw new Invalid(Broken);
                    var length=Integer(item[0]);
                    if(length<0||length>remaining)throw new Invalid(Broken);
                    remaining-=length;
                }
                if(remaining!=0)throw new Invalid(Broken);
            }
        }catch(Invalid){throw;}
        catch(Exception){throw new Invalid(Broken);}
    }
    object Commit(){
        ((FileStream)stream).Flush(true);
        if(!pooled)CheckContainer(stream,pending);
        stream.Dispose();stream=null;
        if(pooled){
            if(mapped!=pending.size)throw new Invalid(Broken);
            using(var input=new ProjectReader(this,temporary,pending.size))CheckContainer(input,pending);
        }
        return Locked(pending.id,()=>{
            var old=expected.HasValue?Load(pending.id,expected):null;
            var file=pooled?MapFile(pending):Data(pending);
            File.Move(temporary,file);temporary=file;
            PublishRevision(pending,old,retain);
            temporary=null;
            return pending.View();
        });
    }
    object Open(Args a,bool historical=false){
        if(stream!=null)throw new Invalid("请等待当前项目读写完成。");
        if(historical&&!a.localOnly)PrepareVersion(a);else DropPreview();
        return Locked(a.id,()=>{
            var entry=Load(a.id,a.expected,historical);
            if(historical)entry=Version(entry,a);
            if(historical&&a.localOnly&&!Intact(entry))throw new Invalid("这条备份已不在本机，请重新选择。");
            if(historical&&preview!=null&&previewKey==Key(entry)){
                preview.Position=0;stream=preview;downloadingKey=previewKey;preview=null;previewKey=null;
            }else{
                stream=LocalStream(entry);
            }
            pending=entry;token=NewId();
            return entry.View(token);
        });
    }
    void End(){
        var previous=stream;stream=null;
        downloadingKey=null;
        if(previous!=null)try{previous.Dispose();}catch(IOException){}
        if(poolLease!=null){poolLease.Dispose();poolLease=null;}
        pooled=false;mapped=0;
        Discard(temporary);temporary=null;pending=null;token=null;expected=null;saving=false;
    }
    internal object Handle(string op,Args a,byte[] block){
        if(op=="projectCapacity")return ProjectCapacity();
        if(op=="projectPoolStats")return PoolStats67();
        if(op=="projectHealthList")return HealthList();
        if(op=="projectAudit")return Audit(a);
        if(op=="projectReleasePreview"){DropPreview();return true;}
        if(op=="projectSyncHistory"){SyncHistory();return Linked;}
        if(op=="projectAbort"){
            if(token!=null&&token==a.token)End();
            return true;
        }
        if(op=="projectBegin"||op=="projectList"||op=="projectRename"||op=="projectArchive"||op=="projectOpen"||op=="projectVersions"||op=="projectOpenVersion"||op=="projectRestore"){
            Directory.CreateDirectory(root);Regular(root);
            switch(op){
                case "projectList":return List();
                case "projectRename":return Edit(a,true);
                case "projectArchive":return Edit(a,false);
                case "projectBegin":return Begin(a);
                case "projectOpen":return Open(a);
                case "projectVersions":return Versions(a);
                case "projectOpenVersion":return Open(a,true);
                case "projectRestore":return Restore(a);
            }
        }
        if(stream==null||token==null||token!=a.token)throw new Invalid("项目读写已结束，请重试。");
        try{
            if(op=="projectReuse"&&saving&&pooled)return AppendBlock(a,null);
            if(op=="projectReuseBatch"&&saving&&pooled){
                if(a.parts==null||a.parts.Length<1||a.parts.Length>64)throw new Invalid(Broken);
                int reused=0;
                foreach(var part in a.parts){
                    if(part==null)throw new Invalid(Broken);
                    if(!AppendBlock(new Args{hash=part.hash,length=part.length},null))break;
                    reused++;
                }
                return reused;
            }
            if(op=="projectWrite"&&saving&&pooled)return AppendBlock(a,block);
            if(op=="projectWrite"&&saving){
                if(a.length<1||a.length>Capacity||a.length>pending.size-stream.Position)throw new Invalid(Broken);
                stream.Write(block,0,a.length);return true;
            }
            if(op=="projectCommit"&&saving){
                try{return Commit();}finally{End();}
            }
            if(op=="projectRead"&&!saving){
                var reader=stream as ProjectReader;
                if(a.aligned&&reader!=null){
                    var part=reader.ReadPiece(block);
                    if(stream.Position==pending.size)End();
                    return part;
                }
                int want=(int)Math.Min(Capacity,pending.size-stream.Position),got=0;
                while(got<want){
                    var n=stream.Read(block,got,want-got);
                    if(n==0)throw new Invalid(Broken);
                    got+=n;
                }
                if(stream.Position==pending.size){
                    if(downloadingKey!=null){
                        DropPreview();preview=(FileStream)stream;previewKey=downloadingKey;stream=null;
                    }
                    End();
                }
                return got;
            }
            throw new Invalid("项目读写操作无效。");
        }catch{End();throw;}
    }
    public void Dispose(){End();DropPreview();}
}
