# pyright: reportUnusedFunction=false

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request

from windcode.web.routes.schemas import get_runtime_manager, session_records_json


def create_sessions_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/v1/workspaces/{workspace_id}/sessions")
    async def list_sessions(workspace_id: str, request: Request) -> list[dict[str, object]]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        return runtime.list_sessions_enriched()

    @router.get("/api/v1/workspaces/{workspace_id}/sessions/{session_id}")
    async def get_session(
        workspace_id: str, session_id: str, request: Request
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        client = runtime.require_client()
        if not client.session_exists(session_id):
            raise HTTPException(404, "session not found")
        return {
            "session_id": session_id,
            "records": session_records_json(client, session_id),
            "state": runtime.state_snapshot(session_id),
        }

    @router.delete("/api/v1/workspaces/{workspace_id}/sessions")
    async def clear_sessions(workspace_id: str, request: Request) -> dict[str, int]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        if runtime.runs:
            raise HTTPException(409, "cannot clear sessions while a run is active")
        return {"deleted": runtime.require_client().clear_sessions()}

    @router.delete("/api/v1/workspaces/{workspace_id}/sessions/{session_id}")
    async def delete_session(
        workspace_id: str, session_id: str, request: Request
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        if session_id in runtime.session_runs:
            raise HTTPException(409, "cannot delete session while a run is active")
        if not runtime.require_client().delete_session(session_id):
            raise HTTPException(404, "session not found")
        return {"deleted": True, "session_id": session_id}

    @router.post("/api/v1/workspaces/{workspace_id}/sessions/{session_id}/rewind")
    async def rewind_session(
        workspace_id: str,
        session_id: str,
        record_id: str,
        request: Request,
        include_selected: bool = False,
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        if session_id in runtime.session_runs:
            raise HTTPException(409, "cannot rewind session while a run is active")
        return (
            runtime.require_client()
            .rewind_session(session_id, record_id, include_selected=include_selected)
            .to_dict()
        )

    @router.get("/api/v1/workspaces/{workspace_id}/search")
    async def search_sessions(
        workspace_id: str,
        request: Request,
        q: str = Query(default="", max_length=200),
        limit: int = Query(default=30, ge=1, le=100),
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        return {"items": runtime.search_sessions(q, limit=limit)}

    return router
