"""Exercise the actual packaged stdio process and isolated, silent editor."""
import json
import math
import subprocess
import threading
import time


READ = frozenset("""
    status engine_status arrangement midi_notes midi_preview library_list library_analyze
    analyze_track list_imports analyze_import vocal_diagnose assistant_plan mix_overview mix_propose
    rack_catalog rack_get rack_preview mix_render mix_compare mix_match mix_discard
    vocal_notes vocal_preview project_overview project_versions
""".split())
EDIT = frozenset("""
    midi_apply library_import library_complete add_track set_track assistant_apply mix_apply mix_bus
    creative_draft seek undo redo vocal_apply mix_commit project_checkpoint project_copy
    project_restore project_switch
""".split())


def check_tools(tools):
    assert len(tools) == len(READ | EDIT) == 43
    actual = {t["name"]: t["annotations"]["readOnlyHint"] for t in tools}
    assert actual == {"hepai_" + name: name in READ for name in READ | EDIT}
    for t in tools:
        assert t["inputSchema"]["additionalProperties"] is False, t["name"]
        if t["name"] == "hepai_assistant_apply":
            schema = t["inputSchema"]
            assert {"all", "steps"} <= set(schema["properties"])
            assert set(schema["required"]) == {"session", "planId", "confirm"}


def check_metrics(meter):
    assert not meter["silent"] and meter["bandsDb"], meter
    assert all(math.isfinite(meter[k]) for k in ("lufs", "truePeakDb")), meter
    assert all(math.isfinite(x) for x in meter["bandsDb"].values()), meter


def same_render(measured, expected):
    check_metrics(measured)
    for k in ("lufs", "truePeakDb", "dynamicRangeDb"):
        assert abs(measured[k] - expected[k]) <= .06, (k, measured, expected)
    for k, value in expected["bandsDb"].items():
        assert abs(measured["bandsDb"][k] - value) <= .08, (k, measured, expected)


def check_mix(ok, denied, session, target, reference, dry, interval):
    """Run a real offline mix, then compare the rendered result after each history action."""
    row = dict(session=session, trackId=target)

    def render(stage, **extra):
        return ok("mix_render", **row, **interval, stage=stage, **extra)["metrics"]

    assert ok("status")["suggestedTrackId"] == target
    same_render(render("dry"), dry)
    current = ok("rack_get", **row)
    assert current["source"] == "dry" and current["volume"] == .72
    initial = render("track")
    check_metrics(initial)
    denied("rack_preview", **row, operations=[dict(op="add", type="eq", params={"path": 1})])
    denied("rack_preview", session=session, trackId=reference, operations=[dict(op="clear")])
    denied("mix_render", **row, stage="track", start=2, end=1)
    # Match the same two phrases. Even a rejected adjustment must carry the before/after scores.
    match = ok("mix_match", **row, referenceTrackId=reference, passes=2,
               sections=[dict(start=.25, end=2.25), dict(start=2.5, end=4.75)])
    assert len(match["sections"]) == 2
    for section in match["sections"]:
        assert len(section["scores"]) >= 2, section
        if section["accepted"]:
            assert section["finalScore"] < section["scores"][0], section
    if match["improved"]:
        assert match["acceptedSections"] >= 1 and match["planId"]
        assert ok("mix_discard", session=session, planId=match["planId"])["discarded"]
        denied("mix_commit", session=session, planId=match["planId"], confirm=True)
    else:
        assert not match["planId"] and match["reason"]
    # A local breath envelope and the rack must commit in a single undoable operation.
    gain = ok("vocal_preview", **row, revision=current["revision"],
              edits=[dict(kind="gain", start=.65, end=.83, gainDb=-5, fadeMs=19)])
    ops = [dict(op="clear"), dict(op="add", type="parametric", params=dict(freq=1272, gain=2.5, q=1)),
           dict(op="add", type="eq"), dict(op="move", index=1, to=0),
           dict(op="set", index=0, enabled=True, params=dict(high=1.5, low=0, mid=2, freq=3180, q=1.2)),
           dict(op="strip", volume=.94)]
    candidate = ok("rack_preview", **row, revision=current["revision"],
                   basePlanId=gain["planId"], operations=ops)
    plan = dict(planId=candidate["planId"])
    assert {"automation", "rack", "volume"} <= set(candidate["changed"])
    assert [d["type"] for d in candidate["rack"]["devices"]] == ["eq", "parametric"]
    assert ok("rack_get", **row, **plan)["rack"] == candidate["rack"]
    comparison = ok("mix_compare", **row, **interval, **plan,
                    referenceTrackId=reference, includeMix=True)
    same_render(comparison["before"], initial)
    check_metrics(comparison["reference"])
    assert comparison["afterMinusReference"]["meanBandErrorDb"] >= 0
    assert comparison["change"]["lufs"] > .5, comparison
    wet, master = comparison["after"], comparison["mix"]["after"]
    assert master["guidesExcluded"] and master["targetRouted"]
    assert abs(master["lufs"] - wet["lufs"]) > .05 and master["widthPct"] > 0
    assert master["truePeakDb"] <= master["ceilingDb"] + .1, master
    same_render(render("mix", **plan), master)
    assert ok("status")["revision"] == current["revision"]
    assert ok("rack_get", **row)["volume"] == current["volume"]
    denied("mix_commit", session=session, **plan, confirm=False)
    result = ok("mix_commit", session=session, **plan, confirm=True)
    assert result["applied"] and result["revision"] > current["revision"]
    verification = result["verification"]
    assert verification["status"] == "verified", verification
    assert verification["master"]["matches"] is True, verification
    assert verification["tracks"][0]["matches"] is True, verification
    assert ok("status")["canUndo"] and ok("rack_get", **row)["rack"] == candidate["rack"]
    denied("mix_commit", session=session, **plan, confirm=True)
    same_render(render("track"), wet)
    same_render(render("mix"), master)
    same_render(render("dry"), dry)
    undone = ok("undo", session=session)
    assert undone["undone"] and undone["canRedo"]
    assert ok("rack_get", **row)["source"] == current["source"]
    same_render(render("track"), initial)
    redone = ok("redo", session=session)
    assert redone["redone"] and redone["canUndo"]
    same_render(render("track"), wet)
    assert ok("undo", session=session)["undone"]
    same_render(render("track"), initial)
    last = ok("status")
    assert last["offlineJob"] is None and not last["playing"] and not last["recording"]


def probe_mcp(exe, app, env):
    with subprocess.Popen([str(exe), "--mcp", "--window", str(app.pid)], cwd=exe.parent, env=env,
                          creationflags=subprocess.CREATE_NO_WINDOW, stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          encoding="utf-8", errors="strict") as proc:
        timer = threading.Timer(115, proc.kill)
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

        def call(tool, **values):
            result = send("tools/call", dict(name="hepai_" + tool, arguments=values))
            data = result["structuredContent"]
            assert result["content"][0]["type"] == "text"
            assert json.loads(result["content"][0]["text"]) == data
            return result

        def ok(tool, **values):
            result = call(tool, **values)
            assert not result["isError"], (tool, str(result)[:300])
            return result["structuredContent"]

        def denied(tool, code=None, **values):
            result = call(tool, **values)
            data = result["structuredContent"]
            assert result["isError"] and data["code"] and data["message"], (tool, str(result)[:240])
            if code:
                assert data["code"] == code, (tool, data)
            return data

        def wait_for_mode(mode, seconds):
            deadline = time.monotonic() + seconds
            while True:
                result = call("status")
                data = result["structuredContent"]
                if mode is None:
                    if result["isError"] and data["code"] in ("window_unavailable", "not_connected"):
                        return data
                elif not result["isError"] and data["mode"] == mode:
                    return data
                if app.poll() is not None or time.monotonic() > deadline:
                    raise RuntimeError("MCP 未切换到预期权限 " + str(mode) + " " + str(data)[:260])
                time.sleep(.12)

        try:
            info = send("initialize", dict(protocolVersion="2025-11-25", capabilities={},
                                           clientInfo=dict(name="local-smoke", version="1.0")))
            assert info["serverInfo"] == {"name": "hepai", "version": "7.1.0"}
            send("notifications/initialized", {}, True)
            check_tools(send("tools/list", {})["tools"])
            status = wait_for_mode("read", 35)
            assert status["version"] == "7.1.0" and status["transport"]["protocol"] == 71
            transport = status["transport"]
            assert transport["windowPid"] == app.pid and not transport["clientNeedsRefresh"]
            assert not transport["editorNeedsUpdate"] and not status["followTabs"]
            assert len(status["tracks"]) == 3 and status["takeCount"] == 1
            target, = status["leadTrackIds"]
            reference, = status["referenceTrackIds"]
            assert status["suggestedTrackId"] == target and status["tracks"][1]["takeSerial"] == 5
            assert status["tracks"][2]["mute"] and not status["tracks"][2]["routed"]
            old = status["session"]
            row = dict(session=old, trackId=target)
            assert ok("engine_status", session=old)["sampleRate"] > 0
            assert ok("arrangement", session=old)["ppq"] == 480
            spec = dict(operation="create", bars=1, notes=[dict(p=60, t=0, d=120, v=80)])
            probe = ok("midi_preview", session=old, **spec)
            denied("midi_apply", "read_only", session=old, planId=probe["planId"], confirm=True)
            denied("seek", "read_only", seconds=0, session=old)
            denied("assistant_apply", "read_only", session=old, planId="expired", confirm=True, all=True)
            denied("assistant_plan", **row, request="靠前", path="forbidden")
            assert "lead" in ok("mix_overview", session=old)["buses"]["groups"]
            denied("mix_bus", "read_only", session=old, group="lead", level=-1)
            project = ok("project_overview", session=old)
            assert project["revision"] == status["revision"] and project["targets"]["total"] == 0
            denied("project_checkpoint", "read_only", session=old, revision=project["revision"],
                   expected=project["expected"], name="隔离测试", confirm=True)
            catalog = ok("rack_catalog", session=old)
            assert catalog["total"] >= 35 and catalog["maxDevices"] == 16
            assert {"eq", "parametric"} <= {device["type"] for device in catalog["types"]}
            assert any(p["key"] == "gain" for p in ok("rack_catalog", session=old, type="parametric")["params"])
            interval = dict(start=.25, end=4.75)
            dry = ok("mix_render", **row, **interval, stage="dry")["metrics"]
            check_metrics(dry)
            readonly = ok("rack_preview", **row, operations=[dict(op="strip", volume=.95)])
            error = denied("mix_commit", "read_only", session=old, planId=readonly["planId"], confirm=True)
            assert error["writeState"] == "not_sent" and not error["retryable"]
            assert ok("status")["revision"] == status["revision"]
            # This is the isolated editor's signal to replace the read-only grant.
            source = ok("list_imports")["imports"][0]
            session = wait_for_mode("edit", 6)["session"]
            assert session != old
            denied("midi_apply", session=session, planId=probe["planId"], confirm=True)
            denied("mix_commit", session=session, planId=readonly["planId"], confirm=True)
            plan = ok("midi_preview", session=session, **spec)
            result = ok("midi_apply", session=session, planId=plan["planId"], confirm=True)
            assert ok("midi_notes", session=session, trackId=result["track"]["trackId"])["notes"] == spec["notes"]
            denied("midi_apply", session=session, planId=plan["planId"], confirm=True)
            assert ok("undo", session=session)["undone"]
            for _ in range(16):
                assert ok("status")["session"] == session
            denied("seek", seconds=0, session=old)
            check_mix(ok, denied, session, target, reference, dry, interval)
            denied("library_import", session=session, path="forbidden")
            song = ok("library_import", session=session, importId=source["importId"])
            assert ok("library_list")["total"] == 1
            preview = ok("library_analyze", songId=song["songId"])
            assert preview["fill"]["bpm"] == 120 and "lyrics" not in preview
            result = ok("library_complete", session=session, songId=song["songId"],
                        revision=preview["revision"], artist="合拍测试")
            assert result["artist"] == "合拍测试" and result["bpm"] == 120
            wait_for_mode(None, 5)
            print("MCP stdio: 43 tool schemas, grants, MIDI, dry render, phrase matching, vocal + rack "
                  "preview, A/B against guide and master, commit, remeasure, undo/redo and library passed")
        finally:
            timer.cancel()
            if proc.poll() is None:
                proc.stdin.close()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
