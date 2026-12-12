# pyright: reportUnknownMemberType=false, reportUnknownVariableType=false

from pathlib import Path
from typing import Any, cast

import httpx
import pytest
from fastapi.testclient import TestClient

from windcode.application.sessions import SessionApplication
from windcode.config.models import McpHttpConfig, McpStdioConfig
from windcode.extensions.skills.parser import parse_skill_metadata
from windcode.sessions import SessionStore
from windcode.web.app import create_web_app
from windcode.web.mcp_catalog import normalize_registry_entry, search_mcp_catalog
from windcode.web.routes.schemas import McpRequest
from windcode.web.skill_catalog import (
    install_skill_from_repo,
    normalize_skill_markdown,
    search_skill_catalog,
)


def test_web_rejects_non_loopback_host_and_origin(tmp_path: Path) -> None:
    app = create_web_app(web_root=tmp_path / "web")
    with TestClient(app) as client:
        assert client.get("/api/v1/workspaces", headers={"host": "example.com"}).status_code == 403
        assert (
            client.get(
                "/api/v1/workspaces",
                headers={"origin": "http://localhost.example.com"},
            ).status_code
            == 403
        )
        assert (
            client.get(
                "/api/v1/workspaces",
                headers={"origin": "http://localhost:8765"},
            ).status_code
            == 200
        )
        assert client.get("/api/v1/unknown").status_code == 404


def test_web_workspace_crud_does_not_require_model_configuration(tmp_path: Path) -> None:
    workspace = tmp_path / "project"
    workspace.mkdir()
    app = create_web_app(web_root=tmp_path / "web")

    with TestClient(app) as client:
        created = client.post("/api/v1/workspaces", json={"path": str(workspace)})
        assert created.status_code == 200
        workspace_id = created.json()["id"]
        listed = client.get("/api/v1/workspaces").json()
        assert listed["selected"] == workspace_id
        assert listed["items"][0]["path"] == str(workspace)

        removed = client.delete(f"/api/v1/workspaces/{workspace_id}")
        assert removed.status_code == 200
        assert client.get("/api/v1/workspaces").json()["items"] == []


def test_web_directory_browser_returns_directories_only(tmp_path: Path) -> None:
    root = tmp_path / "root"
    project = root / "project"
    project.mkdir(parents=True)
    (root / "note.txt").write_text("not a directory", encoding="utf-8")
    app = create_web_app(web_root=tmp_path / "web")

    with TestClient(app) as client:
        response = client.get("/api/v1/directories", params={"path": str(root)})

    assert response.status_code == 200
    assert response.json() == {
        "path": str(root),
        "parent": str(tmp_path),
        "items": [{"name": "project", "path": str(project)}],
    }


def test_websocket_event_endpoint_accepts_loopback_client(tmp_path: Path) -> None:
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
            f"/api/v1/events?workspace_id={workspace_id}&after=0",
            headers={"origin": "http://localhost:8765"},
        ) as websocket:
            websocket.close()


def test_web_exposes_the_shared_tui_command_catalog(tmp_path: Path) -> None:
    workspace = tmp_path / "project"
    workspace.mkdir()
    app = create_web_app(initial_workspace=workspace, web_root=tmp_path / "web")

    with TestClient(app) as client:
        workspace_id = client.get("/api/v1/workspaces").json()["selected"]
        response = client.get(f"/api/v1/workspaces/{workspace_id}/commands")

    assert response.status_code == 200
    assert {item["name"] for item in response.json()["items"]} >= {"new", "help", "status"}


def test_web_can_clear_workspace_session_history(tmp_path: Path) -> None:
    workspace = tmp_path / "project"
    workspace.mkdir()
    app = create_web_app(
        initial_workspace=workspace,
        web_root=tmp_path / "web",
        state_root=tmp_path / "state",
    )

    with TestClient(app) as client:
        workspace_id = client.get("/api/v1/workspaces").json()["selected"]
        client.get(f"/api/v1/workspaces/{workspace_id}/sessions")
        sessions_root = tmp_path / "state" / "sessions"
        SessionStore.create(sessions_root, "one")
        SessionStore.create(sessions_root, "two")

        response = client.delete(f"/api/v1/workspaces/{workspace_id}/sessions")

        assert response.status_code == 200
        assert response.json() == {"deleted": 2}
        assert client.get(f"/api/v1/workspaces/{workspace_id}/sessions").json() == []
        archived = list((sessions_root / ".archive").glob("*/*"))
        assert {path.name for path in archived} == {"one", "two"}


def test_web_delete_single_session_and_rejects_missing_or_traversal(tmp_path: Path) -> None:
    workspace = tmp_path / "project"
    workspace.mkdir()
    app = create_web_app(
        initial_workspace=workspace,
        web_root=tmp_path / "web",
        state_root=tmp_path / "state",
    )

    with TestClient(app) as client:
        workspace_id = client.get("/api/v1/workspaces").json()["selected"]
        client.get(f"/api/v1/workspaces/{workspace_id}/sessions")
        sessions_root = tmp_path / "state" / "sessions"
        SessionStore.create(sessions_root, "sess-1")
        SessionStore.create(sessions_root, "sess-2")

        removed = client.delete(f"/api/v1/workspaces/{workspace_id}/sessions/sess-1")
        assert removed.status_code == 200
        assert removed.json() == {"deleted": True, "session_id": "sess-1"}

        remaining = client.get(f"/api/v1/workspaces/{workspace_id}/sessions").json()
        assert [item["session_id"] for item in remaining] == ["sess-2"]

        assert (
            client.delete(f"/api/v1/workspaces/{workspace_id}/sessions/sess-1").status_code == 404
        )
        assert (
            client.delete(f"/api/v1/workspaces/{workspace_id}/sessions/%2e%2e").status_code == 404
        )
        app_service = SessionApplication(tmp_path / "state")
        assert app_service.delete("..") is False
        assert app_service.delete("a/b") is False
        assert app_service.delete(".archive") is False


def test_web_loopback_cors_wraps_preflight_and_error_responses(tmp_path: Path) -> None:
    workspace = tmp_path / "project"
    workspace.mkdir()
    app = create_web_app(
        initial_workspace=workspace,
        web_root=tmp_path / "web",
        state_root=tmp_path / "state",
    )

    with TestClient(app) as client:
        preflight = client.options(
            "/api/v1/workspaces",
            headers={
                "Origin": "http://127.0.0.1:5173",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert preflight.status_code == 200
        assert preflight.headers.get("access-control-allow-origin") == "http://127.0.0.1:5173"

        not_found = client.get(
            "/api/v1/workspaces/missing-ws/commands",
            headers={"Origin": "http://127.0.0.1:5173"},
        )
        assert not_found.status_code == 404
        assert not_found.headers.get("access-control-allow-origin") == "http://127.0.0.1:5173"


def test_mcp_request_builds_valid_stdio_and_http_configs() -> None:
    stdio_cfg = McpRequest(transport="stdio", command="npx", args=("-y", "ctx")).config()
    assert isinstance(stdio_cfg, McpStdioConfig)
    assert stdio_cfg.command == "npx"
    assert stdio_cfg.args == ("-y", "ctx")

    http_cfg = McpRequest(
        transport="streamable_http",
        url="https://mcp.example.com/mcp",
    ).config()
    assert isinstance(http_cfg, McpHttpConfig)
    assert http_cfg.url == "https://mcp.example.com/mcp"


def test_normalize_registry_entry_supports_stdio_pypi_and_http() -> None:
    npm_entry = normalize_registry_entry(
        {
            "server": {
                "name": "io.github.upstash/context7",
                "title": "Context7",
                "description": "Docs server",
                "repository": {"url": "https://github.com/upstash/context7"},
                "version": "1.0.0",
                "packages": [
                    {
                        "registryType": "npm",
                        "identifier": "@upstash/context7-mcp",
                        "transport": {"type": "stdio"},
                        "environmentVariables": [{"name": "CONTEXT7_API_KEY", "isRequired": True}],
                    }
                ],
            }
        }
    )
    assert npm_entry is not None
    assert npm_entry.id == "context7"
    assert npm_entry.command == "npx"
    assert npm_entry.args == ("-y", "@upstash/context7-mcp")
    assert npm_entry.needs_configuration is True
    assert npm_entry.env_vars[0].name == "CONTEXT7_API_KEY"

    pypi_entry = normalize_registry_entry(
        {
            "server": {
                "name": "org.example/git-helper",
                "packages": [
                    {
                        "registryType": "pypi",
                        "identifier": "mcp-server-git",
                        "transport": {"type": "stdio"},
                    }
                ],
            }
        }
    )
    assert pypi_entry is not None
    assert pypi_entry.command == "uvx"
    assert pypi_entry.args == ("mcp-server-git",)
    assert pypi_entry.needs_configuration is False

    http_entry = normalize_registry_entry(
        {
            "server": {
                "name": "com.example/remote-docs",
                "remotes": [
                    {
                        "type": "streamable-http",
                        "url": "https://docs.example.com/mcp",
                    }
                ],
            }
        }
    )
    assert http_entry is not None
    assert http_entry.transport == "streamable_http"
    assert http_entry.url == "https://docs.example.com/mcp"

    assert normalize_registry_entry({"server": {"name": "empty"}}) is None


@pytest.mark.asyncio
async def test_search_mcp_catalog_merges_and_degrades_gracefully() -> None:
    def ok_handler(request: httpx.Request) -> httpx.Response:
        assert "search=context7" in str(request.url)
        return httpx.Response(
            200,
            json={
                "servers": [
                    {
                        "server": {
                            "name": "io.github.upstash/context7",
                            "packages": [
                                {
                                    "registryType": "npm",
                                    "identifier": "@upstash/context7-mcp",
                                    "transport": {"type": "stdio"},
                                }
                            ],
                        }
                    },
                    {
                        "server": {
                            "name": "io.example/context7-extra",
                            "title": "Context7 Extra",
                            "packages": [
                                {
                                    "registryType": "npm",
                                    "identifier": "context7-extra-mcp",
                                    "transport": {"type": "stdio"},
                                }
                            ],
                        }
                    },
                ]
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(ok_handler)) as client:
        res = await search_mcp_catalog("context7", source="all", client=client)

    assert res["registry_status"] == "ok"
    res_items = cast(list[dict[str, Any]], res["items"])
    ids = [str(item["id"]) for item in res_items]
    assert "context7" in ids
    assert "context7-extra" in ids
    assert ids.count("context7") == 1

    def err_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(err_handler)) as client:
        degraded = await search_mcp_catalog("playwright", source="all", client=client)

    assert degraded["registry_status"] == "degraded"
    degraded_items = cast(list[dict[str, Any]], degraded["items"])
    assert any(item["id"] == "playwright" for item in degraded_items)


def test_web_mcp_catalog_route_returns_curated_entries(tmp_path: Path) -> None:
    workspace = tmp_path / "project"
    workspace.mkdir()
    app = create_web_app(initial_workspace=workspace, web_root=tmp_path / "web")
    with TestClient(app) as client:
        resp = client.get("/api/v1/mcp/catalog", params={"q": "context7", "source": "curated"})
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["registry_status"] == "idle"
    payload_items = cast(list[dict[str, Any]], payload["items"])
    assert any(item["id"] == "context7" for item in payload_items)


def test_normalize_skill_markdown_handles_third_party_frontmatter(tmp_path: Path) -> None:
    raw = (
        "---\n"
        "name: React_Best_Practices\n"
        "description: Optimize React rendering.\n"
        "author: Vercel\n"
        "version: 1.0.0\n"
        "---\n\n"
        "# Body\n"
        "Use memo carefully.\n"
    )
    name, md = normalize_skill_markdown(
        raw,
        fallback_name="react-best-practices",
        fallback_description="Fallback",
        source_repo="vercel-labs/agent-skills",
    )
    assert name == "react-best-practices"
    skill_dir = tmp_path / name
    skill_dir.mkdir()
    (skill_dir / "SKILL.md").write_text(md, encoding="utf-8")
    meta = parse_skill_metadata(skill_dir)
    assert meta.name == "react-best-practices"
    assert meta.description == "Optimize React rendering."


@pytest.mark.asyncio
async def test_search_and_install_skill_from_repo(tmp_path: Path) -> None:
    def search_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "skills": [
                    {
                        "id": "acme/skills/my-testing-helper",
                        "source": "acme/skills",
                        "skillId": "my-testing-helper",
                        "name": "my-testing-helper",
                        "installs": 1200,
                    }
                ]
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(search_handler)) as client:
        res = await search_skill_catalog("testing", source="all", client=client)

    assert res["registry_status"] == "ok"
    items = cast(list[dict[str, Any]], res["items"])
    assert any(item["id"] == "webapp-testing" for item in items)
    assert any(item["id"] == "my-testing-helper" for item in items)

    def offline_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(offline_handler)) as client:
        degraded = await search_skill_catalog("frontend", source="all", client=client)

    assert degraded["registry_status"] == "degraded"
    degraded_items = cast(list[dict[str, Any]], degraded["items"])
    assert any(item["id"] == "frontend-design" for item in degraded_items)

    def download_handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/skills/frontend-design/SKILL.md"):
            return httpx.Response(
                200,
                text=(
                    "---\n"
                    "name: frontend-design\n"
                    "description: Build distinctive frontends.\n"
                    "---\n\n"
                    "# Guide\n"
                ),
            )
        return httpx.Response(404)

    target_root = tmp_path / ".windcode" / "skills"
    async with httpx.AsyncClient(transport=httpx.MockTransport(download_handler)) as client:
        meta, path = await install_skill_from_repo(
            repo="anthropics/skills",
            skill_id="frontend-design",
            target_root=target_root,
            skill_path="skills/frontend-design/SKILL.md",
            branch="main",
            client=client,
        )

    assert meta.name == "frontend-design"
    assert path == target_root.resolve() / "frontend-design" / "SKILL.md"
    assert path.exists()

    with pytest.raises(ValueError):
        await install_skill_from_repo(
            repo="invalid-repo",
            skill_id="demo",
            target_root=target_root,
        )

    with pytest.raises(ValueError):
        await install_skill_from_repo(
            repo="anthropics/skills",
            skill_id="demo",
            target_root=target_root,
            skill_path="../escape/SKILL.md",
        )


def test_web_skill_catalog_route_returns_curated_entries(tmp_path: Path) -> None:
    workspace = tmp_path / "project"
    workspace.mkdir()
    app = create_web_app(initial_workspace=workspace, web_root=tmp_path / "web")
    with TestClient(app) as client:
        resp = client.get("/api/v1/skills/catalog", params={"q": "frontend", "source": "curated"})
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["registry_status"] == "idle"
    payload_items = cast(list[dict[str, Any]], payload["items"])
    assert any(item["id"] == "frontend-design" for item in payload_items)
