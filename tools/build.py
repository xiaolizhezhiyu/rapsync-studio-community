"""Build RapSync Community exclusively from source files and preset data."""
import argparse
import base64
import io
import json
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw
from desktop_paths import BINARY

root = Path(__file__).resolve().parents[1]
src = root / 'src'


def read(name):
    return (src / name).read_text(encoding='utf-8-sig')


def pack(desktop):
    target_dir = BINARY.parent
    target_dir.mkdir(exist_ok=True, parents=True)
    icon = target_dir / 'icon.ico'
    im=Image.new('RGBA',(512,512),(0,0,0,0))
    draw=ImageDraw.Draw(im)
    draw.rounded_rectangle((0,0,511,511),120,fill='#141519')
    for x,y,dx,dy in [(1,27,6,-15),(10,34,13,-31),(20,37,14,-36),(31,32,11,-25),(42,26,5,-13)]:
        draw.polygon([(int(40+8*(x+a)),int(103+8*(y+b))) for a,b in [(0,0),(dx,dy),(dx+7,dy),(7,0)]],fill='#c2fc52')
    im.save(icon,sizes=[(s,s) for s in (16,24,32,48,64,128,256)])
    portrait = io.BytesIO()
    im.save(portrait, format='PNG')
    photo = base64.b64encode(portrait.getvalue()).decode('ascii')
    favicon = base64.b64encode(icon.read_bytes()).decode('ascii')
    presets = json.loads((root / 'assets' / 'voices.json').read_text(encoding='utf8'))
    data = json.dumps({'voices': presets, 'lyrics': '', 'library': []}, ensure_ascii=False).replace('<', r'\u003c')
    js='\n'.join(read(n+'.js') for n in ('core','history','region-audio','clips','region-tools','comp-editor','region-drop','pitch','key65','autotone','desktop-audio','listening-dsp','audio','studio','library','library-lyrics','voice','vocal-plan','vocal-editor','rack-dsp','rack-presets','harmony','rack-visual','rack-audio','rack-controls','rack-xy','rack-ui','rack-browser','files','export','clip-editor','timeline','devices','latency-dsp','timing61','latency','session39','capture-health','capture-pages','record','midi','room','workspace','region-panel','project-store','project-settings','mix-scenes','projects','voice-fit-dsp','voice-design','voice-fit','voice-upgrade','note-dsp','note-editor','voice-color-adaptive','voice-color-rap','voice-color-dsp','voice-color','room-camera','freeze','recovery','automation-dsp','automation','transport-motion','health','polish-dsp','polish','audio-analysis','singles','library-queue','library-import','mcp','project-tabs','routing64','mix40','bounce64','desk64','creative41','midi42','vst42','producer42','engine47','float46','edit46','assistant48','studio50','lab45','tune44','vocal49','voice60-dsp','voice60','recording62','comp62','cut63','editor63','silence63','key-panel65','workspace68','score68','score-midi68','composer68','mcp70','mcp-session71','mcp-vocal71','mcp-project71','mcp-mix71','mcp-render71','mcp-match71','mcp-view71','init'))
    subprocess.run(['node','--check','-'],input=js.encode(),check=True)
    subprocess.run(['node','--check',str(root/'tests'/'desktop-self-test.js')],check=True)
    html=read('index.html').replace('/*ROOM*/',read('room.html'))
    html=html.replace('/*VENDOR*/',(root/'vendor'/'mediabunny.min.cjs').read_text(encoding='utf8'))
    for marker,content in [('CSS','\n'.join(read(s+'.css') for s in ('style','library','voice','room','session39','devices','editor','rack','workspace','vocal-plan','region-tools','projects','voice-fit','note-editor','voice-color','room-camera','automation','health','polish','mcp','library-import','project-tabs','mix40','creative41','producer42','studio50','edit46','assistant48','lab45','tune44','vocal49','voice60','recording62','editor63','desk64','key65','workspace68','composer68','mcp71'))),('JS',js),('DATA',data),('PHOTO',photo),('ICO',favicon)]:
        html=html.replace('/*'+marker+'*/',content)
    studio = target_dir / '合拍.html'
    studio.write_text(html, encoding='utf-8')
    print(studio)
    if not desktop:
        return
    csc=Path(r'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe')
    if not csc.exists():
        raise RuntimeError('Desktop builds require the Windows .NET Framework x64 C# compiler.')
    web=root/'desktop'/'webview2'/'lib'/'net462'
    loader=root/'desktop'/'webview2'/'runtimes'/'win-x64'/'native'/'WebView2Loader.dll'
    host=src/'Launcher.cs'
    from windows_audio import build_audio
    native=build_audio()
    pages = target_dir / 'lyric-pages.json'
    pages.write_text('[]', encoding='utf8')
    dependencies={
        'Studio':studio,
        'LyricPages':pages,
        'WebView2Core':web/'Microsoft.Web.WebView2.Core.dll',
        'WebView2WinForms':web/'Microsoft.Web.WebView2.WinForms.dll',
        'WebView2Loader':loader,
        'WindowsAudio':native,
        'LibraryWorker':root/'tools'/'library_worker.py',
        'VstWorker':root/'tools'/'vst_worker.py',
        'EngineWorker':root/'tools'/'engine_worker.py',
        'LibraryFeatures':root/'tools'/'library_features.py',
        'SelfTest':root/'tests'/'desktop-self-test.js',
        'WebView2License':root/'desktop'/'webview2'/'LICENSE.txt',
        'WebView2Notice':root/'desktop'/'webview2'/'NOTICE.txt',
    }
    for dep in dependencies.values():
        if not dep.exists(): raise FileNotFoundError(dep)
    BINARY.parent.mkdir(parents=True,exist_ok=True)
    command=[str(csc),'/nologo','/optimize+','/codepage:65001','/target:winexe','/platform:x64',
             '/win32icon:'+str(icon),'/out:'+str(BINARY),
             *['/resource:'+str(path)+','+key for key,path in dependencies.items()],
             '/reference:'+str(dependencies['WebView2Core']),'/reference:'+str(dependencies['WebView2WinForms']),
             '/reference:System.Web.Extensions.dll',str(host),str(src/'DesktopAudio.cs'),str(src/'DesktopFile.cs'),str(src/'DesktopLibrary.cs'),str(src/'DesktopVst.cs'),str(src/'EngineWorker.cs'),str(src/'DesktopMixer.cs'),str(src/'DesktopWorkspace.cs'),str(src/'DesktopMidi.cs'),str(src/'DesktopProjects.cs'),str(src/'McpBridge.cs'),str(src/'McpMix71.cs'),str(src/'McpVocal71.cs'),str(src/'McpProject71.cs')]
    subprocess.run(command, cwd=root, check=True)
    print(BINARY)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Build RapSync Community')
    parser.add_argument('--desktop', action='store_true', help='Also build the Windows x64 executable')
    pack(parser.parse_args().desktop)
