# pyright: reportUnusedFunction=false

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field

from windcode.memory import MemoryKind, MemoryScope, MemoryStatus
from windcode.web.routes.schemas import get_runtime_manager
from windcode.web.runtime import json_value


class MemoryCreateRequest(BaseModel):
    kind: MemoryKind
    scope: MemoryScope = MemoryScope.PROJECT
    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    body: str = Field(min_length=1)
    tags: tuple[str, ...] = ()
    confidence: float = 0.7


class MemoryUpdateRequest(BaseModel):
    title: str | None = None
    summary: str | None = None
    body: str | None = None
    tags: tuple[str, ...] | None = None


def create_memory_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/v1/workspaces/{workspace_id}/memory")
    async def list_memories(
        workspace_id: str,
        request: Request,
        status: MemoryStatus | None = None,
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        client = runtime.require_client()
        try:
            items = await client.list_memories(status=status)
        except RuntimeError as exc:
            return {"enabled": False, "items": [], "reason": str(exc)}
        return {"enabled": True, "items": [record.to_dict() for record in items]}

    @router.get("/api/v1/workspaces/{workspace_id}/memory/search")
    async def search_memories(
        workspace_id: str,
        request: Request,
        q: str = Query(min_length=1),
        limit: int = Query(default=20, ge=1, le=100),
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        client = runtime.require_client()
        try:
            items = await client.search_memories(q, limit=limit)
        except RuntimeError as exc:
            raise HTTPException(409, str(exc)) from exc
        return {"items": [record.to_dict() for record in items]}

    @router.post("/api/v1/workspaces/{workspace_id}/memory")
    async def create_memory(
        workspace_id: str, body: MemoryCreateRequest, request: Request
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        client = runtime.require_client()
        try:
            record = await client.create_memory_candidate(
                kind=body.kind,
                scope=body.scope,
                title=body.title,
                summary=body.summary,
                body=body.body,
                tags=body.tags,
                confidence=body.confidence,
            )
        except (RuntimeError, ValueError) as exc:
            raise HTTPException(400, str(exc)) from exc
        return record.to_dict()

    @router.patch("/api/v1/workspaces/{workspace_id}/memory/{memory_id}")
    async def update_memory(
        workspace_id: str, memory_id: str, body: MemoryUpdateRequest, request: Request
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        client = runtime.require_client()
        changes = body.model_dump(exclude_none=True)
        try:
            record = await client.update_memory(memory_id, **changes)
        except (KeyError, ValueError) as exc:
            raise HTTPException(404, str(exc)) from exc
        return record.to_dict()

    @router.post("/api/v1/workspaces/{workspace_id}/memory/{memory_id}/promote")
    async def promote_memory(
        workspace_id: str, memory_id: str, request: Request
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        try:
            record = await runtime.require_client().confirm_memory(memory_id)
        except (KeyError, ValueError) as exc:
            raise HTTPException(404, str(exc)) from exc
        return record.to_dict()

    @router.delete("/api/v1/workspaces/{workspace_id}/memory/{memory_id}")
    async def delete_memory(workspace_id: str, memory_id: str, request: Request) -> dict[str, bool]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        try:
            await runtime.require_client().delete_memory(memory_id)
        except (KeyError, ValueError) as exc:
            raise HTTPException(404, str(exc)) from exc
        return {"ok": True}

    @router.post("/api/v1/workspaces/{workspace_id}/memory/consolidate")
    async def consolidate_memories(workspace_id: str, request: Request) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        try:
            report = await runtime.require_client().consolidate_memories()
        except RuntimeError as exc:
            raise HTTPException(409, str(exc)) from exc
        return json_value(report)

    return router
