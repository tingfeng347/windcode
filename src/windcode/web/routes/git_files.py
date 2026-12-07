# pyright: reportUnusedFunction=false

from __future__ import annotations

import asyncio
import subprocess
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

from windcode.web.routes.schemas import get_runtime_manager

_IGNORED_NAMES = frozenset(
    {
        ".git",
        "node_modules",
        ".venv",
        "__pycache__",
        ".pytest_cache",
        ".ruff_cache",
        ".mypy_cache",
        "dist",
        "build",
    }
)
_MAX_FILE_BYTES = 1_000_000


class RevertFileRequest(BaseModel):
    path: str


def _resolve_within(root: Path, rel_path: str | None) -> Path:
    resolved_root = root.resolve()
    if not rel_path or rel_path in {".", "/"}:
        return resolved_root
    candidate = (resolved_root / rel_path).resolve()
    if not candidate.is_relative_to(resolved_root):
        raise PermissionError("path escapes workspace root")
    return candidate


def _git_changes(workspace: Path) -> list[dict[str, object]]:
    status_proc = subprocess.run(
        ("git", "status", "--porcelain=v1", "-uall"),
        cwd=workspace,
        capture_output=True,
        text=True,
        check=False,
        timeout=5,
    )
    if status_proc.returncode != 0:
        return []

    numstat_proc = subprocess.run(
        ("git", "diff", "--numstat", "HEAD"),
        cwd=workspace,
        capture_output=True,
        text=True,
        check=False,
        timeout=5,
    )
    stats: dict[str, tuple[int, int]] = {}
    if numstat_proc.returncode == 0:
        for line in numstat_proc.stdout.splitlines():
            parts = line.split("\t")
            if len(parts) == 3:
                added = int(parts[0]) if parts[0].isdigit() else 0
                deleted = int(parts[1]) if parts[1].isdigit() else 0
                stats[parts[2]] = (added, deleted)

    changes: list[dict[str, object]] = []
    for raw_line in status_proc.stdout.splitlines():
        if len(raw_line) < 4:
            continue
        code = raw_line[:2]
        path_text = raw_line[3:].strip()
        if " -> " in path_text:
            path_text = path_text.split(" -> ", 1)[1]
        status_label = "?" if code == "??" else code.strip() or "M"
        added, deleted = stats.get(path_text, (0, 0))
        if status_label == "?":
            target = workspace / path_text
            if target.is_file():
                try:
                    added = len(target.read_text(encoding="utf-8", errors="ignore").splitlines())
                except OSError:
                    added = 0
        changes.append(
            {
                "path": path_text,
                "status": status_label,
                "additions": added,
                "deletions": deleted,
            }
        )
    return changes


def _git_diff(workspace: Path, rel_path: str) -> dict[str, object]:
    target = _resolve_within(workspace, rel_path)
    rel = target.relative_to(workspace.resolve()).as_posix()
    head_proc = subprocess.run(
        ("git", "show", f"HEAD:{rel}"),
        cwd=workspace,
        capture_output=True,
        check=False,
        timeout=5,
    )
    old_text = ""
    if head_proc.returncode == 0:
        if b"\x00" in head_proc.stdout:
            return {"path": rel, "binary": True, "old_text": "", "new_text": ""}
        old_text = head_proc.stdout[:_MAX_FILE_BYTES].decode("utf-8", errors="replace")

    new_text = ""
    if target.is_file():
        raw = target.read_bytes()[:_MAX_FILE_BYTES]
        if b"\x00" in raw:
            return {"path": rel, "binary": True, "old_text": "", "new_text": ""}
        new_text = raw.decode("utf-8", errors="replace")

    return {"path": rel, "binary": False, "old_text": old_text, "new_text": new_text}


def _git_revert(workspace: Path, rel_path: str) -> dict[str, object]:
    target = _resolve_within(workspace, rel_path)
    rel = target.relative_to(workspace.resolve()).as_posix()
    tracked = subprocess.run(
        ("git", "ls-files", "--error-unmatch", rel),
        cwd=workspace,
        capture_output=True,
        check=False,
    )
    if tracked.returncode == 0:
        subprocess.run(
            ("git", "checkout", "--", rel),
            cwd=workspace,
            capture_output=True,
            text=True,
            check=True,
        )
    elif target.is_file():
        target.unlink()
    return {"ok": True, "path": rel}


def _file_tree(workspace: Path, rel_path: str | None, *, include_hidden: bool) -> dict[str, object]:
    target = _resolve_within(workspace, rel_path)
    if not target.is_dir():
        raise ValueError("path is not a directory")
    root = workspace.resolve()
    entries: list[dict[str, object]] = []
    for child in sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name.casefold())):
        if child.name in _IGNORED_NAMES:
            continue
        if not include_hidden and child.name.startswith("."):
            continue
        rel = child.relative_to(root).as_posix()
        entries.append(
            {
                "name": child.name,
                "path": rel,
                "kind": "dir" if child.is_dir() else "file",
                "size": None if child.is_dir() else child.stat().st_size,
            }
        )
    rel_dir = "" if target == root else target.relative_to(root).as_posix()
    return {"path": rel_dir, "items": entries}


def _file_content(workspace: Path, rel_path: str) -> dict[str, object]:
    target = _resolve_within(workspace, rel_path)
    if not target.is_file():
        raise FileNotFoundError("file not found")
    size = target.stat().st_size
    raw = target.read_bytes()[:_MAX_FILE_BYTES]
    binary = b"\x00" in raw
    content = "" if binary else raw.decode("utf-8", errors="replace")
    return {
        "path": target.relative_to(workspace.resolve()).as_posix(),
        "size": size,
        "truncated": size > _MAX_FILE_BYTES,
        "binary": binary,
        "content": content,
    }


def _search_files(workspace: Path, query: str, *, limit: int) -> list[dict[str, str]]:
    root = workspace.resolve()
    needle = query.strip().casefold()
    matches: list[dict[str, str]] = []
    stack = [root]
    while stack and len(matches) < limit:
        current = stack.pop()
        try:
            children = sorted(current.iterdir(), key=lambda p: p.name.casefold(), reverse=True)
        except OSError:
            continue
        for child in children:
            if child.name in _IGNORED_NAMES or child.name.startswith("."):
                continue
            if child.is_dir():
                stack.append(child)
                continue
            rel = child.relative_to(root).as_posix()
            if not needle or needle in rel.casefold():
                matches.append({"name": child.name, "path": rel})
                if len(matches) >= limit:
                    break
    matches.sort(key=lambda item: (len(item["path"]), item["path"]))
    return matches[:limit]


def create_git_files_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/v1/workspaces/{workspace_id}/git/changes")
    async def git_changes(workspace_id: str, request: Request) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        items = await asyncio.to_thread(_git_changes, runtime.entry.path)
        return {"items": items}

    @router.get("/api/v1/workspaces/{workspace_id}/git/diff")
    async def git_diff(
        workspace_id: str,
        request: Request,
        path: str = Query(min_length=1),
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        try:
            return await asyncio.to_thread(_git_diff, runtime.entry.path, path)
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from exc
        except OSError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.post("/api/v1/workspaces/{workspace_id}/git/revert")
    async def git_revert(
        workspace_id: str, body: RevertFileRequest, request: Request
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        try:
            return await asyncio.to_thread(_git_revert, runtime.entry.path, body.path)
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from exc
        except (OSError, subprocess.SubprocessError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.get("/api/v1/workspaces/{workspace_id}/files/tree")
    async def files_tree(
        workspace_id: str,
        request: Request,
        path: str | None = None,
        include_hidden: bool = False,
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        try:
            return await asyncio.to_thread(
                _file_tree, runtime.entry.path, path, include_hidden=include_hidden
            )
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from exc
        except (ValueError, OSError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.get("/api/v1/workspaces/{workspace_id}/files/content")
    async def files_content(
        workspace_id: str,
        request: Request,
        path: str = Query(min_length=1),
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        try:
            return await asyncio.to_thread(_file_content, runtime.entry.path, path)
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from exc
        except FileNotFoundError as exc:
            raise HTTPException(404, str(exc)) from exc
        except OSError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.get("/api/v1/workspaces/{workspace_id}/files/search")
    async def files_search(
        workspace_id: str,
        request: Request,
        q: str = Query(default="", max_length=200),
        limit: int = Query(default=40, ge=1, le=200),
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        items = await asyncio.to_thread(_search_files, runtime.entry.path, q, limit=limit)
        return {"items": items}

    return router
