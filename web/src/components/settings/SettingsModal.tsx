import { useEffect, useState, type FormEvent } from 'react'
import {
  Brain,
  Check,
  Copy,
  Cpu,
  Globe,
  KeyRound,
  Palette,
  Plus,
  Puzzle,
  RefreshCw,
  Server,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import QRCode from 'qrcode'
import { api, jsonBody } from '@/api/client'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUIStore, type SettingsSection } from '@/stores/uiStore'
import { THEMES } from '@/theme/themes'
import type { ProviderItem, ProviderProtocol } from '@/types'

interface SettingsModalProps {
  workspaceId: string | null
  onRefreshBootstrap: () => Promise<void>
}

const PROVIDER_PRESETS: Array<{
  label: string
  alias: string
  protocol: ProviderProtocol
  model: string
  base_url: string
  api_key_env: string
}> = [
  {
    label: 'Anthropic Claude',
    alias: 'claude',
    protocol: 'anthropic',
    model: 'claude-sonnet-4-20250514',
    base_url: 'https://api.anthropic.com',
    api_key_env: 'ANTHROPIC_API_KEY',
  },
  {
    label: 'OpenAI Responses',
    alias: 'openai',
    protocol: 'openai_responses',
    model: 'gpt-5',
    base_url: 'https://api.openai.com/v1',
    api_key_env: 'OPENAI_API_KEY',
  },
  {
    label: 'DeepSeek',
    alias: 'deepseek',
    protocol: 'openai_compatible',
    model: 'deepseek-chat',
    base_url: 'https://api.deepseek.com/v1',
    api_key_env: 'DEEPSEEK_API_KEY',
  },
  {
    label: 'Ollama 本地',
    alias: 'ollama',
    protocol: 'openai_compatible',
    model: 'qwen2.5-coder:32b',
    base_url: 'http://127.0.0.1:11434/v1',
    api_key_env: 'OLLAMA_API_KEY',
  },
]

const NAV_ITEMS: Array<{ id: SettingsSection; label: string; Icon: typeof Palette }> = [
  { id: 'appearance', label: '外观与主题', Icon: Palette },
  { id: 'providers', label: '模型与 Provider', Icon: Cpu },
  { id: 'mcp', label: 'MCP 服务器', Icon: Server },
  { id: 'extensions', label: 'Skills 与插件', Icon: Puzzle },
  { id: 'memory', label: '长期记忆工坊', Icon: Brain },
  { id: 'remote', label: '远程与局域网', Icon: Globe },
]

export function SettingsModal({ workspaceId, onRefreshBootstrap }: SettingsModalProps) {
  const open = useUIStore(s => s.settingsOpen)
  const section = useUIStore(s => s.settingsSection)
  const closeSettings = useUIStore(s => s.closeSettings)
  const openSettings = useUIStore(s => s.openSettings)
  const layoutMode = useUIStore(s => s.layoutMode)
  const setLayoutMode = useUIStore(s => s.setLayoutMode)
  const themePreference = useUIStore(s => s.themePreference)
  const setThemePreference = useUIStore(s => s.setThemePreference)
  const pushToast = useUIStore(s => s.pushToast)

  const providers = useSettingsStore(s => s.providers)
  const extensions = useSettingsStore(s => s.extensions)
  const mcpServers = useSettingsStore(s => s.mcpServers)
  const mcpStates = useSettingsStore(s => s.mcpStates)
  const memories = useSettingsStore(s => s.memories)
  const memoryEnabled = useSettingsStore(s => s.memoryEnabled)
  const remoteConfig = useSettingsStore(s => s.remoteConfig)

  const fetchProviders = useSettingsStore(s => s.fetchProviders)
  const fetchExtensions = useSettingsStore(s => s.fetchExtensions)
  const fetchMcp = useSettingsStore(s => s.fetchMcp)
  const fetchMemories = useSettingsStore(s => s.fetchMemories)
  const fetchRemoteConfig = useSettingsStore(s => s.fetchRemoteConfig)
  const toggleExtension = useSettingsStore(s => s.toggleExtension)
  const trustExtension = useSettingsStore(s => s.trustExtension)
  const probeMcp = useSettingsStore(s => s.probeMcp)
  const deleteMcp = useSettingsStore(s => s.deleteMcp)
  const promoteMemory = useSettingsStore(s => s.promoteMemory)
  const deleteMemory = useSettingsStore(s => s.deleteMemory)
  const consolidateMemories = useSettingsStore(s => s.consolidateMemories)

  // Provider form
  const [alias, setAlias] = useState('claude')
  const [protocol, setProtocol] = useState<ProviderProtocol>('anthropic')
  const [modelName, setModelName] = useState('claude-sonnet-4-20250514')
  const [baseUrl, setBaseUrl] = useState('')
  const [apiKeyEnv, setApiKeyEnv] = useState('ANTHROPIC_API_KEY')
  const [secret, setSecret] = useState('')

  // MCP form
  const [mcpId, setMcpId] = useState('')
  const [mcpTransport, setMcpTransport] = useState<'stdio' | 'streamable_http'>('stdio')
  const [mcpCommand, setMcpCommand] = useState('')
  const [mcpArgs, setMcpArgs] = useState('')
  const [mcpUrl, setMcpUrl] = useState('')

  // Remote pairing state
  const [pairCode, setPairCode] = useState<{ code: string; connect_url: string } | null>(null)
  const [pairQr, setPairQr] = useState('')
  const [newTokenName, setNewTokenName] = useState('')
  const [createdToken, setCreatedToken] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    if (section === 'remote') {
      void fetchRemoteConfig().catch(() => {})
    }
    if (!workspaceId) return
    if (section === 'providers') void fetchProviders(workspaceId)
    else if (section === 'mcp') void fetchMcp(workspaceId)
    else if (section === 'extensions') void fetchExtensions(workspaceId)
    else if (section === 'memory') void fetchMemories(workspaceId)
  }, [
    open,
    section,
    workspaceId,
    fetchProviders,
    fetchMcp,
    fetchExtensions,
    fetchMemories,
    fetchRemoteConfig,
  ])

  useEffect(() => {
    if (!pairCode) {
      setPairQr('')
      return
    }
    void QRCode.toDataURL(pairCode.connect_url, { width: 180, margin: 1 })
      .then(setPairQr)
      .catch(() => setPairQr(''))
  }, [pairCode])

  if (!open) return null

  const handleSaveProvider = async (e: FormEvent) => {
    e.preventDefault()
    if (!workspaceId) return
    try {
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/providers/${encodeURIComponent(alias.trim())}`,
        jsonBody('PUT', {
          alias: alias.trim(),
          protocol,
          model: modelName.trim(),
          base_url: baseUrl.trim() || null,
          api_key_env: apiKeyEnv.trim() || null,
          secret: secret.trim() || null,
        }),
      )
      setSecret('')
      await fetchProviders(workspaceId)
      await onRefreshBootstrap()
      pushToast(`已保存 Provider ${alias}`, 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const handleProbeProvider = async () => {
    if (!workspaceId) return
    try {
      const res = await api<{
        model_ids?: string[]
        status?: string
        message?: string
        health?: ProviderItem
      }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/providers/probe`,
        jsonBody('POST', {
          alias: alias.trim(),
          protocol,
          model: modelName.trim(),
          base_url: baseUrl.trim() || null,
          api_key_env: apiKeyEnv.trim() || null,
          secret: secret.trim() || null,
        }),
      )
      const status = res.health?.status ?? res.status ?? 'unknown'
      const diagnostic = res.health?.diagnostic ?? res.message
      const modelCount = res.model_ids?.length
      const summary = diagnostic
        ? diagnostic
        : modelCount !== undefined
          ? `检测到 ${modelCount} 个模型`
          : '连通性检查完成'
      pushToast(`${status}: ${summary}`, status === 'ready' ? 'success' : 'error')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const handleSaveMcp = async (e: FormEvent) => {
    e.preventDefault()
    if (!workspaceId || !mcpId.trim()) return
    try {
      const payload =
        mcpTransport === 'stdio'
          ? {
              transport: 'stdio',
              enable: true,
              command: mcpCommand.trim(),
              args: mcpArgs.trim() ? mcpArgs.trim().split(/\s+/) : [],
            }
          : {
              transport: 'streamable_http',
              enable: true,
              url: mcpUrl.trim(),
            }
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/mcp/${encodeURIComponent(mcpId.trim())}`,
        jsonBody('PUT', payload),
      )
      setMcpId('')
      setMcpCommand('')
      setMcpArgs('')
      setMcpUrl('')
      await fetchMcp(workspaceId)
      pushToast('已保存 MCP 服务器', 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  return (
    <div
      className="fixed inset-0 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      style={{ zIndex: 'var(--z-dialog)' }}
      onClick={closeSettings}
    >
      <div
        className="flex h-[82vh] w-full max-w-4xl overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-canvas)] shadow-[var(--shadow-lg)]"
        onClick={e => e.stopPropagation()}
      >
        {/* Left navigation */}
        <nav className="w-52 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--surface-sidebar)] p-3">
          <div className="mb-3 px-2 text-xs font-semibold text-[var(--text-primary)]">
            Windcode 设置中心
          </div>
          <div className="space-y-0.5">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = section === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => openSettings(id)}
                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                    active
                      ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
        </nav>

        {/* Right content */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {NAV_ITEMS.find(n => n.id === section)?.label}
            </h2>
            <button
              type="button"
              onClick={closeSettings}
              className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            >
              <X size={16} />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-5 text-xs">
            {section === 'appearance' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3.5">
                  <div>
                    <div className="font-medium text-[var(--text-primary)]">界面布局模式</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      可在完整「VS Code 工作台」与专注对话的「DSH 模式」之间随时切换 (⇧⌘V)
                    </div>
                  </div>
                  <div className="inline-flex rounded-lg border border-[var(--border-strong)] bg-[var(--surface-subtle)] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setLayoutMode('vscode')}
                      className={`rounded-md px-2.5 py-1 font-medium ${
                        layoutMode === 'vscode'
                          ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      VS Code 工作台
                    </button>
                    <button
                      type="button"
                      onClick={() => setLayoutMode('dsh')}
                      className={`rounded-md px-2.5 py-1 font-medium ${
                        layoutMode === 'dsh'
                          ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      DSH 模式
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3.5">
                  <div>
                    <div className="font-medium text-[var(--text-primary)]">跟随系统深浅色</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      浅色自动选用「纯白」，深色自动选用「墨夜」
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setThemePreference('system')}
                    className={`rounded-lg px-3 py-1.5 font-medium ${
                      themePreference === 'system'
                        ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                        : 'border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--text-primary)]'
                    }`}
                  >
                    {themePreference === 'system' ? '已启用' : '启用跟随系统'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {THEMES.map(theme => {
                    const selected = themePreference === theme.id
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => setThemePreference(theme.id)}
                        className={`flex flex-col overflow-hidden rounded-2xl border p-2.5 text-left transition-all ${
                          selected
                            ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25'
                            : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                        }`}
                        style={{ background: theme.preview.bg, color: theme.preview.text }}
                      >
                        <div className="mb-2 flex h-14 w-full overflow-hidden rounded-lg border border-black/10">
                          <div className="w-1/3 p-1.5" style={{ background: theme.preview.sidebar }}>
                            <div
                              className="h-1.5 w-6 rounded-full opacity-70"
                              style={{ background: theme.preview.accent }}
                            />
                          </div>
                          <div className="flex-1 p-2" style={{ background: theme.preview.surface }}>
                            <div
                              className="h-2 w-10 rounded"
                              style={{ background: theme.preview.accent }}
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{theme.name}</span>
                          {selected && <Check size={13} style={{ color: theme.preview.accent }} />}
                        </div>
                        <span className="text-[10.5px] opacity-70">{theme.subtitle}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {section === 'providers' && (
              <div className="space-y-5">
                <div className="flex flex-wrap gap-1.5">
                  {PROVIDER_PRESETS.map(preset => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setAlias(preset.alias)
                        setProtocol(preset.protocol)
                        setModelName(preset.model)
                        setBaseUrl(preset.base_url)
                        setApiKeyEnv(preset.api_key_env)
                      }}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      + {preset.label}
                    </button>
                  ))}
                </div>

                {providers.length > 0 && (
                  <div className="space-y-2">
                    {providers.map(p => {
                      const status = p.status ?? p.health?.status ?? 'disconnected'
                      const diagnostic = p.diagnostic ?? p.health?.diagnostic
                      return (
                        <div
                          key={p.alias}
                          className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3.5 py-2.5"
                        >
                          <div>
                            <div className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                              <span>{p.alias}</span>
                              {p.is_default && (
                                <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] text-[var(--accent)]">
                                  默认
                                </span>
                              )}
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] ${
                                  status === 'ready'
                                    ? 'bg-[var(--status-green-soft)] text-[var(--status-green)]'
                                    : 'bg-[var(--status-amber-soft)] text-[var(--status-amber)]'
                                }`}
                              >
                                {status}
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-[var(--text-tertiary)]">
                              {p.provider.protocol} · {p.provider.model}
                            </div>
                            {diagnostic && (
                              <div className="mt-0.5 text-[11px] text-[var(--status-red)]">
                                {diagnostic}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            {!p.is_default && workspaceId && (
                              <button
                                type="button"
                                onClick={() =>
                                  void api(
                                    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/providers/${encodeURIComponent(p.alias)}/default`,
                                    jsonBody('POST'),
                                  ).then(async () => {
                                    await fetchProviders(workspaceId)
                                    await onRefreshBootstrap()
                                  })
                                }
                                className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-[11px] hover:bg-[var(--surface-hover)]"
                              >
                                设为默认
                              </button>
                            )}
                            {workspaceId && (
                              <button
                                type="button"
                                onClick={() =>
                                  void api(
                                    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/providers/${encodeURIComponent(p.alias)}`,
                                    jsonBody('DELETE'),
                                  ).then(async () => {
                                    await fetchProviders(workspaceId)
                                    await onRefreshBootstrap()
                                  })
                                }
                                className="rounded-lg p-1.5 text-[var(--text-tertiary)] hover:bg-[var(--status-red-soft)] hover:text-[var(--status-red)]"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                <form
                  onSubmit={e => void handleSaveProvider(e)}
                  className="grid grid-cols-2 gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-4"
                >
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">别名</label>
                    <input
                      value={alias}
                      onChange={e => setAlias(e.target.value)}
                      required
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">协议</label>
                    <select
                      value={protocol}
                      onChange={e => setProtocol(e.target.value as ProviderProtocol)}
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5"
                    >
                      <option value="anthropic">Anthropic Messages</option>
                      <option value="openai_compatible">OpenAI Chat Completions</option>
                      <option value="openai_responses">OpenAI Responses</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">模型 ID</label>
                    <input
                      value={modelName}
                      onChange={e => setModelName(e.target.value)}
                      required
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">环境变量</label>
                    <input
                      value={apiKeyEnv}
                      onChange={e => setApiKeyEnv(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                      Base URL（可选）
                    </label>
                    <input
                      value={baseUrl}
                      onChange={e => setBaseUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                      API Key（安全保存在本机凭据存储）
                    </label>
                    <input
                      type="password"
                      value={secret}
                      onChange={e => setSecret(e.target.value)}
                      placeholder="sk-..."
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div className="col-span-2 flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleProbeProvider()}
                      className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 hover:bg-[var(--surface-hover)]"
                    >
                      测试连通性
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
                    >
                      保存 Provider
                    </button>
                  </div>
                </form>
              </div>
            )}

            {section === 'mcp' && workspaceId && (
              <div className="space-y-4">
                <div className="space-y-2">
                  {Object.entries(mcpServers).map(([id, cfg]) => (
                    <div
                      key={id}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3.5 py-2.5"
                    >
                      <div>
                        <div className="flex items-center gap-2 font-mono font-medium">
                          <span>{id}</span>
                          <span className="rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
                            {mcpStates[id] ?? 'configured'}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-[var(--text-tertiary)]">
                          {String(cfg.transport ?? 'stdio')} ·{' '}
                          {String(cfg.command ?? cfg.url ?? '')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void probeMcp(workspaceId, id).then(st =>
                              pushToast(`MCP ${id}: ${st}`, 'info'),
                            )
                          }
                          className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-[11px] hover:bg-[var(--surface-hover)]"
                        >
                          探测
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteMcp(workspaceId, id)}
                          className="rounded-lg p-1.5 text-[var(--text-tertiary)] hover:bg-[var(--status-red-soft)] hover:text-[var(--status-red)]"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {Object.keys(mcpServers).length === 0 && (
                    <div className="text-[var(--text-tertiary)]">尚未配置 MCP 服务器</div>
                  )}
                </div>

                <form
                  onSubmit={e => void handleSaveMcp(e)}
                  className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-4"
                >
                  <div className="font-medium text-[var(--text-primary)]">新增 / 更新 MCP 服务器</div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      value={mcpId}
                      onChange={e => setMcpId(e.target.value)}
                      placeholder="服务器 ID (如 context7)"
                      required
                      className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 font-mono"
                    />
                    <select
                      value={mcpTransport}
                      onChange={e =>
                        setMcpTransport(e.target.value as 'stdio' | 'streamable_http')
                      }
                      className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5"
                    >
                      <option value="stdio">STDIO</option>
                      <option value="streamable_http">Streamable HTTP</option>
                    </select>
                  </div>
                  {mcpTransport === 'stdio' ? (
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        value={mcpCommand}
                        onChange={e => setMcpCommand(e.target.value)}
                        placeholder="命令 (如 npx)"
                        required
                        className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 font-mono"
                      />
                      <input
                        value={mcpArgs}
                        onChange={e => setMcpArgs(e.target.value)}
                        placeholder="参数 (空格分隔)"
                        className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 font-mono"
                      />
                    </div>
                  ) : (
                    <input
                      value={mcpUrl}
                      onChange={e => setMcpUrl(e.target.value)}
                      placeholder="https://mcp.example.com/mcp"
                      required
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 font-mono"
                    />
                  )}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 font-medium text-[var(--on-accent)]"
                    >
                      <Plus size={13} />
                      <span>保存 MCP</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {section === 'extensions' && workspaceId && (
              <div className="space-y-2">
                {extensions.map(ext => {
                  const extScope = ext.source?.scope ?? ext.scope ?? ''
                  const extDetail = ext.description || ext.source?.path || ''
                  return (
                    <div
                      key={ext.capability_id}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3.5 py-2.5"
                    >
                      <div className="min-w-0 pr-4">
                        <div className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                          <span>{ext.public_name}</span>
                          <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                            {ext.kind}
                          </span>
                          {extScope && (
                            <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-tertiary)]">
                              {extScope}
                            </span>
                          )}
                        </div>
                        {extDetail && (
                          <div className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                            {extDetail}
                          </div>
                        )}
                      </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {!ext.trusted && (
                        <button
                          type="button"
                          onClick={() => void trustExtension(workspaceId, ext.capability_id, true)}
                          className="rounded-lg border border-[var(--status-amber)]/40 bg-[var(--status-amber-soft)] px-2.5 py-1 text-[11px] text-[var(--status-amber)]"
                        >
                          信任
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void toggleExtension(workspaceId, ext.capability_id, !ext.enabled)
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                          ext.enabled
                            ? 'bg-[var(--status-green-soft)] text-[var(--status-green)]'
                            : 'bg-[var(--surface-subtle)] text-[var(--text-tertiary)]'
                        }`}
                      >
                        {ext.enabled ? '已启用' : '已禁用'}
                      </button>
                    </div>
                  </div>
                  )
                })}
                {extensions.length === 0 && (
                  <div className="text-[var(--text-tertiary)]">未发现已安装的 Skills 或插件</div>
                )}
              </div>
            )}

            {section === 'memory' && workspaceId && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-[var(--text-secondary)]">
                    {memoryEnabled ? `共 ${memories.length} 条长期记忆` : '长期记忆已在配置中禁用'}
                  </div>
                  {memoryEnabled && (
                    <button
                      type="button"
                      onClick={() =>
                        void consolidateMemories(workspaceId).then(rep =>
                          pushToast(
                            `整理完成：扫描 ${rep.scanned}，晋升 ${rep.promoted.length}，去重 ${rep.deduplicated.length}`,
                            'success',
                          ),
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
                    >
                      <Sparkles size={13} />
                      <span>整理与去重记忆</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {memories.map(m => (
                    <div
                      key={m.memory_id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                            <span>{m.title}</span>
                            <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px]">
                              {m.kind}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] ${
                                m.status === 'active'
                                  ? 'bg-[var(--status-green-soft)] text-[var(--status-green)]'
                                  : 'bg-[var(--status-amber-soft)] text-[var(--status-amber)]'
                              }`}
                            >
                              {m.status}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                            {m.summary}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {m.status === 'candidate' && (
                            <button
                              type="button"
                              onClick={() => void promoteMemory(workspaceId, m.memory_id)}
                              className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-[11px] hover:bg-[var(--surface-hover)]"
                            >
                              转正
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void deleteMemory(workspaceId, m.memory_id)}
                            className="rounded-lg p-1.5 text-[var(--text-tertiary)] hover:bg-[var(--status-red-soft)] hover:text-[var(--status-red)]"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {section === 'remote' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-4">
                  <div>
                    <div className="font-medium text-[var(--text-primary)]">远程 / 局域网 Token 访问</div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {remoteConfig?.lan_url
                        ? `局域网地址: ${remoteConfig.lan_url}（需配合 --host 0.0.0.0 或反向代理）`
                        : '允许携带 Bearer 令牌或通过一次性配对码的远程浏览器访问'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void api(
                        '/api/v1/remote/config',
                        jsonBody('PATCH', { enabled: !(remoteConfig?.enabled ?? false) }),
                      ).then(() => fetchRemoteConfig())
                    }
                    className={`rounded-lg px-3 py-1.5 font-medium ${
                      remoteConfig?.enabled
                        ? 'bg-[var(--status-green-soft)] text-[var(--status-green)]'
                        : 'border border-[var(--border-strong)] bg-[var(--surface-subtle)]'
                    }`}
                  >
                    {remoteConfig?.enabled ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-[var(--text-primary)]">一次性扫码配对（5 分钟有效）</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        手机或平板扫码或输入 6 位配对码即可自动换取独立令牌
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void api<{ code: string; connect_url: string }>(
                          '/api/v1/remote/pair',
                          jsonBody('POST'),
                        ).then(setPairCode)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 font-medium text-[var(--on-accent)]"
                    >
                      <RefreshCw size={12} />
                      <span>生成配对码</span>
                    </button>
                  </div>

                  {pairCode && (
                    <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-[var(--border-subtle)] pt-4">
                      {pairQr && (
                        <img
                          src={pairQr}
                          alt="Pairing QR"
                          className="h-32 w-32 rounded-xl border border-[var(--border-subtle)] bg-white p-1"
                        />
                      )}
                      <div className="space-y-2">
                        <div className="font-mono text-2xl font-bold tracking-widest text-[var(--accent)]">
                          {pairCode.code}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                          {pairCode.connect_url}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-4">
                  <div className="font-medium text-[var(--text-primary)]">已签发令牌</div>
                  <form
                    onSubmit={e => {
                      e.preventDefault()
                      if (!newTokenName.trim()) return
                      void api<{ token: string }>(
                        '/api/v1/remote/tokens',
                        jsonBody('POST', { name: newTokenName.trim() }),
                      ).then(res => {
                        setCreatedToken(res.token)
                        setNewTokenName('')
                        void fetchRemoteConfig()
                      })
                    }}
                    className="flex gap-2"
                  >
                    <input
                      value={newTokenName}
                      onChange={e => setNewTokenName(e.target.value)}
                      placeholder="设备备注名 (如 MacBook / iPad)"
                      className="min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 font-medium hover:bg-[var(--surface-hover)]"
                    >
                      <KeyRound size={12} />
                      <span>创建令牌</span>
                    </button>
                  </form>

                  {createdToken && (
                    <div className="flex items-center justify-between rounded-lg bg-[var(--status-green-soft)] px-3 py-2 font-mono text-[11px] text-[var(--status-green)]">
                      <span className="truncate">{createdToken}</span>
                      <button
                        type="button"
                        onClick={() => void navigator.clipboard.writeText(createdToken)}
                        className="ml-2 shrink-0 rounded p-1 hover:bg-black/10"
                      >
                        <Copy size={12} />
                      </button>
                    </div>
                  )}

                  {remoteConfig?.tokens.map(tok => (
                    <div
                      key={tok.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2"
                    >
                      <div>
                        <span className="font-medium text-[var(--text-primary)]">{tok.name}</span>
                        <span className="ml-2 font-mono text-[10px] text-[var(--text-tertiary)]">
                          {tok.id}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void api(
                            `/api/v1/remote/tokens/${encodeURIComponent(tok.id)}`,
                            jsonBody('DELETE'),
                          ).then(() => fetchRemoteConfig())
                        }
                        className="rounded p-1 text-[var(--text-tertiary)] hover:bg-[var(--status-red-soft)] hover:text-[var(--status-red)]"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
