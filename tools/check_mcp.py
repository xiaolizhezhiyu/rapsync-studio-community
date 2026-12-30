"""Exercise the actual packaged stdio process and isolated, silent editor."""
import json
import subprocess
import threading
import time


def probe_mcp(exe, app, env):
    with subprocess.Popen([str(exe), "--mcp"], cwd=exe.parent, env=env,
                          creationflags=subprocess.CREATE_NO_WINDOW, stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          encoding="utf-8", errors="strict") as proc:
        timer = threading.Timer(35, proc.kill)
        timer.start()
        sequence = 0

        def send(method, params, notify=False):
            nonlocal sequence
            sequence += 1
            request = dict(jsonrpc="2.0", method=method, params=params)
            if not notify:
                request["id"] = sequence
            proc.stdin.write(json.dumps(request, ensure_ascii=False) + "\n")
            proc.stdin.flush()
            if notify:
                return
            line = proc.stdout.readline()
            if not line:
                raise RuntimeError("MCP stdio unexpectedly closed: " + str(proc.poll()))
            response = json.loads(line)
            assert response.get("id") == sequence and "result" in response, str(response)[:200]
            return response["result"]

        def call(name, **values):
            return send("tools/call", dict(name="hepai_" + name, arguments=values))

        def ok(name, **values):
            result = call(name, **values)
            assert not result["isError"], str(result)[:250]
            return result["structuredContent"]

        try:
            info = send("initialize", dict(protocolVersion="2025-11-25", capabilities={},
                                           clientInfo=dict(name="local-smoke", version="1.0")))
            assert info["serverInfo"]["name"] == "hepai"
            send("notifications/initialized", {}, True)
            tools = send("tools/list", {})["tools"]
            assert len(tools) == 25
            capabilities = {t["name"]: t["annotations"]["readOnlyHint"] for t in tools}
            assert capabilities["hepai_vocal_diagnose"] and capabilities["hepai_assistant_plan"]
            assert not capabilities["hepai_assistant_apply"]
            deadline = time.monotonic() + 20
            while True:
                status = call("status")
                if not status["isError"]:
                    break
                if app.poll() is not None or time.monotonic() > deadline:
                    raise RuntimeError("MCP 连接失败 " + str(status)[:220])
                time.sleep(.15)
            status = status["structuredContent"]
            assert status["mode"] == "read" and status["tracks"]
            assert ok("engine_status",session=status["session"])["sampleRate"] > 0
            assert ok("arrangement",session=status["session"])["ppq"] == 480
            spec=dict(operation="create",bars=1,notes=[dict(p=60,t=0,d=120,v=80)])
            probe=ok("midi_preview",session=status["session"],**spec)
            assert call("midi_apply",session=status["session"],planId=probe["planId"],confirm=True)["isError"]
            assert call("seek", seconds=0, session=status["session"])["isError"]
            assert call("assistant_apply", session=status["session"], planId="expired", confirm=True, steps=[1])["isError"]
            assert call("assistant_plan", session=status["session"], trackId=1, request="靠前", path="forbidden")["isError"]
            overview = ok("mix_overview", session=status["session"])
            assert "lead" in overview["buses"]["groups"]
            assert call("mix_bus", session=status["session"], group="lead", level=-1)["isError"]
            source = ok("list_imports")["imports"][0]
            time.sleep(.4)
            session = ok("status")["session"]
            assert session != status["session"]
            assert call("midi_apply",session=session,planId=probe["planId"],confirm=True)["isError"]
            plan=ok("midi_preview",session=session,**spec)
            result=ok("midi_apply",session=session,planId=plan["planId"],confirm=True)
            assert ok("midi_notes",session=session,trackId=result["track"]["trackId"])["notes"] == spec["notes"]
            assert call("midi_apply",session=session,planId=plan["planId"],confirm=True)["isError"]
            assert ok("undo",session=session)["undone"]
            for _ in range(16):
                assert ok("status")["session"] == session
            assert call("seek", seconds=0, session=status["session"])["isError"]
            assert call("library_import", session=session, path="forbidden")["isError"]
            song = ok("library_import", session=session, importId=source["importId"])
            assert ok("library_list")["total"] == 1
            preview = ok("library_analyze", songId=song["songId"])
            assert preview["fill"]["bpm"] == 120 and "lyrics" not in preview
            result = ok("library_complete", session=session, songId=song["songId"],
                        revision=preview["revision"], artist="合拍测试")
            assert result["artist"] == "合拍测试" and result["bpm"] == 120
            time.sleep(.55)
            assert call("status")["isError"]
            print("MCP stdio: 25 tools, MIDI preview, commit, undo, read-only, revoked session, library preview and write-back passed")
        finally:
            timer.cancel()
            if proc.poll() is None:
                proc.stdin.close()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
