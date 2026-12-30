"""Compile the actual native display implementation, offline. No visible window."""
import os
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
source = r'''
using System;
using System.Drawing;
using System.Windows.Forms;
static class RapSync {internal static bool Verify=true;}
static class RapSyncForm {internal static bool LocalPage(string page){return false;}}
static class Probe {
    static void Check(bool ok){if(!ok)throw new Exception("Display invariant");}
    [STAThread] static void Main(){
        var primary=new Rectangle(0,0,1920,1040);
        var left=new Rectangle(-2560,-400,2560,1390);
        var upper=new Rectangle(730,-1440,1900,1440);
        foreach(var bounds in new[]{left,upper,primary,new Rectangle(1920,0,960,720)}){
            foreach(var size in new[]{new Size(945,636),new Size(3250,1800)}){
                var rect=WorkspaceScreens.Fit(bounds,size);
                Check(bounds.Contains(rect)&&WorkspaceScreens.Reachable(rect,bounds,bounds));
                if(bounds!=primary)Check(!WorkspaceScreens.Reachable(rect,primary,primary));
            }
        }
        using(var owner=new Form())
        using(var cue=new DesktopWorkspace.CueWindow(owner,"abc")){
            var m=new DesktopWorkspace.Snapshot{desk68="sync",token="abc",display="",title="Fixture",
                now="测试片段 · 录音中",next="下一句",part="主唱 · C",count="",clock="00:13",status="录音中",beat=1,live=true,progress=458};
            Check(m.Valid());m.progress=1001;Check(!m.Valid());m.progress=500;
            WorkspaceScreens.Place(cue,owner,"missing-device");
            Check(Screen.FromControl(cue).WorkingArea.IntersectsWith(cue.Bounds));
            foreach(var size in new[]{new Size(400,300),new Size(1300,800)}){
                cue.ClientSize=size;cue.Apply(m);
                using(var bitmap=new Bitmap(cue.Width,cue.Height)){
                    cue.DrawToBitmap(bitmap,cue.ClientRectangle);
                    Check(bitmap.GetPixel(size.Width/2,size.Height/2).A>0);
                }
                m.count="3";
            }
            Check(!cue.Visible&&!owner.Visible);
        }
        Console.WriteLine("PASS native cue drawing, missing screen, negative coordinates, oversize bounds, removal and validation");
    }
}'''
with tempfile.TemporaryDirectory(prefix="RapSync-desk68-") as folder:
    work = Path(folder)
    probe = work / "Probe.cs"
    probe.write_text(source, encoding="utf-8")
    exe = work / "Probe.exe"
    lib = root / "desktop/webview2/lib/net462/Microsoft.Web.WebView2.Core.dll"
    compiler = Path(os.environ['WINDIR']) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    subprocess.run([compiler, "/nologo", "/codepage:65001", "/platform:x64",
                    "/reference:System.Web.Extensions.dll", "/reference:" + str(lib),
                    "/out:" + str(exe), root / "src/DesktopWorkspace.cs", probe],
                   check=True, cwd=work, timeout=30)
    subprocess.run([exe], cwd=work, timeout=30, check=True)
