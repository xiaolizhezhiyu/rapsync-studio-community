"""Offline audio worker. CWD is one private, host-created task directory."""
import hashlib
import json
import math
import os
from pathlib import Path
import random
import subprocess
import sys

HOME = Path(os.environ['LOCALAPPDATA']) / 'RapSyncCommunity' / 'LibraryEngine'
MODEL = '5c90dfd2-34c22ccb.th'
DIGEST = '34c22ccb381c6f9fdbf324f04e1e2fe21aaaf293f5ded163a162697ff9a02ddd'
SR = 44100
LIMIT = 600


def write(name, obj):
    tmp = Path(name + '.tmp')
    tmp.write_text(json.dumps(obj, allow_nan=False, ensure_ascii=False), encoding='utf8')
    tmp.replace(name)


def progress(label, percent):
    write('status.json', dict(label=label, percent=int(percent)))


def media(args, data):
    exe = json.loads((HOME / 'engine.json').read_text('utf8'))['ffmpeg']
    return subprocess.run([exe, '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', *args],
                          input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          check=True, timeout=240).stdout


def source():
    # Never let a selected playlist resolve another local file or a URL.
    import soundfile as sf
    import numpy as np
    from scipy.signal import resample_poly
    try:
        with sf.SoundFile('source.bin') as f:
            if not 1 <= f.channels <= 2 or not 8000 <= f.samplerate <= 192000 or f.frames > LIMIT * f.samplerate:
                raise ValueError('duration')
            rate = f.samplerate
            x = f.read(dtype='float32', always_2d=True).T
        if rate != SR:
            d = math.gcd(rate, SR)
            x = resample_poly(x, SR // d, rate // d, axis=1)
        if x.shape[0] == 1:
            x = np.repeat(x, 2, axis=0)
    except sf.LibsndfileError:
        raw = media(['-protocol_whitelist', 'pipe', '-i', 'pipe:0', '-map', '0:a:0',
                     '-t', str(LIMIT + 1), '-ar', str(SR), '-ac', '2', '-f', 'f32le', 'pipe:1'],
                    Path('source.bin').read_bytes())
        x = np.frombuffer(raw, dtype='<f4').reshape(-1, 2).T
    if not SR <= x.shape[1] <= LIMIT * SR or not np.isfinite(x).all():
        raise ValueError('duration')
    return x.copy()


def encode(x, name, pitch=None):
    import numpy as np
    args = ['-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', 'pipe:0', '-map_metadata', '-1']
    if pitch:
        args += ['-ac', '1', '-af', 'pan=mono|c0=0.5*c0+0.5*c1,rubberband=pitch='
                 + str(pitch) + ':pitchq=quality,apad,atrim=end_sample=' + str(x.shape[1])]
    args += ['-b:a', '96k' if pitch else '256k' if name == 'bed' else '192k', name + '.mp3']
    media(args, np.ascontiguousarray(x.T, dtype='<f4').tobytes())


def music_features(bed, voice, drums, bass, bpm):
    """Beat phase, bar chroma and vocal envelopes for editable arrangement suggestions."""
    import numpy as np
    from scipy.signal import resample_poly
    names = 'C C# D D# E F F# G G# A A# B'.split()
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from library_features import onsets, pulses, beat_phase, chroma, keys
    onset = onsets(resample_poly(drums, 1, 4))
    candidates = pulses(onset) if len(drums) >= SR*8 and onset.max() > .01 else []
    if not bpm and candidates and candidates[0][1] >= .15:
        bpm = candidates[0][0]
        if abs(bpm-round(bpm)) < .055:
            bpm = round(bpm)
    period = 60 / (bpm or 96)
    anchor = beat_phase(onset, bpm) if bpm else 0.
    starts, chords, summary = [], [], []
    wave = resample_poly(bed.mean(0)-drums*.75, 1, 4)
    freq = np.fft.rfftfreq(4096, 4/SR)
    select = (freq >= 55) & (freq < 1750)
    pitches = np.rint(69+12*np.log2(freq[select]/440)).astype(int) % 12
    win = np.hanning(4096)
    for t in np.arange(anchor, len(drums)/SR, period*4):
        c = np.zeros(12)
        start = int(t*SR/4)
        for a in range(start, min(start+int(period*SR), len(wave)-4095), 1024):
            mag = np.abs(np.fft.rfft(wave[a:a+4096]*win))[select]
            c += np.bincount(pitches, mag**1.35, minlength=12)
        c /= max(c.sum(), 1e-9)
        val, label = max((c[r]+.85*c[(r+third)%12]+.78*c[(r+7)%12], names[r]+suffix)
                         for r in range(12) for third, suffix in ((3,'m'),(4,'')))
        starts.append(round(float(t), 4))
        chords.append(label if val > .33 else '—')
    for a in range(0, voice.shape[1], SR):
        v = voice[:, a:a+SR].mean(0)
        b = bed[:, a:a+SR]
        if len(v) < 10:
            break
        db = lambda z: round(float(10*np.log10(1e-10+np.mean(z*z))), 2)
        summary.append([db(v), db(b), round(db(np.diff(v))-db(v), 2)])
    h, _ = chroma(resample_poly(bed.mean(0)-drums-.35*bass, 1, 4), 11025)
    low, _ = chroma(resample_poly(bass, 1, 8), 5512.5, True)
    key = None
    if np.std(h.sum(0)) > 1.e-5:
        choices = keys(h, low)
        # Prefer notes supported by both bass and harmony. Relative keys share
        # their scale, so use the observed tonic chord to break close ties.
        def rank(row):
            label, fit, harmony, root = row
            return fit+.3*harmony+.62*root+.18*chords.count(label)/max(1,len(chords))
        ordered = sorted(choices, key=rank, reverse=True)
        best = ordered[0]
        if best[2] >= .68 and best[1] >= .5:
            key = dict(key=best[0].rstrip('m'), scale='minor' if best[0].endswith('m') else 'major',
                       keyConfidence=round(min(.9, .32+3*(rank(best)-rank(ordered[1]))), 2))
    return dict(bpm=bpm or None, key=key, offset=round(anchor, 5), starts=starts, chords=chords, envelope=summary)


def separate(bpm):
    progress('校验分轨模型', 3)
    ck = HOME / MODEL
    if hashlib.sha256(ck.read_bytes()).hexdigest() != DIGEST:
        raise RuntimeError('model')
    sys.path.insert(0, str(HOME / 'deps'))
    import torch
    from demucs.apply import apply_model
    from demucs.states import load_model
    torch.set_num_threads(3)
    torch.manual_seed(5261)
    random.seed(5261)
    model = load_model(torch.load(ck, map_location='cpu', weights_only=False)).eval()
    x = torch.from_numpy(source())
    std = x.mean(0).std()
    if not std > .0001:
        std = x.std()
    if not std > .0001:
        raise ValueError('silent')
    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    progress(('GPU' if device == 'cuda' else 'CPU')+' 分离原唱与伴奏', 16)
    with torch.inference_mode():
        y = apply_model(model, ((x-x.mean())/std)[None], device=device, shifts=2,
                        overlap=.40, progress=False)[0]
        voice = y[model.sources.index('vocals')]*std
        drum = y[model.sources.index('drums')].mean(0).numpy()*float(std)
        bass = y[model.sources.index('bass')].mean(0).numpy()*float(std)
        bed = x - voice
        if min(float(voice.square().mean()), float(bed.square().mean())) < 1e-8:
            raise ValueError('stems')
        scale = min(1., .93 / max(float(voice.abs().amax()), float(bed.abs().amax())))
        voice, bed = voice.numpy()*scale, bed.numpy()*scale
    progress('分析和弦与人声动态', 65)
    data = music_features(bed, voice, drum*scale, bass*scale, bpm)
    progress('保存立体声伴奏与参考人声', 73)
    encode(bed, 'bed')
    encode(voice, 'vocal')
    progress('生成高八度导音', 81)
    encode(voice, 'high', 2)
    progress('生成低八度导音', 90)
    encode(voice, 'low', .5)
    import soundfile as sf
    for part in ('bed','vocal','high','low'):
        if abs(sf.info(part+'.mp3').duration-x.shape[1]/SR) > .075:
            raise ValueError('timing')
    return dict(**data, seconds=x.shape[1]/SR, device=device)


def transcribe():
    os.environ.update(HF_HUB_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1', TRANSFORMERS_OFFLINE='1',
                      HF_HUB_DISABLE_PROGRESS_BARS='1', TOKENIZERS_PARALLELISM='false')
    sys.path.insert(0, str(HOME / 'speech-deps'))
    progress('载入本机转写模型', 5)
    import torch
    import numpy as np
    from qwen_asr import Qwen3ASRModel
    from scipy.signal import resample_poly
    torch.set_num_threads(3)
    if not torch.cuda.is_available():
        raise RuntimeError('cuda')
    audio = resample_poly(source().mean(0), 160, 441)
    # Prefer quiet gaps to fixed cuts. Draft times use the first active frame.
    hop = 800
    env = np.sqrt(np.mean(audio[:len(audio)//hop*hop].reshape(-1, hop)**2, axis=1))
    gate = max(.002, float(np.percentile(env, 85))*.095)
    spans = []
    at = 0
    while at < len(env):
        if env[at] < gate:
            at += 1
            continue
        end = min(at+155, len(env))
        if end < len(env):
            scores = np.convolve(env[at+55:end], np.ones(5), 'valid')
            end = at+57+int(np.argmin(scores))
        spans.append((at, end))
        at = end
    if not spans:
        return dict(lines=[])
    net, processor = gpu_model(HOME/'asr')
    model = Qwen3ASRModel(backend='transformers', model=net, processor=processor,
                          sampling_params=None, forced_aligner=None, max_inference_batch_size=5, max_new_tokens=128)
    lines = []
    for i in range(0, len(spans), 5):
        progress('本机转写歌词草稿', 20+75*i/len(spans))
        batch = spans[i:i+5]
        samples = [(audio[max(0,a*hop-1600):b*hop], 16000) for a,b in batch]
        with torch.inference_mode():
            results = model.transcribe(audio=samples, language='Chinese')
        for (a,_), result in zip(batch, results):
            text = ' '.join(result.text.split()).replace('[','（').replace(']','）')
            if text and len(text) <= 180:
                lines.append([round(a*.05, 2), text])
    return dict(lines=lines)


def gpu_model(path):
    # Stream each tensor from the local SafeTensors files directly to the GPU.
    import torch
    from transformers import AutoConfig, AutoModel, AutoProcessor, GenerationConfig
    from transformers.modeling_utils import no_init_weights
    from safetensors import safe_open
    cfg = AutoConfig.from_pretrained(str(path), local_files_only=True)
    with no_init_weights(), torch.device('cuda:0'):
        model = AutoModel.from_config(cfg, dtype=torch.bfloat16, attn_implementation='sdpa')
    model.eval()
    model.generation_config = GenerationConfig.from_pretrained(str(path), local_files_only=True)
    layers = model.state_dict()
    loaded = set()
    with torch.no_grad():
        for file in sorted(path.glob('*.safetensors')):
            with safe_open(str(file), framework='pt', device='cpu') as f:
                for name in f.keys():
                    target = layers[name]
                    target.copy_(f.get_tensor(name))
                    loaded.add(target.data_ptr())
    if any(t.data_ptr() not in loaded for t in layers.values()):
        raise RuntimeError('incomplete')
    model.tie_weights()
    return model, AutoProcessor.from_pretrained(str(path), local_files_only=True, fix_mistral_regex=True)


def run():
    if sys.argv[1] == 'split':
        bpm = float(sys.argv[2])
        if bpm != 0 and not 30 <= bpm <= 300:
            raise ValueError('tempo')
        result = separate(bpm)
    elif sys.argv[1] == 'words':
        result = transcribe()
    else:
        raise ValueError('job')
    write('result.json', result)


if __name__ == '__main__':
    try:
        run()
    except Exception as exc:
        import traceback
        # Class and call site only. Never include paths, audio or transcript.
        frames = traceback.extract_tb(exc.__traceback__)[-5:]
        write('failure.json', dict(reason=type(exc).__name__, sites=[
            Path(f.filename).name+':'+str(f.lineno) for f in frames]))
        raise
