from __future__ import annotations

from dataclasses import dataclass, replace

from windcode.domain.messages import (
    ContentBlock,
    Message,
    Role,
    ToolCallBlock,
    ToolResultBlock,
)
from windcode.sessions import ArtifactReference, ArtifactStore

_FOLDABLE_TOOLS = frozenset({"read_file", "glob", "grep", "shell", "list_mcp_servers"})


@dataclass(frozen=True, slots=True)
class MicroCompactionResult:
    messages: tuple[Message, ...]
    collapsed_count: int
    artifacts: tuple[ArtifactReference, ...]
    changed: bool


def _recent_cutoff(messages: tuple[Message, ...], preserve_recent_turns: int) -> int:
    user_indexes = [index for index, message in enumerate(messages) if message.role is Role.USER]
    if len(user_indexes) <= preserve_recent_turns:
        return 0
    return user_indexes[-preserve_recent_turns]


def _already_collapsed(block: ToolResultBlock) -> bool:
    return block.content.startswith("[collapsed ")


def _collapse_stub(
    block: ToolResultBlock,
    artifact_store: ArtifactStore | None,
) -> tuple[ToolResultBlock, ArtifactReference | None]:
    ref_path = block.artifact_ref
    artifact: ArtifactReference | None = None
    if ref_path is None and artifact_store is not None:
        _summary, artifact = artifact_store.externalize(block.content, threshold=0)
        if artifact is not None:
            ref_path = artifact.relative_path
    first_line = next((line.strip() for line in block.content.splitlines() if line.strip()), "")
    preview = first_line[:120] + ("..." if len(first_line) > 120 else "")
    ref_suffix = f", artifact={ref_path}" if ref_path else ""
    stub = f"[collapsed {block.name} output: {len(block.content)} chars{ref_suffix}]" + (
        f" {preview}" if preview else ""
    )
    return replace(block, content=stub, artifact_ref=ref_path), artifact


def micro_compact_context(
    messages: tuple[Message, ...],
    artifact_store: ArtifactStore | None = None,
    *,
    preserve_recent_turns: int = 6,
    max_older_tool_chars: int = 600,
) -> MicroCompactionResult:
    """Fold older bulky read-only tool outputs into single-line artifact stubs."""

    cutoff = _recent_cutoff(messages, preserve_recent_turns)
    if cutoff == 0:
        return MicroCompactionResult(messages, 0, (), False)

    completed_calls = {
        block.call_id
        for message in messages
        for block in message.content
        if isinstance(block, ToolResultBlock)
    }
    open_calls = {
        block.call_id
        for message in messages
        for block in message.content
        if isinstance(block, ToolCallBlock) and block.call_id not in completed_calls
    }
    artifacts: list[ArtifactReference] = []
    collapsed_count = 0
    transformed: list[Message] = []

    for index, message in enumerate(messages):
        protected = (
            index >= cutoff
            or message.role is Role.SYSTEM
            or any(
                isinstance(block, ToolCallBlock) and block.call_id in open_calls
                for block in message.content
            )
        )
        if protected:
            transformed.append(message)
            continue
        content: list[ContentBlock] = []
        message_changed = False
        for block in message.content:
            if (
                isinstance(block, ToolResultBlock)
                and not block.is_error
                and block.name in _FOLDABLE_TOOLS
                and len(block.content) > max_older_tool_chars
                and not _already_collapsed(block)
            ):
                stub, ref = _collapse_stub(block, artifact_store)
                if ref is not None:
                    artifacts.append(ref)
                content.append(stub)
                collapsed_count += 1
                message_changed = True
                continue
            content.append(block)
        transformed.append(replace(message, content=tuple(content)) if message_changed else message)

    return MicroCompactionResult(
        messages=tuple(transformed),
        collapsed_count=collapsed_count,
        artifacts=tuple(artifacts),
        changed=collapsed_count > 0,
    )
