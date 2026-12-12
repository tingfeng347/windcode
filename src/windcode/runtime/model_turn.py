from __future__ import annotations

import json
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from typing import Any, cast
from uuid import uuid4

from windcode.context import (
    ContextBudget,
    TokenEstimator,
    compact_context,
    micro_compact_context,
    truncate_context,
)
from windcode.domain.errors import WindcodeError
from windcode.domain.events import (
    ContextCompacted,
    ContextUsageUpdated,
    ModelFallback,
    ModelRetrying,
    ModelStarted,
    ReasoningStatus,
    RunResult,
    TextDeltaEvent,
    UsageUpdated,
)
from windcode.domain.messages import (
    Message,
    Role,
    SourcedContextMessage,
    TextBlock,
    ToolCallBlock,
    heal_dangling_tool_calls,
)
from windcode.domain.models import (
    ModelRequest,
    ModelUsage,
    ReasoningDelta,
    TextDelta,
    ToolCallDelta,
    Usage,
)
from windcode.providers import ModelTarget
from windcode.runtime.control import RunControl
from windcode.runtime.event_bus import EventBus
from windcode.runtime.prompts import PromptParts
from windcode.runtime.retry import stream_with_retry
from windcode.runtime.scheduler import ScheduledCall, ToolScheduler
from windcode.sessions import ArtifactStore

EventFields = Callable[[], dict[str, Any]]


@dataclass(slots=True)
class ModelSession:
    model_chain: tuple[ModelTarget, ...]
    system_prompt: str | PromptParts
    max_output_tokens: int | None = None
    stream_idle_timeout_seconds: float = 60.0

    @property
    def prompt_text(self) -> str:
        return (
            self.system_prompt.joined()
            if isinstance(self.system_prompt, PromptParts)
            else self.system_prompt
        )


@dataclass(frozen=True, slots=True)
class ContextWindow:
    token_estimator: TokenEstimator | None = None
    artifact_store: ArtifactStore | None = None
    preserve_recent_turns: int = 8
    max_tool_result_chars: int = 20_000


@dataclass(frozen=True, slots=True)
class RunObservers:
    sourced_context: Callable[[], tuple[SourcedContextMessage, ...]] | None = None
    compact: Callable[[str], Awaitable[None]] | None = None
    completion: Callable[[RunResult], Awaitable[None]] | None = None


@dataclass(frozen=True, slots=True)
class ModelTurnOutcome:
    messages: tuple[Message, ...]
    text: str
    total_usage: Usage
    assistant_message: Message
    scheduled_calls: tuple[ScheduledCall, ...]
    raw_arguments: dict[str, dict[str, Any]]


def _add_usage(left: Usage, right: Usage) -> Usage:
    return Usage(
        input_tokens=left.input_tokens + right.input_tokens,
        output_tokens=left.output_tokens + right.output_tokens,
        cache_read_tokens=left.cache_read_tokens + right.cache_read_tokens,
        cache_write_tokens=left.cache_write_tokens + right.cache_write_tokens,
    )


class ModelTurnRunner:
    """Collect one streamed model response into an executable turn outcome."""

    def __init__(
        self,
        model: ModelSession,
        control: RunControl,
        event_bus: EventBus,
        event_fields: EventFields,
        scheduler: ToolScheduler,
        context: ContextWindow,
        observers: RunObservers,
    ) -> None:
        self._model = model
        self._control = control
        self._event_bus = event_bus
        self._event_fields = event_fields
        self._scheduler = scheduler
        self._context = context
        self._observers = observers

    async def _on_retry(
        self,
        target: ModelTarget,
        attempt: int,
        error: WindcodeError,
    ) -> None:
        await self._event_bus.publish(
            ModelRetrying(
                **self._event_fields(),
                model=target.model,
                attempt=attempt,
                reason=str(error),
            )
        )

    async def _on_fallback(
        self,
        source: ModelTarget,
        target: ModelTarget,
        error: WindcodeError,
    ) -> None:
        await self._event_bus.publish(
            ModelFallback(
                **self._event_fields(),
                from_model=source.model,
                to_model=target.model,
                reason=str(error),
            ),
            durable=True,
        )
        await self._event_bus.publish(ModelStarted(**self._event_fields(), model=target.model))

    def _request(
        self,
        messages: tuple[Message, ...],
        extension_messages: tuple[Message, ...],
    ) -> ModelRequest:
        return ModelRequest(
            model=self._model.model_chain[0].model,
            messages=(*messages, *extension_messages),
            system_prompt=self._model.prompt_text,
            tools=self._scheduler.registry.schemas(),
            max_output_tokens=self._model.max_output_tokens,
        )

    async def _publish_context_usage(
        self,
        budget: ContextBudget,
        *,
        message_count: int,
        compaction_stage: str,
        cache_usage: ModelUsage | None = None,
    ) -> None:
        await self._event_bus.publish(
            ContextUsageUpdated(
                **self._event_fields(),
                used_tokens=budget.estimated_tokens,
                max_tokens=budget.window_tokens,
                cached_tokens=cache_usage.usage.cache_read_tokens if cache_usage else 0,
                message_count=message_count,
                compaction_stage=compaction_stage,
                reserved_output_tokens=budget.reserved_output_tokens,
                prompt_tokens=cache_usage.prompt_tokens if cache_usage else None,
                entries=budget.entries,
            )
        )

    async def _prepare_request(
        self,
        messages: tuple[Message, ...],
    ) -> tuple[tuple[Message, ...], ModelRequest, ContextBudget | None, str]:
        primary = self._model.model_chain[0]
        await self._event_bus.publish(ModelStarted(**self._event_fields(), model=primary.model))
        sourced = (
            () if self._observers.sourced_context is None else self._observers.sourced_context()
        )
        messages = heal_dangling_tool_calls(messages)
        extension_messages = tuple(
            Message(
                Role.SYSTEM,
                (TextBlock(f"[extension source: {item.source_id}]\n{item.content}"),),
                provider_metadata={
                    "extension_source": item.source_id,
                    **({"skill_name": item.skill_name} if item.skill_name else {}),
                },
            )
            for item in sourced
        )
        request = self._request(messages, extension_messages)
        estimator = self._context.token_estimator
        if estimator is None:
            return messages, request, None, "none"

        prompt = self._model.system_prompt
        sections = prompt.context_sections if isinstance(prompt, PromptParts) else ()
        before = estimator.estimate(request, prompt_sections=sections)
        manual_compact = self._control.consume_compaction_request()
        stage = "none"
        if before.should_micro_compact and not manual_compact:
            micro = micro_compact_context(
                messages,
                self._context.artifact_store,
                preserve_recent_turns=min(self._context.preserve_recent_turns, 6),
            )
            if micro.changed:
                messages = micro.messages
                request = self._request(messages, extension_messages)
                before = estimator.estimate(request, prompt_sections=sections)
                stage = "micro"
        if not (before.should_compact or manual_compact):
            return messages, request, before, stage
        if self._observers.compact is not None:
            await self._observers.compact("before")
        candidate = messages
        if self._context.artifact_store is not None:
            candidate = truncate_context(
                messages,
                self._context.artifact_store,
                max_tool_result_chars=self._context.max_tool_result_chars,
                preserve_recent_turns=self._context.preserve_recent_turns,
            ).messages
        compacted = await compact_context(
            candidate,
            primary.transport,
            model=primary.model,
            system_prompt=request.system_prompt,
            preserve_recent_turns=self._context.preserve_recent_turns,
        )
        if not compacted.compacted:
            if self._observers.compact is not None:
                await self._observers.compact("error")
            return messages, request, before, stage

        messages = compacted.messages
        request = self._request(messages, extension_messages)
        after = estimator.estimate(request, prompt_sections=sections)
        await self._event_bus.publish(
            ContextCompacted(
                **self._event_fields(),
                before_tokens=before.estimated_tokens,
                after_tokens=after.estimated_tokens,
            ),
            durable=True,
        )
        if self._observers.compact is not None:
            await self._observers.compact("after")
        return messages, request, after, "checkpoint"

    async def execute(
        self,
        messages: tuple[Message, ...],
        previous_usage: Usage,
    ) -> ModelTurnOutcome:
        messages, request, budget, stage = await self._prepare_request(messages)
        if budget is not None:
            await self._publish_context_usage(
                budget, message_count=len(request.messages), compaction_stage=stage
            )
        text_parts: list[str] = []
        call_order: list[str] = []
        calls: dict[str, dict[str, str]] = {}
        last_call_id = ""
        step_usage = Usage()
        cache_usage: ModelUsage | None = None

        async def on_retry(target: ModelTarget, attempt: int, error: WindcodeError) -> None:
            nonlocal cache_usage
            cache_usage = None
            await self._on_retry(target, attempt, error)

        async def on_fallback(
            source: ModelTarget, target: ModelTarget, error: WindcodeError
        ) -> None:
            nonlocal cache_usage
            cache_usage = None
            await self._on_fallback(source, target, error)

        async for _target, event in stream_with_retry(
            self._model.model_chain,
            request,
            on_retry=on_retry,
            on_fallback=on_fallback,
            idle_timeout_seconds=self._model.stream_idle_timeout_seconds,
        ):
            self._control.check()
            if isinstance(event, TextDelta):
                text_parts.append(event.text)
                await self._event_bus.publish(
                    TextDeltaEvent(**self._event_fields(), text=event.text)
                )
            elif isinstance(event, ReasoningDelta):
                await self._event_bus.publish(
                    ReasoningStatus(**self._event_fields(), status=event.summary)
                )
            elif isinstance(event, ToolCallDelta):
                call_id = event.call_id or last_call_id or uuid4().hex
                if call_id not in calls:
                    calls[call_id] = {"name": event.name, "arguments": ""}
                    call_order.append(call_id)
                calls[call_id]["name"] = event.name or calls[call_id]["name"]
                calls[call_id]["arguments"] += event.arguments_delta
                last_call_id = call_id
            elif isinstance(event, ModelUsage):
                step_usage = event.usage
                if event.prompt_tokens:
                    cache_usage = event
                await self._event_bus.publish(
                    UsageUpdated(
                        **self._event_fields(), usage=_add_usage(previous_usage, step_usage)
                    )
                )
            else:
                step_usage = event.usage

        if budget is not None and cache_usage is not None:
            await self._publish_context_usage(
                budget,
                message_count=len(request.messages),
                compaction_stage=stage,
                cache_usage=cache_usage,
            )
        text = "".join(text_parts)
        assistant_content: list[TextBlock | ToolCallBlock] = []
        if text:
            assistant_content.append(TextBlock(text))

        scheduled: list[ScheduledCall] = []
        raw_arguments: dict[str, dict[str, Any]] = {}
        for call_id in call_order:
            state = calls[call_id]
            try:
                decoded = json.loads(state["arguments"] or "{}")
                if not isinstance(decoded, Mapping):
                    raise ValueError("tool arguments must be an object")
                mapping = cast(Mapping[object, object], decoded)
                arguments = {str(key): value for key, value in mapping.items()}
            except (json.JSONDecodeError, ValueError) as exc:
                arguments = {"_invalid_json": state["arguments"], "_error": str(exc)}
            raw_arguments[call_id] = arguments
            assistant_content.append(ToolCallBlock(call_id, state["name"], arguments))
            scheduled.append(ScheduledCall(call_id, state["name"], arguments))

        return ModelTurnOutcome(
            messages=messages,
            text=text,
            total_usage=_add_usage(previous_usage, step_usage),
            assistant_message=Message(Role.ASSISTANT, tuple(assistant_content)),
            scheduled_calls=tuple(scheduled),
            raw_arguments=raw_arguments,
        )
