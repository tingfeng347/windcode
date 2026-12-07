import { useEffect, useMemo, useState } from 'react'
import {
  Brain,
  ChevronDown,
  ChevronRight,
  Code2,
  Filter,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  PanelLeftClose,
  Plus,
  PlusCircle,
  Puzzle,
  Search,
  Settings,
  Trash2,
} from 'lucide-react'
import { WindcodeLogo } from '@/components/common/WindcodeLogo'
import { getDesktopHost } from '@/lib/desktopHost'
import { formatRelativeTime } from '@/lib/format'
import { useUIStore } from '@/stores/uiStore'
import { isDarkTheme } from '@/theme/themes'
import type { GitInfo, SessionMeta, Workspace } from '@/types'

interface SidebarProps {
  workspaces: Workspace[]
  workspace: Workspace | null
  gitInfo: GitInfo | null
  sessions: SessionMeta[]
  activeSessionId: string | null
  sessionQuery: string
  selectedModel?: string
  modelReady?: boolean
  connected?: boolean
  onSessionQueryChange: (q: string) => void
  onSelectWorkspace: (id: string) => void
  onAddWorkspace: (path: string) => Promise<void>
  onDeleteWorkspace?: (workspace: Workspace) => void
  onCreateWorktree: (branch: string) => Promise<void>
  onNewChat: () => void
  onOpenSession: (session: SessionMeta) => void
  onDeleteSession?: (session: SessionMeta) => void
  onClearHistory: () => void
}

export function Sidebar({
  workspaces,
  workspace,
  gitInfo,
  sessions,
  activeSessionId,
  sessionQuery,
  selectedModel,
  modelReady = false,
  connected = true,
  onSessionQueryChange,
  onSelectWorkspace,
  onAddWorkspace,
  onDeleteWorkspace,
  onCreateWorktree,
  onNewChat,
  onOpenSession,
  onDeleteSession,
  onClearHistory,
}: SidebarProps) {
  const sidebarWidth = useUIStore(s => s.sidebarWidth)
  const setSidebarOpen = useUIStore(s => s.setSidebarOpen)
  const setSidebarWidth = useUIStore(s => s.setSidebarWidth)
  const setCommandPaletteOpen = useUIStore(s => s.setCommandPaletteOpen)
  const openSettings = useUIStore(s => s.openSettings)
  const resolvedTheme = useUIStore(s => s.resolvedTheme)
  const setThemePreference = useUIStore(s => s.setThemePreference)
  const setLayoutMode = useUIStore(s => s.setLayoutMode)

  const [filterOpen, setFilterOpen] = useState(false)
  const [addPanelOpen, setAddPanelOpen] = useState(false)
  const [addPath, setAddPath] = useState('')
  const [branchName, setBranchName] = useState('')
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({})

  const host = getDesktopHost()
  const isMacDesktop = host.isDesktop && host.platform === 'darwin'

  useEffect(() => {
    if (!workspace) return
    setExpandedMap(prev => (prev[workspace.id] === undefined ? { ...prev, [workspace.id]: true } : prev))
  }, [workspace])

  const filteredSessions = useMemo(() => {
    const q = sessionQuery.trim().toLowerCase()
    if (!q) return sessions
    return sessions.filter(
      s => (s.summary || '').toLowerCase().includes(q) || s.session_id.toLowerCase().includes(q),
    )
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

  const toggleLightDarkEyecare = () => {
    if (resolvedTheme === 'eyecare') setThemePreference('white')
    else if (isDarkTheme(resolvedTheme)) setThemePreference('eyecare')
    else setThemePreference('ink')
  }

  const toggleWorkspaceRow = (ws: Workspace) => {
    const isCurrent = ws.id === workspace?.id
    if (!isCurrent) {
      setExpandedMap(prev => ({ ...prev, [ws.id]: true }))
      onSelectWorkspace(ws.id)
      return
    }
    setExpandedMap(prev => ({ ...prev, [ws.id]: !(prev[ws.id] ?? true) }))
  }

  const navBtnClass =
    'flex w-full items-center justify-between rounded-[10px] px-3 py-1.5 text-[13.5px] leading-[20px] text-[var(--dsw-alias-label-secondary)] transition-colors hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]'

  return (
    <aside
      style={{ width: sidebarWidth }}
      className="relative flex h-full shrink-0 flex-col border-r border-[var(--dsw-alias-border-l1)] bg-[var(--dsw-specific-sidebar-fill)] px-2 py-2 text-[var(--dsw-alias-label-primary)] select-none"
    >
      {/* Top brand + collapse + macOS traffic-light safe area */}
      {isMacDesktop ? (
        <>
          <div
            data-testid="sidebar-macos-strip"
            className="electron-drag flex h-9 shrink-0 items-center justify-end px-1"
          >
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              title="收起侧边栏"
              aria-label="收起侧边栏"
              className="electron-no-drag grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
            >
              <PanelLeftClose size={15} />
            </button>
          </div>
          <div className="flex h-8 shrink-0 items-center gap-2 px-1.5">
            <WindcodeLogo className="h-[18px] w-[18px] shrink-0" />
            <span className="truncate text-[14px] font-semibold tracking-tight text-[var(--dsw-alias-label-primary)]">
              windcode
            </span>
          </div>
        </>
      ) : (
        <div className="electron-drag flex h-10 shrink-0 items-center justify-between gap-2 px-1.5">
          <div className="electron-no-drag flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
            <WindcodeLogo className="h-[18px] w-[18px] shrink-0" />
            <span className="truncate text-[14px] font-semibold tracking-tight text-[var(--dsw-alias-label-primary)]">
              windcode
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            title="收起侧边栏"
            aria-label="收起侧边栏"
            className="electron-no-drag grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
          >
            <PanelLeftClose size={15} />
          </button>
        </div>
      )}

      {/* Full-width rounded white New Session button */}
      <div className="px-1 pt-1.5 pb-2">
        <button
          type="button"
          onClick={onNewChat}
          className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-button-elevated-fill)] px-3 text-[13.5px] font-medium text-[var(--dsw-alias-label-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors hover:bg-[var(--dsw-alias-interactive-bg-hover-solid)]"
        >
          <PlusCircle size={15} className="text-[var(--dsw-alias-label-primary)]" />
          <span>新会话</span>
        </button>
      </div>

      {/* Single-line navigation entries */}
      <nav aria-label="主导航" className="space-y-0.5 px-0.5 pb-2">
        <button type="button" onClick={() => openSettings('extensions')} className={navBtnClass}>
          <span className="inline-flex items-center gap-2.5">
            <Puzzle size={15} className="shrink-0 opacity-80" />
            <span>插件与扩展</span>
          </span>
        </button>
        <button type="button" onClick={() => openSettings('memory')} className={navBtnClass}>
          <span className="inline-flex items-center gap-2.5">
            <Brain size={15} className="shrink-0 opacity-80" />
            <span>长期记忆</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => setLayoutMode('vscode')}
          title="打开 VS Code 工作台 (Cmd/Ctrl+Shift+V)"
          className={navBtnClass}
        >
          <span className="inline-flex items-center gap-2.5 font-medium text-[var(--dsw-alias-label-primary)]">
            <Code2 size={15} className="shrink-0 text-[var(--dsw-alias-link)]" />
            <span>VS Code 工作台</span>
          </span>
          <kbd className="font-mono text-[10.5px] text-[var(--dsw-alias-label-tertiary)]">⇧⌘V</kbd>
        </button>
        <button type="button" onClick={() => openSettings('general')} className={navBtnClass}>
          <span className="inline-flex items-center gap-2.5">
            <Settings size={15} className="shrink-0 opacity-80" />
            <span>更多 / 设置</span>
          </span>
        </button>
      </nav>

      {/* Workspaces section header */}
      <div className="mt-1 flex items-center justify-between border-t border-[var(--dsw-alias-border-l1)] px-2.5 pt-2.5 pb-1.5">
        <span className="text-[12px] font-medium text-[var(--dsw-alias-label-tertiary)]">工作区</span>
        <div className="flex items-center gap-0.5 text-[var(--dsw-alias-label-tertiary)]">
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            title="搜索会话与命令 (Cmd+K)"
            className="grid h-6 w-6 place-items-center rounded-md hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
          >
            <Search size={13} />
          </button>
          <button
            type="button"
            onClick={() => setFilterOpen(v => !v)}
            title="筛选会话"
            aria-pressed={filterOpen}
            className={`grid h-6 w-6 place-items-center rounded-md hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)] ${
              filterOpen ? 'bg-[var(--dsw-alias-interactive-bg-active)] text-[var(--dsw-alias-label-primary)]' : ''
            }`}
          >
            <Filter size={13} />
          </button>
          <button
            type="button"
            onClick={() => setAddPanelOpen(v => !v)}
            title="添加工作区或新建 Worktree"
            aria-pressed={addPanelOpen}
            className={`grid h-6 w-6 place-items-center rounded-md hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)] ${
              addPanelOpen ? 'bg-[var(--dsw-alias-interactive-bg-active)] text-[var(--dsw-alias-label-primary)]' : ''
            }`}
          >
            <FolderPlus size={13} />
          </button>
        </div>
      </div>

      {/* Inline filter input */}
      {(filterOpen || sessionQuery.trim() !== '') && (
        <div className="px-1.5 pb-1.5">
          <input
            value={sessionQuery}
            onChange={e => onSessionQueryChange(e.target.value)}
            placeholder="筛选工作区会话..."
            className="h-7 w-full rounded-lg border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-base)] px-2.5 text-[12px] text-[var(--dsw-alias-label-primary)] placeholder:text-[var(--dsw-alias-label-tertiary)] outline-none focus:border-[var(--dsw-alias-link)]"
          />
        </div>
      )}

      {/* Inline add workspace / worktree popover */}
      {addPanelOpen && (
        <div className="mx-1 mb-2 space-y-2 rounded-xl border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-layer-1)] p-2 shadow-sm">
          <form
            onSubmit={e => {
              e.preventDefault()
              if (!addPath.trim()) return
              void onAddWorkspace(addPath.trim()).then(() => {
                setAddPath('')
                setAddPanelOpen(false)
              })
            }}
            className="flex gap-1"
          >
            <input
              value={addPath}
              onChange={e => setAddPath(e.target.value)}
              placeholder="/path/to/workspace"
              className="min-w-0 flex-1 rounded-lg border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-base)] px-2 py-1 font-mono text-[11px] text-[var(--dsw-alias-label-primary)] outline-none focus:border-[var(--dsw-alias-link)]"
            />
            <button
              type="submit"
              className="rounded-lg bg-[var(--dsw-alias-button-primary-fill)] px-2.5 py-1 text-[11px] font-medium text-[var(--dsw-alias-label-primary-foreground)]"
            >
              添加
            </button>
          </form>
          {host.isDesktop && (
            <button
              type="button"
              onClick={() => {
                void host.pickDirectory().then(picked => {
                  if (picked) {
                    void onAddWorkspace(picked).then(() => setAddPanelOpen(false))
                  }
                })
              }}
              className="w-full rounded-lg border border-[var(--dsw-alias-border-l2)] py-1 text-[11px] text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
            >
              选择本地文件夹...
            </button>
          )}
          {gitInfo?.is_git && (
            <form
              onSubmit={e => {
                e.preventDefault()
                if (!branchName.trim()) return
                void onCreateWorktree(branchName.trim()).then(() => {
                  setBranchName('')
                  setAddPanelOpen(false)
                })
              }}
              className="flex items-center gap-1 border-t border-[var(--dsw-alias-border-l1)] pt-2"
            >
              <GitBranch size={12} className="shrink-0 text-[var(--dsw-alias-label-tertiary)]" />
              <input
                value={branchName}
                onChange={e => setBranchName(e.target.value)}
                placeholder="新建 Worktree 分支..."
                className="min-w-0 flex-1 rounded-lg border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-base)] px-2 py-1 font-mono text-[11px] text-[var(--dsw-alias-label-primary)] outline-none focus:border-[var(--dsw-alias-link)]"
              />
              <button
                type="submit"
                className="rounded-lg bg-[var(--dsw-alias-bg-module-platform)] px-2 py-1 text-[11px] text-[var(--dsw-alias-label-primary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
              >
                创建
              </button>
            </form>
          )}
        </div>
      )}

      {/* Expandable workspace & session list */}
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-0.5 pb-2">
        {workspaces.map(ws => {
          const isCurrent = ws.id === workspace?.id
          const isExpanded = isCurrent && (expandedMap[ws.id] ?? true)
          return (
            <div key={ws.id} className="space-y-0.5">
              <div
                className={`group flex items-center gap-1 rounded-[10px] px-2 py-1.5 text-[13px] transition-colors ${
                  isCurrent
                    ? 'bg-[var(--dsw-specific-sidebar-nav-item-active)] font-medium text-[var(--dsw-alias-label-primary)]'
                    : 'text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleWorkspaceRow(ws)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  {isExpanded ? (
                    <ChevronDown size={13} className="shrink-0 text-[var(--dsw-alias-label-tertiary)]" />
                  ) : (
                    <ChevronRight size={13} className="shrink-0 text-[var(--dsw-alias-label-tertiary)]" />
                  )}
                  {isExpanded ? (
                    <FolderOpen size={14} className="shrink-0 text-[var(--dsw-alias-link)]" />
                  ) : (
                    <Folder size={14} className="shrink-0 text-[var(--dsw-alias-label-tertiary)]" />
                  )}
                  <span className="min-w-0 flex-1 truncate">{ws.name}</span>
                </button>
                {isCurrent && gitInfo?.is_git && gitInfo.branch && (
                  <span
                    title={gitInfo.branch}
                    className="max-w-[74px] truncate rounded-md bg-[var(--dsw-alias-bg-base)]/80 px-1.5 py-0.5 font-mono text-[10px] text-[var(--dsw-alias-label-tertiary)]"
                  >
                    {gitInfo.branch}
                  </span>
                )}
                {isCurrent && (
                  <button
                    type="button"
                    onClick={onNewChat}
                    title="在此工作区新建会话"
                    className="grid h-5 w-5 shrink-0 place-items-center rounded text-[var(--dsw-alias-label-tertiary)] opacity-0 group-hover:opacity-100 hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
                  >
                    <Plus size={12} />
                  </button>
                )}
                {onDeleteWorkspace && (
                  <button
                    type="button"
                    aria-label={`移除工作区 ${ws.name}`}
                    title="从列表移除工作区（不删除本地文件）"
                    onClick={e => {
                      e.stopPropagation()
                      onDeleteWorkspace(ws)
                    }}
                    className="hidden h-5 w-5 shrink-0 place-items-center rounded text-[var(--dsw-alias-label-tertiary)] transition-colors group-hover:grid group-focus-within:grid hover:bg-[var(--dsw-alias-interactive-bg-hover-danger)] hover:text-[var(--dsw-alias-state-error-primary)]"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>

              {isExpanded && (
                <div className="ml-3 space-y-0.5 border-l border-[var(--dsw-alias-border-l2)] pl-2">
                  {filteredSessions.map(session => {
                    const active = session.session_id === activeSessionId
                    const rt = session.runtime_status ?? 'idle'
                    const title = session.summary || '未命名会话'
                    const isRunning = rt === 'running'
                    return (
                      <div
                        key={session.session_id}
                        className={`group/session relative flex items-center rounded-lg transition-colors ${
                          active
                            ? 'bg-[var(--dsw-specific-sidebar-nav-item-active-accent)] font-medium text-[var(--dsw-alias-label-primary)]'
                            : 'text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenSession(session)}
                          className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-[12.5px]"
                        >
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              isRunning
                                ? 'animate-pulse bg-[var(--dsw-alias-link)]'
                                : rt.startsWith('waiting')
                                  ? 'bg-[var(--dsw-alias-state-warn-primary)]'
                                  : 'bg-transparent'
                            }`}
                          />
                          <span className="min-w-0 flex-1 truncate">{title}</span>
                          <span
                            className={`shrink-0 text-[10.5px] text-[var(--dsw-alias-label-tertiary)] tabular-nums ${
                              onDeleteSession
                                ? 'group-hover/session:hidden group-focus-within/session:hidden'
                                : ''
                            }`}
                          >
                            {formatRelativeTime(session.updated_at)}
                          </span>
                        </button>
                        {onDeleteSession && (
                          <button
                            type="button"
                            disabled={isRunning}
                            aria-label={`删除会话 ${title}`}
                            title={isRunning ? '运行中的会话无法删除' : '删除会话'}
                            onClick={e => {
                              e.stopPropagation()
                              onDeleteSession(session)
                            }}
                            className="mr-1 hidden h-6 w-6 shrink-0 place-items-center rounded-md text-[var(--dsw-alias-label-tertiary)] transition-colors group-hover/session:grid group-focus-within/session:grid hover:bg-[var(--dsw-alias-interactive-bg-hover-danger)] hover:text-[var(--dsw-alias-state-error-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    )
                  })}
                  {filteredSessions.length === 0 && (
                    <div className="px-2 py-2 text-[11.5px] text-[var(--dsw-alias-label-tertiary)]">
                      {sessions.length === 0 ? '暂无历史会话' : '无匹配会话'}
                    </div>
                  )}
                  {sessions.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearHistory}
                      className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] text-[var(--dsw-alias-label-tertiary)] hover:bg-[var(--dsw-alias-interactive-bg-hover-danger)] hover:text-[var(--dsw-alias-state-error-primary)]"
                    >
                      <Trash2 size={11} />
                      <span>清空工作区会话历史</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        })}

        {workspaces.length === 0 && (
          <div className="px-3 py-6 text-center text-[12px] text-[var(--dsw-alias-label-tertiary)]">
            点击上方目录图标添加工作区
          </div>
        )}
      </div>

      {/* Footer status & settings */}
      <div className="flex items-center justify-between border-t border-[var(--dsw-alias-border-l1)] px-2 pt-2 pb-0.5 text-[12px] text-[var(--dsw-alias-label-secondary)]">
        <button
          type="button"
          onClick={() => openSettings('providers')}
          className="flex min-w-0 items-center gap-1.5 rounded-lg px-1.5 py-1 hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
          title="模型与 Provider 状态"
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              !connected
                ? 'bg-[var(--dsw-alias-state-error-primary)]'
                : modelReady
                  ? 'bg-[var(--dsw-alias-state-success-primary)]'
                  : 'bg-[var(--dsw-alias-state-warn-primary)]'
            }`}
          />
          <span className="truncate font-medium">
            {selectedModel || (modelReady ? '默认模型' : '未配置模型')}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={toggleLightDarkEyecare}
            title="切换浅色 / 深色 / 护眼主题"
            className="grid h-7 w-7 place-items-center rounded-lg hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
          >
            <span
              className={`dvw-theme-orb ${
                resolvedTheme === 'eyecare'
                  ? 'eyecare'
                  : isDarkTheme(resolvedTheme)
                    ? 'dark'
                    : 'light'
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => openSettings('general')}
            title="设置中心"
            className="grid h-7 w-7 place-items-center rounded-lg hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
          >
            <Settings size={14} />
          </button>
        </div>
      </div>

      {/* Drag handle */}
      <div
        onMouseDown={startResize}
        className="absolute top-0 right-0 bottom-0 w-1 cursor-col-resize transition-colors hover:bg-[var(--dsw-alias-link)]/40"
      />
    </aside>
  )
}
