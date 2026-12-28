// Build alongside src/DesktopMixer.cs only. These inert bridge stubs keep the
// drawing and input tests independent from WebView, WASAPI and user projects.
using System;
using System.Drawing;
using System.Reflection;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Collections.Generic;
namespace Microsoft.Web.WebView2.Core {
    public class CoreWebView2WebMessageReceivedEventArgs : EventArgs {
        public string Source {get;set;} public string WebMessageAsJson {get;set;}
    }
    public class CoreWebView2 {
        public event EventHandler<CoreWebView2WebMessageReceivedEventArgs> WebMessageReceived {add{}remove{}}
        public string Source {get;set;} public void PostWebMessageAsJson(string message){}
    }
}
static class RapSync {internal static bool Verify {get{return true;}}}
static class RapSyncForm {internal static bool LocalPage(string uri){return false;}}
static class MixerTest {
    static void Check(bool value,string why){if(!value)throw new Exception(why);}
    static void Invoke(Control surface,string name,EventArgs args){
        surface.GetType().GetMethod(name,BindingFlags.Instance|BindingFlags.NonPublic).Invoke(surface,new object[]{args});
    }
    [STAThread] static void Main(){
        var json=new JavaScriptSerializer();
        var state=json.Deserialize<DesktopMixer.Snapshot>("{\"float46\":\"open\",\"token\":\"x\",\"reason\":\"\",\"title\":\"test\",\"tracks\":[{\"id\":1,\"name\":\"A\",\"role\":\"lead\",\"vol\":100,\"pan\":0,\"db\":-10},{\"id\":2,\"name\":\"B\",\"role\":\"harmony\",\"vol\":80,\"pan\":10,\"locked\":true,\"db\":-40}]}");
        Check(state.Valid(),"valid view");state.tracks[1].id=1;Check(!state.Valid(),"duplicate ids");state.tracks[1].id=2;
        state.tracks[1].pan=int.MinValue;Check(!state.Valid(),"invalid pan");state.tracks[1].pan=10;
        var calls=new List<string>();
        using(var bank=new DesktopMixer.Bank("x",(token,action,id,value,done,flag)=>calls.Add(action+"/"+id+"/"+value+"/"+done+"/"+flag))){
            bank.Size=new Size(620,520);bank.Apply(state);
            using(var screen=new Bitmap(620,520)){
                bank.DrawToBitmap(screen,new Rectangle(0,0,620,520));
                Check(screen.GetPixel(12,11).A>0,"paint");
            }
            Invoke(bank,"OnKeyDown",new KeyEventArgs(Keys.M));
            Invoke(bank,"OnKeyDown",new KeyEventArgs(Keys.S));
            Invoke(bank,"OnKeyDown",new KeyEventArgs(Keys.Up|Keys.Shift));
            Check(calls.Count==3&&calls[0]=="mute/1/0/True/True"&&calls[2]=="vol/1/105/True/False","keys");
            Invoke(bank,"OnKeyDown",new KeyEventArgs(Keys.Right));
            Invoke(bank,"OnKeyDown",new KeyEventArgs(Keys.M));Check(calls.Count==3,"track lock");
            Invoke(bank,"OnKeyDown",new KeyEventArgs(Keys.Left));
            state.reason="busy";bank.Apply(state);
            Invoke(bank,"OnKeyDown",new KeyEventArgs(Keys.S));Check(calls.Count==3,"session lock");
            state.reason="";bank.Apply(state);
            Invoke(bank,"OnMouseDown",new MouseEventArgs(MouseButtons.Left,1,64,238,0));
            Invoke(bank,"OnMouseMove",new MouseEventArgs(MouseButtons.Left,1,64,265,0));
            Invoke(bank,"OnMouseUp",new MouseEventArgs(MouseButtons.Left,1,64,287,0));
            Check(calls.Count>=5&&calls[calls.Count-1].StartsWith("vol/1/")&&calls[calls.Count-1].EndsWith("/True/False"),"gesture completion");
        }
        Console.WriteLine("PASS native mixer snapshot guards, offscreen GDI drawing, keyboard, locks, drag completion");
    }
}
