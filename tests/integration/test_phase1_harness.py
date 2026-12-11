from __future__ import annotations

import json
from collections.abc import AsyncIterator
from pathlib import Path

from windcode import Windcode
from windcode.cli import run as cli_run
from windcode.config import (
    AppConfig,
    PermissionConfig,
    PermissionMode,
    ProviderConfig,
    ProviderProtocol,
)
from windcode.domain.events import (
    ContextUsageUpdated,
    PlanProposed,
    PlanResponse,
    RunCompleted,
    RunRequest,
    SteeringInjected,
    event_from_dict,
)
from windcode.domain.models import (
    ModelCompleted,
    ModelEvent,
    ModelRequest,
    ModelUsage,
    StopReason,
    TextDelta,
    ToolCallDelta,
    Usage,
)
from windcode.domain.subagents import SubagentRole, SubagentTaskKind
from windcode.memory import (
    MemoryKind,
    MemoryScope,
    MemoryService,
    MemoryStatus,
)
from windcode.runtime.subagents.roles import ROLE_POLICIES, resolve_role_tools
from windcode.tools import create_builtin_registry


class _PlanAndSteerTransport:
    name = "plan-steer-fake"

    def __init__(self, *, mode: str) -> None:
        self.mode = mode
        self.requests: list[ModelRequest] = []

    async def stream(self, request: ModelRequest) -> AsyncIterator[ModelEvent]:
        self.requests.append(request)
        step = len(self.requests)
        if self.mode == "plan":
            if step == 1:
                yield ToolCallDelta(
                    "call_plan",
                    "submit_plan",
                    json.dumps(
                        {
                            "title": "Add helper",
                            "plan_markdown": "- Write note.txt",
                            "recommended_mode": "accept_edits",
                        }
                    ),
                )
                yield ModelCompleted(StopReason.TOOL_USE)
                return
            if step == 2:
                yield ToolCallDelta(
                    "call_write",
                    "write_file",
                    json.dumps({"path": "note.txt", "content": "planned"}),
                )
                yield ModelCompleted(StopReason.TOOL_USE)
                return
            yield TextDelta("Plan executed.")
            yield ModelCompleted(StopReason.STOP)
            return

        if step == 1:
            yield ToolCallDelta("call_1", "glob", json.dumps({"pattern": "*"}))
            yield ModelCompleted(StopReason.TOOL_USE)
            return
        yield TextDelta("Steered completion.")
        usage = Usage(input_tokens=180, output_tokens=18, cache_read_tokens=90)
        yield ModelUsage(usage, prompt_tokens=180)
        yield ModelCompleted(StopReason.STOP, usage)

    async def aclose(self) -> None:
        pass


def _config(tmp_path: Path, mode: PermissionMode = PermissionMode.DEFAULT) -> AppConfig:
    return AppConfig(
        primary_provider="fake",
        providers={
            "fake": ProviderConfig(
                protocol=ProviderProtocol.OPENAI_COMPATIBLE,
                model="fake-model",
                api_key_env="WINDCODE_FAKE_KEY",
            )
        },
        permission=PermissionConfig(mode=mode),
    )


async def test_plan_mode_submit_plan_approves_and_transitions_permission(tmp_path: Path) -> None:
    config = _config(tmp_path, PermissionMode.PLAN)
    transport = _PlanAndSteerTransport(mode="plan")

    async with Windcode.open(config, workspace=tmp_path, state_root=tmp_path / ".state") as client:
        client.register_transport("fake", "fake-model", transport, replace_existing=True)
        handle = client.start_run(RunRequest("plan and write note.txt", tmp_path))
        seen_kinds: list[str] = []
        async for event in handle:
            seen_kinds.append(event.kind)
            if isinstance(event, PlanProposed):
                assert event.title == "Add helper"
                await handle.respond(
                    PlanResponse(event.request_id, "approve", target_mode="accept_edits")
                )
        result = await handle.result()

    assert result.status == "unverified"
    assert "note.txt" in result.changed_files
    assert (tmp_path / "note.txt").read_text(encoding="utf-8") == "planned"
    assert "plan_proposed" in seen_kinds
    assert "context_usage_updated" in seen_kinds


async def test_mid_turn_steering_injects_user_instruction(tmp_path: Path) -> None:
    (tmp_path / "a.txt").write_text("hi", encoding="utf-8")
    config = _config(tmp_path)
    transport = _PlanAndSteerTransport(mode="steer")

    async with Windcode.open(config, workspace=tmp_path, state_root=tmp_path / ".state") as client:
        client.register_transport("fake", "fake-model", transport, replace_existing=True)
        handle = client.start_run(RunRequest("inspect files", tmp_path))
        steered = False
        saw_steering = False
        context_updates: list[ContextUsageUpdated] = []
        async for event in handle:
            if not steered and event.kind == "tool_started":
                handle.steer("focus only on a.txt")
                steered = True
            if isinstance(event, SteeringInjected):
                saw_steering = True
                assert event.text == "focus only on a.txt"
            if isinstance(event, ContextUsageUpdated):
                context_updates.append(event)
        result = await handle.result()
        latest = context_updates[-1]
        records = client.load_session_records(latest.session_id)
        saved = next(
            event_from_dict(record.payload)
            for record in reversed(records)
            if record.payload.get("kind") == ContextUsageUpdated.kind
        )

    assert result.status == "completed"
    assert saw_steering
    assert (latest.prompt_tokens, latest.cached_tokens) == (180, 90)
    assert any(
        entry.category == "tool_results" and entry.label == "glob" for entry in latest.entries
    )
    assert isinstance(saved, ContextUsageUpdated)
    assert saved.entries == latest.entries
    assert saved.prompt_tokens == latest.prompt_tokens
    assert any(
        any(getattr(block, "text", "") == "focus only on a.txt" for block in msg.content)
        for msg in transport.requests[-1].messages
    )


async def test_memory_consolidate_deduplicates_and_promotes(tmp_path: Path) -> None:
    service = MemoryService(tmp_path / ".state", tmp_path)
    first = await service.create_candidate(
        kind=MemoryKind.EXPERIENCE,
        scope=MemoryScope.PROJECT,
        title="Run pytest with uv",
        summary="Always run uv run pytest",
        body="Use uv run pytest -q",
        confidence=0.85,
    )
    second = await service.create_candidate(
        kind=MemoryKind.EXPERIENCE,
        scope=MemoryScope.PROJECT,
        title="Run pytest with uv",
        summary="Duplicate candidate",
        body="Lower confidence duplicate",
        confidence=0.4,
    )

    report = await service.consolidate()

    assert first.memory_id in report.promoted
    assert second.memory_id in report.deduplicated
    assert (await service.get(first.memory_id)).status is MemoryStatus.ACTIVE
    assert (await service.get(second.memory_id)).status is MemoryStatus.ARCHIVED


def test_planner_role_is_read_only() -> None:
    assert ROLE_POLICIES[SubagentRole.PLANNER].allowed_kinds == frozenset({SubagentTaskKind.READ})
    tools = resolve_role_tools(
        SubagentRole.PLANNER,
        SubagentTaskKind.READ,
        frozenset(create_builtin_registry().names()),
    )
    assert "read_file" in tools
    assert "write_file" not in tools


def test_cli_run_json_flag_parses(tmp_path: Path, monkeypatch: object) -> None:
    # Verify argument parsing cleanly rejects missing workspace without starting a run.
    missing = tmp_path / "missing"
    code = cli_run(["run", "hello", "--workspace", str(missing), "--json"])
    assert code == 2
    assert isinstance(RunCompleted, type)
