# pyright: reportUnknownMemberType=false, reportUnknownVariableType=false

import os
from pathlib import Path
from typing import cast

import pytest
from fastapi.testclient import TestClient

from windcode.sessions import SessionStore
from windcode.web.app import create_web_app
from windcode.web.runtime import ActiveSessionRun, WebRuntimeManager
from windcode.web.ws.terminal import build_pty_env


def test_session_ws_ping_pong_and_sync_state_snapshot(tmp_path: Path) -> None:
    workspace = tmp_path / "project"
    workspace.mkdir()
    state_root = tmp_path / "state"
    SessionStore.create(state_root / "sessions", "sess-1")
    app = create_web_app(
        initial_workspace=workspace,
        web_root=tmp_path / "web",
        state_root=state_root,
    )

    with TestClient(app) as client:
        workspace_id = client.get("/api/v1/workspaces").json()["selected"]
        # Seed a pending approval snapshot directly via runtime to verify sync_state recovery.
        with client.websocket_connect(
            f"/api/v1/ws/sessions/sess-1?workspace_id={workspace_id}",
            headers={"origin": "http://localhost:8765"},
        ) as ws:
            initial = ws.receive_json()
            assert initial["type"] == "state_snapshot"
            assert initial["payload"]["session_id"] == "sess-1"
            assert initial["payload"]["status"] == "idle"

            ws.send_json({"type": "ping"})
            assert ws.receive_json() == {"type": "pong"}

            ws.send_json({"type": "sync_state"})
            synced = ws.receive_json()
            assert synced["type"] == "state_snapshot"
            assert synced["payload"]["pending_approvals"] == []


@pytest.mark.asyncio
async def test_workspace_runtime_state_snapshot_tracks_pending_and_queue(tmp_path: Path) -> None:
    workspace = tmp_path / "project"
    workspace.mkdir()
    app = create_web_app(
        initial_workspace=workspace,
        web_root=tmp_path / "web",
        state_root=tmp_path / "state",
    )
    manager = cast(WebRuntimeManager, app.state.runtime)
    runtime = await manager.get()
    try:
        fake_handle = cast(object, _FakeHandle())
        active = ActiveSessionRun(
            session_id="s1",
            run_id="r1",
            handle=fake_handle,  # type: ignore[arg-type]
            status="waiting_plan",
            pending_plans={"req1": {"request_id": "req1", "title": "Plan"}},
            context_usage={"used_tokens": 1200, "max_tokens": 10000},
        )
        runtime.session_runs["s1"] = active
        snap = runtime.state_snapshot("s1")
        assert snap["status"] == "waiting_plan"
        assert len(cast(list[object], snap["pending_plans"])) == 1
        assert cast(dict[str, object], snap["context_usage"])["used_tokens"] == 1200
    finally:
        await manager.close()


class _FakeMode:
    value = "plan"


class _FakeHandle:
    permission_mode = _FakeMode()

    def subagent_snapshots(self) -> tuple[dict[str, object], ...]:
        return ()


def test_build_pty_env_overrides_dumb_term(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TERM", "dumb")
    monkeypatch.setenv("COLORTERM", "")
    monkeypatch.delenv("LANG", raising=False)

    env = build_pty_env()

    assert env["TERM"] == "xterm-256color"
    assert env["COLORTERM"] == "truecolor"
    assert env["TERM_PROGRAM"] == "windcode"
    assert env["LANG"] == "en_US.UTF-8"


@pytest.mark.skipif(os.name != "posix", reason="POSIX PTY test")
def test_terminal_ws_connects_and_closes_cleanly(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("TERM", "dumb")
    monkeypatch.setenv("SHELL", "/bin/sh")
    workspace = tmp_path / "project"
    workspace.mkdir()
    app = create_web_app(
        initial_workspace=workspace,
        web_root=tmp_path / "web",
        state_root=tmp_path / "state",
    )
    with TestClient(app) as client:
        workspace_id = client.get("/api/v1/workspaces").json()["selected"]
        with client.websocket_connect(
            f"/api/v1/ws/terminal?workspace_id={workspace_id}&cols=80&rows=24",
            headers={"origin": "http://localhost:8765"},
        ) as ws:
            ws.send_json({"type": "resize", "cols": 100, "rows": 32})
            ws.send_json({"type": "input", "data": "printf 'TERM=%s\\n' \"$TERM\"; exit\n"})
            chunks: list[str] = []
            for _ in range(30):
                msg = ws.receive_json()
                if msg.get("type") == "output" and isinstance(msg.get("data"), str):
                    chunks.append(msg["data"])
                if msg.get("type") == "exit":
                    break
            output = "".join(chunks)
            assert "TERM=xterm-256color" in output
            assert "TERM=dumb" not in output
