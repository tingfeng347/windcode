# pyright: reportUnusedFunction=false

from __future__ import annotations

import asyncio
import subprocess
from dataclasses import asdict
from pathlib import Path
from typing import cast

from fastapi import APIRouter, HTTPException, Request

from windcode.tui.commands import COMMAND_CATALOG, COMMANDS
from windcode.version import VERSION
from windcode.web.routes.schemas import (
    WorkspaceRequest,
    WorktreeCreateRequest,
    get_runtime_manager,
)


def _git_stdout(workspace: Path, *args: str) -> str | None:
    try:
        completed = subprocess.run(
            ("git", *args),
            cwd=workspace,
            capture_output=True,
            text=True,
            check=True,
            timeout=5,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return completed.stdout.strip()


def _git_info(workspace: Path) -> dict[str, object]:
    is_repo = _git_stdout(workspace, "rev-parse", "--is-inside-work-tree") == "true"
    if not is_repo:
        return {"is_git": False, "branch": None, "dirty_count": 0, "branches": [], "worktrees": []}
    branch = _git_stdout(workspace, "rev-parse", "--abbrev-ref", "HEAD") or "HEAD"
    status_out = _git_stdout(workspace, "status", "--porcelain") or ""
    dirty_count = len([line for line in status_out.splitlines() if line.strip()])
    branches_raw = _git_stdout(workspace, "branch", "--format=%(refname:short)") or ""
    branches = [line.strip() for line in branches_raw.splitlines() if line.strip()]
    worktrees_raw = _git_stdout(workspace, "worktree", "list", "--porcelain") or ""
    worktrees: list[dict[str, str]] = []
    current: dict[str, str] = {}
    for line in worktrees_raw.splitlines():
        if not line.strip():
            if current:
                worktrees.append(current)
                current = {}
            continue
        if line.startswith("worktree "):
            current["path"] = line.removeprefix("worktree ").strip()
        elif line.startswith("branch "):
            current["branch"] = line.removeprefix("branch refs/heads/").strip()
    if current:
        worktrees.append(current)
    return {
        "is_git": True,
        "branch": branch,
        "dirty_count": dirty_count,
        "branches": branches,
        "worktrees": worktrees,
    }


def _list_dirs(selected: Path) -> dict[str, object]:
    items = [
        {"name": item.name, "path": str(item)}
        for item in sorted(selected.iterdir(), key=lambda value: value.name.casefold())
        if item.is_dir() and not item.name.startswith(".")
    ]
    return {"path": str(selected), "parent": str(selected.parent), "items": items}


def create_workspaces_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/v1/bootstrap")
    async def bootstrap(request: Request, workspace_id: str | None = None) -> dict[str, object]:
        manager = get_runtime_manager(request)
        runtime = await manager.get(workspace_id)
        client = runtime.require_client()
        return {
            "version": VERSION,
            "workspace": runtime.entry.to_dict(),
            "workspaces": [item.to_dict() for item in manager.store.list()],
            "permission_mode": client.config.permission.mode.value,
            "providers": [item for item in _json_providers(runtime)],
            "primary_provider": client.config.primary_provider,
            "fallback_chain": list(client.config.fallback_chain),
            "model_ready": client.can_resolve_model(),
            "mcp_status": asdict(client.mcp_startup_status),
            "skill_roots": list(client.config.extensions.skill_roots),
        }

    @router.get("/api/v1/workspaces/{workspace_id}/commands")
    async def commands(workspace_id: str, request: Request) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        routes = runtime.require_client().extension_commands(reserved=COMMANDS)
        return {
            "items": [
                {"name": item.name, "description": item.description, "target": None}
                for item in COMMAND_CATALOG
            ]
            + [
                {
                    "name": route.name,
                    "description": f"插件命令 · {route.source_id}",
                    "target": route.target,
                }
                for route in routes
            ]
        }

    @router.get("/api/v1/workspaces")
    async def list_workspaces(request: Request) -> dict[str, object]:
        store = get_runtime_manager(request).store
        return {
            "selected": store.selected,
            "items": [entry.to_dict() for entry in store.list()],
        }

    @router.post("/api/v1/workspaces")
    async def add_workspace(body: WorkspaceRequest, request: Request) -> dict[str, str]:
        try:
            return get_runtime_manager(request).store.add(Path(body.path)).to_dict()
        except (OSError, ValueError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.post("/api/v1/workspaces/{workspace_id}/select")
    async def select_workspace(workspace_id: str, request: Request) -> dict[str, str]:
        try:
            return get_runtime_manager(request).store.select(workspace_id).to_dict()
        except KeyError as exc:
            raise HTTPException(404, "workspace not found") from exc

    @router.delete("/api/v1/workspaces/{workspace_id}")
    async def remove_workspace(workspace_id: str, request: Request) -> dict[str, str]:
        try:
            return (await get_runtime_manager(request).remove(workspace_id)).to_dict()
        except KeyError as exc:
            raise HTTPException(404, "workspace not found") from exc

    @router.get("/api/v1/directories")
    async def browse_directories(path: str | None = None) -> dict[str, object]:
        def _resolve() -> dict[str, object]:
            selected = (
                Path(path).expanduser().resolve(strict=True) if path else Path.home().resolve()
            )
            if not selected.is_dir():
                raise ValueError("path is not a directory")
            return _list_dirs(selected)

        try:
            return await asyncio.to_thread(_resolve)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        except OSError as exc:
            raise HTTPException(400, "path does not exist or cannot be read") from exc

    @router.get("/api/v1/workspaces/{workspace_id}/directories")
    async def list_directories(
        workspace_id: str, request: Request, path: str | None = None
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)

        def _resolve() -> dict[str, object]:
            selected = Path(path).expanduser().resolve() if path else runtime.entry.path
            if not selected.is_dir():
                raise ValueError("path is not a directory")
            return _list_dirs(selected)

        try:
            return await asyncio.to_thread(_resolve)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        except OSError as exc:
            raise HTTPException(400, "directory cannot be read") from exc

    @router.get("/api/v1/workspaces/{workspace_id}/git/info")
    async def git_info(workspace_id: str, request: Request) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        return await asyncio.to_thread(_git_info, runtime.entry.path)

    @router.post("/api/v1/workspaces/{workspace_id}/git/worktrees")
    async def create_worktree(
        workspace_id: str, body: WorktreeCreateRequest, request: Request
    ) -> dict[str, str]:
        manager = get_runtime_manager(request)
        runtime = await manager.get(workspace_id)
        client = runtime.require_client()
        wt_root = client.state_root / "worktrees"

        def _create() -> Path:
            wt_root.mkdir(parents=True, exist_ok=True)
            safe_name = body.branch.replace("/", "-")
            target = wt_root / f"ws-{safe_name}"
            args = ["git", "worktree", "add", "-b", body.branch, str(target)]
            if body.base_branch:
                args.append(body.base_branch)
            subprocess.run(args, cwd=runtime.entry.path, capture_output=True, text=True, check=True)
            return target

        try:
            created = await asyncio.to_thread(_create)
            entry = manager.store.add(created)
            return entry.to_dict()
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            raise HTTPException(400, f"failed to create worktree: {exc}") from exc

    return router


def _json_providers(runtime: object) -> list[object]:
    from windcode.web.runtime import WorkspaceRuntime, json_value

    rt = runtime if isinstance(runtime, WorkspaceRuntime) else None
    if rt is None:
        return []
    raw = json_value(rt.require_providers().snapshot())
    return cast(list[object], raw) if isinstance(raw, list) else []
