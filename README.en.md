<p align="center">
  <img src="desktop/resources/icon.png" width="144" alt="Windcode app icon">
</p>

<p align="center"><a href="README.md">中文</a> · English</p>

<p align="center"><strong>Windcode</strong><br>
  A safe, extensible terminal and desktop coding agent that understands real repositories, edits code, runs commands, and verifies its work.</p>

<p align="center">
  <a href="https://pypi.org/project/windcode/"><img src="https://img.shields.io/pypi/v/windcode?logo=pypi&label=PyPI&style=flat" alt="PyPI version"></a>
  <a href="https://pypi.org/project/windcode/"><img src="https://img.shields.io/pypi/pyversions/windcode?logo=python&style=flat" alt="Python versions"></a>
  <a href="https://github.com/tingfeng347/windcode/actions/workflows/ci.yml"><img src="https://github.com/tingfeng347/windcode/actions/workflows/ci.yml/badge.svg" alt="Cross-platform CI"></a>
  <a href="https://github.com/tingfeng347/windcode/stargazers"><img src="https://img.shields.io/github/stars/tingfeng347/windcode?logo=github&label=Stars&style=flat" alt="GitHub stars"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-65a30d?style=flat" alt="Apache-2.0 license"></a>
  <br>
  <img src="https://img.shields.io/badge/Textual-TUI-111827?style=flat" alt="Textual TUI">
  <img src="https://img.shields.io/badge/Web_%26_Electron-Workbench-2563eb?style=flat" alt="Web and Electron Workbench">
  <img src="https://img.shields.io/badge/MCP-enabled-0ea5e9?style=flat" alt="MCP enabled">
  <img src="https://img.shields.io/badge/Multi--agent-ready-7c3aed?style=flat" alt="Multi-agent ready">
  <img src="https://img.shields.io/badge/Python-SDK-3776AB?logo=python&logoColor=white&style=flat" alt="Python SDK">
</p>

## Quick Start

Requires Python 3.11+ and [`uv`](https://docs.astral.sh/uv/) on Linux, macOS, or Windows.

```bash
uv tool install windcode
windcode /path/to/project
```

No pre-configured model is required on first launch. Run `/model` inside the TUI to pick a provider, enter your model ID, and save your API key in the dedicated credential store. When a provider is missing or credentials are invalid, Windcode still launches and shows recovery instructions.

Other installation options:

```bash
# npm CLI wrapper (requires Node.js 20+ and uv)
pnpm add --global windcode

# Install into the current Python environment
uv pip install windcode
```

### Entry Points

| Entry | Command | Description |
| --- | --- | --- |
| TUI | `windcode /path/to/project` | Default interactive terminal workbench |
| Web | `windcode web /path/to/project` | Launch Web workbench at `http://127.0.0.1:8765` |
| Server | `windcode server /path/to/project` | Headless Harness Server (supports `--remote` / `--pair`) |
| Headless | `windcode run "<prompt>" --json` | Single-shot headless run with structured NDJSON events |
| Desktop | `windcode desktop /path/to/project` | Launch Electron cross-platform desktop workbench |
| Docker | `docker run --rm -it -v "$PWD:/workspace" ghcr.io/tingfeng347/windcode:latest` | Mount current workspace and start TUI |

Web / Server listen strictly on loopback by default, with `--port`, `--host`, and `--remote` (SHA-256 token, 5-minute single-use pairing code with QR pairing, and 30-second WebSocket ticket). Desktop auto-discovers your local `windcode` / `uv` Python sidecar and `workbench-host` behind a dual-engine proxy without bundling a heavy Python runtime. See the [GHCR guide](docs/ghcr.md) for container details.

Common startup options: `--config FILE`, `--model PROVIDER_OR_MODEL`, `--resume SESSION_ID`, `--permission-mode plan|default|accept_edits|full_access`, and `--sandbox / --no-sandbox`.

## Features

| Area | What you can do |
| --- | --- |
| Terminal & Desktop Workbench | Textual TUI, browser Web workbench, and Electron desktop shell; 6 curated themes (`system`, `white`, `paper`, `celadon`, `ink`, `midnight`, `graphite`), 5-tab right sidebar (**Files**, **Changes**, **Terminal**, **Agents**, **Traces**), single-session & workspace management, Plan Mode approvals, mid-turn steering, `Cmd+K` search, and toggleable VS Code Workbench mode (`Shift+Cmd/Ctrl+V`) powered by `workbench-host/` (Monaco Editor, Git diff & review, multi-tab PTY terminal, embedded conversation). |
| Models & Reliable Execution | Native adapters for Anthropic Messages, OpenAI Responses, and OpenAI-compatible APIs; presets for OpenAI, DeepSeek, Moonshot AI, SiliconFlow, OpenRouter, Zhipu AI, Alibaba Cloud, Groq, Mistral, xAI, and Google Gemini plus custom endpoints; fallback chains, streaming tool calls, idle-stream retry (`model_stream_idle_timeout_seconds`), and auto/manual `/compact`. |
| Multi-agent Collaboration | `explicit` and `proactive` delegation with researcher, worker, and verifier roles; parallel tasks and `collaborate_subagents` (`division`, `negotiation`, `hybrid`) summarized by an independent verifier; isolated Git worktrees for write tasks with commit/verification checks and per-task, concurrency, and aggregate budgets. |
| MCP, Skills, Hooks & Plugins | MCP over stdio and Streamable HTTP (Tools, Resources, Templates, Prompts), `enable` visibility vs `required` eager startup, on-demand `search_mcp_tools` discovery; project `.windcode/skills/` and user `~/.windcode/skills/` (`$skill-name`), `.windcode-plugin/plugin.toml` plugins, and lifecycle/decision hooks. |
| Sessions, Memory & Observability | Incrementally persisted sessions and events, resumable chats, and `/rewind` history rewind; tiered long-term memory (profiles, project facts, experiences, SOPs, references) backed by verified changes; trace logging for model, tool, approval, extension, and subagent events with session artifacts for oversized tool outputs. |
| Permissions, Sandboxing & Platforms | `plan`, `default`, `accept_edits`, and `full_access` modes; risk checks covering side effects, parsed commands, paths, network, and sandbox state with one-time approvals and prefix rules; Bubblewrap on Linux, Seatbelt on macOS (`read_only`, `workspace_write`, `danger_full_access`), and deterministic PowerShell fallback on Windows with permission checks active. |
| Async Python SDK | Embed Windcode runtime directly in Python automation to subscribe to structured events, answer approvals, cancel runs, compact context, manage sessions, and orchestrate subagents. |

## Demo

### Desktop workbench

These screenshots use the Windcode repository as the workspace. The conversation and cache figures come from an offline demo model.

<p align="center">
  <img src="docs/images/windcode-desktop-conversation.png" width="850" alt="Windcode Desktop reviewing its own startup flow">
  <br><em>Reviewing the desktop startup flow in the Windcode repository</em>
</p>

<p align="center">
  <img src="docs/images/windcode-desktop-context.png" width="850" alt="Windcode Desktop context usage breakdown">
  <br><em>Context capacity, prompt caching, and usage by category</em>
</p>

<p align="center">
  <img src="docs/images/windcode-desktop-git.png" width="850" alt="Windcode Desktop Git commit graph and side-by-side diff">
  <br><em>Opening a side-by-side diff for context accounting from the commit graph</em>
</p>

### Terminal UI

<p align="center">
  <img src="docs/images/windcode-tui-welcome.png" width="850" alt="Windcode TUI welcome screen">
  <br><em>Welcome screen and prompt input</em>
</p>

<p align="center">
  <img src="docs/images/windcode-tui-conversation.png" width="850" alt="Windcode TUI conversation and file read">
  <br><em>File read and response in an offline demo session</em>
</p>

<p align="center">
  <img src="docs/images/windcode-tui-models.png" width="850" alt="Windcode TUI model picker">
  <br><em>Use <code>/model</code> to select a model or manage providers</em>
</p>

## Commands and Shortcuts

| Command / Shortcut | Description |
| --- | --- |
| `/new` | Start a new session |
| `/resume [SESSION_ID]` | Resume a session |
| `/rewind` | Rewind to an earlier user message |
| `/model [PROVIDER_ALIAS]` | Manage or switch models and providers |
| `/memory [ACTION]` | Manage long-term memory |
| `/extensions [ACTION] [ID]` | Manage extensions, plugins, and trust state |
| `/compact` | Compact the current context |
| `/clear` | Clear the visible message history |
| `/agents` | View subagents |
| `/status` | View runtime status |
| `/help` | List built-in and plugin commands |
| `/quit` | Exit Windcode |
| `Shift+Tab` | Cycle the permission mode |
| `Esc` twice | Interrupt the active run |
| `Shift+Cmd/Ctrl+V` | Toggle VS Code Workbench mode in Web / Desktop |
| `Cmd/Ctrl+K` | Open global search in Web / Desktop |

## Configuration and Security

Managing providers and extensions directly through `/model` and built-in screens is recommended. For file-based configuration, start from [`.windcode/config.toml.example`](.windcode/config.toml.example): `~/.windcode/config.toml` holds user-level settings and `.windcode/config.toml` holds higher-precedence project settings.

- API keys are stored only in `auth.json` under the user storage root or supplied via environment variables—never written as plaintext in TOML, Web workspace registries, or error messages.
- Runtime state (sessions, memory, traces, extension state, worktrees) lives under `.windcode/` by default and should not be committed.
- Web / Server access is restricted to loopback unless `--remote` is enabled, in which case tokens are SHA-256 hashed in `remote_auth.json` with 5-minute single-use pairing codes and 30-second WebSocket tickets.
- Removing a workspace from the UI sidebar only removes the registry entry and session index, never the project directory on disk.
- If a provider is missing or credentials are invalid, Windcode keeps the TUI available and guides repair via `/model`; only invalid TOML syntax prevents startup.

<details>
<summary>TOML Configuration Examples (Provider, MCP Server, Subagents, Budgets, Storage)</summary>

```toml
# Connect a model provider
primary_provider = "primary"

[providers.primary]
protocol = "openai_compatible"
model = "your-model"
base_url = "https://example.com/v1"
api_key_env = "MODEL_API_KEY"

# MCP servers (enable controls visibility; required controls eager startup)
[extensions]
enabled = true

[extensions.mcp_servers.example]
transport = "streamable_http"
url = "https://example.com/mcp"
enable = true
required = false

[extensions.mcp_servers.local-example]
transport = "stdio"
command = "uvx"
args = ["example-mcp-server"]
enable = true
required = false

# Subagents
[subagents]
mode = "explicit" # explicit | proactive
max_tasks = 8
max_concurrent = 4
max_model_steps = 20
max_tool_calls = 50
max_runtime_seconds = 900
max_total_model_steps = 80
max_total_tool_calls = 200

# Run budgets and stream timeouts
[budgets]
max_model_steps = 40
max_tool_calls = 100
max_runtime_seconds = 1800
model_stream_idle_timeout_seconds = 60
shell_timeout_seconds = 120

# Local state roots
[storage]
project_state_root = ".windcode"
user_storage_root = "~/.windcode"
```

</details>

## Development

```bash
uv sync --frozen --all-groups
uv run windcode .
```

The repo root is a pnpm workspace (`web/`, `desktop/`, `workbench-host/`). Web sources (`React 18 + TypeScript + Tailwind CSS v4 + Zustand + Vite`, Monaco Editor, Shiki, xterm.js, marked + KaTeX + Mermaid, lucide-react) build into `src/windcode/web/static/`, while `desktop/` wraps the dual-engine Python/Node proxy in Electron:

```bash
pnpm install
pnpm workbench:build # Build workbench-host Node service
pnpm workbench:test
pnpm web:dev         # Backend API :8765 + Vite HMR :5173
pnpm web:build       # Build into src/windcode/web/static/
pnpm web:test
pnpm desktop:dev     # Launch Vite + Electron desktop workbench
pnpm desktop:test
pnpm desktop:package
```

## License

[Apache-2.0](LICENSE)
