import { useMemo, useState } from 'react'
import {
  Activity,
  Brain,
  ChevronDown,
  Columns3,
  FolderGit2,
  FolderPlus,
  GitBranch,
  PanelLeftClose,
  Plus,
  Puzzle,
  Search,
  Settings,
  SunMoon,
  Trash2,
} from 'lucide-react'
import { getDesktopHost } from '@/lib/desktopHost'
import { formatRelativeTime, sessionTimeGroup } from '@/lib/format'
import { useUIStore, type SettingsSection } from '@/stores/uiStore'
import { THEMES } from '@/theme/themes'
import type { GitInfo, SessionMeta, Workspace } from '@/types'

interface SidebarProps {
  workspaces: Workspace[]
  workspace: Workspace | null
  gitInfo: GitInfo | null
  sessions: SessionMeta[]
  activeSessionId: string | null
  sessionQuery: string
  onSessionQueryChange: (q: string) => void
  onSelectWorkspace: (id: string) => void
  onAddWorkspace: (path: string) => Promise<void>
  onCreateWorktree: (branch: string) => Promise<void>
  onNewChat: () => void
  onOpenSession: (session: SessionMeta) => void
  onClearHistory: () => void
}

export function Sidebar({
  workspaces,
  workspace,
  gitInfo,
  sessions,
  activeSessionId,
  sessionQuery,
  onSessionQueryChange,
  onSelectWorkspace,
  onAddWorkspace,
  onCreateWorktree,
  onNewChat,
  onOpenSession,
  onClearHistory,
}: SidebarProps) {
  const sidebarWidth = useUIStore(s => s.sidebarWidth)
  const setSidebarOpen = useUIStore(s => s.setSidebarOpen)
  const setSidebarWidth = useUIStore(s => s.setSidebarWidth)
  const setCommandPaletteOpen = useUIStore(s => s.setCommandPaletteOpen)
  const openSettings = useUIStore(s => s.openSettings)
  const themePreference = useUIStore(s => s.themePreference)
  const resolvedTheme = useUIStore(s => s.resolvedTheme)
  const setThemePreference = useUIStore(s => s.setThemePreference)
  const setLayoutMode = useUIStore(s => s.setLayoutMode)

  const [wsOpen, setWsOpen] = useState(false)
  const [addPath, setAddPath] = useState('')
  const [worktreeOpen, setWorktreeOpen] = useState(false)
  const [branchName, setBranchName] = useState('')

  const host = getDesktopHost()

  const groupedSessions = useMemo(() => {
    const q = sessionQuery.trim().toLowerCase()
    const filtered = sessions.filter(
      s => !q || (s.summary || '').toLowerCase().includes(q) || s.session_id.includes(q),
    )
    const buckets: Record<'今天' | '昨天' | '近 7 天' | '更早', SessionMeta[]> = {
      今天: [],
      昨天: [],
      '近 7 天': [],
      更早: [],
    }
    for (const s of filtered) {
      buckets[sessionTimeGroup(s.updated_at)].push(s)
    }
    return buckets
  }, [sessions, sessionQuery])

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const initial = sidebarWidth
    const onMove = (ev: MouseEvent) => setSidebarWidth(initial + (ev.clientX - startX))
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const cycleTheme = () => {
    const idx = THEMES.findIndex(t => t.id === resolvedTheme)
    const next = THEMES[(idx + 1) % THEMES.length]
    setThemePreference(next.id)
  }

  const navQuick = (section: SettingsSection) => openSettings(section)

  return (
    <aside
      style={{ width: sidebarWidth }}
      className="relative flex h-full shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--surface-sidebar)] select-none"
    >
      {/* Top brand + collapse + macOS Electron safe space */}
      <div
        className={`electron-drag flex items-center justify-between px-3 pt-3 pb-2 ${
          host.isDesktop && host.platform === 'darwin' ? 'pl-20' : ''
        }`}
      >
        <div className="electron-no-drag flex items-center gap-2">
          <img src="/windcode-neon-wind-core.svg" alt="Windcode" className="h-5 w-5" />
          <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            Windcode
          </span>
        </div>
        <div className="electron-no-drag flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            title="全局搜索 (Cmd+K)"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <Search size={14} />
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            title="收起侧边栏"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <PanelLeftClose size={14} />
          </button>
        </div>
      </div>

      {/* Switch to VS Code Workbench */}
      <div className="px-2.5 pb-1.5">
        <button
          type="button"
          onClick={() => setLayoutMode('vscode')}
          className="flex w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]/40 hover:bg-[var(--surface-hover)]"
        >
          <span className="inline-flex items-center gap-2">
            <Columns3 size={13} className="text-[var(--accent)]" />
            <span>VS Code 工作台</span>
          </span>
          <kbd className="font-mono text-[10px] text-[var(--text-tertiary)]">⇧⌘V</kbd>
        </button>
      </div>

      {/* Workspace selector */}
      <div className="relative px-2.5 pb-2">
        <button
          type="button"
          onClick={() => setWsOpen(v => !v)}
          className="flex w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-2 text-left text-xs transition-colors hover:border-[var(--border-strong)]"
        >
          <div className="flex min-w-0 items-center gap-2">
            <FolderGit2 size={14} className="shrink-0 text-[var(--accent)]" />
            <div className="min-w-0">
              <div className="truncate font-medium text-[var(--text-primary)]">
                {workspace?.name ?? '选择工作区'}
              </div>
              {gitInfo?.is_git && gitInfo.branch && (
                <div className="flex items-center gap-1 truncate font-mono text-[10px] text-[var(--text-tertiary)]">
                  <GitBranch size={10} />
                  <span>{gitInfo.branch}</span>
                </div>
              )}
            </div>
          </div>
          <ChevronDown size={13} className="shrink-0 text-[var(--text-tertiary)]" />
        </button>

        {wsOpen && (
          <div
            className="absolute right-2.5 left-2.5 mt-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-2 shadow-[var(--shadow-lg)]"
            style={{ zIndex: 'var(--z-dropdown)' }}
          >
            <div className="max-h-44 space-y-0.5 overflow-y-auto">
              {workspaces.map(w => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    onSelectWorkspace(w.id)
                    setWsOpen(false)
                  }}
                  className={`flex w-full flex-col rounded-lg px-2 py-1.5 text-left text-xs ${
                    w.id === workspace?.id
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <span className="truncate font-medium">{w.name}</span>
                  <span className="truncate font-mono text-[10px] text-[var(--text-tertiary)]">
                    {w.path}
                  </span>
                </button>
              ))}
            </div>
            <form
              onSubmit={e => {
                e.preventDefault()
                if (!addPath.trim()) return
                void onAddWorkspace(addPath.trim()).then(() => {
                  setAddPath('')
                  setWsOpen(false)
                })
              }}
              className="mt-2 flex gap-1 border-t border-[var(--border-subtle)] pt-2"
            >
              <input
                value={addPath}
                onChange={e => setAddPath(e.target.value)}
                placeholder="添加目录路径..."
                className="min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1 font-mono text-[11px] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                className="rounded-lg bg-[var(--accent)] px-2 py-1 text-[11px] text-[var(--on-accent)]"
              >
                <FolderPlus size={12} />
              </button>
            </form>
            {host.isDesktop && (
              <button
                type="button"
                onClick={() => {
                  void host.pickDirectory().then(picked => {
                    if (picked) {
                      void onAddWorkspace(picked).then(() => setWsOpen(false))
                    }
                  })
                }}
                className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
              >
                选择本地文件夹...
              </button>
            )}
          </div>
        )}
      </div>

      {/* New Session + Worktree action */}
      <div className="flex items-center gap-1.5 px-2.5 pb-2">
        <button
          type="button"
          onClick={onNewChat}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-[var(--shadow-sm)] ring-1 ring-[var(--border-subtle)] transition-colors hover:bg-[var(--surface-hover)]"
        >
          <Plus size={14} className="text-[var(--accent)]" />
          <span>新建会话</span>
        </button>
        {gitInfo?.is_git && (
          <button
            type="button"
            onClick={() => setWorktreeOpen(v => !v)}
            title="从新 Worktree 分支启动"
            className="rounded-xl bg-[var(--surface-elevated)] p-1.5 text-[var(--text-secondary)] shadow-[var(--shadow-sm)] ring-1 ring-[var(--border-subtle)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <GitBranch size={14} />
          </button>
        )}
      </div>

      {worktreeOpen && (
        <form
          onSubmit={e => {
            e.preventDefault()
            if (!branchName.trim()) return
            void onCreateWorktree(branchName.trim()).then(() => {
              setBranchName('')
              setWorktreeOpen(false)
            })
          }}
          className="mx-2.5 mb-2 flex gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-1.5"
        >
          <input
            value={branchName}
            onChange={e => setBranchName(e.target.value)}
            placeholder="feat/new-branch"
            className="min-w-0 flex-1 bg-transparent px-1.5 font-mono text-[11px] outline-none"
          />
          <button
            type="submit"
            className="rounded-lg bg-[var(--accent)] px-2 py-1 text-[11px] text-[var(--on-accent)]"
          >
            创建
          </button>
        </form>
      )}

      {/* Filter sessions */}
      <div className="px-2.5 pb-2">
        <input
          value={sessionQuery}
          onChange={e => onSessionQueryChange(e.target.value)}
          placeholder="筛选当前工作区会话..."
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/70 px-2.5 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] outline-none focus:border-[var(--accent)]"
        />
      </div>

      {/* Time-grouped session list */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-2 pb-3">
        {(Object.entries(groupedSessions) as Array<[string, SessionMeta[]]>).map(
          ([group, list]) => {
            if (list.length === 0) return null
            return (
              <div key={group}>
                <div className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-[var(--text-tertiary)] uppercase">
                  {group}
                </div>
                <div className="space-y-0.5">
                  {list.map(session => {
                    const active = session.session_id === activeSessionId
                    const rt = session.runtime_status ?? 'idle'
                    return (
                      <button
                        key={session.session_id}
                        type="button"
                        onClick={() => onOpenSession(session)}
                        className={`group flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors ${
                          active
                            ? 'bg-[var(--surface-active)] font-medium text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            rt === 'running'
                              ? 'animate-pulse bg-[var(--accent)]'
                              : rt.startsWith('waiting')
                                ? 'bg-[var(--status-amber)]'
                                : 'bg-transparent'
                          }`}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {session.summary || '未命名会话'}
                        </span>
                        <span className="shrink-0 text-[10px] text-[var(--text-tertiary)]">
                          {formatRelativeTime(session.updated_at)}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          },
        )}
        {sessions.length === 0 && (
          <div className="px-3 py-6 text-center text-xs text-[var(--text-tertiary)]">
            暂无历史会话
          </div>
        )}
      </div>

      {/* Footer shortcuts */}
      <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-2.5 py-2 text-[var(--text-secondary)]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => navQuick('memory')}
            title="长期记忆工坊"
            className="rounded-lg p-1.5 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <Brain size={14} />
          </button>
          <button
            type="button"
            onClick={() => navQuick('extensions')}
            title="MCP 与扩展"
            className="rounded-lg p-1.5 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <Puzzle size={14} />
          </button>
          <button
            type="button"
            onClick={() => navQuick('remote')}
            title="远程访问与配对"
            className="rounded-lg p-1.5 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <Activity size={14} />
          </button>
          <button
            type="button"
            onClick={cycleTheme}
            title={`切换主题 (${themePreference})`}
            className="rounded-lg p-1.5 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <SunMoon size={14} />
          </button>
        </div>
        <div className="flex items-center gap-1">
          {sessions.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              title="清空会话历史"
              className="rounded-lg p-1.5 hover:bg-[var(--status-red-soft)] hover:text-[var(--status-red)]"
            >
              <Trash2 size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={() => openSettings('providers')}
            title="设置中心"
            className="rounded-lg p-1.5 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <Settings size={14} />
          </button>
        </div>
      </div>

      {/* Drag handle */}
      <div
        onMouseDown={startResize}
        className="absolute top-0 right-0 bottom-0 w-1 cursor-col-resize transition-colors hover:bg-[var(--accent)]/40"
      />
    </aside>
  )
}
