# pyright: reportUnknownArgumentType=false, reportUnknownMemberType=false, reportUnknownVariableType=false

import json
from pathlib import Path

from fastapi.testclient import TestClient

from windcode.domain.messages import Message, Role, TextBlock, message_to_dict
from windcode.sessions import SessionStore
from windcode.web.app import create_web_app


def test_web_memory_crud_consolidate_search_and_traces(tmp_path: Path) -> None:
    workspace = tmp_path / "project"
    workspace.mkdir()
    state_root = tmp_path / "state"
    sessions_root = state_root / "sessions"
    store = SessionStore.create(sessions_root, "s-search")
    store.set_summary("Fix auth bug")
    store.append(
        "conversation_message",
        message_to_dict(Message(Role.USER, (TextBlock("Investigate oauth token refresh"),))),
        durable=True,
    )
    traces_dir = state_root / "traces"
    traces_dir.mkdir(parents=True, exist_ok=True)
    (traces_dir / "run-123.jsonl").write_text(
        json.dumps(
            {
                "kind": "model_started",
                "session_id": "s-search",
                "run_id": "run-123",
                "model": "claude-sonnet",
                "created_at": "2026-12-07T10:00:00+00:00",
            }
        )
        + "\n"
        + json.dumps(
            {
                "kind": "run_completed",
                "session_id": "s-search",
                "run_id": "run-123",
                "created_at": "2026-12-07T10:00:02+00:00",
                "result": {
                    "status": "completed",
                    "usage": {"input_tokens": 100, "output_tokens": 50},
                },
            }
        )
        + "\n",
        encoding="utf-8",
    )

    app = create_web_app(
        initial_workspace=workspace,
        web_root=tmp_path / "web",
        state_root=state_root,
    )

    with TestClient(app) as client:
        wid = client.get("/api/v1/workspaces").json()["selected"]

        # Cross-session search
        found = client.get(f"/api/v1/workspaces/{wid}/search", params={"q": "oauth"}).json()[
            "items"
        ]
        assert len(found) == 1
        assert found[0]["session_id"] == "s-search"

        # Memory CRUD + consolidate
        created = client.post(
            f"/api/v1/workspaces/{wid}/memory",
            json={
                "kind": "experience",
                "scope": "project",
                "title": "Use uv",
                "summary": "Always run via uv",
                "body": "Run uv run pytest -q",
                "confidence": 0.9,
            },
        )
        assert created.status_code == 200
        mid = created.json()["memory_id"]

        listed = client.get(f"/api/v1/workspaces/{wid}/memory").json()
        assert listed["enabled"] is True
        assert any(item["memory_id"] == mid for item in listed["items"])

        consolidated = client.post(f"/api/v1/workspaces/{wid}/memory/consolidate").json()
        assert mid in consolidated["promoted"]

        updated = client.patch(
            f"/api/v1/workspaces/{wid}/memory/{mid}",
            json={"summary": "Always run tests via uv"},
        )
        assert updated.status_code == 200
        assert updated.json()["summary"] == "Always run tests via uv"

        deleted = client.delete(f"/api/v1/workspaces/{wid}/memory/{mid}")
        assert deleted.status_code == 200

        # Traces listing & detail
        traces = client.get(f"/api/v1/workspaces/{wid}/traces").json()["items"]
        assert len(traces) == 1
        assert traces[0]["run_id"] == "run-123"
        assert traces[0]["status"] == "completed"

        detail = client.get(f"/api/v1/workspaces/{wid}/traces/run-123").json()
        assert len(detail["events"]) == 2
