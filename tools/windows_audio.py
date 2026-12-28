"""Build the x64 WASAPI dependency without installing a global SDK or modifying PATH."""
import os
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'src' / 'WindowsAudio.cpp'
OUT = ROOT / 'desktop' / 'native' / 'RapSyncAudio.dll'

def build_audio():
    if OUT.is_file() and OUT.stat().st_mtime >= max(SOURCE.stat().st_mtime, Path(__file__).stat().st_mtime):
        return OUT
    pf = Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
    x86 = Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"))
    candidates = sorted((pf/"Microsoft Visual Studio").glob("*/*/VC/Tools/MSVC/*/bin/Hostx64/x64/cl.exe"))
    if not candidates and shutil.which("cl.exe"):
        candidates = [Path(shutil.which("cl.exe"))]
    sdk = x86/"Windows Kits"/"10"
    versions = [p for p in (sdk/"Include").glob("10.*") if (p/"um"/"audioclient.h").exists()]
    if not candidates or not versions:
        raise RuntimeError("重建 Windows 音频引擎需要 Visual Studio C++ x64 工具及 Windows SDK。")
    cl = candidates[-1]
    vc = cl.parents[3]
    kit = max(versions, key=lambda p: tuple(int(s) for s in p.name.split('.')))
    include = [vc/"include", kit/"um", kit/"shared", kit/"ucrt", kit/"winrt"]
    libs = [vc/"lib"/"x64", sdk/"Lib"/kit.name/"um"/"x64", sdk/"Lib"/kit.name/"ucrt"/"x64"]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    cmd = [str(cl), "/nologo", "/LD", "/MT", "/O2", "/EHsc", "/std:c++17", "/utf-8",
           "/W4", "/DUNICODE", "/D_UNICODE", "/D_WIN32_WINNT=0x0A00",
           *["/I"+str(p) for p in include], str(SOURCE), "/link", "/NOLOGO",
           "/OUT:"+str(OUT), *["/LIBPATH:"+str(p) for p in libs],
           "ole32.lib", "uuid.lib", "avrt.lib", "propsys.lib", "kernel32.lib"]
    subprocess.run(cmd, cwd=OUT.parent, check=True)
    return OUT

if __name__ == "__main__":
    print(build_audio())
