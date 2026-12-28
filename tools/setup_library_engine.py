"""Register already installed, trusted local audio dependencies. No downloads."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys

MODEL = '5c90dfd2-34c22ccb.th'
DIGEST = '34c22ccb381c6f9fdbf324f04e1e2fe21aaaf293f5ded163a162697ff9a02ddd'


def install(cache, speech, packages):
    home = Path(os.environ['LOCALAPPDATA']) / 'RapSyncCommunity' / 'LibraryEngine'
    home.mkdir(parents=True, exist_ok=True)
    ffmpeg = shutil.which('ffmpeg')
    if not ffmpeg or not (cache / 'deps/demucs').is_dir():
        raise RuntimeError('需要现有的 FFmpeg 和 Demucs 依赖。')
    if hashlib.sha256((cache / MODEL).read_bytes()).hexdigest() != DIGEST:
        raise RuntimeError('分轨模型校验未通过。')
    if (home / 'engine.json').exists():
        raise RuntimeError('已存在本地引擎配置，请保留原配置后再安装。')
    ignore = shutil.ignore_patterns('__pycache__', '*.pyc', '.git', '*.lock')
    shutil.copytree(cache / 'deps', home / 'deps', ignore=ignore, dirs_exist_ok=True)
    shutil.copy2(cache / MODEL, home / MODEL)
    if speech and packages:
        if not (packages / 'qwen_asr').is_dir() or not list(speech.glob('*.safetensors')):
            raise ValueError('请提供本机 Qwen3-ASR 模型和依赖。')
        shutil.copytree(packages, home / 'speech-deps', ignore=ignore, dirs_exist_ok=True)
        shutil.copytree(speech, home / 'asr', ignore=ignore, dirs_exist_ok=True)
    config = dict(python=str(Path(sys.executable).resolve()), ffmpeg=str(Path(ffmpeg).resolve()))
    (home / 'engine.json').write_text(json.dumps(config), encoding='utf8')
    print('Registered local stem engine, speech:', bool(speech and packages))


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('cache', type=Path)
    p.add_argument('--speech', type=Path)
    p.add_argument('--packages', type=Path)
    args = p.parse_args()
    install(args.cache, args.speech, args.packages)
