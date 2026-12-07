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
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2 text-xs">
        <span className="font-medium text-[var(--text-primary)]">
          工作区变更 ({changes.length})
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSplitView(v => !v)}
            title={splitView ? '切换为 Unified 视图' : '切换为 Split 视图'}
            className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          >
            {splitView ? <Rows2 size={13} /> : <Columns2 size={13} />}
          </button>
          <button
            type="button"
            onClick={() => void loadChanges()}
            title="刷新变更"
            className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {changes.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-tertiary)]">
          <FileDiff size={24} className="mb-2 opacity-50" />
          <div>当前工作区没有未提交的 Git 变更</div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="max-h-44 shrink-0 divide-y divide-[var(--border-subtle)] overflow-y-auto border-b border-[var(--border-subtle)]">
            {changes.map(item => {
              const active = item.path === selectedDiffPath
              return (
                <div
                  key={item.path}
                  onClick={() => openDiffFile(item.path)}
                  className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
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
                  <span className="min-w-0 flex-1 truncate font-mono text-[11.5px]">
                    {item.path}
                  </span>
                  <span className="tabular-nums font-mono text-[10px] text-[var(--status-green)]">
                    +{item.additions}
                  </span>
                  <span className="tabular-nums font-mono text-[10px] text-[var(--status-red)]">
                    -{item.deletions}
                  </span>
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation()
                      void handleRevert(item.path)
                    }}
                    title="撤销此文件更改"
                    className="rounded p-1 text-[var(--text-tertiary)] hover:bg-[var(--status-red-soft)] hover:text-[var(--status-red)]"
                  >
                    <RotateCcw size={11} />
                  </button>
                </div>
              )
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-auto bg-[var(--surface-canvas)] text-[12px]">
            {diff ? (
              diff.binary ? (
                <div className="p-4 text-xs text-[var(--text-tertiary)]">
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
              <div className="p-4 text-xs text-[var(--text-tertiary)]">选择上方文件查看 Diff</div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
