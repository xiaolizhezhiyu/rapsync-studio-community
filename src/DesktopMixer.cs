using System;
using System.Collections.Generic;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

// Independent, non-modal WinForms surface. Only typed control messages cross
// the WebView boundary. No second WebView, project handle or audio driver.
internal sealed class DesktopMixer : IDisposable {
    internal sealed class Lane {
        public int id {get;set;} public string name {get;set;} public string role {get;set;}
        public bool locked {get;set;} public bool muted {get;set;} public bool solo {get;set;}
        public int vol {get;set;} public int pan {get;set;} public int db {get;set;}
    }
    internal sealed class Snapshot {
        public string float46 {get;set;} public string token {get;set;} public string title {get;set;}
        public string reason {get;set;} public Lane[] tracks {get;set;}
        public string display68 {get;set;}
        internal bool Valid(){
            if(String.IsNullOrEmpty(token)||token.Length>60)return false;
            if(float46=="close")return true;
            if((float46!="open"&&float46!="sync")||tracks==null||tracks.Length==0||tracks.Length>2048)return false;
            if(title==null||title.Length>110||reason==null||reason.Length>80)return false;
            var ids=new HashSet<int>();
            foreach(var t in tracks){
                if(t==null||t.id<=0||!ids.Add(t.id)||t.name==null||t.name.Length>100||t.role==null||t.role.Length>40||
                   t.vol<0||t.vol>150||Math.Abs((long)t.pan)>100||t.db< -70||t.db>6)return false;
            }
            return true;
        }
    }
    readonly CoreWebView2 core;
    readonly Form owner;
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=1048576,RecursionLimit=10};
    MixerWindow window;
    bool disposed;
    internal static void Attach(Form owner,CoreWebView2 core){new DesktopMixer(owner,core);}
    DesktopMixer(Form main,CoreWebView2 web){
        owner=main;core=web;core.WebMessageReceived+=Message;owner.FormClosed+=OwnerClosed;
    }
    void OwnerClosed(object sender,FormClosedEventArgs args){Dispose();}
    void Send(string token,string action,int id,int value,bool done,bool selected){
        if(disposed||owner.IsDisposed)return;
        try{core.PostWebMessageAsJson(json.Serialize(new {floatMixer46=true,token,action,id,value,final=done,@checked=selected}));}
        catch(InvalidOperationException){Dispose();}
        catch(System.Runtime.InteropServices.COMException){Dispose();}
    }
    void Message(object sender,CoreWebView2WebMessageReceivedEventArgs args){
        if(disposed||RapSync.Verify||!RapSyncForm.LocalPage(args.Source)||!RapSyncForm.LocalPage(core.Source))return;
        Snapshot msg=null;
        try{
            var raw=args.WebMessageAsJson;
            // Reject unrelated transfers before deserializing anything.
            if(raw==null||raw.Length>1048576||raw.IndexOf("\"float46\"",0,Math.Min(raw.Length,80),StringComparison.Ordinal)<0)return;
            msg=json.Deserialize<Snapshot>(raw);if(msg==null||!msg.Valid())return;
            if(msg.float46!="open"&&(window==null||msg.token!=window.Session))return;
            if(msg.float46=="close"){window.Close();return;}
            if(window!=null&&window.Session!=msg.token)window.Close();
            if(window==null){
                var view=new MixerWindow(owner,msg.token,Send);
                view.FormClosed+=(s,e)=>{
                    if(window==view)window=null;
                    Send(view.Session,"closed",0,0,true,false);
                };
                window=view;
            }
            window.Apply(msg);
            if(msg.float46=="open"){
                WorkspaceScreens.Place(window,owner,msg.display68);
                if(!window.Visible)window.Show();
                if(window.WindowState==FormWindowState.Minimized)window.WindowState=FormWindowState.Normal;
                window.Activate();Send(msg.token,"ready",0,0,true,false);
            }
        }catch(Exception){
            if(msg!=null&&msg.float46=="open")Send(msg.token,"error",0,0,true,false);
        }
    }
    public void Dispose(){
        if(disposed)return;
        disposed=true;
        owner.FormClosed-=OwnerClosed;
        try{core.WebMessageReceived-=Message;}catch{}
        if(window!=null&&!window.IsDisposed)window.Close();
        window=null;
    }
    internal delegate void Publish(string token,string action,int id,int value,bool done,bool selected);
    internal sealed class MixerWindow : Form {
        internal readonly string Session;
        readonly Bank bank;
        readonly Label status;
        internal MixerWindow(Form main,string token,Publish publish){
            Session=token;Icon=main.Icon;BackColor=Color.FromArgb(20,23,29);
            StartPosition=FormStartPosition.Manual;ShowInTaskbar=true;KeyPreview=true;
            var current=Screen.FromControl(main);var screen=current;
            foreach(var candidate in Screen.AllScreens)if(candidate.DeviceName!=current.DeviceName){screen=candidate;break;}
            var area=screen.WorkingArea;
            float dpi;using(var g=main.CreateGraphics())dpi=g.DpiX/96f;
            MinimumSize=new Size((int)(322*dpi),(int)(406*dpi));
            int w=Math.Min(area.Width,(int)(945*dpi)),h=Math.Min(area.Height,(int)(636*dpi));
            Bounds=new Rectangle(area.X+(area.Width-w)/2,area.Y+(area.Height-h)/2,w,h);
            status=new Label{Dock=DockStyle.Bottom,AutoEllipsis=true,TextAlign=ContentAlignment.MiddleLeft,
                Padding=new Padding(12,0,0,0),Height=(int)(34*dpi),ForeColor=Color.FromArgb(184,192,205)};
            bank=new Bank(token,publish){Dock=DockStyle.Fill};
            Controls.Add(bank);Controls.Add(status);
            Deactivate+=(s,e)=>bank.Finish();
            FormClosing+=(s,e)=>bank.Finish();
            Shown+=(s,e)=>bank.Focus();
            WorkspaceScreens.Watch(this,main);
        }
        internal void Apply(Snapshot view){
            Text="合拍调音台 · "+view.title+(view.reason.Length>0?" · "+view.reason:"");
            status.Text=view.reason.Length>0?view.reason:"拖动音量与声像，双击归位   /   ← → 选轨   ↑ ↓ 调音量   M 静音   S 独听   /   锁定轨只读";
            bank.Apply(view);
        }
    }

    // A single virtualized painter avoids creating many hundreds of HWNDs on
    // large projects. Pointer coordinates use the active display's DPI.
    internal sealed class Bank : ScrollableControl {
        const int WidthOfLane=130;
        const float TopOfFader=116;
        readonly string token;
        readonly Publish publish;
        readonly Font small=new Font("Microsoft YaHei UI",11,FontStyle.Regular,GraphicsUnit.Pixel);
        readonly Font normal=new Font("Microsoft YaHei UI",13,FontStyle.Bold,GraphicsUnit.Pixel);
        readonly StringFormat centre=new StringFormat {Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center,Trimming=StringTrimming.EllipsisCharacter,FormatFlags=StringFormatFlags.NoWrap};
        float scale=1;
        int selected,dragId,dragValue,sentAt;
        string drag;
        bool suspended;
        Lane[] lanes=new Lane[0];
        static readonly Color accent=Color.FromArgb(202,247,111),ink=Color.FromArgb(234,237,242),soft=Color.FromArgb(160,171,189);
        internal Bank(string session,Publish post){
            token=session;publish=post;AutoScroll=true;TabStop=true;
            BackColor=Color.FromArgb(17,19,24);DoubleBuffered=true;ResizeRedraw=true;
            SetStyle(ControlStyles.Selectable|ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|ControlStyles.OptimizedDoubleBuffer,true);
            Scroll+=(s,e)=>Invalidate();
        }
        protected override void Dispose(bool disposing){
            if(disposing){small.Dispose();normal.Dispose();centre.Dispose();}
            base.Dispose(disposing);
        }
        internal void Apply(Snapshot state){
            suspended=state.reason.Length>0;
            if(drag!=null&&(suspended||selected>=state.tracks.Length||state.tracks[selected].id!=dragId||state.tracks[selected].locked))Finish();
            lanes=state.tracks;selected=Math.Min(lanes.Length-1,Math.Max(0,selected));
            if(drag!=null){
                if(drag=="vol")lanes[selected].vol=dragValue;else lanes[selected].pan=dragValue;
            }
            ScrollExtent();Invalidate();
        }
        void ScrollExtent(){
            var extent=new Size((int)Math.Ceiling(WidthOfLane*lanes.Length*scale),0);
            if(AutoScrollMinSize!=extent)AutoScrollMinSize=extent;
        }
        float FaderBottom {get{return Math.Max(TopOfFader+42,ClientSize.Height/scale-86);}}
        static void Box(Graphics g,Color color,float x,float y,float w,float h){
            if(w<=0||h<=0)return;
            using(var brush=new SolidBrush(color))g.FillRectangle(brush,x,y,w,h);
        }
        void Label(Graphics g,string value,Color color,float x,float y,float w,float h,bool bold=false){
            using(var brush=new SolidBrush(color))g.DrawString(value,bold?normal:small,brush,new RectangleF(x,y,w,h),centre);
        }
        static string Db(int value){
            return value<=0?"−∞ dB":(value>100?"+":"")+(20*Math.Log10(value/100.0)).ToString("0.0")+" dB";
        }
        protected override void OnPaint(PaintEventArgs e){
            var g=e.Graphics;
            float next=Math.Max(.75f,g.DpiX/96f);
            if(Math.Abs(next-scale)>.01f){scale=next;ScrollExtent();}
            float left=-AutoScrollPosition.X/scale,right=left+ClientSize.Width/scale,h=ClientSize.Height/scale;
            g.ScaleTransform(scale,scale);
            float bottom=FaderBottom,span=bottom-TopOfFader;
            for(int i=Math.Max(0,(int)(left/WidthOfLane));i<lanes.Length&&i*WidthOfLane<right;i++){
                var lane=lanes[i];float x=i*WidthOfLane-left;
                bool locked=lane.locked||suspended,focus=i==selected;
                Color tint=locked?soft:accent;
                Box(g,focus?Color.FromArgb(40,45,54):Color.FromArgb(29,33,41),x+3,4,124,h-8);
                Box(g,focus?tint:Color.FromArgb(68,75,91),x+3,4,124,3);
                Label(g,(i+1).ToString("00")+"   "+(lane.locked?"已锁定":lane.role),tint,x+7,10,116,20);
                Label(g,lane.name,ink,x+5,31,120,22,true);
                Label(g,lane.pan==0?"中央":(lane.pan<0?"左 ":"右 ")+Math.Abs(lane.pan),soft,x+8,58,114,18);
                Box(g,Color.FromArgb(67,74,88),x+17,84,96,3);
                Box(g,tint,x+62+lane.pan*.48f,80,6,11);
                Box(g,Color.FromArgb(9,12,16),x+55,TopOfFader,7,span);
                float y=bottom-span*lane.vol/150f;
                Box(g,tint,x+57,y,3,bottom-y);
                foreach(int level in new[]{150,100,50,25,0}){
                    float top=bottom-span*level/150f;
                    Label(g,level==150?"+3.5":level==100?"0":level==50?"−6":level==25?"−12":"−∞",soft,x+6,top-9,33,18);
                    Box(g,soft,x+39,top,7,1);
                }
                Box(g,locked?soft:ink,x+43,y-7,31,14);Box(g,Color.FromArgb(20,23,31),x+43,y-1,31,2);
                Box(g,Color.FromArgb(12,16,20),x+89,TopOfFader,10,span);
                float power=Math.Max(0,Math.Min(1,(lane.db+60)/60f))*span;
                Box(g,lane.db>=0?Color.Salmon:lane.db>=-6?Color.Gold:Color.FromArgb(77,215,169),x+90,bottom-power,8,power);
                Label(g,lane.db<=-60?"−∞":lane.db.ToString(),soft,x+75,TopOfFader-21,38,17);
                Label(g,Db(lane.vol),tint,x+8,bottom+11,114,23,true);
                for(int b=0;b<2;b++){
                    bool on=b==0?lane.muted:lane.solo;float bx=x+10+b*57;
                    Box(g,on?(b==0?Color.FromArgb(238,121,143):accent):Color.FromArgb(53,60,73),bx,h-43,52,29);
                    Label(g,b==0?"静音":"独听",on?Color.Black:locked?soft:ink,bx,h-43,52,29);
                }
            }
        }
        bool Editable {get{return !suspended&&selected>=0&&selected<lanes.Length&&!lanes[selected].locked;}}
        void Toggle(string action){
            if(!Editable)return;
            var lane=lanes[selected];bool mute=action=="mute",value=!(mute?lane.muted:lane.solo);
            if(mute){lane.muted=value;if(value)lane.solo=false;}
            else{lane.solo=value;if(value)lane.muted=false;}
            publish(token,action,lane.id,0,true,value);Invalidate();
        }
        void SendValue(string action,int v,bool done){
            if(!Editable)return;
            var lane=lanes[selected];
            if(action=="vol")lane.vol=Math.Max(0,Math.Min(150,v));else lane.pan=Math.Max(-100,Math.Min(100,v));
            dragValue=action=="vol"?lane.vol:lane.pan;
            int now=Environment.TickCount;
            if(done||unchecked(now-sentAt)>=16){
                sentAt=now;publish(token,action,lane.id,dragValue,done,false);
            }
            Invalidate();
        }
        internal void Finish(){
            if(drag==null)return;
            string action=drag;drag=null;Capture=false;
            if(Editable&&lanes[selected].id==dragId)SendValue(action,dragValue,true);
            else publish(token,"finish",0,0,true,false);
        }
        void MoveTo(Point p){
            if(drag==null)return;
            float x=(p.X-AutoScrollPosition.X)/scale-selected*WidthOfLane,y=p.Y/scale;
            SendValue(drag,drag=="vol"?(int)Math.Round((FaderBottom-y)*150/(FaderBottom-TopOfFader)):(int)Math.Round((x-65)/.48),false);
        }
        protected override void OnMouseDown(MouseEventArgs e){
            base.OnMouseDown(e);if(e.Button!=MouseButtons.Left)return;
            Focus();Finish();float x=(e.X-AutoScrollPosition.X)/scale,y=e.Y/scale;
            int i=(int)(x/WidthOfLane);if(i<0||i>=lanes.Length)return;
            selected=i;x-=i*WidthOfLane;Invalidate();if(!Editable)return;
            if(y>=ClientSize.Height/scale-43&&y<=ClientSize.Height/scale-14){
                if(x>=10&&x<=62)Toggle("mute");else if(x>=67&&x<=119)Toggle("solo");
                return;
            }
            var kind=y>=64&&y<=98?"pan":y>=TopOfFader-10&&y<=FaderBottom+10?"vol":null;
            if(kind==null)return;
            if(e.Clicks>1){SendValue(kind,kind=="vol"?100:0,true);return;}
            drag=kind;dragId=lanes[selected].id;sentAt=unchecked(Environment.TickCount-100);
            Capture=true;MoveTo(e.Location);
        }
        protected override void OnMouseMove(MouseEventArgs e){base.OnMouseMove(e);MoveTo(e.Location);}
        protected override void OnMouseUp(MouseEventArgs e){base.OnMouseUp(e);if(drag!=null){MoveTo(e.Location);Finish();}}
        protected override void OnMouseCaptureChanged(EventArgs e){base.OnMouseCaptureChanged(e);if(!Capture)Finish();}
        protected override bool IsInputKey(Keys key){
            var k=key&Keys.KeyCode;
            return k==Keys.Left||k==Keys.Right||k==Keys.Up||k==Keys.Down||base.IsInputKey(key);
        }
        protected override void OnKeyDown(KeyEventArgs e){
            base.OnKeyDown(e);if(lanes.Length==0||drag!=null||e.Alt||e.Control)return;
            if(e.KeyCode==Keys.Left||e.KeyCode==Keys.Right){
                selected=Math.Max(0,Math.Min(lanes.Length-1,selected+(e.KeyCode==Keys.Left?-1:1)));
                int left=(int)(selected*WidthOfLane*scale),right=(int)((selected+1)*WidthOfLane*scale);
                if(left< -AutoScrollPosition.X)AutoScrollPosition=new Point(left,0);
                if(right> -AutoScrollPosition.X+ClientSize.Width)AutoScrollPosition=new Point(right-ClientSize.Width,0);
                Invalidate();
            }else if(e.KeyCode==Keys.M)Toggle("mute");
            else if(e.KeyCode==Keys.S)Toggle("solo");
            else if(e.KeyCode==Keys.Up||e.KeyCode==Keys.Down)SendValue("vol",lanes[selected].vol+(e.KeyCode==Keys.Up?1:-1)*(e.Shift?5:1),true);
            else return;
            e.Handled=true;
        }
    }
}
