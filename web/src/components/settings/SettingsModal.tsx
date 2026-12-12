import { useEffect, useRef, useState } from 'react'
import {
  Brain,
  Code2,
  Copy,
  Cpu,
  Globe,
  KeyRound,
  Palette,
  Puzzle,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import QRCode from 'qrcode'
import { api, jsonBody } from '@/api/client'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUIStore, type LayoutMode, type SettingsSection } from '@/stores/uiStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'
import type { ThemePreference } from '@/theme/themes'
import {
  SettingsButton,
  SettingsGroup,
  SettingsRange,
  SettingsRow,
  SettingsSelector,
  SettingsSwitch,
} from './SettingsPrimitives'
import { settingsHost } from '@/workbench/settings/settingsHost'
import { WorkbenchSettingsSection } from './WorkbenchSettingsSection'
import { ProvidersSettingsSection } from './ProvidersSettingsSection'
import { ExtensionsSettingsSection } from './ExtensionsSettingsSection'
import './dsh-settings-cards.css'

interface SettingsModalProps {
  workspaceId: string | null
  onRefreshBootstrap: () => Promise<void>
}

const NAV_ITEMS: Array<{ id: SettingsSection; label: string; Icon: typeof Palette }> = [
  { id: 'general', label: '通用与外观', Icon: Palette },
  { id: 'providers', label: '模型与 Provider', Icon: Cpu },
  { id: 'workbench', label: '工作台', Icon: Code2 },
  { id: 'extensions', label: 'MCP、Skill 与插件', Icon: Puzzle },
  { id: 'memory', label: '长期记忆', Icon: Brain },
  { id: 'remote', label: '远程与局域网', Icon: Globe },
]

const THEME_OPTIONS: ReadonlyArray<readonly [ThemePreference, string]> = [
  ['system', '跟随系统'],
  ['white', '浅色（纯白）'],
  ['ink', '深色（墨夜）'],
  ['eyecare', '护眼（#f7ebc8）'],
  ['paper', '纸墨'],
  ['celadon', '青瓷'],
  ['midnight', '墨夜蓝'],
  ['graphite', '深灰'],
]

const LAUNCH_MODE_OPTIONS: ReadonlyArray<readonly [LayoutMode, string]> = [
  ['dsh', 'DSH 对话首页'],
  ['vscode', 'VS Code 工作台'],
]

function WorkbenchHostedSettings() {
  const hostRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = hostRef.current ?? undefined
    settingsHost.set(node)
    return () => settingsHost.set(undefined)
  }, [])
  return <div ref={hostRef} />
}

export function SettingsModal({ workspaceId, onRefreshBootstrap }: SettingsModalProps) {
  const open = useUIStore(s => s.settingsOpen)
  const section = useUIStore(s => s.settingsSection)
  const closeSettings = useUIStore(s => s.closeSettings)
  const openSettings = useUIStore(s => s.openSettings)
  const layoutMode = useUIStore(s => s.layoutMode)
  const setLayoutMode = useUIStore(s => s.setLayoutMode)
  const defaultLayoutMode = useUIStore(s => s.defaultLayoutMode)
  const setDefaultLayoutMode = useUIStore(s => s.setDefaultLayoutMode)
  const themePreference = useUIStore(s => s.themePreference)
  const setThemePreference = useUIStore(s => s.setThemePreference)
  const editorFontSize = useUIStore(s => s.editorFontSize)
  const setEditorFontSize = useUIStore(s => s.setEditorFontSize)
  const pushToast = useUIStore(s => s.pushToast)

  const bootstrap = useWorkspaceStore(s => s.bootstrap)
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
    if (section === 'providers') void fetchProviders(workspaceId).catch(() => {})
    else if (section === 'extensions') {
      void fetchMcp(workspaceId).catch(() => {})
      void fetchExtensions(workspaceId).catch(() => {})
    } else if (section === 'memory') void fetchMemories(workspaceId).catch(() => {})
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

  const activeTitle = NAV_ITEMS.find(n => n.id === section)?.label ?? '设置'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Windcode 设置"
      className="fixed inset-0 flex items-center justify-center bg-[var(--dsw-alias-bg-mask-3)] p-4 backdrop-blur-[2px]"
      style={{ zIndex: 'var(--z-dialog)' }}
      onClick={closeSettings}
    >
      <div
        className="flex h-[84vh] w-full max-w-[860px] overflow-hidden rounded-[20px] border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-base)] shadow-[0_24px_64px_rgba(0,0,0,0.22)]"
        onClick={e => e.stopPropagation()}
      >
        {/* Left DSH minimal navigation rail */}
        <nav
          aria-label="设置分类"
          className="w-[210px] shrink-0 border-r border-[var(--dsw-alias-border-l1)] bg-[var(--dsw-specific-sidebar-fill)] p-3"
        >
          <div className="px-2.5 pt-1 pb-3 text-[15px] font-semibold text-[var(--dsw-alias-label-primary)]">
            设置
          </div>
          <div className="space-y-0.5">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = section === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => openSettings(id)}
                  className={`flex h-9 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13.5px] transition-colors ${
                    active
                      ? 'bg-[var(--dsw-specific-sidebar-nav-item-active)] font-medium text-[var(--dsw-alias-label-primary)]'
                      : 'text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]'
                  }`}
                >
                  <Icon size={15} className="shrink-0 opacity-80" />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
        </nav>

        {/* Right single-column content pane */}
        <div className="flex min-w-0 flex-1 flex-col bg-[var(--dsw-alias-bg-base)]">
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--dsw-alias-border-l1)] px-7">
            <h2 className="text-[16px] font-medium text-[var(--dsw-alias-label-primary)]">
              {activeTitle}
            </h2>
            <button
              type="button"
              onClick={closeSettings}
              aria-label="关闭设置"
              className="grid h-8 w-8 place-items-center rounded-lg text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
            >
              <X size={16} />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-7 py-2">
            {section === 'general' && (
              <div className="dvw-set-page">
                <SettingsGroup title="外观">
                  <SettingsRow
                    title="主题外观"
                    description="支持浅色、深色、护眼（#f7ebc8）及跟随系统自动切换。"
                  >
                    <SettingsSelector
                      label="主题外观"
                      value={themePreference}
                      options={THEME_OPTIONS}
                      onChange={setThemePreference}
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="对话字体大小"
                    description="调整主对话视图的默认正文阅读字号。"
                  >
                    <SettingsRange
                      label="对话字体大小"
                      min={12}
                      max={20}
                      unit="px"
                      value={editorFontSize}
                      onChange={setEditorFontSize}
                    />
                  </SettingsRow>
                </SettingsGroup>

                <SettingsGroup title="工作模式">
                  <SettingsRow
                    title="默认进入模式"
                    description="应用启动后默认展示 DSH 对话首页还是 VS Code 工作台。"
                  >
                    <SettingsSelector
                      label="默认进入模式"
                      value={defaultLayoutMode}
                      options={LAUNCH_MODE_OPTIONS}
                      onChange={setDefaultLayoutMode}
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="当前布局视图"
                    description="也可使用快捷键 ⇧⌘V 在两种界面间无缝切换。"
                  >
                    <SettingsSelector
                      label="当前布局视图"
                      value={layoutMode}
                      options={LAUNCH_MODE_OPTIONS}
                      onChange={setLayoutMode}
                    />
                  </SettingsRow>
                </SettingsGroup>
              </div>
            )}

            {section === 'providers' && (
              <ProvidersSettingsSection
                workspaceId={workspaceId}
                providers={providers}
                fallbackChain={bootstrap?.fallback_chain ?? []}
                pushToast={pushToast}
                onRefresh={async () => {
                  if (workspaceId) await fetchProviders(workspaceId)
                  await onRefreshBootstrap()
                }}
              />
            )}

            {section === 'workbench' && (
              layoutMode === 'vscode' && workspaceId
                ? <WorkbenchHostedSettings />
                : <WorkbenchSettingsSection />
            )}

            {section === 'extensions' && workspaceId && (
              <ExtensionsSettingsSection
                workspaceId={workspaceId}
                mcpServers={mcpServers}
                mcpStates={mcpStates}
                extensions={extensions}
                onFetchMcp={fetchMcp}
                onFetchExtensions={fetchExtensions}
                onProbeMcp={probeMcp}
                onDeleteMcp={deleteMcp}
                onToggleExtension={toggleExtension}
                onTrustExtension={trustExtension}
                pushToast={pushToast}
              />
            )}

            {section === 'memory' && workspaceId && (
              <div className="dvw-set-page">
                <SettingsGroup title="长期记忆管理">
                  <SettingsRow
                    title="记忆库状态"
                    description={
                      memoryEnabled
                        ? `当前共记录 ${memories.length} 条长期记忆，支持晋升转正与去重压缩。`
                        : '长期记忆已在配置中禁用。'
                    }
                  >
                    {memoryEnabled && (
                      <SettingsButton
                        onClick={() =>
                          void consolidateMemories(workspaceId).then(rep =>
                            pushToast(
                              `整理完成：扫描 ${rep.scanned}，晋升 ${rep.promoted.length}，去重 ${rep.deduplicated.length}`,
                              'success',
                            ),
                          )
                        }
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Sparkles size={13} />
                          <span>一键去重整理</span>
                        </span>
                      </SettingsButton>
                    )}
                  </SettingsRow>
                </SettingsGroup>

                <SettingsGroup title="记忆条目">
                  {memories.map(m => (
                    <div key={m.memory_id} className="dvw-set-row">
                      <div className="dvw-set-text">
                        <div className="flex items-center gap-2">
                          <span className="dvw-set-title">{m.title}</span>
                          <span className="dvw-set-chip">{m.kind}</span>
                          <span className="dvw-set-chip" data-installed={m.status === 'active'}>
                            {m.status}
                          </span>
                        </div>
                        <span className="dvw-set-desc">{m.summary}</span>
                      </div>
                      <div className="dvw-set-control">
                        {m.status === 'candidate' && (
                          <SettingsButton onClick={() => void promoteMemory(workspaceId, m.memory_id)}>
                            转正
                          </SettingsButton>
                        )}
                        <button
                          type="button"
                          aria-label={`遗忘记忆 ${m.title}`}
                          onClick={() => void deleteMemory(workspaceId, m.memory_id)}
                          className="grid h-9 w-9 place-items-center rounded-xl text-[var(--dsw-alias-label-tertiary)] hover:bg-[var(--dsw-alias-interactive-bg-hover-danger)] hover:text-[var(--dsw-alias-state-error-primary)]"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {memories.length === 0 && (
                    <p className="dvw-set-footnote">当前工作区暂无长期记忆条目</p>
                  )}
                </SettingsGroup>
              </div>
            )}

            {section === 'remote' && (
              <div className="dvw-set-page">
                <SettingsGroup title="访问控制">
                  <SettingsRow
                    title="远程 / 局域网 Token 访问"
                    description={
                      remoteConfig?.lan_url
                        ? `局域网地址: ${remoteConfig.lan_url}（需配合 --host 0.0.0.0 或反向代理）`
                        : '允许携带 Bearer 令牌或通过一次性配对码的远程浏览器访问'
                    }
                  >
                    <SettingsSwitch
                      label="远程 Token 访问"
                      checked={remoteConfig?.enabled ?? false}
                      onChange={enabled =>
                        void api('/api/v1/remote/config', jsonBody('PATCH', { enabled })).then(() =>
                          fetchRemoteConfig(),
                        )
                      }
                    />
                  </SettingsRow>
                </SettingsGroup>

                <SettingsGroup title="一次性扫码配对">
                  <SettingsRow
                    title="生成 5 分钟一次性配对码"
                    description="手机或平板扫码或输入 6 位配对码即可自动换取独立令牌。"
                  >
                    <SettingsButton
                      onClick={() =>
                        void api<{ code: string; connect_url: string }>(
                          '/api/v1/remote/pair',
                          jsonBody('POST'),
                        ).then(setPairCode)
                      }
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <RefreshCw size={12} />
                        <span>生成配对码</span>
                      </span>
                    </SettingsButton>
                  </SettingsRow>
                  {pairCode && (
                    <div className="my-2 flex flex-wrap items-center gap-4 rounded-2xl border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-layer-1)] p-4">
                      {pairQr && (
                        <img
                          src={pairQr}
                          alt="Pairing QR"
                          className="h-28 w-28 rounded-xl border border-[var(--dsw-alias-border-l2)] bg-white p-1"
                        />
                      )}
                      <div className="space-y-1.5">
                        <div className="font-mono text-2xl font-bold tracking-widest text-[var(--dsw-alias-link)]">
                          {pairCode.code}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--dsw-alias-label-secondary)]">
                          {pairCode.connect_url}
                        </div>
                      </div>
                    </div>
                  )}
                </SettingsGroup>

                <SettingsGroup title="命名令牌管理">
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
                    className="my-2 flex gap-2"
                  >
                    <input
                      value={newTokenName}
                      onChange={e => setNewTokenName(e.target.value)}
                      placeholder="设备备注名 (如 MacBook / iPad)"
                      className="min-w-0 flex-1 rounded-xl border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-base)] px-3 py-1.5 text-[13px] text-[var(--dsw-alias-label-primary)] outline-none focus:border-[var(--dsw-alias-link)]"
                    />
                    <button
                      type="submit"
                      className="inline-flex h-9 items-center gap-1 rounded-xl bg-[var(--dsw-alias-bg-module-platform)] px-3.5 text-[13px] font-medium text-[var(--dsw-alias-label-primary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
                    >
                      <KeyRound size={12} />
                      <span>创建令牌</span>
                    </button>
                  </form>

                  {createdToken && (
                    <div className="mb-2 flex items-center justify-between rounded-xl bg-[var(--status-green-soft)] px-3 py-2 font-mono text-[11.5px] text-[var(--status-green)]">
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
                    <div key={tok.id} className="dvw-set-row">
                      <div className="dvw-set-text">
                        <span className="dvw-set-title">{tok.name}</span>
                        <span className="dvw-set-desc font-mono">{tok.id}</span>
                      </div>
                      <div className="dvw-set-control">
                        <button
                          type="button"
                          aria-label={`吊销令牌 ${tok.name}`}
                          onClick={() =>
                            void api(
                              `/api/v1/remote/tokens/${encodeURIComponent(tok.id)}`,
                              jsonBody('DELETE'),
                            ).then(() => fetchRemoteConfig())
                          }
                          className="grid h-9 w-9 place-items-center rounded-xl text-[var(--dsw-alias-label-tertiary)] hover:bg-[var(--dsw-alias-interactive-bg-hover-danger)] hover:text-[var(--dsw-alias-state-error-primary)]"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </SettingsGroup>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
