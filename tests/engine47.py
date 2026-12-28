"""In-memory ASIO contract tests. The real sounddevice module is never imported."""
from contextlib import redirect_stdout
from importlib.util import module_from_spec, spec_from_file_location
from io import StringIO
import os
from pathlib import Path
import re
import sys
import unittest
from unittest.mock import patch
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
spec = spec_from_file_location("engine47_fixture", ROOT / "tools" / "engine_worker.py")
audio = module_from_spec(spec)
with patch.dict(os.environ, LOCALAPPDATA=str(ROOT / "tests" / "absent-engine-fixture")), patch.object(sys, "path", list(sys.path)):
    spec.loader.exec_module(audio)
FULL = (1 << 32) - 1


class RingTests(unittest.TestCase):
    def setUp(self):
        self.mem = bytearray(524544)
        self.h, (self.play, self.record) = audio.bridge(self.mem)
        self.h[2], self.h[10] = 42, 17
        self.process = audio.asio_callback(self.mem, 17, 42, [96])

    def render(self, n, inputs=None, channels=2, status=False):
        dst = np.full((n, channels), np.nan, dtype=np.float32)
        self.process(inputs, dst, n, None, status)
        self.assertTrue(np.isfinite(dst).all())
        return dst

    def test_cpp_layout(self):
        src = (ROOT / "src" / "WindowsAudio.cpp").read_text("utf-8")
        fields = re.search(r"enum Index\s*\{([^}]+)\}", src).group(1)
        self.assertEqual([s.strip() for s in fields.split(",")],
                         ("OUT_WRITE OUT_READ OUT_SESSION OUT_ERROR OUT_SIGNAL OUT_PEAK XRUNS PADDING "
                          "IN_WRITE IN_READ IN_SESSION IN_ERROR IN_CHANNELS IN_FRAMES OUT_FRAMES MIX_RATE "
                          "MIX_CHANNELS IN_RATE IN_DROPS OUT_LAG MONITOR MONITOR_MODE IN_PEAK CLOCK_TICKS "
                          "TUNED_MONITOR IN_DISCONTINUITIES MONITOR_QUEUE TUNED_QUEUE "
                          "MONITOR_RESYNCS TUNED_RESYNCS INPUT_PACKET").split())
        self.assertEqual(self.play.shape, (32768, 2))
        self.assertEqual(self.record.ctypes.data - self.h.ctypes.data, 256 + 32768 * 8)
        with self.assertRaises(ValueError):
            audio.bridge(bytearray(524543))

    def test_wrap_and_short_tail(self):
        start = (1 << 32) - 127
        self.h[1], self.h[0] = start, 373
        self.h[4], self.h[14], self.h[6] = FULL, FULL, FULL
        signal = np.arange(1000, dtype=np.float32).reshape(500, 2) / 1000
        audio.write(self.play, start, signal)
        self.assertTrue(np.allclose(self.render(256), signal[:256]))
        self.assertEqual(int(self.h[1]), 129)
        self.assertEqual((int(self.h[7]), int(self.h[19])), (96, 596))
        dst = self.render(256)
        self.assertTrue(np.allclose(dst[:244], signal[256:]) and not dst[244:].any())
        self.assertEqual([int(self.h[i]) for i in (1, 4, 14, 6)], [373, 499, 499, 0])
        self.h[0] += 128
        self.assertFalse(self.render(128).any())  # re-prime after underrun
        self.assertEqual(int(self.h[1]), 373)

    def test_mono_capture_wrap_and_overrun(self):
        self.h[8] = self.h[9] = FULL - 19
        source = np.full((128, 1), .25, np.float32)
        self.render(128, source)
        self.assertTrue((audio.ring(self.record, FULL - 19, 128) == .25).all())
        self.assertEqual([int(self.h[i]) for i in (8, 9, 13, 22)], [108, FULL - 19, 128, 2500])
        self.h[9] = (108 - audio.SIZE) & FULL
        self.h[18] = FULL - 10
        self.render(128, source * -1)
        self.assertEqual(int(self.h[8]), 108)
        self.assertEqual(int(self.h[18]), 117)
        self.assertEqual(int(self.h[13]), 128)
        self.assertTrue((audio.ring(self.record, FULL - 19, 128) == .25).all())

    def test_monitor_does_not_count_as_backing(self):
        source = np.empty((64, 2), np.float32)
        source[:, 0], source[:, 1] = .5, -.25
        self.h[20] = 500
        for mode, expected in enumerate(((.0625, .0625), (.25, .25), (-.125, -.125), (.25, -.125))):
            self.h[21] = mode
            self.assertTrue(np.allclose(self.render(64, source), expected))
        self.assertTrue(np.allclose(self.render(64, source, 1), .0625))
        self.assertEqual([int(self.h[i]) for i in (4, 5, 14)], [0, 0, 0])
        self.h[20] = FULL  # signed negative gain means mute
        self.assertFalse(self.render(64, source).any())
        self.h[20], self.h[21] = 1000, 2
        self.assertTrue(np.allclose(self.render(64, source[:, :1]), .5))

    def test_one_dimensional_mono_and_session_isolation(self):
        h = self.h
        h[20] = 1000
        dst = np.empty(256, dtype=np.float32)
        self.process(np.full(256, .25, np.float32), dst, 256, None, False)
        self.assertTrue(np.allclose(dst, .25))
        self.assertTrue(np.allclose(self.record[:256], .25))
        output_only = audio.asio_callback(self.mem, 0, 42, [128])
        before = int(h[8])
        output_only(np.full((128, 2), .5, np.float32), dst, 128, None, False)
        self.assertEqual(int(h[8]), before)
        self.assertFalse(dst[:128].any())
        input_only = audio.asio_callback(self.mem, 17, 0, [0])
        h[0] = 1024
        cursor = int(h[1])
        input_only(np.zeros((64, 1), np.float32), None, 64, None, False)
        self.assertEqual(int(h[1]), cursor)
        self.assertEqual(int(h[8]), before + 64)
        self.assertEqual(int(h[30]), 64)

    def test_capture_and_render_driver_flags_are_independent(self):
        from types import SimpleNamespace
        flags = SimpleNamespace(input_overflow=True, input_underflow=False,
                                output_overflow=False, output_underflow=False)
        self.h[0] = 2048
        mic = np.zeros((128, 1), np.float32)
        self.render(128, mic, 2, flags)
        self.assertEqual((int(self.h[25]), int(self.h[6]), int(self.h[18])), (1, 0, 0))
        flags.input_overflow, flags.output_underflow = False, True
        self.render(128, mic, 2, flags)
        self.assertEqual((int(self.h[25]), int(self.h[6]), int(self.h[18])), (1, 1, 0))

    def test_stale_or_invalid_cursor(self):
        self.play.fill(.75)
        self.h[1], self.h[0] = 9999, 9900
        self.assertFalse(self.render(128).any())
        self.assertEqual(int(self.h[1]), 9900)
        self.h[0] = 18000
        self.assertTrue(np.allclose(self.render(256), .75))
        self.assertEqual(int(self.h[1]), 18000 - 1440 + 256)
        self.assertEqual(int(self.h[19]), 1440 + 96)
        self.assertEqual(int(self.h[6]), 2)
        self.h[2] = 99
        snapshot = self.h.copy()
        self.assertFalse(self.render(64, np.zeros((64, 1))).any())
        self.assertTrue(np.array_equal(snapshot, self.h))

    def test_nonfinite_multichannel_empty_and_large(self):
        self.h[0] = 500
        self.play[:500] = (.5, -.25)
        self.play[0] = (np.nan, np.inf)
        mic = np.zeros((128, 4), np.float32)
        mic[0] = [-np.inf, np.nan, 1, 1]
        dst = self.render(128, mic, 4, True)
        self.assertFalse(dst[0].any() or dst[:, 2:].any())
        self.assertTrue(np.isfinite(self.record[:128]).all())
        self.assertTrue(np.isnan(mic[0, 1]))  # callback never writes to mic
        self.assertEqual(int(self.h[6]), 1)
        self.assertTrue(np.allclose(self.render(64, None, 1), .125))
        self.render(0)
        self.assertFalse(self.render(audio.SIZE + 1).any())
        self.assertEqual(int(self.h[0]), int(self.h[1]))
        self.assertEqual(int(self.h[19]), 0)


class FakeDriver:
    def __init__(self, cfg):
        self.cfg = cfg
        self.active = True
        self.closed = False
        self.latency = (.001, .002) if isinstance(cfg["channels"], tuple) else .002

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.active = False
        self.closed = True


class FakeSoundDevice:
    def __init__(self, inputs=1, outputs=1):
        self.options = dict(index=5, name="Fixture", hostapi=1, max_input_channels=inputs, max_output_channels=outputs)
        self.stream = None

    def query_devices(self):
        return [self.options]

    def query_hostapis(self, index):
        return {"name": "ASIO"}

    def Stream(self, **cfg):
        self.stream = FakeDriver(cfg)
        return self.stream

    InputStream = OutputStream = Stream


class SessionTests(unittest.TestCase):
    def launch(self, inp=17, out=42, broken=None, device=None):
        mem = bytearray(524544)
        h, _ = audio.bridge(mem)
        h[20] = 475
        sd = device or FakeSoundDevice()
        stamp = [0.]
        checks = self

        class Stop:
            def wait(self, delay):
                checks.assertEqual((int(h[10]), int(h[2])), (inp, out))
                checks.assertEqual((int(h[12]), int(h[16])), (int(bool(inp)), int(bool(out))))
                checks.assertEqual(int(h[20]), 475)
                if broken == "lost":
                    sd.stream.active = False
                if broken == "stalled":
                    stamp[0] += 3
                return not broken

            def is_set(self):
                return not broken

        cfg = dict(input=inp, output=out, driver=" fixTURE ")
        output = StringIO()
        with patch.dict(sys.modules, sounddevice=sd), patch.dict(os.environ), \
                patch.object(audio.time, "monotonic", side_effect=lambda: stamp[0]), redirect_stdout(output):
            if broken:
                with self.assertRaisesRegex(RuntimeError, "disconnected"):
                    audio.run_asio(cfg, mem, Stop())
            else:
                audio.run_asio(cfg, mem, Stop())
        self.assertEqual(output.getvalue().strip(), "READY")
        self.assertTrue(sd.stream.closed)
        self.assertEqual((int(h[2]), int(h[10])), (0, 0))
        self.assertEqual((bool(h[3]), bool(h[11])), (bool(broken and out), bool(broken and inp)))
        return sd.stream.cfg["channels"]

    def test_duplex_and_one_sided(self):
        self.assertEqual(self.launch(), (1, 1))
        self.assertEqual(self.launch(inp=0), 1)
        self.assertEqual(self.launch(out=0), 1)
        with self.assertRaisesRegex(ValueError, "device channels"):
            self.launch(device=FakeSoundDevice(outputs=0))

    def test_driver_lost_and_watchdog(self):
        self.launch(broken="lost")
        self.launch(broken="stalled")
        self.launch(broken="lost", inp=0)


if __name__ == "__main__":
    unittest.main()
