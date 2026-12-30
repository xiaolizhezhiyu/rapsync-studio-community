"""Install the optional Windows VST3 bridge without a stem or ASR engine."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

def install():
    if os.name != 'nt' or sys.maxsize <= 2**32:
        raise RuntimeError('Windows x64 Python is required.')
    home = Path(os.environ['LOCALAPPDATA']) / 'RapSyncCommunity' / 'LibraryEngine'
    home.mkdir(parents=True, exist_ok=True)
    deps = home / 'vst-deps'
    config = home / 'vst.json'
    library = home / 'engine.json'
    python = Path(sys.executable).resolve()
    # An installed package tree must keep using its existing Python ABI.
    if config.exists():
        python = Path(json.loads(config.read_text(encoding='utf-8-sig'))['python'])
    elif library.exists() and deps.exists():
        python = Path(json.loads(library.read_text(encoding='utf-8-sig'))['python'])
    if not python.is_absolute() or python.name.lower() != 'python.exe' or not python.is_file():
        raise RuntimeError('Please check the registered Python interpreter.')
    def check(target):
        subprocess.run([str(python), '-I', '-c',
            'import sys;sys.path.insert(0,sys.argv[1]);import numpy,soundfile,pedalboard;'
            'assert hasattr(pedalboard,"VST3Plugin");print("VST3 host",pedalboard.__version__)',
            str(target)],check=True)
    if deps.exists():
        check(deps)
    else:
        with tempfile.TemporaryDirectory(dir=home,prefix='vst-setup-') as tmp:
            target = Path(tmp) / 'packages'
            subprocess.run([str(python), '-I', '-m', 'pip', 'install', '--disable-pip-version-check',
                '--no-cache-dir','--only-binary=:all:', '--target', str(target),
                'pedalboard==0.9.26', 'numpy>=1.26,<3', 'soundfile==0.13.1'],check=True)
            check(target)
            target.rename(deps)
    if not config.exists():
        with config.open('x', encoding='utf8') as out:
            json.dump({'python': str(python)}, out)
    print('VST3 host is ready. Restart the application to reload the plug-in panel.')

if __name__ == '__main__':
    install()
