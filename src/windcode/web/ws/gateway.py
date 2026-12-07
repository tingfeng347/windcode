# pyright: reportUnusedFunction=false

from __future__ import annotations

import asyncio
from typing import cast

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from windcode.domain.events import ApprovalResponse, PlanResponse, UserResponse
from windcode.web.auth import RemoteAuthStore, authorize_websocket
from windcode.web.runtime import WebRuntimeManager, WorkspaceRuntime


def _manager(websocket: WebSocket) -> WebRuntimeManager:
    return cast(WebRuntimeManager, websocket.app.state.runtime)


def _auth(websocket: WebSocket) -> RemoteAuthStore:
    return cast(RemoteAuthStore, websocket.app.state.auth_store)


async def _handle_session_command(
    websocket: WebSocket,
    runtime: WorkspaceRuntime,
    session_id: str,
    raw: dict[str, object],
) -> None:
    msg_type = str(raw.get("type", ""))
    if msg_type == "ping":
        await websocket.send_json({"type": "pong"})
        return
    if msg_type == "sync_state":
        await websocket.send_json(
            {"type": "state_snapshot", "payload": runtime.state_snapshot(session_id)}
        )
        return
    if msg_type in {"user_message", "steer_message"}:
        prompt = str(raw.get("prompt", "")).strip()
        if not prompt:
            await websocket.send_json({"type": "error", "payload": {"message": "empty prompt"}})
            return
        mode = "steer" if msg_type == "steer_message" else str(raw.get("mode", "steer"))
        model = None if raw.get("model") is None else str(raw.get("model"))
        permission_mode = (
            None if raw.get("permission_mode") is None else str(raw.get("permission_mode"))
        )
        outcome = await runtime.steer_or_queue(
            session_id,
            prompt,
            mode=mode,
            model=model,
            permission_mode=permission_mode,
        )
        await websocket.send_json({"type": "ack", "payload": outcome})
        return
    active = runtime.session_runs.get(session_id)
    if active is None:
        await websocket.send_json(
            {"type": "error", "payload": {"message": f"no active run for session {session_id}"}}
        )
        return
    if msg_type == "stop_generation":
        await active.handle.cancel()
        return
    if msg_type == "compact":
        await active.handle.compact()
        return
    if msg_type == "set_permission_mode":
        mode_value = str(raw.get("mode", ""))
        updated = active.handle.set_permission_mode(mode_value)
        await websocket.send_json(
            {"type": "permission.updated", "payload": {"mode": updated.value}}
        )
        return
    if msg_type == "approval_response":
        await runtime.respond_to_run(
            active.run_id,
            ApprovalResponse(str(raw.get("request_id", "")), str(raw.get("decision", "deny"))),
        )
        return
    if msg_type == "user_answers":
        raw_answers = raw.get("answers")
        answers = (
            {str(k): str(v) for k, v in cast(dict[object, object], raw_answers).items()}
            if isinstance(raw_answers, dict)
            else {}
        )
        await runtime.respond_to_run(
            active.run_id,
            UserResponse(str(raw.get("request_id", "")), answers),
        )
        return
    if msg_type == "plan_response":
        await runtime.respond_to_run(
            active.run_id,
            PlanResponse(
                request_id=str(raw.get("request_id", "")),
                decision=str(raw.get("decision", "reject")),
                target_mode=(
                    None if raw.get("target_mode") is None else str(raw.get("target_mode"))
                ),
                feedback=None if raw.get("feedback") is None else str(raw.get("feedback")),
            ),
        )


def create_ws_router() -> APIRouter:
    router = APIRouter()

    @router.websocket("/api/v1/events")
    async def events(websocket: WebSocket, workspace_id: str, after: int = 0) -> None:
        if not authorize_websocket(websocket, _auth(websocket)):
            await websocket.close(code=1008)
            return
        await websocket.accept()
        try:
            runtime = await _manager(websocket).get(workspace_id)
            async for envelope in runtime.events.subscribe(after):
                await websocket.send_json(envelope)
        except (WebSocketDisconnect, RuntimeError, OSError, KeyError):
            return

    @router.websocket("/api/v1/ws/workspace/{workspace_id}")
    async def workspace_ws(websocket: WebSocket, workspace_id: str, after: int = 0) -> None:
        if not authorize_websocket(websocket, _auth(websocket)):
            await websocket.close(code=1008)
            return
        await websocket.accept()
        try:
            runtime = await _manager(websocket).get(workspace_id)
            async for envelope in runtime.events.subscribe(after):
                await websocket.send_json(envelope)
        except (WebSocketDisconnect, RuntimeError, OSError, KeyError):
            return

    @router.websocket("/api/v1/ws/sessions/{session_id}")
    async def session_ws(
        websocket: WebSocket,
        session_id: str,
        workspace_id: str,
        after: int = 0,
    ) -> None:
        if not authorize_websocket(websocket, _auth(websocket)):
            await websocket.close(code=1008)
            return
        await websocket.accept()
        try:
            runtime = await _manager(websocket).get(workspace_id)
        except (KeyError, RuntimeError, OSError):
            await websocket.close(code=1008)
            return

        await websocket.send_json(
            {"type": "state_snapshot", "payload": runtime.state_snapshot(session_id)}
        )
        hub = runtime.session_hub(session_id)

        async def pump_events() -> None:
            try:
                async for envelope in hub.subscribe(after):
                    await websocket.send_json(envelope)
            except (WebSocketDisconnect, asyncio.CancelledError):
                return

        async def pump_commands() -> None:
            try:
                while True:
                    data = await websocket.receive_json()
                    if isinstance(data, dict):
                        try:
                            await _handle_session_command(
                                websocket,
                                runtime,
                                session_id,
                                cast(dict[str, object], data),
                            )
                        except Exception as exc:
                            await websocket.send_json(
                                {"type": "error", "payload": {"message": str(exc)}}
                            )
            except (WebSocketDisconnect, asyncio.CancelledError):
                return

        sender = asyncio.create_task(pump_events())
        receiver = asyncio.create_task(pump_commands())
        try:
            _done, pending = await asyncio.wait(
                {sender, receiver},
                return_when=asyncio.FIRST_COMPLETED,
            )
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
        except (WebSocketDisconnect, RuntimeError, OSError):
            pass
        finally:
            for task in (sender, receiver):
                if not task.done():
                    task.cancel()
            await asyncio.gather(sender, receiver, return_exceptions=True)

    return router
