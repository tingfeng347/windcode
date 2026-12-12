from windcode.context import TokenEstimator
from windcode.domain.messages import Message, Role, TextBlock, ToolResultBlock
from windcode.domain.models import ContextCategory, ModelRequest, ToolSchema, Usage


def test_uses_actual_usage_as_anchor_and_triggers_at_boundary() -> None:
    estimator = TokenEstimator(10_000, compaction_threshold=0.8, reserved_output_tokens=1_000)
    request = ModelRequest(model="model", messages=(), system_prompt="")

    before = estimator.estimate(request, actual_usage=Usage(input_tokens=7_999))
    at = estimator.estimate(request, actual_usage=Usage(input_tokens=8_000))

    assert not before.should_compact
    assert at.should_compact
    assert at.remaining_tokens == 1_000


def test_estimates_messages_without_usage() -> None:
    request = ModelRequest(
        model="model",
        messages=(Message(Role.USER, (TextBlock("x" * 400),)),),
        system_prompt="system",
    )
    budget = TokenEstimator(10_000, reserved_output_tokens=1_000).estimate(request)
    assert budget.estimated_tokens >= 100


def test_breakdown_accounts_for_the_request_and_groups_tool_results() -> None:
    request = ModelRequest(
        model="model",
        system_prompt="system instructions\n\nskill catalog\n\nrecalled memory",
        tools=(ToolSchema("read", "Read a file", {}),),
        messages=(
            Message(Role.USER, (TextBlock("Read two files"),)),
            Message(Role.TOOL, (ToolResultBlock("1", "read", "abcd"),)),
            Message(Role.TOOL, (ToolResultBlock("2", "read", "abcdefgh"),)),
            Message(
                Role.SYSTEM,
                (TextBlock("loaded skill"),),
                provider_metadata={"skill_name": "review"},
            ),
        ),
    )
    budget = TokenEstimator(10_000).estimate(
        request,
        prompt_sections=(
            (ContextCategory.SKILLS, "catalog", "skill catalog"),
            (ContextCategory.MEMORY, "memory", "recalled memory"),
        ),
    )
    assert {entry.category for entry in budget.entries} == set(ContextCategory)
    assert any(entry.label == "$review" for entry in budget.entries)
    assert sum(entry.tokens for entry in budget.entries) == budget.estimated_tokens == 48
    result = next(
        entry for entry in budget.entries if entry.category is ContextCategory.TOOL_RESULTS
    )
    assert (result.label, result.count, result.tokens) == ("read", 2, 11)
