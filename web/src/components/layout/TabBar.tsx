import {
  Columns3,
  GitBranch,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { ContextUsageRing } from '@/components/chat/ContextUsageRing'
import { getDesktopHost } from '@/lib/desktopHost'
import type { WorkspaceTab } from '@/stores/tabStore'
import { useUIStore } from '@/stores/uiStore'
import { useWorkbenchStore } from '@/stores/workbenchStore'
import type { ContextUsage, GitInfo } from '@/types'

interface TabBarProps {
  tabs: WorkspaceTab[]
  activeTabId: string | null
  statusBySession: Record<string, string>
  gitInfo: GitInfo | null
  contextUsage: ContextUsage | null
  canCompact: boolean
  connected: boolean
  onActivateTab: (id: string) => void
  onCloseTab: (id: string) => void
  onNewTab: () => void
  onCompact: () => void
}

export function TabBar({
  tabs,
  activeTabId,
  statusBySession,
  gitInfo,
  contextUsage,
  canCompact,
  connected,
  onActivateTab,
  onCloseTab,
  onNewTab,
  onCompact,
}: TabBarProps) {
  const sidebarOpen = useUIStore(s => s.sidebarOpen)
  const setSidebarOpen = useUIStore(s => s.setSidebarOpen)
  const setCommandPaletteOpen = useUIStore(s => s.setCommandPaletteOpen)
  const setLayoutMode = useUIStore(s => s.setLayoutMode)
  const workbenchOpen = useWorkbenchStore(s => s.open)
  const toggleWorkbench = useWorkbenchStore(s => s.toggleOpen)
  const host = getDesktopHost()

  return (
    <header
      className={`electron-drag flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 ${
        !sidebarOpen && host.isDesktop && host.platform === 'darwin' ? 'pl-20' : ''
      }`}
    >
      <div className="electron-no-drag flex min-w-0 flex-1 items-center gap-1.5">
        {!sidebarOpen && (
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            title="展开侧边栏"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <PanelLeftOpen size={15} />
          </button>
        )}

        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {tabs.map(tab => {
            const active = tab.id === activeTabId
            const status = tab.sessionId ? statusBySession[tab.sessionId] ?? 'idle' : 'idle'
            return (
              <div
                key={tab.id}
                onClick={() => onActivateTab(tab.id)}
                className={`group flex max-w-[200px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                  active
                    ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)] font-medium text-[var(--text-primary)] shadow-[var(--shadow-sm)]'
                    : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    status === 'running'
                      ? 'animate-pulse bg-[var(--accent)]'
                      : status.startsWith('waiting')
                        ? 'bg-[var(--status-amber)]'
                        : connected
                          ? 'bg-[var(--status-green)]/70'
                          : 'bg-[var(--text-tertiary)]/50'
                  }`}
                />
                <span className="truncate">{tab.title}</span>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation()
                      onCloseTab(tab.id)
                    }}
                    className="rounded p-0.5 text-[var(--text-tertiary)] opacity-0 group-hover:opacity-100 hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            )
          })}

          <button
            type="button"
            onClick={onNewTab}
            title="新建标签页"
            className="rounded-lg p-1 text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <Plus size={14} />
          </button>
        </div>
      </div>

      <div className="electron-no-drag flex shrink-0 items-center gap-2">
        {gitInfo?.is_git && gitInfo.branch && (
          <div className="hidden items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2 py-1 font-mono text-[11px] text-[var(--text-secondary)] md:inline-flex">
            <GitBranch size={11} />
            <span>{gitInfo.branch}</span>
            {gitInfo.dirty_count > 0 && (
              <span className="ml-0.5 rounded bg-[var(--status-amber-soft)] px-1 text-[10px] text-[var(--status-amber)]">
                {gitInfo.dirty_count}
              </span>
            )}
          </div>
        )}

        <ContextUsageRing usage={contextUsage} canCompact={canCompact} onCompact={onCompact} />

        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          title="Cmd+K 命令面板"
          className="hidden items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] sm:inline-flex"
        >
          <Search size={11} />
          <kbd className="font-mono text-[10px]">⌘K</kbd>
        </button>

        <button
          type="button"
          onClick={() => setLayoutMode('vscode')}
          title="切换到 VS Code 工作台模式 (Cmd/Ctrl+Shift+V)"
          className="hidden items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:inline-flex"
        >
          <Columns3 size={13} />
          <span>VS Code 模式</span>
        </button>

        <button
          type="button"
          onClick={toggleWorkbench}
          title={workbenchOpen ? '收起右侧工作台' : '打开右侧工作台 (Changes / Files / Terminal / Preview / Agents / Traces)'}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
            workbenchOpen
              ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
          }`}
        >
          {workbenchOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
          <span className="hidden sm:inline">工作台</span>
        </button>
      </div>
    </header>
  )
}
