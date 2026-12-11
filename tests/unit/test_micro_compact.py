from pathlib import Path

from windcode.context import micro_compact_context
from windcode.domain.messages import Message, Role, TextBlock, ToolCallBlock, ToolResultBlock
from windcode.sessions import ArtifactStore


def test_micro_compact_collapses_older_read_only_tool_outputs(tmp_path: Path) -> None:
    store = ArtifactStore(tmp_path)
    long_output = "\n".join(f"line {i}: some file content here" for i in range(60))
    messages = (
        Message(Role.USER, (TextBlock("turn 1"),)),
        Message(Role.ASSISTANT, (ToolCallBlock("c1", "read_file", {"path": "a.py"}),)),
        Message(Role.TOOL, (ToolResultBlock("c1", "read_file", long_output),)),
        Message(Role.USER, (TextBlock("turn 2"),)),
        Message(Role.ASSISTANT, (ToolCallBlock("c2", "write_file", {"path": "b.py"}),)),
        Message(Role.TOOL, (ToolResultBlock("c2", "write_file", long_output),)),
        Message(Role.USER, (TextBlock("turn 3"),)),
        Message(Role.ASSISTANT, (ToolCallBlock("c3", "read_file", {"path": "c.py"}),)),
        Message(Role.TOOL, (ToolResultBlock("c3", "read_file", long_output),)),
    )

    result = micro_compact_context(
        messages,
        store,
        preserve_recent_turns=1,
        max_older_tool_chars=200,
    )

    assert result.changed is True
    assert result.collapsed_count == 1
    assert len(result.artifacts) == 1

    older_read = result.messages[2].content[0]
    assert isinstance(older_read, ToolResultBlock)
    assert older_read.content.startswith("[collapsed read_file output:")
    assert older_read.artifact_ref is not None

    # Write tool outputs and recent turn outputs remain untouched.
    older_write = result.messages[5].content[0]
    assert isinstance(older_write, ToolResultBlock)
    assert older_write.content == long_output

    recent_read = result.messages[8].content[0]
    assert isinstance(recent_read, ToolResultBlock)
    assert recent_read.content == long_output
