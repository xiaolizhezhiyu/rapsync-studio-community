"""Exercise real 7.1 stdio, named pipes and a disposable local WebView2 page.
Run with python tests/mcp-transport71.py on Windows. No app profile is loaded.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"


def compile_probe(work):
    csc = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    sdk = ROOT / "desktop/webview2"
    libs = [sdk / "lib/net462" / ("Microsoft.Web.WebView2." + kind + ".dll") for kind in ("Core", "WinForms")]
    for binary in libs + [sdk / "runtimes/win-x64/native/WebView2Loader.dll"]:
        shutil.copy2(binary, work / binary.name)
    exe = work / "RapSyncTransportProbe71.exe"
    source = (SRC / "files.js").read_text(encoding="utf-8")
    (work / "delay71.js").write_text(
        source[source.index("const delayTask="):source.index("const crcTable=")], encoding="utf-8")
    subprocess.run([str(csc), "/nologo", "/optimize+", "/platform:x64", "/codepage:65001",
                    "/main:McpProbe71", "/reference:System.Web.Extensions.dll", "/out:" + str(exe),
                    *("/reference:" + str(p) for p in libs), *map(str, sorted(SRC.glob("*.cs"))),
                    str(ROOT / "tests/McpTransport71.cs")], check=True, cwd=work)
    return exe


class Process:
    def __init__(self, exe, *args):
        self.p = subprocess.Popen([str(exe), *args], cwd=exe.parent, stdin=subprocess.PIPE,
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding="utf-8",
                                  creationflags=subprocess.CREATE_NO_WINDOW)
        self.timeout = threading.Timer(55, self.p.kill)
        self.timeout.start()
        self.seq = 0

    def write(self, msg):
        self.p.stdin.write(msg + "\n")
        self.p.stdin.flush()

    def line(self):
        text = self.p.stdout.readline().strip()
        if not text:
            raise RuntimeError("probe exited unexpectedly: " + self.p.stderr.read()[-1300:])
        return text

    def command(self, cmd):
        self.write(cmd)
        return self.line()

    def rpc(self, method, params=None):
        self.seq += 1
        self.write(json.dumps(dict(jsonrpc="2.0", method=method, params=params or {}, id=self.seq),
                              ensure_ascii=False))
        return self.seq

    def result(self, i):
        res = json.loads(self.line())
        assert res["id"] == i and res["jsonrpc"] == "2.0", str(res)[:200]
        return res["result"]

    def start(self):
        res = self.result(self.rpc("initialize", dict(protocolVersion="2025-11-25")))
        assert res["serverInfo"] == dict(name="hepai", version="7.1.0")
        self.write('{"jsonrpc":"2.0","method":"notifications/initialized"}')

    def call(self, tool, **args):
        return self.rpc("tools/call", dict(name="hepai_" + tool, arguments=args))

    def reply(self, i, expected=None):
        res = self.result(i)
        assert res["isError"] is (expected is not None), str(res)[:350]
        data = res["structuredContent"]
        assert json.loads(res["content"][0]["text"]) == data
        if expected is not None:
            assert data["code"] == expected, data
        return data

    def run(self, tool, expected=None, **args):
        return self.reply(self.call(tool, **args), expected)

    def close(self):
        try:
            if not self.p.poll():
                self.p.stdin.close()
            self.p.wait(timeout=4)
        except (BrokenPipeError, subprocess.TimeoutExpired):
            self.p.kill()
            self.p.wait(timeout=4)
        finally:
            self.timeout.cancel()
            self.p.stdout.close()
            self.p.stderr.close()


def check(exe):
    pool = []

    def open_one(*args):
        proc = Process(exe, *args)
        pool.append(proc)
        return proc

    def legacy(pid, tool):
        res = subprocess.check_output([str(exe), "legacy", str(pid), tool], cwd=exe.parent,
                                      creationflags=subprocess.CREATE_NO_WINDOW, encoding="utf-8", timeout=8)
        return json.loads(res)

    try:
        client = open_one("--mcp")
        client.start()
        catalog = client.result(client.rpc("tools/list"))["tools"]
        names = {t["name"]: t for t in catalog}
        assert len(catalog) == len(names)
        dual = names["hepai_assistant_apply"]["inputSchema"]
        assert "steps" not in dual["required"] and "all" in dual["properties"]
        assert all({"session", "planId", "confirm"}.issubset(names[k]["inputSchema"]["required"])
                   for k in ("hepai_vocal_apply", "hepai_mix_commit", "hepai_assistant_apply"))
        # Malformed input must not break subsequent calls or activate an editor.
        assert json.loads(client.command("bad JSON"))["error"]["code"] == -32700
        assert json.loads(client.command("x" * 131100))["error"]["code"] == -32600
        assert client.result(client.rpc("ping")) == {}
        client.run("status", "not_connected")
        host = open_one("host")
        assert host.line() == "read probe-1"
        first = client.run("status")
        assert first["transport"]["windowPid"] == host.p.pid and first["transport"]["protocol"] == 71
        assert not first["transport"]["clientNeedsRefresh"]
        assert legacy(host.p.pid, "hepai_status")["data"]["transport"]["clientNeedsRefresh"]
        assert legacy(host.p.pid, "hepai_nonexistent")["data"]["code"] == "invalid_request"
        # All read/write annotations must agree with the host permission gate.
        # The synthetic editor only counts dispatched operations.
        for tool, entry in names.items():
            read = entry["annotations"]["readOnlyHint"]
            data = client.run(tool[len("hepai_"):], None if read else "read_only", session="probe-1")
            assert data.get("writes", 0) == 0
        assert host.command("edit") == "edit probe-2"
        client.run("mix_commit", "stale_session", session="probe-1")
        assert client.run("rack_preview", session="probe-2", value="响" * 22000)["chars"] == 22000
        too_big = client.call("rack_preview", session="probe-2", value="z" * 70000)
        error = json.loads(client.line())
        assert error["id"] == too_big and error["error"]["code"] == -32602
        # A long operation leaves the status path responsive on this connection
        # and every other proxy. No conflicting writes reach the editor.
        second = open_one("--mcp", "--window", str(host.p.pid))
        second.start()
        held = client.call("mix_match", session="probe-2", probe="hold")
        assert host.line().startswith("held ")
        assert client.result(client.rpc("ping")) == {}
        assert client.run("status")["transport"]["activeTool"] == "hepai_mix_match"
        assert second.run("status")["transport"]["processing"]
        for proxy in (client, second):
            assert proxy.run("mix_commit", "bridge_busy", session="probe-2")["writeState"] == "not_sent"
        assert host.command("release") == "released"
        assert client.reply(held)["writes"] == 0
        assert client.run("mix_commit", session="probe-2")["writes"] == 1
        held = client.call("mix_render", session="probe-2", probe="hold")
        assert host.line().startswith("held ")
        assert host.command("read") == "read probe-3"
        client.reply(held, "grant_changed")
        assert host.command("release") == "released"
        assert client.run("status")["session"] == "probe-3"
        assert host.command("edit") == "edit probe-4"
        assert client.run("project_switch", session="probe-4")["session"] == "probe-5"
        client.run("mix_commit", "stale_session", session="probe-4")
        # Lose the connection after dispatch. The failed request must not be replayed.
        drop = client.call("mix_commit", session="probe-5", probe="drop")
        assert host.line() == "off probe-6"
        unknown = client.reply(drop, "write_state_unknown")
        assert unknown["writeState"] == "unknown" and not unknown["retryable"]
        second.run("status", "window_unavailable")
        assert host.command("edit") == "edit probe-7"
        assert client.run("status")["writes"] == 3
        other = open_one("host")
        assert other.line() == "read probe-1"
        client.run("status", "multiple_windows")
        assert second.run("status")["session"] == "probe-7"
        assert host.command("off") == "off probe-8"
        second.run("status", "window_unavailable")
        assert client.run("status")["transport"]["windowPid"] == other.p.pid
        for _ in range(45):
            assert client.run("status")["session"] == "probe-1"
        print("MCP transport OK |", len(catalog), "tools | grants, concurrency, reconnect, no replay and pinned windows")
    finally:
        for proc in reversed(pool):
            proc.close()


def main():
    if os.name != "nt":
        raise RuntimeError("Windows x64 and WebView2 are required")
    with tempfile.TemporaryDirectory(prefix="RapSync-mcp71-", ignore_cleanup_errors=True) as tmp:
        exe = compile_probe(Path(tmp))
        if "--surface-only" not in sys.argv:
            check(exe)
        if "--transport-only" not in sys.argv:
            result = subprocess.run([str(exe), "surface"], capture_output=True, encoding="utf-8",
                                    creationflags=subprocess.CREATE_NO_WINDOW, timeout=40, cwd=exe.parent)
            assert result.returncode == 0 and "restored 3" in result.stdout, result.stderr[-1200:]
            print("WebView2 restore OK | 3 minimize/restore cycles | document, frame colour and coordinates")
            print(result.stdout.splitlines()[0])
            time.sleep(.65)


if __name__ == "__main__":
    main()
