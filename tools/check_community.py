"""Silent standalone and MCP checks in a disposable profile."""
from pathlib import Path
import os, subprocess, tempfile, shutil, json
from desktop_paths import BINARY
from check_mcp import probe_mcp

def verify(source):
    with tempfile.TemporaryDirectory(prefix='RapSync-Community-',ignore_cleanup_errors=True) as folder:
        work=Path(folder)
        exe=work/'合拍.exe'
        shutil.copyfile(source,exe)
        env={**os.environ,'TMP':folder,'TEMP':folder}
        info=subprocess.STARTUPINFO()
        info.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        info.wShowWindow = 0
        app=subprocess.Popen([str(exe),'--self-test','--probe-mcp'],env=env,cwd=work,startupinfo=info)
        try:
            probe_mcp(exe,app,env)
            rc=app.wait(timeout=40)
            result=json.loads((work/f'RapSync-check-{app.pid}.json').read_text(encoding='utf-8-sig'))
            assert rc==0 and result['ok'] and result['mcpBridge'] and result['tracks']==3 and all(
                result.get('mcpMix71', {}).get(key) for key in ('synthetic','originalPreserved','guideMuted','silent')),result
            print('PASS isolated community EXE',result)
        finally:
            if app.poll() is None:
                app.kill()
                app.wait(timeout=10)

if __name__=='__main__':
    verify(BINARY)
