import { useCallback, useEffect, useState } from 'react'
import {
  AtSign,
  Bot,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FileDiff,
  GitBranch,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react'
import { api, jsonBody } from '@/api/client'
import { useIdeStore } from '@/stores/ideStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUIStore } from '@/stores/uiStore'
import type { FileTreeNode, GitChangeItem, GitInfo, SubagentSnapshot } from '@/types'
import { FileBadge } from './FileBadge'

interface VscodeSidebarProps {
  workspaceId: string
  workspaceName: string
  gitInfo: GitInfo | null
  subagents: SubagentSnapshot[]
  onMentionFile: (path: string) => void
}

function ExplorerBranch({
  workspaceId,
  nodes,
  depth,
  expanded,
  childrenMap,
  activePath,
  onToggleDir,
  onOpenFile,
  onMentionFile,
}: {
  workspaceId: string
  nodes: FileTreeNode[]
  depth: number
  expanded: Record<string, boolean>
  childrenMap: Record<string, FileTreeNode[]>
  activePath: string | null
  onToggleDir: (path: string) => void
  onOpenFile: (path: string) => void
  onMentionFile: (path: string) => void
}) {
  return (
    <>
      {nodes.map(node => {
        const isDir = node.kind === 'dir'
        const isOpen = Boolean(expanded[node.path])
        const isSelected = !isDir && activePath === node.path
        return (
          <div key={node.path}>
            <div
              onClick={() => (isDir ? onToggleDir(node.path) : onOpenFile(node.path))}
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className={`group flex h-6 cursor-pointer items-center gap-1 pr-2 text-[13px] select-none ${
                isSelected
                  ? 'bg-[var(--surface-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <span className="flex w-4 shrink-0 items-center justify-center text-[var(--text-tertiary)]">
                {isDir ? isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} /> : null}
              </span>
              <FileBadge name={node.name} kind={node.kind} expanded={isOpen} />
              <span className="min-w-0 flex-1 truncate">{node.name}</span>
              {!isDir && (
                <button
                  type="button"
                  title="引用到对话 (@)"
                  onClick={e => {
                    e.stopPropagation()
                    onMentionFile(node.path)
                  }}
                  className="hidden rounded p-0.5 text-[var(--text-tertiary)] group-hover:inline-flex hover:bg-[var(--surface-active)] hover:text-[var(--accent)]"
                >
                  <AtSign size={11} />
                </button>
              )}
            </div>
            {isDir && isOpen && childrenMap[node.path] && (
              <ExplorerBranch
                workspaceId={workspaceId}
                nodes={childrenMap[node.path]}
                depth={depth + 1}
                expanded={expanded}
                childrenMap={childrenMap}
                activePath={activePath}
                onToggleDir={onToggleDir}
                onOpenFile={onOpenFile}
                onMentionFile={onMentionFile}
              />
            )}
          </div>
        )
      })}
    </>
  )
}

export function VscodeSidebar({
  workspaceId,
  workspaceName,
  gitInfo,
  subagents,
  onMentionFile,
}: VscodeSidebarProps) {
  const activeView = useIdeStore(s => s.activeView)
  const primarySideVisible = useIdeStore(s => s.primarySideVisible)
  const sideWidth = useIdeStore(s => s.sideWidth)
  const setSideWidth = useIdeStore(s => s.setSideWidth)
  const openFileTab = useIdeStore(s => s.openFileTab)
  const openDiffTab = useIdeStore(s => s.openDiffTab)
  const toggleBottomPanel = useIdeStore(s => s.toggleBottomPanel)
  const activeTabId = useIdeStore(s => s.activeEditorTabId)

  const traces = useSettingsStore(s => s.traces)
  const fetchTraces = useSettingsStore(s => s.fetchTraces)
  const pushToast = useUIStore(s => s.pushToast)

  const [includeHidden, setIncludeHidden] = useState(false)
  const [rootNodes, setRootNodes] = useState<FileTreeNode[]>([])
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({})
  const [childrenMap, setChildrenMap] = useState<Record<string, FileTreeNode[]>>({})

  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<Array<{ name: string; path: string }>>([])

  const [gitChanges, setGitChanges] = useState<GitChangeItem[]>([])

  const activeFilePath =
    activeTabId && activeTabId.startsWith('file:') ? activeTabId.slice('file:'.length) : null

  const loadRootTree = useCallback(async () => {
    try {
      const res = await api<{ items: FileTreeNode[] }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/files/tree?include_hidden=${includeHidden}`,
      )
      setRootNodes(res.items)
      setExpandedDirs({})
      setChildrenMap({})
    } catch {
      setRootNodes([])
    }
  }, [workspaceId, includeHidden])

  const loadChanges = useCallback(async () => {
    try {
      const res = await api<{ items: GitChangeItem[] }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/git/changes`,
      )
      setGitChanges(res.items)
    } catch {
      setGitChanges([])
    }
  }, [workspaceId])

  useEffect(() => {
    void loadRootTree()
  }, [loadRootTree])

  useEffect(() => {
    if (activeView === 'git') void loadChanges()
    if (activeView === 'agents') void fetchTraces(workspaceId)
  }, [activeView, loadChanges, fetchTraces, workspaceId])

  useEffect(() => {
    if (activeView !== 'search') return
    const timer = window.setTimeout(() => {
      void api<{ items: Array<{ name: string; path: string }> }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/files/search?q=${encodeURIComponent(searchQuery)}&limit=80`,
      )
        .then(res => setSearchResults(res.items))
        .catch(() => setSearchResults([]))
    }, 150)
    return () => window.clearTimeout(timer)
  }, [activeView, searchQuery, workspaceId])

  if (!primarySideVisible) return null

  const toggleDir = async (dirPath: string) => {
    const nextOpen = !expandedDirs[dirPath]
    setExpandedDirs(prev => ({ ...prev, [dirPath]: nextOpen }))
    if (nextOpen && !childrenMap[dirPath]) {
      const res = await api<{ items: FileTreeNode[] }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/files/tree?path=${encodeURIComponent(dirPath)}&include_hidden=${includeHidden}`,
      )
      setChildrenMap(prev => ({ ...prev, [dirPath]: res.items }))
    }
  }

  const handleRevert = async (path: string) => {
    if (!window.confirm(`确定撤销对 ${path} 的未提交改动吗？`)) return
    try {
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/git/revert`,
        jsonBody('POST', { path }),
      )
      pushToast(`已撤销 ${path}`, 'success')
      await loadChanges()
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const initial = sideWidth
    const onMove = (ev: MouseEvent) => setSideWidth(initial + (ev.clientX - startX))
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const headTitle =
    activeView === 'explorer'
      ? `资源管理器 · ${workspaceName}`
      : activeView === 'search'
        ? '文件检索'
        : activeView === 'git'
          ? '源代码管理'
          : 'Subagents & 追踪'

  return (
    <aside
      style={{ width: sideWidth }}
      className="relative flex h-full shrink-0 flex-col overflow-hidden rounded-r-lg border-y border-r border-[var(--border-strong)] bg-[var(--surface-sidebar)]"
    >
      <div className="flex h-[37px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-2.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
        <span className="min-w-0 truncate">{headTitle}</span>
        <div className="flex shrink-0 items-center gap-0.5">
          {activeView === 'explorer' && (
            <>
              <button
                type="button"
                onClick={() => setIncludeHidden(v => !v)}
                title={includeHidden ? '隐藏点文件' : '显示隐藏文件'}
                className="grid h-6 w-6 place-items-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              >
                {includeHidden ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
              <button
                type="button"
                onClick={() => void loadRootTree()}
                title="刷新目录"
                className="grid h-6 w-6 place-items-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              >
                <RefreshCw size={13} />
              </button>
            </>
          )}
          {activeView === 'git' && (
            <button
              type="button"
              onClick={() => void loadChanges()}
              title="刷新 Git 状态"
              className="grid h-6 w-6 place-items-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <RefreshCw size={13} />
            </button>
          )}
        </div>
      </div>

      {activeView === 'explorer' && (
        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          <ExplorerBranch
            workspaceId={workspaceId}
            nodes={rootNodes}
            depth={0}
            expanded={expandedDirs}
            childrenMap={childrenMap}
            activePath={activeFilePath}
            onToggleDir={p => void toggleDir(p)}
            onOpenFile={p => openFileTab(p)}
            onMentionFile={onMentionFile}
          />
        </div>
      )}

      {activeView === 'search' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-[var(--border-subtle)] p-2">
            <div className="flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1">
              <Search size={13} className="text-[var(--text-tertiary)]" />
              <input
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="输入文件名关键字..."
                className="w-full bg-transparent text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)]"
              />
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto py-1">
            {searchResults.map(item => (
              <button
                key={item.path}
                type="button"
                onClick={() => openFileTab(item.path)}
                className="flex h-7 w-full items-center gap-2 px-2.5 text-left text-xs hover:bg-[var(--surface-hover)]"
              >
                <FileBadge name={item.name} kind="file" />
                <span className="truncate text-[var(--text-primary)]">{item.name}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-[var(--text-tertiary)]">
                  {item.path}
                </span>
              </button>
            ))}
            {searchResults.length === 0 && (
              <div className="px-3 py-6 text-center text-xs text-[var(--text-tertiary)]">
                未找到匹配文件
              </div>
            )}
          </div>
        </div>
      )}

      {activeView === 'git' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-1.5 border-b border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]">
            <GitBranch size={13} className="text-[var(--accent)]" />
            <span className="truncate font-mono">{gitInfo?.branch ?? '非 Git 仓库'}</span>
            {gitChanges.length > 0 && (
              <span className="ml-auto rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] text-[var(--on-accent)]">
                {gitChanges.length}
              </span>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto py-1">
            {gitChanges.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-10 text-center text-xs text-[var(--text-tertiary)]">
                <FileDiff size={20} className="mb-1.5 opacity-50" />
                <div>工作区干净，暂无改动</div>
              </div>
            ) : (
              gitChanges.map(item => {
                const statusChar = item.status[0] ?? 'M'
                const statusColor =
                  statusChar === '?' || statusChar === 'A'
                    ? 'text-[var(--status-green)]'
                    : statusChar === 'D'
                      ? 'text-[var(--status-red)]'
                      : 'text-[var(--status-amber)]'
                return (
                  <div
                    key={item.path}
                    onClick={() => openDiffTab(item.path)}
                    className="group flex h-6 cursor-pointer items-center gap-1.5 pr-2 pl-3 text-xs hover:bg-[var(--surface-hover)]"
                  >
                    <FileBadge name={item.path.split('/').pop() ?? item.path} kind="file" />
                    <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">
                      {item.path}
                    </span>
                    <button
                      type="button"
                      title="撤销改动"
                      onClick={e => {
                        e.stopPropagation()
                        void handleRevert(item.path)
                      }}
                      className="hidden rounded p-0.5 text-[var(--text-tertiary)] group-hover:inline-flex hover:text-[var(--status-red)]"
                    >
                      <RotateCcw size={11} />
                    </button>
                    <span className={`font-mono text-[11px] font-semibold ${statusColor}`}>
                      {item.status}
                    </span>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}

      {activeView === 'agents' && (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-2.5 text-xs">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
              <span>当前 Subagents ({subagents.length})</span>
              <button
                type="button"
                onClick={() => toggleBottomPanel('agents')}
                className="text-[var(--accent)] hover:underline"
              >
                底栏打开
              </button>
            </div>
            {subagents.length === 0 ? (
              <div className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-2 text-[11px] text-[var(--text-tertiary)]">
                暂无活动子智能体
              </div>
            ) : (
              subagents.map(ag => (
                <div
                  key={ag.subagent_id}
                  onClick={() => toggleBottomPanel('agents')}
                  className="mb-1.5 cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-2 hover:bg-[var(--surface-hover)]"
                >
                  <div className="flex items-center justify-between gap-1 font-medium">
                    <span className="inline-flex items-center gap-1 truncate">
                      <Bot size={12} className="text-[var(--accent)]" />
                      {ag.task_name}
                    </span>
                    <span className="text-[10px] text-[var(--text-secondary)]">{ag.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
              <span>最近运行轨迹 ({traces.length})</span>
              <button
                type="button"
                onClick={() => toggleBottomPanel('traces')}
                className="text-[var(--accent)] hover:underline"
              >
                底栏打开
              </button>
            </div>
            {traces.slice(0, 10).map(tr => (
              <div
                key={tr.run_id}
                onClick={() => toggleBottomPanel('traces')}
                className="mb-1 cursor-pointer rounded-lg border border-[var(--border-subtle)] px-2 py-1.5 hover:bg-[var(--surface-hover)]"
              >
                <div className="truncate font-mono text-[11px] text-[var(--text-primary)]">
                  {tr.models.join(', ') || tr.run_id.slice(0, 10)}
                </div>
                <div className="text-[10px] text-[var(--text-tertiary)]">{tr.status}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div
        onMouseDown={startResize}
        className="absolute top-0 right-0 bottom-0 w-1 cursor-ew-resize transition-colors hover:bg-[var(--accent)]/60"
      />
    </aside>
  )
}
