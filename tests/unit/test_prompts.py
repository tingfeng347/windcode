from pathlib import Path

from windcode.config import DelegationMode, PermissionMode
from windcode.extensions.skills.tools import SkillSearchResult
from windcode.instructions import InstructionBlock
from windcode.runtime.prompts import PromptParts, build_prompt_parts, build_system_prompt
from windcode.tools import create_builtin_registry


def test_prompt_orders_instructions_and_requires_actual_verification(tmp_path: Path) -> None:
    root = InstructionBlock(tmp_path / "AGENTS.md", "root rule")
    nested = InstructionBlock(tmp_path / "src" / "WINDCODE.md", "nested rule")

    prompt = build_system_prompt(
        workspace=tmp_path,
        permission_mode=PermissionMode.DEFAULT,
        instructions=(root, nested),
        tools=create_builtin_registry(),
    )

    assert prompt.index("root rule") < prompt.index("nested rule")
    assert "default" in prompt
    assert "read_file" in prompt
    assert "不要虚构" in prompt
    assert "对于问候、闲聊" in prompt
    assert "不得读取文件、执行命令、搜索或以任何方式检查工作区" in prompt
    assert "不要为了了解项目而主动勘察工作区" in prompt
    assert "可使用 GitHub 风格 Markdown" in prompt
    assert "列表、表格、引用、强调、行内代码和围栏代码块" in prompt
    assert str(tmp_path) in prompt


def test_prompt_describes_explicit_and_proactive_delegation_modes(tmp_path: Path) -> None:
    registry = create_builtin_registry()
    explicit = build_system_prompt(
        workspace=tmp_path,
        permission_mode=PermissionMode.DEFAULT,
        instructions=(),
        tools=registry,
        delegation_mode=DelegationMode.EXPLICIT,
    )
    proactive = build_system_prompt(
        workspace=tmp_path,
        permission_mode=PermissionMode.DEFAULT,
        instructions=(),
        tools=registry,
        delegation_mode=DelegationMode.PROACTIVE,
    )
    child = build_system_prompt(
        workspace=tmp_path,
        permission_mode=PermissionMode.DEFAULT,
        instructions=(),
        tools=registry,
        is_subagent=True,
    )
    assert "用户明确要求" in explicit
    assert "wait_subagents" in explicit
    assert "禁止循环调用 list_subagents" in explicit
    assert "可按运行网络策略和权限审批访问外部网络" in explicit
    assert "主动委派" in proactive
    assert "不得继续委派" in child
    assert "不得直接询问用户" in child


def test_prompt_describes_dynamic_skill_loading_policy(tmp_path: Path) -> None:
    prompt = build_system_prompt(
        workspace=tmp_path,
        permission_mode=PermissionMode.DEFAULT,
        instructions=(),
        tools=create_builtin_registry(),
        skills=(SkillSearchResult("skill:review", "review", "Review code", "user:x", None),),
    )

    assert "$review: Review code" in prompt
    assert "直接调用 load_skill" in prompt
    assert "最多调用一次 search_skills" in prompt
    assert "无需再次调用 load_skill" in prompt


def test_prompt_marks_direct_mcp_servers_as_callable_without_select(tmp_path: Path) -> None:
    prompt = build_system_prompt(
        workspace=tmp_path,
        permission_mode=PermissionMode.DEFAULT,
        instructions=(),
        tools=create_builtin_registry(),
        mcp_direct_servers=("tavily-mcp",),
    )

    assert "工具已直接可用" in prompt
    assert "tavily-mcp" in prompt
    # A directly-exposed server must not be pushed through the select flow.
    assert "select:<id>" not in prompt


def test_prompt_describes_select_flow_only_for_search_servers(tmp_path: Path) -> None:
    prompt = build_system_prompt(
        workspace=tmp_path,
        permission_mode=PermissionMode.DEFAULT,
        instructions=(),
        tools=create_builtin_registry(),
        mcp_search_servers=("lazy-server",),
    )

    assert "按需启用" in prompt
    assert "select:<id>" in prompt
    assert "唯一匹配会自动启用" in prompt
    assert "不得重复搜索" in prompt
    assert "lazy-server" in prompt


def test_prompt_reports_configured_but_unavailable_mcp_servers(tmp_path: Path) -> None:
    prompt = build_system_prompt(
        workspace=tmp_path,
        permission_mode=PermissionMode.DEFAULT,
        instructions=(),
        tools=create_builtin_registry(),
        mcp_unavailable_servers=(("project-server", "workspace is untrusted"),),
    )

    assert "project-server: workspace is untrusted" in prompt
    assert "不得声称 Windcode 没有 MCP 集成" in prompt
    assert "list_mcp_servers" in prompt


def test_prompt_routes_explicit_memory_queries_to_memory_tools(tmp_path: Path) -> None:
    enabled = build_system_prompt(
        workspace=tmp_path,
        permission_mode=PermissionMode.DEFAULT,
        instructions=(),
        tools=create_builtin_registry(),
        memory_enabled=True,
    )
    assert "必须调用 memory_list" in enabled
    assert "memory_update" in enabled
    assert "memory_delete" in enabled
    assert "根据完整对话上下文判断用户是否要删除或忘记某条记忆" in enabled
    assert "包括承接上文对象的简短确认" in enabled
    assert "长期记忆的查询、写入、更新和删除只能使用 memory_" in enabled
    assert "不得使用 glob、grep、read_file、shell" in enabled
    assert "自动注入的记忆只用于当前任务上下文" in enabled

    disabled = build_system_prompt(
        workspace=tmp_path,
        permission_mode=PermissionMode.DEFAULT,
        instructions=(),
        tools=create_builtin_registry(),
    )
    assert "长期记忆已禁用或不可用" in disabled
    assert "不得搜索工作区文件" in disabled


def test_prompt_parts_keep_static_prefix_stable_and_avoid_schema_duplication(
    tmp_path: Path,
) -> None:
    registry = create_builtin_registry()
    read_desc = next(s.description for s in registry.schemas() if s.name == "read_file")
    first: PromptParts = build_prompt_parts(
        workspace=tmp_path,
        permission_mode=PermissionMode.DEFAULT,
        instructions=(),
        tools=registry,
        memory_context="",
    )
    second: PromptParts = build_prompt_parts(
        workspace=tmp_path,
        permission_mode=PermissionMode.PLAN,
        instructions=(),
        tools=registry,
        skills=(SkillSearchResult("skill:review", "review", "Review code", "user:x", None),),
        mcp_direct_servers=("tavily",),
        memory_context="## Memo\nUse pytest",
    )

    assert first.static_prefix == second.static_prefix
    assert read_desc not in first.static_prefix
    assert "非 ASCII 字符" not in first.joined()
    assert "submit_plan" in second.dynamic_suffix
