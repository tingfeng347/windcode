<p align="center">
  <img src="desktop/resources/icon.png" width="144" alt="Windcode 应用图标">
</p>

<p align="center">中文 · <a href="README.en.md">English</a></p>

<p align="center"><strong>Windcode</strong><br>
  安全、可扩展的终端与桌面 Coding Agent，让 AI 在真实代码仓库中理解项目、修改代码、执行命令并完成验证。</p>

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

## 快速开始

需要 Python 3.11+ 和 [uv](https://docs.astral.sh/uv/)，支持 Linux、macOS 和 Windows。

```bash
uv tool install windcode
windcode .
```

首次启动无需提前配置模型。在 TUI 中执行 `/model`，选择 Provider、填写模型与 API Key 即可；密钥会进入独立凭据存储，不会写入项目配置。未配置模型或凭据异常时，界面仍会正常进入并提示修复路径。

其他安装方式：

```bash
# npm 包装器，需要 Node.js 20+ 和 uv
pnpm add --global windcode

# 安装到当前 Python 环境
uv pip install windcode
```

### 使用入口

| 入口 | 命令 | 说明 |
| --- | --- | --- |
| TUI | `windcode /path/to/project` | 默认交互式终端工作台 |
| Web | `windcode web /path/to/project` | 打开 `http://127.0.0.1:8765` Web 工作台 |
| Server | `windcode server /path/to/project` | 无头 Harness Server（支持 `--remote` 远程配对） |
| Headless | `windcode run "<prompt>" --json` | 单次无头执行并输出 NDJSON 事件流 |
| Desktop | `windcode desktop /path/to/project` | 启动基于 Electron 的跨平台桌面工作台 |
| Docker | `docker run --rm -it -v "$PWD:/workspace" ghcr.io/tingfeng347/windcode:latest` | 挂载当前目录并启动 TUI |

Web / Server 默认仅监听本机回环地址，支持 `--port`、`--host` 与 `--remote`（SHA-256 Token、5 分钟一次性配对码与二维码及 WS Ticket 校验）。Desktop 基于 Electron 轻量壳自动发现本地 Python `windcode` / `uv` Sidecar，无需内置 Python 运行时。完整容器说明见 [GHCR 镜像说明](docs/ghcr.md)。

常用启动参数：`--config FILE`、`--model PROVIDER_OR_MODEL`、`--resume SESSION_ID`、`--permission-mode plan|default|accept_edits|full_access`、`--sandbox / --no-sandbox`。

## 功能概览

| 功能 | 可以做什么 |
| --- | --- |
| 终端与桌面工作台 | 提供 Textual TUI、Web 工作台和 Electron 桌面端；内置五合一右侧抽屉（**文件 / 变更 / 终端 / 子智能体 / 追踪**）、多套主题切换、单会话及工作区管理、Plan Mode 审批、运行中 Steering 与 `Cmd+K` 全局检索；按 `Shift+Cmd/Ctrl+V` 可一键切换至 `workbench-host/` 驱动的 VS Code 工作台模式（Monaco Editor、Git 分栏 Diff/Review、多标签 PTY 终端与内置对话栏）。 |
| 多模型与可靠运行 | 原生支持 Anthropic Messages、OpenAI Responses 和 OpenAI-compatible 协议，内置 OpenAI、DeepSeek、Moonshot AI、SiliconFlow、OpenRouter、智谱 AI、阿里云、Groq、Mistral、xAI、Google Gemini 预设与自定义兼容端点；支持 fallback chain、流式调用、`model_stream_idle_timeout_seconds` 空闲重试、网络错误重试与自动/手动 `/compact`。 |
| 多智能体协作 | 支持 `explicit` 与 `proactive` 委派模式及 researcher / worker / verifier 角色；可通过 `collaborate_subagents` 进行 division、negotiation 或 hybrid 多轮协作，由独立 verifier 汇总；写任务使用独立 Git Worktree 隔离，完成后校验提交、变更文件与验证结果，并受并发、单任务与聚合预算约束。 |
| MCP、Skills、Hooks 与插件 | MCP 支持 stdio 与 Streamable HTTP（Tools / Resources / Templates / Prompts），`enable` 控制可见性、`required` 控制启动连接，大目录通过 `search_mcp_tools` 按需发现；支持 `.windcode/skills/` 与 `~/.windcode/skills/`（`$skill-name` 激活）、`.windcode-plugin/plugin.toml` 本地插件及覆盖运行/权限/压缩生命周期的 Hooks。 |
| 会话、记忆与可观测性 | 会话和事件增量持久化，支持恢复已有会话与 `/rewind` 历史输入回退重新发送；长期记忆区分用户画像、项目事实、经验、SOP 与参考资料，并结合变更与验证结果固化；Trace 全程记录模型、工具、审批、扩展与子智能体事件，大型结果自动外置为 Artifact。 |
| 权限、沙箱与跨平台 | 提供 `plan`、`default`、`accept_edits`、`full_access` 四种权限模式，结合副作用、命令解析、目录、网络与沙箱状态计算风险，支持一次性授权与项目命令前缀规则；Linux 使用 Bubblewrap、macOS 使用 Seatbelt（`read_only` / `workspace_write` / `danger_full_access`），Windows 使用 PowerShell 降级策略并保持权限与危险命令检查生效。 |
| 异步 Python SDK | 核心运行时可直接作为异步 Python SDK 嵌入工程流程，支持订阅结构化事件流、程序化响应审批、取消运行、压缩上下文、读写会话及编排子智能体。 |

## 演示

### 桌面工作台

截图以 Windcode 自身仓库为工作区，对话和缓存数据来自离线演示模型。

<p align="center">
  <img src="docs/images/windcode-desktop-conversation.png" width="850" alt="Windcode 桌面端在自身仓库中梳理启动流程">
  <br><em>在 Windcode 仓库中梳理桌面端启动流程</em>
</p>

<p align="center">
  <img src="docs/images/windcode-desktop-context.png" width="850" alt="Windcode 桌面端上下文占用分析">
  <br><em>查看上下文容量、提示词缓存与分类占用</em>
</p>

<p align="center">
  <img src="docs/images/windcode-desktop-git.png" width="850" alt="Windcode 桌面端 Git 提交图和并排差异">
  <br><em>从提交图打开上下文统计代码的并排差异</em>
</p>

### 终端界面

<p align="center">
  <img src="docs/images/windcode-tui-welcome.png" width="850" alt="Windcode TUI 欢迎页">
  <br><em>启动后的欢迎页与输入区</em>
</p>

<p align="center">
  <img src="docs/images/windcode-tui-conversation.png" width="850" alt="Windcode TUI 对话与文件读取">
  <br><em>离线示例会话中的文件读取与回复</em>
</p>

<p align="center">
  <img src="docs/images/windcode-tui-models.png" width="850" alt="Windcode TUI 模型选择">
  <br><em>通过 <code>/model</code> 选择模型或管理 Provider</em>
</p>

## 常用命令与快捷键

| 命令 / 快捷键 | 说明 |
| --- | --- |
| `/new` | 新建会话 |
| `/resume [SESSION_ID]` | 恢复历史会话 |
| `/rewind` | 选择历史输入并回退 |
| `/model [PROVIDER_ALIAS]` | 管理或切换模型与 Provider |
| `/memory [ACTION]` | 管理长期记忆 |
| `/extensions [ACTION] [ID]` | 管理扩展、插件与信任状态 |
| `/compact` | 压缩当前上下文 |
| `/clear` | 清空当前消息显示 |
| `/agents` | 查看子智能体状态 |
| `/status` | 查看当前运行状态 |
| `/help` | 查看全部命令及插件命令 |
| `/quit` | 退出 Windcode |
| `Shift+Tab` | 循环切换权限模式 |
| `Esc`（连续两次） | 中断当前运行 |
| `Shift+Cmd/Ctrl+V` | 在 Web / 桌面端一键切换至 VS Code 工作台模式 |
| `Cmd/Ctrl+K` | 在 Web / 桌面端打开全局检索 |

## 配置与安全

推荐直接在 `/model` 和管理界面中完成模型与扩展配置。需要文件配置时，以 [`.windcode/config.toml.example`](.windcode/config.toml.example) 为参考：用户级配置位于 `~/.windcode/config.toml`，项目级 `.windcode/config.toml` 优先级更高。

- API Key 只应通过环境变量或独立凭据存储（`auth.json`）提供，不会写入 TOML、项目配置或工作区注册表，也不应提交到 Git。
- 项目运行状态默认保存在 `.windcode/`（含会话、记忆、Trace、扩展和 Worktree）；这些本地状态不应提交到仓库。
- Web / Server 默认仅监听本机回环地址；启用 `--remote` 后通过 SHA-256 哈希 Token、5 分钟一次性配对码与 30 秒 WebSocket Ticket 校验远程访问。
- 从工作台侧边栏移除工作区仅清理注册表与会话索引，绝不会删除本地项目目录或源码文件。
- 遇到 TOML 语法错误等基础配置问题时，按终端提示修正即可；若仅是 Provider 缺失或凭据无效，Windcode 会降级启动并允许在 `/model` 中直接修复。

## 从源码开发

```bash
uv sync --frozen --all-groups
uv run windcode .
```

Web 前端位于 `web/`（React 18 + TypeScript + Tailwind CSS v4 + Zustand + Vite），构建后输出到 `src/windcode/web/static/`；VS Code 工作台宿主位于 `workbench-host/`，Electron 桌面壳位于 `desktop/`（双引擎网关代理）：

```bash
pnpm install
pnpm workbench:build # 构建 workbench-host Node 宿主服务
pnpm workbench:test
pnpm web:dev         # API :8765 + Vite :5173
pnpm web:build       # 构建到 src/windcode/web/static/
pnpm web:test
pnpm desktop:dev     # 启动 Vite + Electron 桌面工作台（双引擎代理）
pnpm desktop:test
pnpm desktop:package
```

## 许可证

[Apache-2.0](LICENSE)
