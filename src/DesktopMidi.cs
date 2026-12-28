using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// A window callback keeps driver callbacks off managed worker threads.
// We read note and damper messages only; never request SysEx or MIDI output.
internal sealed class DesktopMidi:IDisposable {
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
    struct Caps {
        public ushort manufacturer,product;
        public uint version;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string name;
        public uint support;
    }
    [DllImport("winmm.dll")]static extern uint midiInGetNumDevs();
    [DllImport("winmm.dll",ExactSpelling=true)]static extern uint midiInGetDevCapsW(UIntPtr id,out Caps caps,uint size);
    [DllImport("winmm.dll")]static extern uint midiInOpen(out IntPtr input,uint id,IntPtr window,UIntPtr instance,uint flags);
    [DllImport("winmm.dll")]static extern uint midiInStart(IntPtr input);
    [DllImport("winmm.dll")]static extern uint midiInStop(IntPtr input);
    [DllImport("winmm.dll")]static extern uint midiInClose(IntPtr input);
    const int DataMessage=0x3C3,MoreData=0x3CC,ClosedMessage=0x3C2,DeviceChange=0x219;
    readonly IntPtr owner;
    readonly Action<object> send;
    volatile IntPtr handle;
    volatile string selected="";
    volatile bool listening;
    internal DesktopMidi(Form form,Action<object> send){
        owner=form.Handle;this.send=send;
    }
    static Dictionary<string,uint> Ports(out List<object> result){
        var map=new Dictionary<string,uint>();
        result=new List<object>();
        var count=midiInGetNumDevs();
        for(uint n=0;n<count;n++){
            Caps c;
            if(midiInGetDevCapsW(new UIntPtr(n),out c,(uint)Marshal.SizeOf(typeof(Caps)))!=0)continue;
            string name=String.IsNullOrWhiteSpace(c.name)?"MIDI 输入 "+(n+1):c.name;
            string key="winmm-"+c.manufacturer+"-"+c.product+"-"+name;
            string id=key;
            for(int duplicate=2;map.ContainsKey(id);duplicate++)id=key+"-"+duplicate;
            map.Add(id,n);result.Add(new {id=id,name=name});
        }
        return map;
    }
    internal object List(){
        listening=true;
        List<object> result;var map=Ports(out result);
        if(RapSync.Verify)result.Add(new {id="diagnostic",name="MIDI 自检输入"});
        if(selected!=""&&selected!="diagnostic"&&!map.ContainsKey(selected))Close();
        return result;
    }
    internal void Open(string id){
        if(id==selected)return;
        if(id==""){Close();return;}
        if(RapSync.Verify){
            if(id!="diagnostic")throw new InvalidOperationException("自检不会打开实体 MIDI 设备。");
            selected=id;return;
        }
        List<object> list;uint index;
        if(!Ports(out list).TryGetValue(id,out index))throw new InvalidOperationException("MIDI 键盘未连接，请刷新设备。");
        IntPtr input;
        var err=midiInOpen(out input,index,owner,UIntPtr.Zero,0x00010000);
        if(err!=0)throw new InvalidOperationException(err==4?"MIDI 键盘被其他应用占用。":"Windows 无法打开该 MIDI 输入。");
        if(midiInStart(input)!=0){midiInClose(input);throw new InvalidOperationException("无法启动 MIDI 输入。");}
        Close();handle=input;selected=id;
    }
    void SendShort(int packed){
        int status=packed&255,kind=status&240,a=(packed>>8)&127,b=(packed>>16)&127;
        if(kind==0x80||kind==0x90||kind==0xb0)
            send(new {midiEvent="message",port=selected,data=new[]{status,a,b}});
    }
    internal void Test(){
        if(!RapSync.Verify||selected!="diagnostic")throw new InvalidOperationException("没有开启自检 MIDI 输入。");
        SendShort(0x90|(64<<8)|(100<<16));
    }
    internal void Dispatch(ref Message m){
        if(m.Msg==DeviceChange&&listening){send(new {midiEvent="devices"});return;}
        if(handle==IntPtr.Zero||m.WParam!=handle)return;
        if(m.Msg==DataMessage||m.Msg==MoreData)SendShort(unchecked((int)m.LParam.ToInt64()));
        if(m.Msg==ClosedMessage){handle=IntPtr.Zero;selected="";send(new {midiEvent="devices"});}
    }
    void Close(){
        var old=handle;handle=IntPtr.Zero;selected="";
        if(old!=IntPtr.Zero){midiInStop(old);midiInClose(old);}
    }
    public void Dispose(){listening=false;Close();}
}
