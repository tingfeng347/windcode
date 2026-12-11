import { useCallback, useEffect, useState } from 'react'
import { AtSign, ChevronDown, ChevronRight, FileText, Folder, RefreshCw } from 'lucide-react'
import { api } from '@/api/client'
import { CodeViewer } from '@/components/markdown/CodeViewer'
import { formatBytes, inferLanguage } from '@/lib/format'
import { useWorkbenchStore } from '@/stores/workbenchStore'
import type { FileContentPayload, FileTreeNode } from '@/types'

interface FilesTabProps {
  workspaceId: string
  onMentionFile: (path: string) => void
}

export function FilesTab({ workspaceId, onMentionFile }: FilesTabProps) {
  const selectedFilePath = useWorkbenchStore(s => s.selectedFilePath)
  const openPreviewFile = useWorkbenchStore(s => s.openPreviewFile)

  const [dirCache, setDirCache] = useState<Record<string, FileTreeNode[]>>({})
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({ '': true })
  const [fileContent, setFileContent] = useState<FileContentPayload | null>(null)
  const [filter, setFilter] = useState('')

  const loadDir = useCallback(
    async (relPath: string) => {
      const res = await api<{ path: string; items: FileTreeNode[] }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/files/tree?path=${encodeURIComponent(relPath)}`,
      )
      setDirCache(prev => ({ ...prev, [relPath]: res.items }))
    },
    [workspaceId],
  )

  useEffect(() => {
    setDirCache({})
    setExpandedDirs({ '': true })
    setFileContent(null)
    void loadDir('')
  }, [workspaceId, loadDir])

  useEffect(() => {
    if (!selectedFilePath) return
    let cancelled = false
    void api<FileContentPayload>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/files/content?path=${encodeURIComponent(selectedFilePath)}`,
    )
      .then(data => {
        if (!cancelled) setFileContent(data)
      })
      .catch(() => {
        if (!cancelled) setFileContent(null)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, selectedFilePath])

  const toggleDir = (relPath: string) => {
    const next = !expandedDirs[relPath]
    setExpandedDirs(prev => ({ ...prev, [relPath]: next }))
    if (next && !dirCache[relPath]) {
      void loadDir(relPath)
    }
  }

  const renderNodes = (parentPath: string, depth: number) => {
    const nodes = dirCache[parentPath] ?? []
    const q = filter.trim().toLowerCase()
    return nodes
      .filter(n => !q || n.kind === 'dir' || n.path.toLowerCase().includes(q))
      .map(node => {
        const isDir = node.kind === 'dir'
        const isOpen = !!expandedDirs[node.path]
        const active = node.path === selectedFilePath
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => (isDir ? toggleDir(node.path) : openPreviewFile(node.path))}
              style={{ paddingLeft: `${depth * 14 + 10}px` }}
              className={`flex w-full items-center gap-1.5 py-1 pr-2 text-left text-xs transition-colors ${
                active
                  ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                  : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              {isDir ? (
                <>
                  {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  <Folder size={13} className="shrink-0 text-[var(--accent)]" />
                </>
              ) : (
                <>
                  <span className="w-3 shrink-0" />
                  <FileText size={13} className="shrink-0 text-[var(--text-tertiary)]" />
                </>
              )}
              <span className="min-w-0 flex-1 truncate font-mono text-[11.5px]">{node.name}</span>
              {!isDir && (
                <span className="text-[10px] text-[var(--text-tertiary)]">
                  {formatBytes(node.size)}
                </span>
              )}
            </button>
            {isDir && isOpen && renderNodes(node.path, depth + 1)}
          </div>
        )
      })
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
        <input
          value={filter}
          onChange={e => setFilter(e.target.value)}
          placeholder="过滤当前已展开文件名..."
          className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1 text-xs outline-none focus:border-[var(--accent)]"
        />
        <button
          type="button"
          onClick={() => void loadDir('')}
          title="刷新根目录"
          className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
        >
          <RefreshCw size={13} />
        </button>
      </div>

      <div className="max-h-56 shrink-0 overflow-y-auto border-b border-[var(--border-subtle)] py-1">
        {renderNodes('', 0)}
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-3">
        {fileContent ? (
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="truncate font-mono text-xs font-medium text-[var(--text-primary)]">
                {fileContent.path}
              </span>
              <button
                type="button"
                onClick={() => onMentionFile(fileContent.path)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2 py-1 text-[11px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                <AtSign size={11} />
                <span>引用到对话</span>
              </button>
            </div>
            {fileContent.binary ? (
              <div className="text-xs text-[var(--text-tertiary)]">二进制文件，无法文本预览。</div>
            ) : (
              <CodeViewer
                code={fileContent.content}
                language={inferLanguage(fileContent.path)}
                filename={fileContent.path}
                showHeader={false}
              />
            )}
          </div>
        ) : (
          <div className="py-8 text-center text-xs text-[var(--text-tertiary)]">
            点击上方文件浏览只读高亮源码
          </div>
        )}
      </div>
    </div>
  )
}
