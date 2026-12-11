# pyright: reportUnusedFunction=false

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from windcode.domain.events import ApprovalResponse, PlanResponse, UserResponse
from windcode.web.routes.schemas import (
    ApprovalRequest,
    PermissionRequest,
    PlanDecisionRequest,
    RunStartRequest,
    SteerRequest,
    UserAnswerRequest,
    get_runtime_manager,
)
from windcode.web.runtime import json_value


def create_runs_router() -> APIRouter:
    router = APIRouter()

    @router.post("/api/v1/workspaces/{workspace_id}/runs")
    async def start_run(
        workspace_id: str, body: RunStartRequest, request: Request
    ) -> dict[str, str]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        try:
            session_id, run_id = await runtime.start_run(
                body.prompt,
                session_id=body.session_id,
                model=body.model,
                permission_mode=(
                    None if body.permission_mode is None else body.permission_mode.value
                ),
            )
        except (RuntimeError, ValueError) as exc:
            raise HTTPException(409, str(exc)) from exc
        return {"session_id": session_id, "run_id": run_id}

    @router.post("/api/v1/workspaces/{workspace_id}/sessions/{session_id}/steer")
    async def steer_session(
        workspace_id: str, session_id: str, body: SteerRequest, request: Request
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        try:
            return await runtime.steer_or_queue(
                session_id,
                body.prompt,
                mode=body.mode,
                model=body.model,
                permission_mode=(
                    None if body.permission_mode is None else body.permission_mode.value
                ),
            )
        except (RuntimeError, ValueError) as exc:
            raise HTTPException(409, str(exc)) from exc

    @router.post("/api/v1/workspaces/{workspace_id}/runs/{run_id}/cancel")
    async def cancel_run(workspace_id: str, run_id: str, request: Request) -> dict[str, bool]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        await runtime.get_run(run_id).cancel()
        return {"ok": True}

    @router.post("/api/v1/workspaces/{workspace_id}/runs/{run_id}/compact")
    async def compact_run(workspace_id: str, run_id: str, request: Request) -> dict[str, bool]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        await runtime.get_run(run_id).compact()
        return {"ok": True}

    @router.patch("/api/v1/workspaces/{workspace_id}/runs/{run_id}/permission")
    async def set_permission(
        workspace_id: str, run_id: str, body: PermissionRequest, request: Request
    ) -> dict[str, str]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        mode = runtime.get_run(run_id).set_permission_mode(body.mode)
        return {"mode": mode.value}

    @router.post("/api/v1/workspaces/{workspace_id}/runs/{run_id}/approval")
    async def approve(
        workspace_id: str, run_id: str, body: ApprovalRequest, request: Request
    ) -> dict[str, bool]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        await runtime.respond_to_run(run_id, ApprovalResponse(body.request_id, body.decision))
        return {"ok": True}

    @router.post("/api/v1/workspaces/{workspace_id}/runs/{run_id}/answers")
    async def answer(
        workspace_id: str, run_id: str, body: UserAnswerRequest, request: Request
    ) -> dict[str, bool]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        await runtime.respond_to_run(run_id, UserResponse(body.request_id, body.answers))
        return {"ok": True}

    @router.post("/api/v1/workspaces/{workspace_id}/runs/{run_id}/plan")
    async def decide_plan(
        workspace_id: str, run_id: str, body: PlanDecisionRequest, request: Request
    ) -> dict[str, bool]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        await runtime.respond_to_run(
            run_id,
            PlanResponse(
                request_id=body.request_id,
                decision=body.decision,
                target_mode=None if body.target_mode is None else body.target_mode.value,
                feedback=body.feedback,
            ),
        )
        return {"ok": True}

    @router.get("/api/v1/workspaces/{workspace_id}/runs/{run_id}/subagents")
    async def list_subagents(workspace_id: str, run_id: str, request: Request) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        handle = runtime.get_run(run_id)
        return {"items": list(handle.subagent_snapshots())}

    @router.post("/api/v1/workspaces/{workspace_id}/runs/{run_id}/subagents/{subagent_id}/cancel")
    async def cancel_subagent(
        workspace_id: str, run_id: str, subagent_id: str, request: Request
    ) -> dict[str, bool]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        await runtime.get_run(run_id).cancel_subagent(subagent_id)
        return {"ok": True}

    @router.post(
        "/api/v1/workspaces/{workspace_id}/runs/{run_id}/subagents/{subagent_id}/integrate"
    )
    async def integrate_subagent(
        workspace_id: str, run_id: str, subagent_id: str, request: Request
    ) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        result = await runtime.get_run(run_id).integrate_subagent(subagent_id)
        return json_value(result)

    return router
