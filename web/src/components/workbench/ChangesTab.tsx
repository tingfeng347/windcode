import { useCallback, useEffect, useState } from 'react'
import { Columns2, FileDiff, RefreshCw, RotateCcw, Rows2 } from 'lucide-react'
import ReactDiffViewer, { DiffMethod } from 'react-diff-viewer-continued'
import { api, jsonBody } from '@/api/client'
import { useUIStore } from '@/stores/uiStore'
import { useWorkbenchStore } from '@/stores/workbenchStore'
import { isDarkTheme } from '@/theme/themes'
import type { GitChangeItem, GitDiffPayload } from '@/types'

export function ChangesTab({ workspaceId }: { workspaceId: string }) {
  const resolvedTheme = useUIStore(s => s.resolvedTheme)
  const pushToast = useUIStore(s => s.pushToast)
  const selectedDiffPath = useWorkbenchStore(s => s.selectedDiffPath)
  const openDiffFile = useWorkbenchStore(s => s.openDiffFile)

  const [changes, setChanges] = useState<GitChangeItem[]>([])
  const [diff, setDiff] = useState<GitDiffPayload | null>(null)
  const [splitView, setSplitView] = useState(false)
  const [loading, setLoading] = useState(false)

  const loadChanges = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api<{ items: GitChangeItem[] }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/git/changes`,
      )
      setChanges(res.items)
      if (res.items.length > 0 && (!selectedDiffPath || !res.items.some(i => i.path === selectedDiffPath))) {
        openDiffFile(res.items[0].path)
      } else if (res.items.length === 0) {
        setDiff(null)
      }
    } finally {
      setLoading(false)
    }
  }, [workspaceId, selectedDiffPath, openDiffFile])

  useEffect(() => {
    void loadChanges()
  }, [loadChanges])

  useEffect(() => {
    if (!selectedDiffPath) return
    let cancelled = false
    void api<GitDiffPayload>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/git/diff?path=${encodeURIComponent(selectedDiffPath)}`,
    )
      .then(data => {
        if (!cancelled) setDiff(data)
      })
      .catch(() => {
        if (!cancelled) setDiff(null)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, selectedDiffPath])

  const handleRevert = async (path: string) => {
    if (!window.confirm(`确定撤销 ${path} 的未提交修改吗？此操作不可恢复。`)) return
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

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="dsh-rpanel-subheader">
        <span className="dsh-rpanel-path is-file">工作区变更 ({changes.length})</span>
        <button
          type="button"
          onClick={() => setSplitView(v => !v)}
          aria-pressed={splitView}
          title={splitView ? '切换为 Unified 视图' : '切换为 Split 视图'}
          aria-label={splitView ? '切换为 Unified 视图' : '切换为 Split 视图'}
          className="dsh-rpanel-tool"
        >
          {splitView ? <Rows2 /> : <Columns2 />}
        </button>
        <button
          type="button"
          onClick={() => void loadChanges()}
          title="刷新变更"
          aria-label="刷新变更"
          className="dsh-rpanel-tool"
        >
          <RefreshCw className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {changes.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-[13px] text-[var(--dsw-alias-label-tertiary)]">
          <FileDiff size={24} className="mb-2 opacity-50" />
          <div>当前工作区没有未提交的 Git 变更</div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div
            className="max-h-44 shrink-0 overflow-y-auto p-1.5"
            style={{ borderBottom: '0.5px solid var(--dsw-alias-border-l3)' }}
          >
            {changes.map(item => {
              const active = item.path === selectedDiffPath
              return (
                <div
                  key={item.path}
                  onClick={() => openDiffFile(item.path)}
                  className={`flex cursor-pointer items-center gap-2 rounded-[var(--dsw-radius-md)] px-2.5 py-1.5 text-[12.5px] transition-colors ${
                    active
                      ? 'bg-[var(--dsw-alias-interactive-bg-active)] text-[var(--dsw-alias-label-primary)] font-medium'
                      : 'text-[var(--dsw-alias-label-primary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]'
                  }`}
                >
                  <span
                    className={`w-4 shrink-0 text-center font-mono text-[11px] font-semibold ${
                      item.status === '?' || item.status === 'A'
                        ? 'text-[var(--status-green)]'
                        : item.status === 'D'
                          ? 'text-[var(--status-red)]'
                          : 'text-[var(--status-amber)]'
                    }`}
                  >
                    {item.status}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono text-[12px]">
                    {item.path}
                  </span>
                  <span className="tabular-nums font-mono text-[11px] text-[var(--status-green)]">
                    +{item.additions}
                  </span>
                  <span className="tabular-nums font-mono text-[11px] text-[var(--status-red)]">
                    -{item.deletions}
                  </span>
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation()
                      void handleRevert(item.path)
                    }}
                    title="撤销此文件更改"
                    className="rounded p-1 text-[var(--dsw-alias-label-tertiary)] hover:bg-[var(--status-red-soft)] hover:text-[var(--status-red)]"
                  >
                    <RotateCcw size={12} />
                  </button>
                </div>
              )
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-auto bg-[var(--dsw-alias-bg-base)] text-[12px]">
            {diff ? (
              diff.binary ? (
                <div className="p-4 text-[13px] text-[var(--dsw-alias-label-tertiary)]">
                  二进制文件，无法展示文本 Diff。
                </div>
              ) : (
                <ReactDiffViewer
                  oldValue={diff.old_text}
                  newValue={diff.new_text}
                  splitView={splitView}
                  useDarkTheme={isDarkTheme(resolvedTheme)}
                  compareMethod={DiffMethod.WORDS}
                  hideLineNumbers={false}
                />
              )
            ) : (
              <div className="p-4 text-[13px] text-[var(--dsw-alias-label-tertiary)]">
                选择上方文件查看 Diff
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
