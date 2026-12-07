# pyright: reportUnusedFunction=false

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request

from windcode.web.routes.schemas import get_runtime_manager


def create_traces_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/v1/workspaces/{workspace_id}/traces")
    async def list_traces(
        workspace_id: str,
        request: Request,
        limit: int = Query(default=50, ge=1, le=200),
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        return {"items": runtime.list_traces(limit=limit)}

    @router.get("/api/v1/workspaces/{workspace_id}/traces/{run_id}")
    async def get_trace(workspace_id: str, run_id: str, request: Request) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        try:
            events = runtime.get_trace(run_id)
        except KeyError as exc:
            raise HTTPException(404, str(exc)) from exc
        return {"run_id": run_id, "events": events}

    return router
