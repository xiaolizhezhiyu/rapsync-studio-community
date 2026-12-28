"""One user-selected VST3 per subprocess. No library scanning or automatic loads."""
import json
import math
import os
from pathlib import Path
import sys

HOME = Path(os.environ['LOCALAPPDATA']) / 'RapSyncCommunity' / 'LibraryEngine'
sys.path.insert(0, str(HOME / 'vst-deps'))


def save(obj):
    Path('result.json').write_text(json.dumps(obj, ensure_ascii=False, allow_nan=False), 'utf8')


def main():
    import numpy as np
    import soundfile as sf
    import pedalboard as pb
    cfg = json.loads(Path('request.json').read_text('utf-8-sig'))
    path = Path(cfg['file'])
    if not path.is_absolute() or path.suffix.lower() != '.vst3' or not path.exists():
        raise ValueError('file')
    if cfg['mode'] == 'scan':
        names = pb.VST3Plugin.get_plugin_names_for_file(str(path))
        if not names or len(names) > 256:
            raise ValueError('classes')
        save(dict(names=names))
        return
    plugin = pb.load_plugin(str(path), plugin_name=cfg['name'])
    params = plugin.parameters
    if cfg['mode'] == 'inspect':
        controls = []
        for k, p in params.items():
            try:
                raw = float(p.raw_value)
                if math.isfinite(raw) and 0 <= raw <= 1 and len(k) <= 180:
                    controls.append(dict(key=k, label=str(p.name)[:96], value=raw, text=str(p.string_value)[:50]))
            except (ValueError, TypeError, AttributeError):
                continue
        save(dict(name=plugin.name, maker=plugin.manufacturer_name, instrument=plugin.is_instrument,
                  controls=controls[:768], total=len(controls), latency=plugin.reported_latency_samples))
        return
    if cfg['mode'] != 'render':
        raise ValueError('job')
    values = cfg.get('params') or {}
    if not isinstance(values, dict) or len(values) > 768:
        raise ValueError('params')
    for k, v in values.items():
        if k not in params or not isinstance(v, (float, int)) or not 0 <= v <= 1:
            raise ValueError('value')
        params[k].raw_value = float(v)
    sr = 48000
    tail = max(0, min(8, float(cfg.get('tail', 1))))
    if plugin.is_instrument:
        events = cfg.get('events')
        if not isinstance(events, list) or not 1 <= len(events) <= 12000:
            raise ValueError('events')
        midi = []
        for event in events:
            t, n, v = event
            if not 0 <= t <= 600 or not isinstance(n, int) or not 0 <= n <= 127 or not isinstance(v, int) or not 0 <= v <= 127:
                raise ValueError('midi')
            midi.append((bytes((144 if v else 128, n, v)), float(t)))
        midi.sort(key=lambda e: e[1])
        duration = max(.2, midi[-1][1]+tail)
        audio = plugin.process(midi, duration=duration, sample_rate=sr, num_channels=2, buffer_size=512)
    else:
        info = sf.info('input.wav')
        if info.channels not in (1, 2) or not 8000 <= info.samplerate <= 192000 or not 0 < info.duration <= 600.1:
            raise ValueError('source')
        dry, sr = sf.read('input.wav', dtype='float32', always_2d=True)
        if dry.shape[1] == 1:
            dry = np.repeat(dry, 2, axis=1)
        source = np.ascontiguousarray(np.pad(dry.T, ((0, 0), (0, round(tail*sr)))))
        audio = plugin.process(source, sr, buffer_size=512)
        if audio.shape[-1] < len(dry):
            raise ValueError('short')
        wet = float(cfg.get('wet', 1))
        if not 0 <= wet <= 1:
            raise ValueError('mix')
        audio = audio * wet + source[:, :audio.shape[-1]] * (1-wet)
    if audio.ndim != 2 or audio.shape[0] not in (1, 2) or not audio.size or not np.isfinite(audio).all():
        raise ValueError('output')
    peak = float(np.abs(audio).max())
    if peak > 32:
        raise ValueError('unsafe-output')
    gain = min(1, .985/max(peak, 1e-10))
    sf.write('printed.wav', (audio*gain).T, sr, subtype='PCM_24')
    save(dict(frames=audio.shape[1], sampleRate=sr, peak=round(peak, 5), gain=round(gain, 6)))


if __name__ == '__main__':
    try:
        main()
    except Exception as ex:
        save(dict(error=type(ex).__name__))
        raise
