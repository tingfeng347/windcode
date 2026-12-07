from pathlib import Path

from windcode.domain.tools import ToolContext
from windcode.tools import add_plan_tool, create_builtin_registry
from windcode.tools.submit_plan import SubmitPlanInput, SubmitPlanTool


async def test_submit_plan_tool_delegates_to_context(tmp_path: Path) -> None:
    captured: list[object] = []

    async def fake_submit(payload: object) -> object:
        captured.append(payload)
        return {"decision": "approve", "mode": "accept_edits"}

    tool = SubmitPlanTool()
    result = await tool.execute(
        ToolContext(
            workspace=tmp_path,
            run_id="r1",
            cancelled=lambda: False,
            submit_plan=fake_submit,
        ),
        SubmitPlanInput(title="Refactor plan", plan_markdown="1. Edit\n2. Test"),
    )

    assert not result.is_error
    assert result.data == {"decision": "approve", "mode": "accept_edits"}
    assert captured == [
        {
            "title": "Refactor plan",
            "plan_markdown": "1. Edit\n2. Test",
            "recommended_mode": "accept_edits",
        }
    ]


def test_add_plan_tool_registers_submit_plan() -> None:
    registry = create_builtin_registry()
    assert "submit_plan" not in registry.names()
    add_plan_tool(registry)
    assert "submit_plan" in registry.names()
