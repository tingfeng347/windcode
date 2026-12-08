from __future__ import annotations

import asyncio
import hashlib
import json
import os
from collections import deque
from collections.abc import AsyncGenerator
from dataclasses import asdict, dataclass, field, is_dataclass
from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import cast
from uuid import uuid4

from windcode import Windcode
from windcode.config import default_user_storage_root, load_config
from windcode.domain.events import (
    AgentEventType,
    ApprovalRequested,
    ApprovalResponse,
    ContextUsageUpdated,
    PlanProposed,
    RunRequest,
    RunResponse,
    UserInputRequested,
    UserResponse,
    event_to_dict,
)
from windcode.providers import ProviderService
from windcode.runtime.run_handle import RunHandle
from windcode.sessions import SessionMetadata


def json_value(value: object) -> object:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, Path):
        return str(value)
    if isinstance(value, Enum):
        return value.value
    if is_dataclass(value) and not isinstance(value, type):
        return json_value(asdict(value))
    if isinstance(value, dict):
        mapping = cast(dict[object, object], value)
        return {str(key): json_value(item) for key, item in mapping.items()}
    if isinstance(value, (tuple, list, set, frozenset)):
        sequence = cast(tuple[object, ...] | list[object] | set[object] | frozenset[object], value)
        return [json_value(item) for item in sequence]
    return value


@dataclass(frozen=True, slots=True)
class WorkspaceEntry:
    workspace_id: str
    name: str
    path: Path

    def to_dict(self) -> dict[str, str]:
        return {"id": self.workspace_id, "name": self.name, "path": str(self.path)}


class WorkspaceStore:
    def __init__(self, path: Path) -> None:
        self.path = path
        self._entries: dict[str, WorkspaceEntry] = {}
        self.selected: str | None = None
        self._load()

    @staticmethod
    def identity(path: Path) -> str:
        return hashlib.sha256(str(path).encode()).hexdigest()[:16]

    def _load(self) -> None:
        try:
            parsed = cast(object, json.loads(self.path.read_text(encoding="utf-8")))
        except (FileNotFoundError, OSError, json.JSONDecodeError):
            return
        if not isinstance(parsed, dict):
            return
        raw = cast(dict[str, object], parsed)
        workspaces = raw.get("workspaces")
        if not isinstance(workspaces, list):
            workspaces = []
        for item in cast(list[object], workspaces):
            if not isinstance(item, dict):
                continue
            value = cast(dict[str, object], item)
            try:
                path = Path(str(value["path"])).expanduser().resolve()
            except (KeyError, OSError):
                continue
            entry = WorkspaceEntry(
                str(value.get("id") or self.identity(path)),
                str(value.get("name") or path.name or str(path)),
                path,
            )
            self._entries[entry.workspace_id] = entry
        selected = raw.get("selected")
        if isinstance(selected, str) and selected in self._entries:
            self.selected = selected

    def _write(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        payload = {
            "selected": self.selected,
            "workspaces": [entry.to_dict() for entry in self.list()],
        }
        temporary = self.path.with_suffix(f".tmp-{uuid4().hex}")
        try:
            descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
                json.dump(payload, stream, ensure_ascii=False, indent=2, sort_keys=True)
                stream.write("\n")
                stream.flush()
                os.fsync(stream.fileno())
            temporary.replace(self.path)
        finally:
            temporary.unlink(missing_ok=True)

    def list(self) -> tuple[WorkspaceEntry, ...]:
        return tuple(sorted(self._entries.values(), key=lambda item: item.name.casefold()))

    def add(self, path: Path, *, select: bool = True) -> WorkspaceEntry:
        resolved = path.expanduser().resolve(strict=True)
        if not resolved.is_dir():
            raise ValueError("workspace is not a directory")
        workspace_id = self.identity(resolved)
        entry = WorkspaceEntry(workspace_id, resolved.name or str(resolved), resolved)
        self._entries[workspace_id] = entry
        if select:
            self.selected = workspace_id
        self._write()
        return entry

    def remove(self, workspace_id: str) -> WorkspaceEntry:
        entry = self._entries.pop(workspace_id)
        if self.selected == workspace_id:
            self.selected = next(iter(self._entries), None)
        self._write()
        return entry

    def select(self, workspace_id: str) -> WorkspaceEntry:
        entry = self._entries[workspace_id]
        self.selected = workspace_id
        self._write()
        return entry

    def get(self, workspace_id: str | None = None) -> WorkspaceEntry:
        selected = workspace_id or self.selected
        if selected is None:
            raise KeyError("no workspace selected")
        return self._entries[selected]


class EventHub:
    def __init__(self, *, capacity: int = 4096) -> None:
        self._sequence = 0
        self._history: deque[dict[str, object]] = deque(maxlen=capacity)
        self._subscribers: set[asyncio.Queue[dict[str, object]]] = set()
        self._lock = asyncio.Lock()

    async def publish(self, envelope: dict[str, object]) -> dict[str, object]:
        async with self._lock:
            self._sequence += 1
            value = {"stream_sequence": self._sequence, **envelope}
            self._history.append(value)
            for subscriber in tuple(self._subscribers):
                subscriber.put_nowait(value)
            return value

    async def subscribe(self, after: int = 0) -> AsyncGenerator[dict[str, object], None]:
        queue: asyncio.Queue[dict[str, object]] = asyncio.Queue()
        async with self._lock:
            backlog = tuple(
                item
                for item in self._history
                if isinstance(item.get("stream_sequence"), int)
                and cast(int, item["stream_sequence"]) > after
            )
            self._subscribers.add(queue)
        try:
            for item in backlog:
                yield item
            while True:
                yield await queue.get()
        finally:
            self._subscribers.discard(queue)


@dataclass(frozen=True, slots=True)
class QueuedPrompt:
    id: str
    prompt: str
    model: str | None = None
    permission_mode: str | None = None

    def to_dict(self) -> dict[str, object]:
        return {
            "id": self.id,
            "prompt": self.prompt,
            "model": self.model,
            "permission_mode": self.permission_mode,
        }


@dataclass(slots=True)
class ActiveSessionRun:
    session_id: str
    run_id: str
    handle: RunHandle
    status: str = "running"
    pending_approvals: dict[str, dict[str, object]] = field(
        default_factory=dict[str, dict[str, object]]
    )
    pending_questions: dict[str, dict[str, object]] = field(
        default_factory=dict[str, dict[str, object]]
    )
    pending_plans: dict[str, dict[str, object]] = field(
        default_factory=dict[str, dict[str, object]]
    )
    context_usage: dict[str, object] | None = None


class WorkspaceRuntime:
    def __init__(self, entry: WorkspaceEntry, *, state_root: Path | None = None) -> None:
        self.entry = entry
        self.client: Windcode | None = None
        self.provider_service: ProviderService | None = None
        self.config_file = entry.path / ".windcode" / "config.toml"
        self.events = EventHub()
        self.runs: dict[str, RunHandle] = {}
        self.session_runs: dict[str, ActiveSessionRun] = {}
        self._session_hubs: dict[str, EventHub] = {}
        self._queued_prompts: dict[str, deque[QueuedPrompt]] = {}
        self._tasks: set[asyncio.Task[None]] = set()
        self._state_root = state_root

    @property
    def user_skill_root(self) -> Path:
        return (self._state_root or default_user_storage_root()) / "skills"

    def session_hub(self, session_id: str) -> EventHub:
        hub = self._session_hubs.get(session_id)
        if hub is None:
            hub = EventHub()
            self._session_hubs[session_id] = hub
        return hub

    def _effective_state_root(self) -> Path:
        if self.client is not None:
            return self.client.state_root
        return self._state_root or default_user_storage_root()

    async def open(self) -> None:
        if self.client is not None:
            return
        config = load_config(self.entry.path, tolerate_provider_errors=True)
        client = Windcode.open(config, workspace=self.entry.path, state_root=self._state_root)
        await client.__aenter__()
        self.client = client
        self.provider_service = client.create_provider_service(config_file=self.config_file)

    def require_client(self) -> Windcode:
        if self.client is None:
            raise RuntimeError("workspace runtime is not open")
        return self.client

    def require_providers(self) -> ProviderService:
        if self.provider_service is None:
            raise RuntimeError("provider service is not open")
        self.provider_service.update_config(self.require_client().config)
        return self.provider_service

    async def _publish_both(
        self,
        envelope: dict[str, object],
        *,
        session_id: str | None,
    ) -> None:
        await self.events.publish(envelope)
        if session_id is not None:
            await self.session_hub(session_id).publish(envelope)

    async def start_run(
        self,
        prompt: str,
        *,
        session_id: str | None,
        model: str | None,
        permission_mode: str | None,
    ) -> tuple[str, str]:
        if session_id is not None and session_id in self.session_runs:
            raise RuntimeError(f"session {session_id} already has an active run")
        client = self.require_client()
        handle = client.start_run(
            RunRequest(
                prompt,
                self.entry.path,
                session_id=session_id,
                model=model,
                permission_mode=permission_mode,
            )
        )
        started: asyncio.Future[tuple[str, str]] = asyncio.get_running_loop().create_future()
        task = asyncio.create_task(self._consume(handle, started))
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return await started

    async def steer_or_queue(
        self,
        session_id: str | None,
        prompt: str,
        *,
        mode: str = "steer",
        model: str | None = None,
        permission_mode: str | None = None,
    ) -> dict[str, object]:
        active = self.session_runs.get(session_id) if session_id is not None else None
        if active is None:
            new_session_id, run_id = await self.start_run(
                prompt,
                session_id=session_id,
                model=model,
                permission_mode=permission_mode,
            )
            return {"action": "started", "session_id": new_session_id, "run_id": run_id}
        if mode == "steer":
            active.handle.steer(prompt)
            return {"action": "steered", "session_id": active.session_id, "run_id": active.run_id}
        assert session_id is not None
        item = QueuedPrompt(
            id=uuid4().hex[:10],
            prompt=prompt,
            model=model,
            permission_mode=permission_mode,
        )
        queue = self._queued_prompts.setdefault(session_id, deque())
        queue.append(item)
        await self._publish_both(
            {
                "type": "queue.updated",
                "workspace_id": self.entry.workspace_id,
                "session_id": session_id,
                "run_id": active.run_id,
                "payload": {"queued_prompts": [entry.to_dict() for entry in queue]},
            },
            session_id=session_id,
        )
        return {
            "action": "queued",
            "session_id": session_id,
            "run_id": active.run_id,
            "queued_id": item.id,
        }

    async def respond_to_run(self, run_id: str, response: RunResponse) -> None:
        handle = self.get_run(run_id)
        await handle.respond(response)
        for active in self.session_runs.values():
            if active.run_id != run_id:
                continue
            if isinstance(response, ApprovalResponse):
                active.pending_approvals.pop(response.request_id, None)
            elif isinstance(response, UserResponse):
                active.pending_questions.pop(response.request_id, None)
            else:
                active.pending_plans.pop(response.request_id, None)
            active.status = self._derive_status(active)
            await self._publish_status_change(active)
            break

    @staticmethod
    def _derive_status(active: ActiveSessionRun) -> str:
        if active.pending_approvals:
            return "waiting_approval"
        if active.pending_plans:
            return "waiting_plan"
        if active.pending_questions:
            return "waiting_input"
        return "running"

    async def _publish_status_change(self, active: ActiveSessionRun) -> None:
        await self._publish_both(
            {
                "type": "session.status",
                "workspace_id": self.entry.workspace_id,
                "session_id": active.session_id,
                "run_id": active.run_id,
                "payload": {"status": active.status},
            },
            session_id=active.session_id,
        )

    def state_snapshot(self, session_id: str) -> dict[str, object]:
        active = self.session_runs.get(session_id)
        queue = self._queued_prompts.get(session_id, ())
        default_mode = (
            self.client.config.permission.mode.value if self.client is not None else "default"
        )
        if active is None:
            return {
                "session_id": session_id,
                "status": "idle",
                "run_id": None,
                "permission_mode": default_mode,
                "pending_approvals": [],
                "pending_questions": [],
                "pending_plans": [],
                "context_usage": None,
                "active_subagents": [],
                "queued_prompts": [item.to_dict() for item in queue],
            }
        return {
            "session_id": session_id,
            "status": active.status,
            "run_id": active.run_id,
            "permission_mode": active.handle.permission_mode.value,
            "pending_approvals": list(active.pending_approvals.values()),
            "pending_questions": list(active.pending_questions.values()),
            "pending_plans": list(active.pending_plans.values()),
            "context_usage": active.context_usage,
            "active_subagents": list(active.handle.subagent_snapshots()),
            "queued_prompts": [item.to_dict() for item in queue],
        }

    def session_status(self, session_id: str) -> str:
        active = self.session_runs.get(session_id)
        return active.status if active is not None else "idle"

    async def _consume(self, handle: RunHandle, started: asyncio.Future[tuple[str, str]]) -> None:
        active_run_id: str | None = None
        active_session_id: str | None = None
        active_sdk_sequence: int | None = None
        try:
            async for event in handle:
                active_run_id = event.run_id
                active_session_id = event.session_id
                active_sdk_sequence = event.sequence
                self.runs[event.run_id] = handle
                if event.session_id not in self.session_runs:
                    self.session_runs[event.session_id] = ActiveSessionRun(
                        session_id=event.session_id,
                        run_id=event.run_id,
                        handle=handle,
                    )
                if not started.done():
                    started.set_result((event.session_id, event.run_id))
                await self._publish_event(event)
            result = await handle.result()
            await self._publish_both(
                {
                    "type": "run.finished",
                    "workspace_id": self.entry.workspace_id,
                    "session_id": active_session_id,
                    "run_id": active_run_id,
                    "sdk_sequence": active_sdk_sequence,
                    "payload": json_value(result),
                },
                session_id=active_session_id,
            )
        except asyncio.CancelledError:
            if not started.done():
                started.cancel()
            raise
        except Exception as exc:
            if not started.done():
                started.set_exception(exc)
            await self._publish_both(
                {
                    "type": "error",
                    "workspace_id": self.entry.workspace_id,
                    "session_id": active_session_id,
                    "run_id": active_run_id,
                    "sdk_sequence": active_sdk_sequence,
                    "payload": {"message": str(exc), "error_type": type(exc).__name__},
                },
                session_id=active_session_id,
            )
        finally:
            if active_run_id is not None:
                self.runs.pop(active_run_id, None)
            if active_session_id is not None:
                current = self.session_runs.get(active_session_id)
                if current is not None and current.run_id == active_run_id:
                    self.session_runs.pop(active_session_id, None)
                await self._dispatch_next_queued(active_session_id)

    async def _dispatch_next_queued(self, session_id: str) -> None:
        queue = self._queued_prompts.get(session_id)
        if not queue or self.client is None or session_id in self.session_runs:
            return
        next_item = queue.popleft()
        await self._publish_both(
            {
                "type": "queue.updated",
                "workspace_id": self.entry.workspace_id,
                "session_id": session_id,
                "run_id": None,
                "payload": {"queued_prompts": [entry.to_dict() for entry in queue]},
            },
            session_id=session_id,
        )
        try:
            await self.start_run(
                next_item.prompt,
                session_id=session_id,
                model=next_item.model,
                permission_mode=next_item.permission_mode,
            )
        except Exception:
            pass

    async def _publish_event(self, event: AgentEventType) -> None:
        payload = event_to_dict(event)
        active = self.session_runs.get(event.session_id)
        if active is not None:
            if isinstance(event, ApprovalRequested):
                active.pending_approvals[event.request_id] = payload
                active.status = self._derive_status(active)
            elif isinstance(event, UserInputRequested):
                active.pending_questions[event.request_id] = payload
                active.status = self._derive_status(active)
            elif isinstance(event, PlanProposed):
                active.pending_plans[event.request_id] = payload
                active.status = self._derive_status(active)
            elif isinstance(event, ContextUsageUpdated):
                active.context_usage = payload
        await self._publish_both(
            {
                "type": "run.event",
                "workspace_id": self.entry.workspace_id,
                "session_id": event.session_id,
                "run_id": event.run_id,
                "sdk_sequence": event.sequence,
                "payload": payload,
            },
            session_id=event.session_id,
        )

    def get_run(self, run_id: str) -> RunHandle:
        try:
            return self.runs[run_id]
        except KeyError as exc:
            raise KeyError(f"unknown active run: {run_id}") from exc

    def list_sessions_enriched(self) -> list[dict[str, object]]:
        items: list[dict[str, object]] = []
        for meta in self.require_client().list_sessions():
            raw = meta.to_dict()
            raw["runtime_status"] = self.session_status(meta.session_id)
            items.append(cast(dict[str, object], raw))
        return items

    def search_sessions(self, query: str, *, limit: int = 30) -> list[dict[str, object]]:
        cleaned = query.strip().casefold()
        if not cleaned:
            return []
        client = self.require_client()
        matches: list[dict[str, object]] = []
        sessions: tuple[SessionMetadata, ...] = client.list_sessions()
        for meta in sessions:
            if cleaned in meta.summary.casefold():
                matches.append(
                    {
                        "session_id": meta.session_id,
                        "summary": meta.summary,
                        "record_id": None,
                        "snippet": meta.summary,
                        "updated_at": meta.updated_at.isoformat(),
                    }
                )
                if len(matches) >= limit:
                    break
            for record in client.load_session_records(meta.session_id):
                if record.record_type != "conversation_message":
                    continue
                text = json.dumps(record.payload, ensure_ascii=False)
                pos = text.casefold().find(cleaned)
                if pos == -1:
                    continue
                start = max(0, pos - 40)
                end = min(len(text), pos + len(cleaned) + 80)
                matches.append(
                    {
                        "session_id": meta.session_id,
                        "summary": meta.summary or "会话",
                        "record_id": record.record_id,
                        "snippet": text[start:end],
                        "updated_at": record.created_at.isoformat(),
                    }
                )
                if len(matches) >= limit:
                    return matches
        return matches

    def list_traces(self, *, limit: int = 50) -> list[dict[str, object]]:
        traces_dir = self._effective_state_root() / "traces"
        if not traces_dir.is_dir():
            return []
        files = sorted(
            traces_dir.glob("*.jsonl"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        summaries: list[dict[str, object]] = []
        for trace_file in files[:limit]:
            run_id = trace_file.stem
            records = self._read_trace_lines(trace_file)
            if not records:
                continue
            started = records[0].get("created_at") or records[0].get("timestamp")
            ended = records[-1].get("created_at") or records[-1].get("timestamp")
            models: list[str] = []
            providers: list[str] = []
            status = "running"
            error_message: str | None = None
            summed_usage = {
                "input_tokens": 0,
                "output_tokens": 0,
                "cache_read_tokens": 0,
                "cache_write_tokens": 0,
            }
            completed_usage: dict[str, int] | None = None
            for item in records:
                kind = str(item.get("kind", ""))
                if kind == "model_started":
                    model = str(item.get("model", ""))
                    if model and model not in models:
                        models.append(model)
                    provider = str(item.get("provider", ""))
                    if provider and provider not in providers:
                        providers.append(provider)
                elif kind == "usage_updated":
                    raw_usage = item.get("usage")
                    if isinstance(raw_usage, dict):
                        u = cast(dict[str, object], raw_usage)
                        for k in summed_usage:
                            val = u.get(k)
                            if isinstance(val, int):
                                summed_usage[k] += val
                elif kind == "run_completed":
                    raw_usage = item.get("usage")
                    if isinstance(item.get("result"), dict):
                        res = cast(dict[str, object], item["result"])
                        status = str(res.get("status", "completed"))
                        raw_usage = res.get("usage")
                    else:
                        status = "completed"
                    if isinstance(raw_usage, dict):
                        u = cast(dict[str, object], raw_usage)
                        parsed_usage = {
                            k: val if isinstance(val := u.get(k), int) else 0 for k in summed_usage
                        }
                        if any(parsed_usage.values()):
                            completed_usage = parsed_usage
                elif kind == "run_failed":
                    status = "failed"
                    error_message = str(item.get("message", ""))
                elif kind == "run_cancelled":
                    status = "cancelled"
            usage = completed_usage if completed_usage is not None else summed_usage
            summaries.append(
                {
                    "run_id": run_id,
                    "session_id": records[0].get("session_id"),
                    "status": status,
                    "models": models,
                    "providers": providers,
                    "event_count": len(records),
                    "usage": usage,
                    "started_at": started,
                    "ended_at": ended,
                    "error_message": error_message,
                }
            )
        return summaries

    def get_trace(self, run_id: str) -> list[dict[str, object]]:
        safe_id = Path(run_id).name
        if safe_id != run_id:
            raise KeyError("invalid trace id")
        trace_file = self._effective_state_root() / "traces" / f"{safe_id}.jsonl"
        if not trace_file.is_file():
            raise KeyError(f"trace not found: {run_id}")
        return self._read_trace_lines(trace_file)

    @staticmethod
    def _normalize_trace_record(raw: dict[str, object]) -> dict[str, object]:
        inner = raw.get("event")
        if isinstance(inner, dict):
            normalized = dict(cast(dict[str, object], inner))
            for key in ("run_id", "session_id", "timestamp", "elapsed_seconds", "error_category"):
                if key not in normalized and key in raw:
                    normalized[key] = raw[key]
            created_at = (
                normalized.get("created_at") or raw.get("timestamp") or raw.get("created_at")
            )
            if created_at is not None:
                normalized["created_at"] = created_at
            return normalized
        normalized = dict(raw)
        if "created_at" not in normalized and "timestamp" in normalized:
            normalized["created_at"] = normalized["timestamp"]
        return normalized

    @classmethod
    def _read_trace_lines(cls, path: Path) -> list[dict[str, object]]:
        items: list[dict[str, object]] = []
        try:
            for line in path.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                parsed = cast(object, json.loads(line))
                if isinstance(parsed, dict):
                    items.append(cls._normalize_trace_record(cast(dict[str, object], parsed)))
        except (OSError, json.JSONDecodeError):
            return items
        return items

    async def close(self) -> None:
        if self.client is None:
            return
        await self.client.aclose()
        if self._tasks:
            await asyncio.gather(*tuple(self._tasks), return_exceptions=True)
        self._tasks.clear()
        self.runs.clear()
        self.session_runs.clear()
        self.client = None
        self.provider_service = None


class WebRuntimeManager:
    def __init__(self, store: WorkspaceStore, *, state_root: Path | None = None) -> None:
        self.store = store
        self._runtimes: dict[str, WorkspaceRuntime] = {}
        self._lock = asyncio.Lock()
        self._state_root = state_root

    async def get(self, workspace_id: str | None = None) -> WorkspaceRuntime:
        entry = self.store.get(workspace_id)
        async with self._lock:
            runtime = self._runtimes.get(entry.workspace_id)
            if runtime is None:
                runtime = WorkspaceRuntime(entry, state_root=self._state_root)
                await runtime.open()
                self._runtimes[entry.workspace_id] = runtime
            return runtime

    async def remove(self, workspace_id: str) -> WorkspaceEntry:
        runtime = self._runtimes.pop(workspace_id, None)
        if runtime is not None:
            await runtime.close()
        return self.store.remove(workspace_id)

    async def close(self) -> None:
        await asyncio.gather(*(runtime.close() for runtime in self._runtimes.values()))
        self._runtimes.clear()
