import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Code2,
  MoreHorizontal,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Settings,
  Shield,
  X,
} from 'lucide-react'
import { getDesktopHost } from '@/lib/desktopHost'
import type { WorkspaceTab } from '@/stores/tabStore'
import { useUIStore, type DshSubTab } from '@/stores/uiStore'
import { useWorkbenchStore } from '@/stores/workbenchStore'
import type { ContextUsage, GitInfo, PermissionMode, SubagentSnapshot } from '@/types'

const DSH_PERMISSION_LABELS: Record<PermissionMode, { label: string; desc: string }> = {
  default: { label: '标准模式', desc: '修改文件与危险命令需确认' },
  accept_edits: { label: '工作区内修改', desc: '自动允许工作区文件编辑' },
  plan: { label: '计划模式', desc: '只读调研，提交计划审批后再执行' },
  full_access: { label: '完全访问', desc: '自动允许大部分操作' },
}

interface DshConversationHeaderProps {
  tabs: WorkspaceTab[]
  activeTabId: string | null
  sessionTitle: string
  statusBySession: Record<string, string>
  permissionMode: PermissionMode
  gitInfo: GitInfo | null
  contextUsage: ContextUsage | null
  subagents: SubagentSnapshot[]
  connected: boolean
  onActivateTab: (id: string) => void
  onCloseTab: (id: string) => void
  onNewTab: () => void
  onPermissionChange: (mode: PermissionMode) => void
}

export function DshConversationHeader({
  tabs,
  activeTabId,
  sessionTitle,
  statusBySession,
  permissionMode,
  gitInfo,
  contextUsage,
  subagents,
  connected,
  onActivateTab,
  onCloseTab,
  onNewTab,
  onPermissionChange,
}: DshConversationHeaderProps) {
  const sidebarOpen = useUIStore(s => s.sidebarOpen)
  const setSidebarOpen = useUIStore(s => s.setSidebarOpen)
  const dshSubTab = useUIStore(s => s.dshSubTab)
  const setDshSubTab = useUIStore(s => s.setDshSubTab)
  const setLayoutMode = useUIStore(s => s.setLayoutMode)
  const setCommandPaletteOpen = useUIStore(s => s.setCommandPaletteOpen)
  const openSettings = useUIStore(s => s.openSettings)
  const workbenchOpen = useWorkbenchStore(s => s.open)
  const toggleWorkbench = useWorkbenchStore(s => s.toggleOpen)

  const [permOpen, setPermOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const permRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLDivElement>(null)

  const host = getDesktopHost()

  useEffect(() => {
    if (!permOpen && !moreOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node) {
        if (permRef.current?.contains(e.target) || moreRef.current?.contains(e.target)) return
      }
      setPermOpen(false)
      setMoreOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    return () => window.removeEventListener('pointerdown', onPointerDown)
  }, [permOpen, moreOpen])

  const runningSubagents = subagents.filter(
    a => a.status === 'running' || a.status === 'queued',
  ).length
  const contextPct =
    contextUsage && contextUsage.max_tokens > 0
      ? Math.min(100, Math.round((contextUsage.used_tokens / contextUsage.max_tokens) * 100))
      : null

  const subTabs: Array<{ id: DshSubTab; label: string; badge?: string | number | null }> = [
    { id: 'chat', label: '对话' },
    { id: 'trajectory', label: '轨迹', badge: runningSubagents > 0 ? runningSubagents : null },
    { id: 'context', label: '上下文', badge: contextPct !== null ? `${contextPct}%` : null },
  ]

  return (
    <header className="shrink-0 border-b border-[var(--dsw-alias-border-l1)] bg-[var(--dsw-alias-bg-base)]">
      {/* Top title & action bar */}
      <div
        className={`electron-drag flex h-11 items-center justify-between gap-2 px-4 ${
          !sidebarOpen && host.isDesktop && host.platform === 'darwin' ? 'pl-20' : ''
        }`}
      >
        <div className="electron-no-drag flex min-w-0 flex-1 items-center gap-2">
          {!sidebarOpen && (
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              title="展开侧边栏"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
            >
              <PanelLeftOpen size={15} />
            </button>
          )}

          {tabs.length <= 1 ? (
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  connected
                    ? 'bg-[var(--dsw-alias-state-success-primary)]'
                    : 'bg-[var(--dsw-alias-state-idle-primary)]'
                }`}
                title={connected ? '已连接到 Windcode Harness' : '连接断开'}
              />
              <h2 className="truncate text-[14px] font-medium text-[var(--dsw-alias-label-primary)]">
                {sessionTitle || '新会话'}
              </h2>
            </div>
          ) : (
            <div className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto">
              {tabs.map(tab => {
                const active = tab.id === activeTabId
                const st = tab.sessionId ? statusBySession[tab.sessionId] ?? 'idle' : 'idle'
                return (
                  <div
                    key={tab.id}
                    onClick={() => onActivateTab(tab.id)}
                    className={`group flex max-w-[180px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12.5px] transition-colors ${
                      active
                        ? 'bg-[var(--dsw-alias-bg-module-platform)] font-medium text-[var(--dsw-alias-label-primary)]'
                        : 'text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        st === 'running'
                          ? 'animate-pulse bg-[var(--dsw-alias-link)]'
                          : st.startsWith('waiting')
                            ? 'bg-[var(--dsw-alias-state-warn-primary)]'
                            : 'bg-[var(--dsw-alias-state-success-primary)]/70'
                      }`}
                    />
                    <span className="truncate">{tab.title}</span>
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation()
                        onCloseTab(tab.id)
                      }}
                      className="rounded p-0.5 text-[var(--dsw-alias-label-tertiary)] opacity-0 group-hover:opacity-100 hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
                    >
                      <X size={11} />
                    </button>
                  </div>
                )
              })}
              <button
                type="button"
                onClick={onNewTab}
                title="新建会话标签"
                className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-[var(--dsw-alias-label-tertiary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
              >
                <Plus size={13} />
              </button>
            </div>
          )}

          {/* Permission Mode Capsule */}
          <div ref={permRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setPermOpen(v => !v)
                setMoreOpen(false)
              }}
              aria-haspopup="menu"
              aria-expanded={permOpen}
              className="inline-flex h-6 items-center gap-1 rounded-full border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-module-platform)] px-2.5 text-[11.5px] font-medium text-[var(--dsw-alias-label-secondary)] transition-colors hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
            >
              <Shield size={11} />
              <span>{DSH_PERMISSION_LABELS[permissionMode].label}</span>
              <ChevronDown size={11} />
            </button>
            {permOpen && (
              <div
                role="menu"
                className="dvw-set-menu"
                style={{ left: 'auto', top: 'auto', position: 'absolute', marginTop: 6, minWidth: 220, zIndex: 70 }}
              >
                {(
                  Object.entries(DSH_PERMISSION_LABELS) as Array<
                    [PermissionMode, { label: string; desc: string }]
                  >
                ).map(([mode, meta]) => (
                  <button
                    key={mode}
                    type="button"
                    role="menuitemradio"
                    aria-checked={mode === permissionMode}
                    data-active={mode === permissionMode}
                    onClick={() => {
                      onPermissionChange(mode)
                      setPermOpen(false)
                    }}
                    style={{ height: 'auto', padding: '6px 10px' }}
                  >
                    <span className="flex flex-col text-left">
                      <span className="text-[13px] font-medium text-[var(--dsw-alias-label-primary)]">
                        {meta.label}
                      </span>
                      <span className="text-[11px] text-[var(--dsw-alias-label-tertiary)]">
                        {meta.desc}
                      </span>
                    </span>
                    {mode === permissionMode && <Check size={14} />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right controls: VS Code toggle, ... menu, right drawer */}
        <div className="electron-no-drag flex shrink-0 items-center gap-1">
          {gitInfo?.is_git && gitInfo.branch && (
            <span className="hidden rounded-full bg-[var(--dsw-alias-bg-module-platform)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--dsw-alias-label-tertiary)] md:inline-flex">
              {gitInfo.branch}
              {gitInfo.dirty_count > 0 ? ` · ${gitInfo.dirty_count}` : ''}
            </span>
          )}

          <button
            type="button"
            onClick={() => setLayoutMode('vscode')}
            title="切换到 VS Code 工作台模式 (Cmd/Ctrl+Shift+V)"
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-layer-1)] px-2.5 text-[12px] font-medium text-[var(--dsw-alias-label-primary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
          >
            <Code2 size={13} className="text-[var(--dsw-alias-link)]" />
            <span className="hidden sm:inline">工作台</span>
          </button>

          <div ref={moreRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setMoreOpen(v => !v)
                setPermOpen(false)
              }}
              title="更多操作"
              className="grid h-7 w-7 place-items-center rounded-lg text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
            >
              <MoreHorizontal size={15} />
            </button>
            {moreOpen && (
              <div
                role="menu"
                className="dvw-set-menu"
                style={{ right: 0, position: 'absolute', marginTop: 6, minWidth: 180, zIndex: 70 }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onNewTab()
                    setMoreOpen(false)
                  }}
                >
                  <span className="inline-flex items-center gap-2">
                    <Plus size={13} />
                    <span>新建会话标签</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCommandPaletteOpen(true)
                    setMoreOpen(false)
                  }}
                >
                  <span className="inline-flex items-center gap-2">
                    <Search size={13} />
                    <span>搜索命令与会话</span>
                  </span>
                  <kbd className="font-mono text-[10px] text-[var(--dsw-alias-label-tertiary)]">⌘K</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    openSettings('general')
                    setMoreOpen(false)
                  }}
                >
                  <span className="inline-flex items-center gap-2">
                    <Settings size={13} />
                    <span>打开设置中心</span>
                  </span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleWorkbench}
            title={workbenchOpen ? '收起右侧抽屉' : '展开右侧抽屉'}
            className={`grid h-7 w-7 place-items-center rounded-lg transition-colors ${
              workbenchOpen
                ? 'bg-[var(--dsw-alias-interactive-bg-active)] text-[var(--dsw-alias-label-primary)]'
                : 'text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]'
            }`}
          >
            {workbenchOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
          </button>
        </div>
      </div>

      {/* Sub-tabs: 对话 | 轨迹 | 上下文 */}
      <div role="tablist" aria-label="会话视图" className="flex items-center gap-6 px-5">
        {subTabs.map(tab => {
          const active = dshSubTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setDshSubTab(tab.id)}
              className={`dvw-conv-tab gap-1.5 ${active ? 'is-active' : ''}`}
            >
              <span>{tab.label}</span>
              {tab.badge !== null && tab.badge !== undefined && (
                <span className="rounded-full bg-[var(--dsw-alias-bg-module-platform)] px-1.5 py-0 text-[10.5px] font-medium text-[var(--dsw-alias-label-secondary)] tabular-nums">
                  {tab.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </header>
  )
}
