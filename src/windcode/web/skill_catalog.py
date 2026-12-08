# ruff: noqa: RUF001

from __future__ import annotations

import asyncio
import re
from collections.abc import Mapping
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Literal, cast

import httpx
import yaml

from windcode.extensions.models import normalize_id
from windcode.extensions.skills.parser import SkillMetadata, parse_skill_metadata

SKILLS_REGISTRY_URL = "https://skills.sh/api/search"
_REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
_SLUG_RE = re.compile(r"[^a-z0-9-]+")
_ALLOWED_FRONTMATTER_KEYS = frozenset(
    {"name", "description", "license", "compatibility", "metadata", "allowed-tools"}
)
_MAX_SKILL_BYTES = 262_144

SkillCatalogSource = Literal["curated", "registry"]
SkillCatalogQuerySource = Literal["all", "curated", "registry"]


@dataclass(frozen=True, slots=True)
class SkillCatalogEntry:
    id: str
    title: str
    description: str
    repo: str
    branch: str | None
    skill_path: str | None
    repository_url: str
    source: SkillCatalogSource
    category: str
    tags: tuple[str, ...]
    installs: int | None = None

    def to_dict(self) -> dict[str, object]:
        data = asdict(self)
        data["tags"] = list(self.tags)
        return data


CURATED_SKILLS: tuple[SkillCatalogEntry, ...] = (
    SkillCatalogEntry(
        id="frontend-design",
        title="Frontend Design",
        description="Anthropic 官方前端视觉与交互设计 Skill，帮助生成高质感、避免同质化的界面。",
        repo="anthropics/skills",
        branch="main",
        skill_path="skills/frontend-design/SKILL.md",
        repository_url="https://github.com/anthropics/skills",
        source="curated",
        category="frontend",
        tags=("ui", "design", "css", "frontend", "anthropic"),
    ),
    SkillCatalogEntry(
        id="mcp-builder",
        title="MCP Builder",
        description="官方 MCP Server 设计与开发指南，覆盖 TypeScript / Python SDK 与工具契约校验。",
        repo="anthropics/skills",
        branch="main",
        skill_path="skills/mcp-builder/SKILL.md",
        repository_url="https://github.com/anthropics/skills",
        source="curated",
        category="mcp",
        tags=("mcp", "sdk", "python", "typescript", "anthropic"),
    ),
    SkillCatalogEntry(
        id="webapp-testing",
        title="Webapp Testing",
        description="Web 应用端到端测试工作流指南，包含 Playwright 浏览器自动化与控制台排查。",
        repo="anthropics/skills",
        branch="main",
        skill_path="skills/webapp-testing/SKILL.md",
        repository_url="https://github.com/anthropics/skills",
        source="curated",
        category="testing",
        tags=("testing", "playwright", "e2e", "browser", "anthropic"),
    ),
    SkillCatalogEntry(
        id="skill-creator",
        title="Skill Creator",
        description="编写、评估与打磨高质量 Agent Skill（SKILL.md）的结构化方法论。",
        repo="anthropics/skills",
        branch="main",
        skill_path="skills/skill-creator/SKILL.md",
        repository_url="https://github.com/anthropics/skills",
        source="curated",
        category="meta",
        tags=("skill", "authoring", "eval", "anthropic"),
    ),
    SkillCatalogEntry(
        id="pdf",
        title="PDF",
        description="PDF 读取、表格抽取、合并拆分与文档生成最佳实践。",
        repo="anthropics/skills",
        branch="main",
        skill_path="skills/pdf/SKILL.md",
        repository_url="https://github.com/anthropics/skills",
        source="curated",
        category="documents",
        tags=("pdf", "documents", "extract", "anthropic"),
    ),
    SkillCatalogEntry(
        id="docx",
        title="DOCX",
        description="Word (.docx) 文档读取、结构化编辑、批注与版式维护工具指南。",
        repo="anthropics/skills",
        branch="main",
        skill_path="skills/docx/SKILL.md",
        repository_url="https://github.com/anthropics/skills",
        source="curated",
        category="documents",
        tags=("word", "docx", "documents", "anthropic"),
    ),
    SkillCatalogEntry(
        id="xlsx",
        title="XLSX",
        description="Excel 电子表格数据分析、公式计算、格式排版与批量导出指南。",
        repo="anthropics/skills",
        branch="main",
        skill_path="skills/xlsx/SKILL.md",
        repository_url="https://github.com/anthropics/skills",
        source="curated",
        category="documents",
        tags=("excel", "xlsx", "spreadsheet", "data", "anthropic"),
    ),
    SkillCatalogEntry(
        id="pptx",
        title="PPTX",
        description="PowerPoint 演示文稿读取、幻灯片布局规划与批量生成指南。",
        repo="anthropics/skills",
        branch="main",
        skill_path="skills/pptx/SKILL.md",
        repository_url="https://github.com/anthropics/skills",
        source="curated",
        category="documents",
        tags=("ppt", "pptx", "slides", "anthropic"),
    ),
    SkillCatalogEntry(
        id="doc-coauthoring",
        title="Doc Coauthoring",
        description="多人协作编写技术方案、RFC 与产品设计文档的引导式工作流。",
        repo="anthropics/skills",
        branch="main",
        skill_path="skills/doc-coauthoring/SKILL.md",
        repository_url="https://github.com/anthropics/skills",
        source="curated",
        category="docs",
        tags=("writing", "rfc", "spec", "docs", "anthropic"),
    ),
    SkillCatalogEntry(
        id="react-best-practices",
        title="React Best Practices",
        description="Vercel 官方 React 与 Next.js 性能优化清单，涵盖瀑布流消除、包体积与重渲染。",
        repo="vercel-labs/agent-skills",
        branch="main",
        skill_path="skills/react-best-practices/SKILL.md",
        repository_url="https://github.com/vercel-labs/agent-skills",
        source="curated",
        category="frontend",
        tags=("react", "nextjs", "performance", "vercel"),
    ),
    SkillCatalogEntry(
        id="composition-patterns",
        title="Composition Patterns",
        description="Vercel React 组件组合模式指南，帮助构建高可扩展组件与清晰 Context 边界。",
        repo="vercel-labs/agent-skills",
        branch="main",
        skill_path="skills/composition-patterns/SKILL.md",
        repository_url="https://github.com/vercel-labs/agent-skills",
        source="curated",
        category="frontend",
        tags=("react", "architecture", "components", "vercel"),
    ),
    SkillCatalogEntry(
        id="web-design-guidelines",
        title="Web Design Guidelines",
        description="Vercel 网页界面可用性、无障碍访问、键盘交互与视觉一致性审查准则。",
        repo="vercel-labs/agent-skills",
        branch="main",
        skill_path="skills/web-design-guidelines/SKILL.md",
        repository_url="https://github.com/vercel-labs/agent-skills",
        source="curated",
        category="frontend",
        tags=("ui", "a11y", "design", "vercel"),
    ),
)


def _as_mapping(value: object) -> Mapping[str, object] | None:
    if isinstance(value, Mapping):
        return cast(Mapping[str, object], value)
    return None


def _as_list(value: object) -> list[object]:
    if isinstance(value, list):
        return cast(list[object], value)
    return []


def _safe_skill_slug(raw: str, fallback: str = "custom-skill") -> str:
    candidate = raw.strip().lower().replace("_", "-").replace(" ", "-")
    try:
        return normalize_id(candidate)
    except ValueError:
        slug = _SLUG_RE.sub("-", candidate).strip("-")
        if slug:
            try:
                return normalize_id(slug)
            except ValueError:
                pass
        return fallback


def _validate_repo(repo: str) -> str:
    clean = repo.strip()
    if not _REPO_RE.match(clean):
        raise ValueError(f"invalid GitHub repository: {repo!r}")
    return clean


def _validate_skill_path(skill_path: str | None) -> str | None:
    if skill_path is None:
        return None
    clean = skill_path.strip().lstrip("/")
    if not clean:
        return None
    parts = Path(clean).parts
    if Path(clean).is_absolute() or ".." in parts or "\\" in clean:
        raise ValueError(f"invalid skill path: {skill_path!r}")
    if not clean.endswith("SKILL.md"):
        raise ValueError("skill_path must end with SKILL.md")
    return clean


def normalize_skill_markdown(
    raw_text: str,
    *,
    fallback_name: str,
    fallback_description: str,
    source_repo: str,
) -> tuple[str, str]:
    text = raw_text.lstrip("\ufeff")
    lines = text.splitlines(keepends=True)

    raw_meta: dict[str, Any] = {}
    body = text
    if lines and lines[0].rstrip("\r\n") == "---":
        end_idx: int | None = None
        for idx in range(1, len(lines)):
            if lines[idx].rstrip("\r\n") == "---":
                end_idx = idx
                break
        if end_idx is not None:
            fm_text = "".join(lines[1:end_idx])
            body = "".join(lines[end_idx + 1 :]).lstrip("\r\n")
            try:
                parsed = cast(object, yaml.safe_load(fm_text))
                if isinstance(parsed, dict):
                    raw_meta = cast(dict[str, Any], parsed)
            except yaml.YAMLError:
                raw_meta = {}

    raw_name = str(raw_meta.get("name") or fallback_name)
    safe_fallback = _safe_skill_slug(fallback_name)
    normalized_name = _safe_skill_slug(raw_name, fallback=safe_fallback)

    raw_desc = raw_meta.get("description")
    desc = raw_desc.strip() if isinstance(raw_desc, str) else ""
    if not desc:
        desc = fallback_description.strip() or f"Skill imported from {source_repo}"
    if len(desc) > 1024:
        desc = desc[:1021].rstrip() + "..."

    frontmatter: dict[str, Any] = {
        "name": normalized_name,
        "description": desc,
    }
    metadata_extra: dict[str, Any] = {}
    existing_meta = raw_meta.get("metadata")
    if isinstance(existing_meta, dict):
        metadata_extra.update(cast(dict[str, Any], existing_meta))
    metadata_extra["source_repo"] = source_repo

    for key, val in raw_meta.items():
        if key in {"name", "description", "metadata"}:
            continue
        if key in _ALLOWED_FRONTMATTER_KEYS:
            frontmatter[key] = val
        else:
            metadata_extra[key] = val

    frontmatter["metadata"] = metadata_extra
    dumped = yaml.safe_dump(frontmatter, sort_keys=False, allow_unicode=True).strip()
    normalized_md = f"---\n{dumped}\n---\n\n{body.rstrip()}\n"
    return normalized_name, normalized_md


def _matches_query(entry: SkillCatalogEntry, needle: str) -> bool:
    if not needle:
        return True
    haystack = " ".join(
        [
            entry.id,
            entry.title,
            entry.description,
            entry.repo,
            entry.category,
            *entry.tags,
        ]
    ).casefold()
    return needle in haystack


def _parse_registry_skill(raw: Mapping[str, object]) -> SkillCatalogEntry | None:
    source_repo = raw.get("source")
    raw_skill_id = raw.get("skillId") or raw.get("name")
    if not isinstance(source_repo, str) or not _REPO_RE.match(source_repo.strip()):
        return None
    if not isinstance(raw_skill_id, str) or not raw_skill_id.strip():
        return None
    repo = source_repo.strip()
    slug = _safe_skill_slug(raw_skill_id)
    title = str(raw.get("name") or slug).strip()
    installs_val = raw.get("installs")
    installs = int(installs_val) if isinstance(installs_val, (int, float)) else None
    return SkillCatalogEntry(
        id=slug,
        title=title,
        description=f"来自社区开源仓库 {repo} 的 Skill（{raw_skill_id.strip()}）。",
        repo=repo,
        branch=None,
        skill_path=None,
        repository_url=f"https://github.com/{repo}",
        source="registry",
        category="community",
        tags=("skills.sh", repo),
        installs=installs,
    )


async def search_skill_catalog(
    query: str = "",
    *,
    source: SkillCatalogQuerySource = "all",
    limit: int = 24,
    client: httpx.AsyncClient | None = None,
) -> dict[str, object]:
    clean_query = query.strip()
    needle = clean_query.casefold()

    curated_matches: list[SkillCatalogEntry] = []
    if source in {"all", "curated"}:
        curated_matches = [entry for entry in CURATED_SKILLS if _matches_query(entry, needle)]

    registry_matches: list[SkillCatalogEntry] = []
    registry_status: Literal["ok", "idle", "degraded"] = "idle"
    registry_error: str | None = None

    should_query_registry = source == "registry" or (source == "all" and bool(clean_query))
    if should_query_registry:
        params: dict[str, str | int] = {
            "q": clean_query or "agent",
            "limit": min(max(limit, 1), 30),
        }
        try:
            if client is not None:
                resp = await client.get(SKILLS_REGISTRY_URL, params=params, timeout=5.0)
            else:
                async with httpx.AsyncClient(timeout=5.0) as local_client:
                    resp = await local_client.get(SKILLS_REGISTRY_URL, params=params)
            resp.raise_for_status()
            payload = resp.json()
            if not isinstance(payload, dict):
                raise ValueError("invalid skills registry payload")
            seen_pairs = {(item.repo.casefold(), item.id) for item in curated_matches}
            seen_ids = {item.id for item in curated_matches}
            for raw_item in _as_list(cast(dict[str, object], payload).get("skills")):
                mapping = _as_mapping(raw_item)
                if mapping is None:
                    continue
                entry = _parse_registry_skill(mapping)
                if entry is None:
                    continue
                pair = (entry.repo.casefold(), entry.id)
                if pair in seen_pairs or entry.id in seen_ids:
                    continue
                seen_pairs.add(pair)
                seen_ids.add(entry.id)
                registry_matches.append(entry)
            registry_status = "ok"
        except (httpx.HTTPError, ValueError) as exc:
            registry_status = "degraded"
            registry_error = str(exc)

    combined = (curated_matches + registry_matches)[:limit]
    return {
        "items": [entry.to_dict() for entry in combined],
        "query": clean_query,
        "source": source,
        "registry_status": registry_status,
        "registry_error": registry_error,
    }


def _candidate_skill_paths(repo: str, skill_id: str, explicit_path: str | None) -> list[str]:
    if explicit_path is not None:
        return [explicit_path]
    slug = _safe_skill_slug(skill_id)
    candidates = [
        f"skills/{slug}/SKILL.md",
        f"{slug}/SKILL.md",
        f".claude/skills/{slug}/SKILL.md",
        f".windcode/skills/{slug}/SKILL.md",
    ]
    owner_token = repo.split("/", 1)[0].split("-", 1)[0].lower()
    repo_token = repo.split("/", 1)[1].split("-", 1)[0].lower()
    for prefix in (owner_token, repo_token):
        if prefix and slug.startswith(f"{prefix}-"):
            stripped = slug.removeprefix(f"{prefix}-")
            if stripped:
                candidates.append(f"skills/{stripped}/SKILL.md")
                candidates.append(f"{stripped}/SKILL.md")
    candidates.append("SKILL.md")
    return list(dict.fromkeys(candidates))


async def _fetch_raw_skill(
    client: httpx.AsyncClient,
    repo: str,
    branch: str,
    path: str,
) -> str | None:
    url = f"https://raw.githubusercontent.com/{repo}/{branch}/{path}"
    resp = await client.get(url, timeout=8.0)
    if resp.status_code == 404:
        return None
    resp.raise_for_status()
    if len(resp.content) > _MAX_SKILL_BYTES:
        raise ValueError(f"SKILL.md exceeds {_MAX_SKILL_BYTES} bytes limit")
    return resp.text


async def _discover_tree_skill_path(
    client: httpx.AsyncClient,
    repo: str,
    skill_id: str,
) -> tuple[str | None, str | None]:
    url = f"https://api.github.com/repos/{repo}/git/trees/HEAD?recursive=1"
    resp = await client.get(
        url,
        headers={"Accept": "application/vnd.github+json"},
        timeout=8.0,
    )
    if resp.status_code >= 400:
        return None, None
    payload = resp.json()
    if not isinstance(payload, dict):
        return None, None
    tree = _as_list(cast(dict[str, object], payload).get("tree"))
    slug = _safe_skill_slug(skill_id)
    skill_files = [
        str(row["path"])
        for item in tree
        if (row := _as_mapping(item)) is not None
        and row.get("type") == "blob"
        and isinstance(row.get("path"), str)
        and str(row["path"]).endswith("SKILL.md")
    ]
    for path in skill_files:
        parent = Path(path).parent.name.lower()
        if parent == slug or (parent and slug.endswith(f"-{parent}")):
            return path, "HEAD"
    if len(skill_files) == 1:
        return skill_files[0], "HEAD"
    return None, None


async def install_skill_from_repo(
    *,
    repo: str,
    skill_id: str,
    target_root: Path,
    skill_path: str | None = None,
    branch: str | None = None,
    fallback_description: str = "",
    client: httpx.AsyncClient | None = None,
) -> tuple[SkillMetadata, Path]:
    clean_repo = _validate_repo(repo)
    explicit_path = _validate_skill_path(skill_path)
    branches = list(dict.fromkeys([b for b in (branch, "main", "master") if b]))
    paths = _candidate_skill_paths(clean_repo, skill_id, explicit_path)

    raw_text: str | None = None

    async def _download(http_client: httpx.AsyncClient) -> str | None:
        for cand_branch in branches:
            for cand_path in paths:
                content = await _fetch_raw_skill(http_client, clean_repo, cand_branch, cand_path)
                if content is not None:
                    return content
        if explicit_path is None:
            tree_path, tree_branch = await _discover_tree_skill_path(
                http_client, clean_repo, skill_id
            )
            if tree_path and tree_branch:
                return await _fetch_raw_skill(http_client, clean_repo, tree_branch, tree_path)
        return None

    if client is not None:
        raw_text = await _download(client)
    else:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as local_client:
            raw_text = await _download(local_client)

    if raw_text is None:
        raise ValueError(f"未在仓库 {clean_repo} 中找到 Skill {skill_id} 的 SKILL.md")

    normalized_name, normalized_md = normalize_skill_markdown(
        raw_text,
        fallback_name=skill_id,
        fallback_description=fallback_description,
        source_repo=clean_repo,
    )

    return await asyncio.to_thread(
        _write_and_validate_skill,
        target_root,
        normalized_name,
        normalized_md,
    )


def _write_and_validate_skill(
    target_root: Path,
    normalized_name: str,
    normalized_md: str,
) -> tuple[SkillMetadata, Path]:
    resolved_root = target_root.expanduser().resolve()
    skill_dir = (resolved_root / normalized_name).resolve()
    if not skill_dir.is_relative_to(resolved_root) or skill_dir == resolved_root:
        raise ValueError(f"illegal skill installation path for {normalized_name!r}")

    skill_dir.mkdir(parents=True, exist_ok=True)
    entrypoint = skill_dir / "SKILL.md"
    entrypoint.write_text(normalized_md, encoding="utf-8")

    metadata = parse_skill_metadata(skill_dir)
    return metadata, entrypoint
