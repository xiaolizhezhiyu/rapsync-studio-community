using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

// Resolve the display at the moment of use. Device names are only lookup
// keys into Windows' live inventory. No caller-supplied coordinates or HWNDs.
internal static class WorkspaceScreens {
    internal static Screen Pick(Form owner,string id){
        var primary=Screen.FromControl(owner);
        Screen other=null;
        foreach(var s in Screen.AllScreens){
            if(s.DeviceName==id)return s;
            if(s.DeviceName!=primary.DeviceName&&other==null)other=s;
        }
        return other??primary;
    }
    internal static Rectangle Fit(Rectangle work,Size size){
        int w=Math.Min(work.Width,Math.Max(1,size.Width)),h=Math.Min(work.Height,Math.Max(1,size.Height));
        return new Rectangle(work.Left+(work.Width-w)/2,work.Top+(work.Height-h)/2,w,h);
    }
    internal static bool Reachable(Rectangle b,Rectangle work,Rectangle bounds){
        var shared=Rectangle.Intersect(work,b);
        return shared.Width>=160&&shared.Height>=80&&b.Top>=bounds.Top-16;
    }
    internal static void Place(Form form,Form owner,string id){
        var target=Pick(owner,id);
        var area=target.WorkingArea;
        if(form.WindowState!=FormWindowState.Normal)form.WindowState=FormWindowState.Normal;
        form.Bounds=Fit(area,form.Size);
    }
    internal static void Watch(Form form,Form owner){
        EventHandler change=(s,e)=>{
            if(!form.IsHandleCreated||form.IsDisposed)return;
            try{form.BeginInvoke(new Action(()=>{
                if(form.IsDisposed||owner.IsDisposed||form.WindowState==FormWindowState.Minimized)return;
                var b=form.Bounds;
                foreach(var screen in Screen.AllScreens){
                    if(Reachable(b,screen.WorkingArea,screen.Bounds))return;
                }
                var cues=form as DesktopWorkspace.CueWindow;
                if(cues!=null)cues.RestoreFrame();
                Place(form,owner,Screen.FromControl(owner).DeviceName);
            }));}catch(InvalidOperationException){}
        };
        SystemEvents.DisplaySettingsChanged+=change;
        form.Disposed+=(s,e)=>SystemEvents.DisplaySettingsChanged-=change;
    }
}

internal sealed class DesktopWorkspace {
    public sealed class Snapshot {
        public string desk68{get;set;} public string token{get;set;} public string display{get;set;}
        public string title{get;set;} public string now{get;set;} public string next{get;set;}
        public string part{get;set;} public string clock{get;set;} public string status{get;set;}
        public string count{get;set;} public bool live{get;set;} public int beat{get;set;} public int progress{get;set;}
        internal bool Valid(){
            if(desk68=="screens")return true;
            if(String.IsNullOrEmpty(token)||token.Length>60)return false;
            if(desk68=="close")return true;
            return (desk68=="sync"||desk68=="open")&&display!=null&&display.Length<=64&&
                title!=null&&title.Length<=100&&now!=null&&now.Length<=420&&next!=null&&next.Length<=420&&
                part!=null&&part.Length<=280&&clock!=null&&clock.Length<=20&&status!=null&&status.Length<=80&&
                count!=null&&count.Length<=8&&beat>=-3&&beat<=3&&progress>=0&&progress<=1000;
        }
    }
    readonly Form owner;
    readonly CoreWebView2 core;
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=18000,RecursionLimit=5};
    CueWindow cue;
    bool ended;
    internal static void Attach(Form owner,CoreWebView2 core){new DesktopWorkspace(owner,core);}
    DesktopWorkspace(Form form,CoreWebView2 web){
        owner=form;core=web;core.WebMessageReceived+=Receive;
        owner.FormClosed+=(s,e)=>{
            ended=true;
            try{core.WebMessageReceived-=Receive;}catch{}
            if(cue!=null&&!cue.IsDisposed)cue.Close();
        };
    }
    void Send(object m){
        if(ended||owner.IsDisposed)return;
        try{core.PostWebMessageAsJson(json.Serialize(m));}
        catch(InvalidOperationException){}catch(System.Runtime.InteropServices.COMException){}
    }
    void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs args){
        if(ended||!RapSyncForm.LocalPage(args.Source)||!RapSyncForm.LocalPage(core.Source))return;
        Snapshot msg=null;
        try{
            var raw=args.WebMessageAsJson;
            if(raw==null||raw.Length>18000||raw.IndexOf("\"desk68\"",0,Math.Min(raw.Length,60),StringComparison.Ordinal)<0)return;
            msg=json.Deserialize<Snapshot>(raw);
            if(msg==null||!msg.Valid())return;
            if(msg.desk68=="screens"){
                var screens=Screen.AllScreens;
                var list=new object[screens.Length];string here=Screen.FromControl(owner).DeviceName;
                for(int i=0;i<screens.Length;i++){
                    var d=screens[i];var r=d.Bounds;
                    list[i]=new {id=d.DeviceName,label="屏幕 "+(i+1)+" · "+r.Width+" × "+r.Height+(d.DeviceName==here?" · 当前":"")};
                }
                Send(new {workspace68="screens",list});return;
            }
            if(msg.desk68!="open"&&(cue==null||cue.Session!=msg.token))return;
            if(msg.desk68=="close"){cue.Close();return;}
            if(cue!=null&&cue.Session!=msg.token)cue.Close();
            if(cue==null){
                var view=new CueWindow(owner,msg.token);
                view.FormClosed+=(s,e)=>{
                    if(cue==view)cue=null;
                    Send(new {workspace68="closed",token=view.Session});
                };
                cue=view;
            }
            cue.Apply(msg);
            if(msg.desk68=="open"){
                cue.RestoreFrame();WorkspaceScreens.Place(cue,owner,msg.display);
                if(RapSync.Verify){
                    using(var bitmap=new Bitmap(640,360)){
                        cue.ClientSize=bitmap.Size;
                        cue.DrawToBitmap(bitmap,cue.ClientRectangle);
                    }
                }else{
                    if(!cue.Visible)cue.Show();
                    cue.Activate();
                }
                Send(new {workspace68="ready",token=msg.token});
            }
        }catch(Exception){
            if(msg!=null&&msg.desk68=="open")Send(new {workspace68="error",token=msg.token});
        }
    }
    // Read-only display: only plain text, clock and beat. No WebView,
    // capture devices, media files, playback engine or editing commands.
    internal sealed class CueWindow:Form {
        internal readonly string Session;
        Snapshot current;
        Rectangle saved;
        bool full;
        float zoom=1;
        readonly Color ink=Color.FromArgb(242,246,252),muted=Color.FromArgb(163,177,201);
        internal CueWindow(Form main,string token){
            Session=token;Icon=main.Icon;Text="合拍 · 同步提词";KeyPreview=true;
            DoubleBuffered=true;ResizeRedraw=true;StartPosition=FormStartPosition.Manual;
            BackColor=Color.FromArgb(15,20,29);MinimumSize=new Size(345,240);
            using(var g=main.CreateGraphics())Size=new Size((int)(960*g.DpiX/96),(int)(580*g.DpiY/96));
            WorkspaceScreens.Watch(this,main);DoubleClick+=(s,e)=>Toggle();
            KeyDown+=(s,e)=>{
                switch(e.KeyCode){
                    case Keys.F11:Toggle();break;
                    case Keys.Escape:if(full)RestoreFrame();else Close();break;
                    case Keys.T:TopMost=!TopMost;break;
                    case Keys.Oemplus:case Keys.Add:zoom=Math.Min(1.6f,zoom+.1f);break;
                    case Keys.OemMinus:case Keys.Subtract:zoom=Math.Max(.6f,zoom-.1f);break;
                    case Keys.D0:zoom=1;break;
                    default:return;
                }
                e.Handled=true;e.SuppressKeyPress=true;if(!IsDisposed)Invalidate();
            };
        }
        void Toggle(){
            if(full){RestoreFrame();return;}
            var screen=Screen.FromControl(this);
            if(WindowState!=FormWindowState.Normal)WindowState=FormWindowState.Normal;
            saved=Bounds;full=true;FormBorderStyle=FormBorderStyle.None;Bounds=screen.Bounds;
        }
        internal void RestoreFrame(){
            if(!full)return;
            full=false;FormBorderStyle=FormBorderStyle.Sizable;Bounds=saved;
        }
        internal void Apply(Snapshot data){
            if(current==null||current.title!=data.title)Text="合拍 · 同步提词   /   "+data.title;
            current=data;
            if(WindowState!=FormWindowState.Minimized)Invalidate();
        }
        static void Print(Graphics g,string text,Rectangle area,float px,Color color,bool centre,bool bold){
            if(String.IsNullOrEmpty(text)||area.Width<2||area.Height<2)return;
            var flags=TextFormatFlags.NoPrefix|TextFormatFlags.NoPadding|TextFormatFlags.VerticalCenter|TextFormatFlags.EndEllipsis|
                (centre?TextFormatFlags.HorizontalCenter|TextFormatFlags.WordBreak:TextFormatFlags.SingleLine|TextFormatFlags.Left);
            for(float size=Math.Max(11,px);;size=Math.Max(11,size*.88f)){
                using(var font=new Font("Microsoft YaHei UI",size,bold?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Pixel)){
                    var fit=TextRenderer.MeasureText(g,text,font,new Size(area.Width,Int32.MaxValue),flags&~TextFormatFlags.EndEllipsis);
                    if(size>11&&centre&&(fit.Height>area.Height||fit.Width>area.Width))continue;
                    TextRenderer.DrawText(g,text,font,area,color,flags);break;
                }
            }
        }
        protected override void OnPaint(PaintEventArgs e){
            base.OnPaint(e);var m=current;if(m==null)return;
            var g=e.Graphics;int w=ClientSize.Width,h=ClientSize.Height;
            if(w<100||h<100)return;
            int x=w/17,inner=w-2*x;
            var accent=m.live?Color.FromArgb(255,110,132):Color.FromArgb(193,247,105);
            float small=Math.Max(12,Math.Min(w/54f,h/29f));
            using(var shade=new LinearGradientBrush(ClientRectangle,Color.FromArgb(26,35,50),BackColor,100f))
                g.FillRectangle(shade,ClientRectangle);
            Print(g,m.title,new Rectangle(x,h/30,inner/2,h/10),small,muted,false,false);
            Print(g,m.status+"    "+m.clock,new Rectangle(w*57/100,h/30,w*39/100,h/10),small,accent,true,true);
            Print(g,m.part,new Rectangle(x,h*15/100,inner,h/10),small*1.1f,accent,true,true);
            Print(g,m.count.Length>0?m.count:m.now,new Rectangle(x,h*26/100,inner,h*34/100),Math.Min(w/16f,h/8f)*zoom,ink,true,true);
            Print(g,m.next,new Rectangle(x,h*62/100,inner,h*20/100),Math.Min(w/28f,h/14f)*zoom,muted,true,false);
            using(var lit=new SolidBrush(accent))using(var dim=new SolidBrush(Color.FromArgb(54,66,85))){
                for(int i=0;i<4;i++)g.FillRectangle(m.beat==i?lit:dim,x+i*w/24,h*91/100,w/32,Math.Max(3,h/115));
                g.FillRectangle(dim,0,h-5,w,5);g.FillRectangle(lit,0,h-5,w*m.progress/1000,5);
            }
            Print(g,(TopMost?"已置顶   ":"")+"F11 全屏    T 置顶    + / − 字号",new Rectangle(w*36/100,h*86/100,w*60/100,h/9),small*.8f,muted,true,false);
        }
    }
}
