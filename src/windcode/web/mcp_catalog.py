# ruff: noqa: RUF001

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import asdict, dataclass
from typing import Literal, cast

import httpx

MCP_REGISTRY_URL = "https://registry.modelcontextprotocol.io/v0.1/servers"
_ENV_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_SLUG_RE = re.compile(r"[^a-z0-9_-]+")
_PLACEHOLDER_RE = re.compile(r"\{[A-Za-z0-9_]+\}")

McpCatalogSource = Literal["curated", "registry"]
McpCatalogQuerySource = Literal["all", "curated", "registry"]
McpPackageType = Literal["npm", "pypi", "oci", "remote"]


@dataclass(frozen=True, slots=True)
class McpCatalogEnvVar:
    name: str
    description: str = ""
    required: bool = False


@dataclass(frozen=True, slots=True)
class McpCatalogEntry:
    id: str
    name: str
    title: str
    description: str
    repository_url: str | None
    source: McpCatalogSource
    category: str
    tags: tuple[str, ...]
    transport: Literal["stdio", "streamable_http"]
    package_type: McpPackageType
    package_identifier: str | None
    command: str | None
    args: tuple[str, ...]
    url: str | None
    env_vars: tuple[McpCatalogEnvVar, ...]
    headers: tuple[McpCatalogEnvVar, ...]
    version: str | None
    needs_configuration: bool

    def to_dict(self) -> dict[str, object]:
        data = asdict(self)
        data["tags"] = list(self.tags)
        data["args"] = list(self.args)
        data["env_vars"] = [asdict(item) for item in self.env_vars]
        data["headers"] = [asdict(item) for item in self.headers]
        return data


CURATED_MCP_SERVERS: tuple[McpCatalogEntry, ...] = (
    McpCatalogEntry(
        id="context7",
        name="io.github.upstash/context7",
        title="Context7",
        description="实时拉取最新开源库官方文档与版本精确的代码示例，避免 API 幻觉。",
        repository_url="https://github.com/upstash/context7",
        source="curated",
        category="docs",
        tags=("文档", "context7", "upstash", "library-docs", "stdio"),
        transport="stdio",
        package_type="npm",
        package_identifier="@upstash/context7-mcp",
        command="npx",
        args=("-y", "@upstash/context7-mcp"),
        url=None,
        env_vars=(
            McpCatalogEnvVar(
                name="CONTEXT7_API_KEY",
                description="可选，填写后可提升高频文档查询配额",
                required=False,
            ),
        ),
        headers=(),
        version="latest",
        needs_configuration=False,
    ),
    McpCatalogEntry(
        id="playwright",
        name="com.microsoft/playwright-mcp",
        title="Playwright",
        description="微软官方无障碍树驱动的浏览器自动化服务，支持页面交互、截图与网络检查。",
        repository_url="https://github.com/microsoft/playwright-mcp",
        source="curated",
        category="browser",
        tags=("浏览器", "自动化", "测试", "microsoft", "playwright"),
        transport="stdio",
        package_type="npm",
        package_identifier="@playwright/mcp",
        command="npx",
        args=("-y", "@playwright/mcp@latest"),
        url=None,
        env_vars=(),
        headers=(),
        version="latest",
        needs_configuration=False,
    ),
    McpCatalogEntry(
        id="chrome-devtools",
        name="com.google/chrome-devtools-mcp",
        title="Chrome DevTools",
        description=(
            "谷歌 Chrome DevTools MCP，支持性能追踪、DOM/控制台调试与 Core Web Vitals 分析。"
        ),
        repository_url="https://github.com/ChromeDevTools/chrome-devtools-mcp",
        source="curated",
        category="browser",
        tags=("chrome", "devtools", "调试", "性能", "浏览器"),
        transport="stdio",
        package_type="npm",
        package_identifier="chrome-devtools-mcp",
        command="npx",
        args=("-y", "chrome-devtools-mcp@latest"),
        url=None,
        env_vars=(),
        headers=(),
        version="latest",
        needs_configuration=False,
    ),
    McpCatalogEntry(
        id="filesystem",
        name="org.modelcontextprotocol/filesystem",
        title="Filesystem",
        description="官方本地文件系统访问服务，需要在参数中指定允许访问的工作区目录路径。",
        repository_url="https://github.com/modelcontextprotocol/servers",
        source="curated",
        category="files",
        tags=("文件", "目录", "official", "filesystem"),
        transport="stdio",
        package_type="npm",
        package_identifier="@modelcontextprotocol/server-filesystem",
        command="npx",
        args=("-y", "@modelcontextprotocol/server-filesystem", "<workspace-path>"),
        url=None,
        env_vars=(),
        headers=(),
        version="latest",
        needs_configuration=True,
    ),
    McpCatalogEntry(
        id="fetch",
        name="org.modelcontextprotocol/fetch",
        title="Fetch",
        description="官方网页抓取与 HTML 转 Markdown 工具，方便智能体读取在线技术文档与页面内容。",
        repository_url="https://github.com/modelcontextprotocol/servers",
        source="curated",
        category="web",
        tags=("网页", "抓取", "markdown", "official", "fetch"),
        transport="stdio",
        package_type="pypi",
        package_identifier="mcp-server-fetch",
        command="uvx",
        args=("mcp-server-fetch",),
        url=None,
        env_vars=(),
        headers=(),
        version="latest",
        needs_configuration=False,
    ),
    McpCatalogEntry(
        id="git",
        name="org.modelcontextprotocol/git",
        title="Git",
        description="官方 Git 仓库只读与状态检视服务，支持查看日志、分支、差异与提交历史。",
        repository_url="https://github.com/modelcontextprotocol/servers",
        source="curated",
        category="git",
        tags=("git", "仓库", "diff", "official"),
        transport="stdio",
        package_type="pypi",
        package_identifier="mcp-server-git",
        command="uvx",
        args=("mcp-server-git",),
        url=None,
        env_vars=(),
        headers=(),
        version="latest",
        needs_configuration=False,
    ),
    McpCatalogEntry(
        id="github",
        name="com.github/github-mcp-server",
        title="GitHub",
        description="官方 GitHub MCP，支持 Issue、Pull Request、仓库代码搜索与工作流状态查询。",
        repository_url="https://github.com/github/github-mcp-server",
        source="curated",
        category="git",
        tags=("github", "pr", "issue", "仓库", "git"),
        transport="stdio",
        package_type="npm",
        package_identifier="@modelcontextprotocol/server-github",
        command="npx",
        args=("-y", "@modelcontextprotocol/server-github"),
        url=None,
        env_vars=(
            McpCatalogEnvVar(
                name="GITHUB_PERSONAL_ACCESS_TOKEN",
                description="GitHub Personal Access Token",
                required=True,
            ),
        ),
        headers=(),
        version="latest",
        needs_configuration=True,
    ),
    McpCatalogEntry(
        id="sequential-thinking",
        name="org.modelcontextprotocol/sequential-thinking",
        title="Sequential Thinking",
        description="官方分步推理与反思辅助服务，帮助复杂架构设计与多分支问题拆解。",
        repository_url="https://github.com/modelcontextprotocol/servers",
        source="curated",
        category="reasoning",
        tags=("思考", "推理", "planning", "official"),
        transport="stdio",
        package_type="npm",
        package_identifier="@modelcontextprotocol/server-sequential-thinking",
        command="npx",
        args=("-y", "@modelcontextprotocol/server-sequential-thinking"),
        url=None,
        env_vars=(),
        headers=(),
        version="latest",
        needs_configuration=False,
    ),
    McpCatalogEntry(
        id="memory",
        name="org.modelcontextprotocol/memory",
        title="Knowledge Graph Memory",
        description="官方持久化知识图谱记忆服务，支持跨对话实体、关系与观察记录检索。",
        repository_url="https://github.com/modelcontextprotocol/servers",
        source="curated",
        category="memory",
        tags=("记忆", "知识图谱", "graph", "official"),
        transport="stdio",
        package_type="npm",
        package_identifier="@modelcontextprotocol/server-memory",
        command="npx",
        args=("-y", "@modelcontextprotocol/server-memory"),
        url=None,
        env_vars=(),
        headers=(),
        version="latest",
        needs_configuration=False,
    ),
    McpCatalogEntry(
        id="sqlite",
        name="org.modelcontextprotocol/sqlite",
        title="SQLite",
        description="SQLite 数据库查询与 Schema 分析服务，需在参数 --db-path 中填写库文件路径。",
        repository_url="https://github.com/modelcontextprotocol/servers",
        source="curated",
        category="database",
        tags=("sql", "sqlite", "数据库", "db"),
        transport="stdio",
        package_type="pypi",
        package_identifier="mcp-server-sqlite",
        command="uvx",
        args=("mcp-server-sqlite", "--db-path", "<path-to-db>"),
        url=None,
        env_vars=(),
        headers=(),
        version="latest",
        needs_configuration=True,
    ),
    McpCatalogEntry(
        id="postgres",
        name="org.modelcontextprotocol/postgres",
        title="PostgreSQL",
        description="PostgreSQL 只读表结构检查与 SQL 查询服务，需在参数中填写连接字符串。",
        repository_url="https://github.com/modelcontextprotocol/servers",
        source="curated",
        category="database",
        tags=("postgres", "postgresql", "sql", "数据库"),
        transport="stdio",
        package_type="npm",
        package_identifier="@modelcontextprotocol/server-postgres",
        command="npx",
        args=("-y", "@modelcontextprotocol/server-postgres", "<postgresql-url>"),
        url=None,
        env_vars=(),
        headers=(),
        version="latest",
        needs_configuration=True,
    ),
    McpCatalogEntry(
        id="tavily",
        name="com.tavily/tavily-mcp",
        title="Tavily Search",
        description="面向 AI 智能体优化的联网检索与网页内容提取 MCP 服务。",
        repository_url="https://github.com/tavily-ai/tavily-mcp",
        source="curated",
        category="search",
        tags=("搜索", "联网", "search", "tavily"),
        transport="stdio",
        package_type="npm",
        package_identifier="tavily-mcp",
        command="npx",
        args=("-y", "tavily-mcp@latest"),
        url=None,
        env_vars=(
            McpCatalogEnvVar(
                name="TAVILY_API_KEY",
                description="Tavily API Key",
                required=True,
            ),
        ),
        headers=(),
        version="latest",
        needs_configuration=True,
    ),
    McpCatalogEntry(
        id="brave-search",
        name="org.modelcontextprotocol/brave-search",
        title="Brave Search",
        description="基于 Brave Search API 的网页与本地商户检索服务。",
        repository_url="https://github.com/modelcontextprotocol/servers",
        source="curated",
        category="search",
        tags=("搜索", "brave", "web-search", "official"),
        transport="stdio",
        package_type="npm",
        package_identifier="@modelcontextprotocol/server-brave-search",
        command="npx",
        args=("-y", "@modelcontextprotocol/server-brave-search"),
        url=None,
        env_vars=(
            McpCatalogEnvVar(
                name="BRAVE_API_KEY",
                description="Brave Search API Key",
                required=True,
            ),
        ),
        headers=(),
        version="latest",
        needs_configuration=True,
    ),
    McpCatalogEntry(
        id="firecrawl",
        name="com.mendableai/firecrawl-mcp",
        title="Firecrawl",
        description="高性能整站抓取、渲染与结构化数据抽取开源 MCP 服务。",
        repository_url="https://github.com/mendableai/firecrawl-mcp-server",
        source="curated",
        category="web",
        tags=("爬虫", "网页抓取", "firecrawl", "scrape"),
        transport="stdio",
        package_type="npm",
        package_identifier="firecrawl-mcp",
        command="npx",
        args=("-y", "firecrawl-mcp"),
        url=None,
        env_vars=(
            McpCatalogEnvVar(
                name="FIRECRAWL_API_KEY",
                description="Firecrawl API Key",
                required=True,
            ),
        ),
        headers=(),
        version="latest",
        needs_configuration=True,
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


def _slug_from_name(raw_name: str, fallback: str) -> str:
    tail = raw_name.rsplit("/", 1)[-1].strip().lower()
    slug = _SLUG_RE.sub("-", tail).strip("-")
    if slug:
        return slug
    alt = _SLUG_RE.sub("-", fallback.strip().lower()).strip("-")
    return alt or "mcp-server"


def _extract_vars(items: object) -> tuple[McpCatalogEnvVar, ...]:
    result: list[McpCatalogEnvVar] = []
    for raw_item in _as_list(items):
        row = _as_mapping(raw_item)
        if row is None:
            continue
        name = row.get("name")
        if not isinstance(name, str):
            continue
        clean_name = name.strip()
        if not _ENV_NAME_RE.match(clean_name):
            continue
        desc = row.get("description")
        required_val = row.get("isRequired", row.get("required", False))
        result.append(
            McpCatalogEnvVar(
                name=clean_name,
                description=desc.strip() if isinstance(desc, str) else "",
                required=bool(required_val),
            )
        )
    return tuple(result)


def _package_launch(
    registry_type: str, identifier: str
) -> tuple[McpPackageType, str, tuple[str, ...]] | None:
    if registry_type == "npm":
        return ("npm", "npx", ("-y", identifier))
    if registry_type == "pypi":
        return ("pypi", "uvx", (identifier,))
    if registry_type == "oci":
        return ("oci", "docker", ("run", "-i", "--rm", identifier))
    return None


def normalize_registry_entry(item: Mapping[str, object]) -> McpCatalogEntry | None:
    server = _as_mapping(item.get("server"))
    if server is None:
        return None
    raw_name = server.get("name")
    if not isinstance(raw_name, str) or not raw_name.strip():
        return None
    name = raw_name.strip()

    title_val = server.get("title")
    title = title_val.strip() if isinstance(title_val, str) and title_val.strip() else None
    if title is None:
        meta = _as_mapping(item.get("_meta"))
        pub = (
            _as_mapping(meta.get("io.modelcontextprotocol.registry/publisher-provided"))
            if meta
            else None
        )
        pub_title = pub.get("title") if pub is not None else None
        if isinstance(pub_title, str) and pub_title.strip():
            title = pub_title.strip()
    if title is None:
        title = name.rsplit("/", 1)[-1]

    desc_val = server.get("description")
    description = desc_val.strip() if isinstance(desc_val, str) else ""
    version_val = server.get("version")
    version = version_val.strip() if isinstance(version_val, str) and version_val.strip() else None

    repo = _as_mapping(server.get("repository"))
    repo_url_val = repo.get("url") if repo is not None else None
    repository_url = (
        repo_url_val.strip()
        if isinstance(repo_url_val, str)
        and repo_url_val.strip().startswith(("http://", "https://"))
        else None
    )

    for raw_pkg in _as_list(server.get("packages")):
        pkg = _as_mapping(raw_pkg)
        if pkg is None:
            continue
        reg_type = pkg.get("registryType")
        identifier = pkg.get("identifier")
        transport_obj = _as_mapping(pkg.get("transport"))
        transport_type = transport_obj.get("type") if transport_obj is not None else "stdio"
        if (
            not isinstance(reg_type, str)
            or not isinstance(identifier, str)
            or not identifier.strip()
        ):
            continue
        if transport_type not in {"stdio", None}:
            continue
        launch = _package_launch(reg_type.strip().lower(), identifier.strip())
        if launch is None:
            continue
        pkg_type, command, args = launch
        env_vars = _extract_vars(pkg.get("environmentVariables"))
        needs_cfg = any(v.required for v in env_vars) or any(
            _PLACEHOLDER_RE.search(a) for a in args
        )
        return McpCatalogEntry(
            id=_slug_from_name(name, identifier),
            name=name,
            title=title,
            description=description,
            repository_url=repository_url,
            source="registry",
            category="registry",
            tags=(),
            transport="stdio",
            package_type=pkg_type,
            package_identifier=identifier.strip(),
            command=command,
            args=args,
            url=None,
            env_vars=env_vars,
            headers=(),
            version=version,
            needs_configuration=needs_cfg,
        )

    for raw_remote in _as_list(server.get("remotes")):
        remote = _as_mapping(raw_remote)
        if remote is None:
            continue
        r_type = remote.get("type")
        r_url = remote.get("url")
        if r_type not in {"streamable-http", "streamable_http"}:
            continue
        if not isinstance(r_url, str) or not r_url.strip().startswith(("http://", "https://")):
            continue
        url = r_url.strip()
        headers = _extract_vars(remote.get("headers"))
        needs_cfg = bool(_PLACEHOLDER_RE.search(url)) or any(h.required for h in headers)
        return McpCatalogEntry(
            id=_slug_from_name(name, title),
            name=name,
            title=title,
            description=description,
            repository_url=repository_url,
            source="registry",
            category="registry",
            tags=(),
            transport="streamable_http",
            package_type="remote",
            package_identifier=None,
            command=None,
            args=(),
            url=url,
            env_vars=(),
            headers=headers,
            version=version,
            needs_configuration=needs_cfg,
        )

    return None


def _matches_query(entry: McpCatalogEntry, needle: str) -> bool:
    if not needle:
        return True
    haystack = " ".join(
        [
            entry.id,
            entry.name,
            entry.title,
            entry.description,
            entry.category,
            entry.package_identifier or "",
            entry.repository_url or "",
            *entry.tags,
        ]
    ).casefold()
    return needle in haystack


async def search_mcp_catalog(
    query: str = "",
    *,
    source: McpCatalogQuerySource = "all",
    limit: int = 24,
    client: httpx.AsyncClient | None = None,
) -> dict[str, object]:
    clean_query = query.strip()
    needle = clean_query.casefold()

    curated_matches: list[McpCatalogEntry] = []
    if source in {"all", "curated"}:
        curated_matches = [entry for entry in CURATED_MCP_SERVERS if _matches_query(entry, needle)]

    registry_matches: list[McpCatalogEntry] = []
    registry_status: Literal["ok", "idle", "degraded"] = "idle"
    registry_error: str | None = None

    should_query_registry = source == "registry" or (source == "all" and bool(clean_query))
    if should_query_registry:
        params: dict[str, str | int] = {"version": "latest", "limit": min(max(limit, 1), 30)}
        if clean_query:
            params["search"] = clean_query
        try:
            if client is not None:
                resp = await client.get(MCP_REGISTRY_URL, params=params, timeout=5.0)
            else:
                async with httpx.AsyncClient(timeout=5.0) as local_client:
                    resp = await local_client.get(MCP_REGISTRY_URL, params=params)
            resp.raise_for_status()
            payload = resp.json()
            if not isinstance(payload, dict):
                raise ValueError("invalid registry response format")
            seen_ids = {item.id for item in curated_matches}
            seen_pkgs = {
                item.package_identifier for item in curated_matches if item.package_identifier
            }
            seen_urls = {item.url for item in curated_matches if item.url}
            for raw_item in _as_list(cast(dict[str, object], payload).get("servers")):
                mapping = _as_mapping(raw_item)
                if mapping is None:
                    continue
                normalized = normalize_registry_entry(mapping)
                if normalized is None:
                    continue
                if normalized.id in seen_ids:
                    continue
                if normalized.package_identifier and normalized.package_identifier in seen_pkgs:
                    continue
                if normalized.url and normalized.url in seen_urls:
                    continue
                seen_ids.add(normalized.id)
                if normalized.package_identifier:
                    seen_pkgs.add(normalized.package_identifier)
                if normalized.url:
                    seen_urls.add(normalized.url)
                registry_matches.append(normalized)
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
