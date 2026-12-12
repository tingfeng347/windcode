from __future__ import annotations

import math
from dataclasses import dataclass

from windcode.domain.messages import (
    ContentBlock,
    Message,
    ReasoningBlock,
    Role,
    TextBlock,
    ToolCallBlock,
    ToolResultBlock,
)
from windcode.domain.models import ContextCategory, ContextEntry, ModelRequest, Usage


def estimate_text_tokens(text: str) -> int:
    if not text:
        return 0
    return max(1, math.ceil(len(text.encode("utf-8")) / 4))


def _estimate_block_tokens(block: ContentBlock) -> int:
    if isinstance(block, TextBlock):
        return estimate_text_tokens(block.text)
    if isinstance(block, ReasoningBlock):
        return estimate_text_tokens(block.summary)
    if isinstance(block, ToolCallBlock):
        return estimate_text_tokens(block.name) + estimate_text_tokens(str(block.arguments))
    if isinstance(block, ToolResultBlock):
        return estimate_text_tokens(block.content)
    return 256


def estimate_message_tokens(message: Message) -> int:
    return 4 + sum(_estimate_block_tokens(block) for block in message.content)


def _request_entries(
    request: ModelRequest, prompt_sections: tuple[tuple[ContextCategory, str, str], ...]
) -> tuple[ContextEntry, ...]:
    entries: dict[tuple[ContextCategory, str], ContextEntry] = {}

    def add(category: ContextCategory, label: str, tokens: int) -> None:
        if tokens <= 0:
            return
        key = (category, label)
        previous = entries.get(key)
        entries[key] = ContextEntry(
            category,
            label,
            (previous.tokens if previous else 0) + tokens,
            (previous.count if previous else 0) + 1,
        )

    system_tokens = estimate_text_tokens(request.system_prompt)
    for category, label, text in prompt_sections:
        tokens = min(system_tokens, estimate_text_tokens(text))
        add(category, label, tokens)
        system_tokens -= tokens
    add(ContextCategory.SYSTEM, "系统提示词", system_tokens)
    for tool in request.tools:
        add(ContextCategory.TOOLS, tool.name, estimate_text_tokens(str(tool.parameters)) + 8)

    user_index = 0
    for message in request.messages:
        if message.role is Role.SYSTEM:
            skill_name = message.provider_metadata.get("skill_name")
            tokens = estimate_message_tokens(message)
            if isinstance(skill_name, str) and skill_name:
                add(ContextCategory.SKILLS, f"${skill_name}", tokens)
            else:
                is_extension = "extension_source" in message.provider_metadata
                label = "扩展提示" if is_extension else "会话系统消息"
                add(ContextCategory.SYSTEM, label, tokens)
            continue
        if message.role is Role.USER:
            user_index += 1
        dialogue_tokens = 4
        for index, block in enumerate(message.content):
            tokens = _estimate_block_tokens(block)
            if isinstance(block, ToolResultBlock):
                if message.role is Role.TOOL and index == 0:
                    tokens += dialogue_tokens
                    dialogue_tokens = 0
                add(ContextCategory.TOOL_RESULTS, block.name or "工具结果", tokens)
            else:
                dialogue_tokens += tokens
        label = f"对话片段 {user_index}" if user_index else "开场消息"
        add(ContextCategory.CONVERSATION, label, dialogue_tokens)
    return tuple(entries.values())


@dataclass(frozen=True, slots=True)
class ContextBudget:
    estimated_tokens: int
    compaction_at: int
    reserved_output_tokens: int
    remaining_tokens: int
    should_compact: bool
    window_tokens: int = 0
    soft_compaction_at: int = 0
    should_micro_compact: bool = False
    entries: tuple[ContextEntry, ...] = ()


class TokenEstimator:
    def __init__(
        self,
        window_tokens: int,
        *,
        compaction_threshold: float = 0.8,
        soft_compaction_threshold: float | None = None,
        reserved_output_tokens: int = 4_096,
    ) -> None:
        if window_tokens <= reserved_output_tokens:
            raise ValueError("context window must exceed the reserved output budget")
        if not 0 < compaction_threshold < 1:
            raise ValueError("compaction threshold must be between zero and one")
        resolved_soft = (
            min(0.7, compaction_threshold * 0.85)
            if soft_compaction_threshold is None
            else soft_compaction_threshold
        )
        if not 0 < resolved_soft <= compaction_threshold:
            raise ValueError("soft compaction threshold must be in (0, compaction_threshold]")
        self.window_tokens = window_tokens
        self.compaction_threshold = compaction_threshold
        self.soft_compaction_threshold = resolved_soft
        self.reserved_output_tokens = reserved_output_tokens

    def estimate(
        self,
        request: ModelRequest,
        *,
        actual_usage: Usage | None = None,
        incremental_text: str = "",
        prompt_sections: tuple[tuple[ContextCategory, str, str], ...] = (),
    ) -> ContextBudget:
        entries: tuple[ContextEntry, ...] = ()
        if actual_usage is not None and actual_usage.input_tokens > 0:
            estimated = actual_usage.input_tokens
        else:
            entries = _request_entries(request, prompt_sections)
            estimated = sum(entry.tokens for entry in entries)
        estimated += estimate_text_tokens(incremental_text)
        compaction_at = min(
            int(self.window_tokens * self.compaction_threshold),
            self.window_tokens - self.reserved_output_tokens,
        )
        soft_compaction_at = min(
            int(self.window_tokens * self.soft_compaction_threshold),
            compaction_at,
        )
        remaining = max(0, self.window_tokens - self.reserved_output_tokens - estimated)
        return ContextBudget(
            estimated_tokens=estimated,
            compaction_at=compaction_at,
            reserved_output_tokens=self.reserved_output_tokens,
            remaining_tokens=remaining,
            should_compact=estimated >= compaction_at,
            window_tokens=self.window_tokens,
            soft_compaction_at=soft_compaction_at,
            should_micro_compact=estimated >= soft_compaction_at,
            entries=entries,
        )
