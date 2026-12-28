"""Session-only VST and ASIO workers. PCM stays in shared memory."""
import base64
import ctypes as ct
import json
import os
from pathlib import Path
import sys
import threading
import time

HOME = Path(os.environ['LOCALAPPDATA']) / 'RapSyncCommunity' / 'LibraryEngine'
sys.path[:0] = [str(HOME / 'vst-deps'), str(HOME / 'asio-deps')]
import numpy as np

SIZE = 32768
MASK = SIZE - 1


def ring(block, cursor, n):
    start = cursor & MASK
    if start+n <= SIZE:
        return block[start:start+n]
    return np.concatenate((block[start:], block[:start+n-SIZE]))


def write(block, cursor, frames):
    start = cursor & MASK
    a = min(len(frames), SIZE-start)
    block[start:start+a] = frames[:a]
    if a < len(frames):
        block[:len(frames)-a] = frames[a:]


def bridge(mem):
    if len(mem) != 524544:
        raise ValueError('size')
    return (np.frombuffer(mem, dtype=np.uint32, count=64),
            np.frombuffer(mem, dtype=np.float32, offset=256).reshape(2, SIZE, 2))


def run_vst(cfg, mem, stop):
    import pedalboard as pb
    header, (dry, wet) = bridge(mem)
    plugin = pb.load_plugin(cfg['file'], plugin_name=cfg['name'])
    if plugin.is_instrument:
        raise ValueError('effect only')
    params = plugin.parameters
    for key, value in cfg['params'].items():
        if key not in params or not 0 <= float(value) <= 1:
            raise ValueError('parameter')
        params[key].raw_value = float(value)
    # Pedalboard with reset=False may withhold initial output. Its first
    # returned frame corresponds to source frame zero, not to the last callback.
    latency = int(plugin.reported_latency_samples)
    if not 0 <= latency <= 12000:
        raise ValueError('latency')
    header[5] = latency
    header[6] = 1
    print('READY', flush=True)
    generation = -1
    while not stop.is_set():
        if generation != int(header[3]):
            generation = int(header[3])
            plugin.reset()
            read = produced = 0
            header[1] = header[2] = 0
            header[4] = generation
        length = (int(header[0])-read) & 0xffffffff
        if length < 512 or length > SIZE:
            stop.wait(.001)
            continue
        frames = np.ascontiguousarray(ring(dry, read, 512).T)
        result = plugin.process(frames, 48000, buffer_size=512, reset=False)
        if int(header[3]) != generation:
            continue
        if result.ndim != 2 or len(result) not in (1, 2) or not np.isfinite(result).all():
            raise ValueError('output')
        if result.size:
            write(wet, produced, np.clip(result.T, -8, 8))
            produced += result.shape[1]
        read += 512
        header[1], header[2] = read & 0xffffffff, produced & 0xffffffff


def asio_callback(mem, input_token, output_token, lag):
    """Use the same stereo/uint32 contract and meter semantics as Shared::fill."""
    h, (play, record) = bridge(mem)
    primed = False
    mask32 = 0xffffffff
    # Fixed buffers avoid concatenating ring slices on the driver thread.
    render = np.empty((SIZE, 2), dtype=np.float32)
    capture = np.empty_like(render)
    monitor = np.empty_like(render)

    def inc(index, amount=1):
        h[index] = (int(h[index]) + amount) & mask32

    def io(mic, out, n, clock, status):
        nonlocal primed
        if out is not None:
            out.fill(0)
        if n <= 0:
            return
        # A retiring driver must not write into a newer session's memory.
        if (output_token and int(h[2]) not in (0, output_token)) or (
                input_token and int(h[10]) not in (0, input_token)):
            return
        if out is not None and out.ndim == 1:
            out = out[:, None]
        if mic is not None and mic.ndim == 1:
            mic = mic[:, None]
        # PortAudio can signal an input discontinuity without any playback
        # underrun. Keep those counters distinct, as in the WASAPI bridge.
        missed = False
        if status:
            if input_token and (getattr(status, 'input_overflow', False) or
                                getattr(status, 'input_underflow', False)):
                inc(25)
            missed = bool(output_token and (getattr(status, 'output_underflow', False) or
                                           getattr(status, 'output_overflow', False) or
                                           not hasattr(status, 'input_overflow')))
        source = None
        if input_token and mic is not None:
            w = int(h[8])
            used = (w - int(h[9])) & mask32
            if n <= SIZE and mic.ndim == 2 and len(mic) >= n and mic.shape[1]:
                source = capture[:n]
                # The shared ring is always stereo; a mono input is dual mono.
                source[:] = mic[:n, :2]
                if not np.isfinite(source).all():
                    np.nan_to_num(source, copy=False, nan=0, posinf=0, neginf=0)
            if source is not None and used <= SIZE - n:
                write(record, w, source)
                h[30] = n
                h[8] = (w + n) & mask32
                inc(13, n)
                h[22] = int(min(1., max(float(source.max()), -float(source.min()))) * 10000)
            else:
                inc(18, n)

        if out is None or not output_token:
            if missed:
                inc(6)
            return
        r, w = int(h[1]), int(h[0])
        queued = (w - r) & mask32
        if n > SIZE or out.ndim != 2 or len(out) < n or not out.shape[1]:
            primed = False
            h[1], h[5], h[7], h[19] = w, 0, 0, 0
            inc(6)
            return
        if queued > SIZE:
            # Invalid cursor pair: never wrap an underflow into old audio.
            r, queued, primed, missed = w, 0, False, True
        elif queued > max(5760, 2 * n):
            queued = max(1440, n)
            r, missed = (w - queued) & mask32, True
        if queued >= max(384, n):
            primed = True
        take = min(queued, n) if primed else 0
        if primed and take < n:
            # Drain a short tail and silence only the missing frames.
            primed, missed = False, True
        dst = render[:n]
        dst.fill(0)
        peak = 0.
        if take:
            start = r & MASK
            front = min(take, SIZE - start)
            dst[:front] = play[start:start + front]
            if front < take:
                dst[front:take] = play[:take - front]
            if not np.isfinite(dst).all():
                np.nan_to_num(dst, copy=False, nan=0, posinf=0, neginf=0)
            peak = max(float(dst.max()), -float(dst.min()))
            inc(14, take)
            if peak > .0001:
                inc(4, take)
        h[1] = (r + take) & mask32
        h[5] = int(min(1., peak) * 10000)
        if missed:
            inc(6)
        # OUT_SIGNAL and OUT_PEAK describe the backing bus before dry monitor
        # input. A loud mic alone must not pass a silent-output diagnostic.
        gain, mode = int(h[20]), int(h[21])
        if source is not None and 0 < gain <= 0x7fffffff:
            send = monitor[:n]
            if mode == 0:
                np.add(source[:, 0], source[:, 1], out=send[:, 0])
                send[:, 0] *= .5
                send[:, 1] = send[:, 0]
            elif mode in (1, 2):
                send[:] = source[:, mode - 1:mode]
            else:
                send[:] = source
            send *= min(1000, gain) * .001
            dst += send
        np.clip(dst, -1, 1, out=dst)
        if out.shape[1] == 1:
            np.add(dst[:, 0], dst[:, 1], out=out[:n, 0])
            out[:n, 0] *= .5
        else:
            out[:n, :2] = dst
        padding = max(0, min(0x7fffffff - SIZE, int(lag[0])))
        h[7], h[19] = padding, padding + queued

    return io


def run_asio(cfg, mem, stop):
    os.environ['SD_ENABLE_ASIO'] = '1'
    import sounddevice as sd
    h, _ = bridge(mem)
    inp, out = cfg['input'], cfg['output']
    if not all(type(token) is int and 0 <= token <= 0x7fffffff for token in (inp, out)) or not (inp or out):
        raise ValueError('session')
    name = cfg['driver'].casefold().strip()
    choices = [d for d in sd.query_devices() if sd.query_hostapis(d['hostapi'])['name'] == 'ASIO'
               and d['name'].casefold().strip() == name]
    if len(choices) != 1:
        raise ValueError('device')
    device = choices[0]
    channels = min(device['max_input_channels'], 2) if inp else 0
    outputs = min(device['max_output_channels'], 2) if out else 0
    if (out and outputs < 1) or (inp and channels < 1):
        raise ValueError('device channels')
    lag = [0]
    process = asio_callback(mem, inp, out, lag)
    last = [0.]

    def callback(mic, dst, n, clock, status):
        last[0] = time.monotonic()
        process(mic, dst, n, clock, status)

    kw = dict(samplerate=48000, blocksize=0, device=device['index'], dtype='float32', latency='low')
    if inp and out:
        stream = sd.Stream(channels=(channels, outputs), callback=callback, **kw)
    elif out:
        stream = sd.OutputStream(channels=outputs, callback=lambda o, n, t, status: callback(None, o, n, t, status), **kw)
    else:
        stream = sd.InputStream(channels=channels, callback=lambda m, n, t, status: callback(m, None, n, t, status), **kw)
    # Reset stale diagnostics while the new session is still unpublished.
    if out:
        h[2] = 0
        h[1] = h[0]
        h[3:8] = 0
        h[14], h[15], h[16], h[19] = 0, 48000, outputs, 0
    if inp:
        h[10] = 0
        h[9] = h[8]
        h[11], h[12], h[13] = 0, channels, 0
        h[17], h[18], h[22], h[25] = 48000, 0, 0, 0
        h[26:31] = 0
    try:
        if out:
            lag[0] = max(0, round(48000 * (stream.latency[1] if inp else stream.latency)))
        with stream:
            if not stream.active:
                raise RuntimeError('ASIO did not start')
            last[0] = time.monotonic()
            if out:
                h[2] = out
            if inp:
                h[10] = inp
            print('READY', flush=True)
            while not stop.wait(.2):
                if (out and int(h[2]) != out) or (inp and int(h[10]) != inp):
                    break
                if not stream.active or time.monotonic() - last[0] > 2.2:
                    raise RuntimeError('ASIO disconnected or stalled')
    except Exception:
        if not stop.is_set():
            if out and int(h[2]) in (0, out):
                h[3] = 0x80004005  # E_FAIL, like a failed WASAPI stream
            if inp and int(h[10]) in (0, inp):
                h[11] = 0x80004005
        raise
    finally:
        if out and int(h[2]) == out:
            h[2] = 0
        if inp and int(h[10]) == inp:
            h[10] = 0


def main():
    cfg = json.loads(base64.b64decode(sys.stdin.buffer.readline()))
    if cfg['size'] != 524544:
        raise ValueError('size')
    kernel = ct.WinDLL('kernel32', use_last_error=True)
    kernel.MapViewOfFile.restype = ct.c_void_p
    ptr = kernel.MapViewOfFile(ct.c_void_p(cfg['mapping']), 6, 0, 0, cfg['size'])
    if not ptr:
        raise ct.WinError(ct.get_last_error())
    mem = (ct.c_ubyte * cfg['size']).from_address(ptr)
    stop = threading.Event()

    def parent():
        sys.stdin.buffer.read()
        stop.set()
    threading.Thread(target=parent, daemon=True).start()
    try:
        (run_vst if cfg['kind']=='vst' else run_asio)(cfg, mem, stop)
    finally:
        h, _ = bridge(mem)
        if cfg['kind']=='vst':
            h[6] = 0
        else:
            if int(h[2]) == cfg['output']:
                h[2] = 0
            if int(h[10]) == cfg['input']:
                h[10] = 0


if __name__ == '__main__':
    main()
