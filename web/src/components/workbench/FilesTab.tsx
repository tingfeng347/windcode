import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  AtSign,
  FileText,
  Folder,
  FolderOpen,
  FolderTree,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { api } from '@/api/client'
import { CodeViewer } from '@/components/markdown/CodeViewer'
import { formatBytes, inferLanguage } from '@/lib/format'
import { useWorkbenchStore } from '@/stores/workbenchStore'
import type { FileContentPayload, FileTreeNode } from '@/types'
import { FileIcon } from '@/workbench/workspace/FileIcon'

interface FilesTabProps {
  workspaceId: string
  workspacePath?: string
  onMentionFile: (path: string) => void
}

function compareNodes(a: FileTreeNode, b: FileTreeNode): number {
  const dirDiff = Number(b.kind === 'dir') - Number(a.kind === 'dir')
  if (dirDiff !== 0) return dirDiff
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
}

function EntryFileGlyph({ name }: { name: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return <FileText size={16} className="dsh-files-folder-icon" />
  }
  return (
    <FileIcon
      name={name}
      size={16}
      className="shrink-0"
      onError={() => setFailed(true)}
    />
  )
}

function HighlightedName({ name, query }: { name: string; query: string }) {
  const q = query.trim()
  if (!q) return <span className="dsh-files-name">{name}</span>
  const lower = name.toLowerCase()
  const target = q.toLowerCase()
  const idx = lower.indexOf(target)
  if (idx === -1) return <span className="dsh-files-name">{name}</span>
  const before = name.slice(0, idx)
  const match = name.slice(idx, idx + q.length)
  const after = name.slice(idx + q.length)
  return (
    <span className="dsh-files-name">
      {before}
      <mark className="dsh-files-match">{match}</mark>
      {after}
    </span>
  )
}

export function FilesTab({ workspaceId, workspacePath, onMentionFile }: FilesTabProps) {
  const selectedFilePath = useWorkbenchStore(s => s.selectedFilePath)
  const openPreviewFile = useWorkbenchStore(s => s.openPreviewFile)
  const clearSelectedFile = useWorkbenchStore(s => s.clearSelectedFile)

  const [dirCache, setDirCache] = useState<Record<string, FileTreeNode[]>>({})
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({ '': true })
  const [fileContent, setFileContent] = useState<FileContentPayload | null>(null)
  const [fileLoading, setFileLoading] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const [treeLoading, setTreeLoading] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [navigatorOpen, setNavigatorOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)

  const loadDir = useCallback(
    async (relPath: string) => {
      const res = await api<{ path: string; items: FileTreeNode[] }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/files/tree?path=${encodeURIComponent(relPath)}`,
      )
      setDirCache(prev => ({ ...prev, [relPath]: [...res.items].sort(compareNodes) }))
    },
    [workspaceId],
  )

  const refreshTree = useCallback(async () => {
    setTreeLoading(true)
    try {
      const openPaths = Object.keys(expandedDirs).filter(k => expandedDirs[k])
      if (!openPaths.includes('')) openPaths.unshift('')
      await Promise.all(openPaths.map(p => loadDir(p)))
    } finally {
      setTreeLoading(false)
    }
  }, [expandedDirs, loadDir])

  useEffect(() => {
    setDirCache({})
    setExpandedDirs({ '': true })
    setFileContent(null)
    setFileError(null)
    setNavigatorOpen(false)
    void loadDir('')
  }, [workspaceId, loadDir])

  const loadSelectedFile = useCallback(
    async (filePath: string) => {
      setFileLoading(true)
      setFileError(null)
      try {
        const data = await api<FileContentPayload>(
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/files/content?path=${encodeURIComponent(filePath)}`,
        )
        return data
      } finally {
        setFileLoading(false)
      }
    },
    [workspaceId],
  )

  useEffect(() => {
    if (!selectedFilePath) {
      setFileContent(null)
      setFileError(null)
      return
    }
    let cancelled = false
    setFileLoading(true)
    setFileError(null)
    void api<FileContentPayload>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/files/content?path=${encodeURIComponent(selectedFilePath)}`,
    )
      .then(data => {
        if (!cancelled) setFileContent(data)
      })
      .catch(err => {
        if (!cancelled) {
          setFileContent(null)
          setFileError(err instanceof Error ? err.message : '读取文件失败')
        }
      })
      .finally(() => {
        if (!cancelled) setFileLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, selectedFilePath])

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus()
    }
  }, [searchOpen])

  const toggleDir = (relPath: string) => {
    const next = !expandedDirs[relPath]
    setExpandedDirs(prev => ({ ...prev, [relPath]: next }))
    if (next && !dirCache[relPath]) {
      void loadDir(relPath)
    }
  }

  const hasMatchingDescendant = (dirPath: string, query: string): boolean => {
    const children = dirCache[dirPath]
    if (!children) return false
    return children.some(
      child =>
        child.name.toLowerCase().includes(query) ||
        child.path.toLowerCase().includes(query) ||
        (child.kind === 'dir' && hasMatchingDescendant(child.path, query)),
    )
  }

  const renderLevel = (parentPath: string) => {
    const nodes = dirCache[parentPath] ?? []
    const q = filter.trim().toLowerCase()
    const visible = nodes.filter(node => {
      if (!q) return true
      if (node.name.toLowerCase().includes(q) || node.path.toLowerCase().includes(q)) return true
      return node.kind === 'dir' && !!expandedDirs[node.path] && hasMatchingDescendant(node.path, q)
    })

    if (visible.length === 0) return null

    return (
      <ul className="dsh-files-level">
        {visible.map(node => {
          const isDir = node.kind === 'dir'
          const isOpen = !!expandedDirs[node.path]
          const isCurrent = node.path === selectedFilePath
          const isDotEntry = node.name.startsWith('.')

          return (
            <li key={node.path} className="dsh-files-item">
              <div className={`dsh-files-row ${isCurrent ? 'is-current' : ''}`}>
                <button
                  type="button"
                  aria-label={node.name}
                  title={node.path}
                  aria-expanded={isDir ? isOpen : undefined}
                  aria-current={isCurrent ? 'page' : undefined}
                  onClick={() => {
                    if (isDir) {
                      toggleDir(node.path)
                    } else {
                      openPreviewFile(node.path)
                      setNavigatorOpen(false)
                    }
                  }}
                  className={`dsh-files-action ${isDotEntry ? 'is-hidden' : ''}`}
                >
                  {isDir ? (
                    isOpen ? (
                      <FolderOpen size={16} className="dsh-files-folder-icon" />
                    ) : (
                      <Folder size={16} className="dsh-files-folder-icon" />
                    )
                  ) : (
                    <EntryFileGlyph name={node.name} />
                  )}
                  <HighlightedName name={node.name} query={filter} />
                </button>
                {!isDir && (
                  <span className="dsh-files-size">{formatBytes(node.size)}</span>
                )}
              </div>
              {isDir && isOpen && renderLevel(node.path)}
            </li>
          )
        })}
      </ul>
    )
  }

  const renderSearchBar = (autoFocus = false) => (
    <div className="dsh-files-searchbar">
      <div className="dsh-files-searchfield">
        <Search size={14} className="dsh-files-folder-icon ml-1" />
        <input
          ref={autoFocus ? searchInputRef : undefined}
          type="search"
          value={filter}
          onChange={e => setFilter(e.target.value)}
          placeholder="筛选当前已展开文件..."
          className="dsh-files-searchinput"
        />
        {filter && (
          <button
            type="button"
            onClick={() => setFilter('')}
            title="清空搜索"
            aria-label="清空搜索"
            className="dsh-files-search-tool"
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  )

  if (selectedFilePath) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="dsh-rpanel-subheader">
          <button
            type="button"
            onClick={() => {
              clearSelectedFile()
              setNavigatorOpen(false)
            }}
            title="返回文件列表"
            aria-label="返回文件列表"
            className="dsh-rpanel-tool -ml-2"
          >
            <ArrowLeft />
          </button>
          <span className="dsh-rpanel-path is-file" title={selectedFilePath}>
            {selectedFilePath}
          </span>
          <button
            type="button"
            onClick={() => onMentionFile(selectedFilePath)}
            className="dsh-rpanel-pill-btn"
          >
            <AtSign size={12} />
            <span>引用到对话</span>
          </button>
          <button
            type="button"
            onClick={() => setNavigatorOpen(v => !v)}
            aria-pressed={navigatorOpen}
            title="切换文件目录树"
            aria-label="切换文件目录树"
            className="dsh-rpanel-tool"
          >
            <FolderTree />
          </button>
        </div>

        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div className="h-full overflow-auto p-3">
            {fileLoading ? (
              <div className="py-8 text-center text-[13px] text-[var(--dsw-alias-label-tertiary)]">
                正在读取文件...
              </div>
            ) : fileError ? (
              <div className="flex flex-col items-center justify-center gap-2 py-8 text-center text-[13px] text-[var(--dsw-alias-label-secondary)]">
                <span>{fileError}</span>
                <button
                  type="button"
                  onClick={() => {
                    void loadSelectedFile(selectedFilePath)
                      .then(data => setFileContent(data))
                      .catch(err => setFileError(err instanceof Error ? err.message : '读取文件失败'))
                  }}
                  className="dsh-rpanel-pill-btn"
                >
                  重试读取
                </button>
              </div>
            ) : fileContent ? (
              fileContent.binary ? (
                <div className="py-8 text-center text-[13px] text-[var(--dsw-alias-label-tertiary)]">
                  二进制文件，无法文本预览。
                </div>
              ) : (
                <CodeViewer
                  code={fileContent.content}
                  language={inferLanguage(fileContent.path)}
                  filename={fileContent.path}
                  showHeader={false}
                />
              )
            ) : null}
          </div>

          {navigatorOpen && (
            <div className="dsh-files-navigator-overlay" role="dialog" aria-label="文件目录导航">
              {renderSearchBar(false)}
              <div className="dsh-files-tree-scroll">{renderLevel('')}</div>
            </div>
          )}
        </div>
      </div>
    )
  }

  const rootLabel = workspacePath || workspaceId

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="dsh-rpanel-subheader">
        <span className="dsh-rpanel-path" title={rootLabel}>
          {rootLabel}
        </span>
        <button
          type="button"
          onClick={() => void refreshTree()}
          title="刷新目录"
          aria-label="刷新目录"
          className="dsh-rpanel-tool"
        >
          <RefreshCw className={treeLoading ? 'animate-spin' : ''} />
        </button>
        <button
          type="button"
          onClick={() => {
            if (searchOpen) {
              setFilter('')
              setSearchOpen(false)
            } else {
              setSearchOpen(true)
            }
          }}
          aria-expanded={searchOpen}
          title="搜索文件"
          aria-label="搜索文件"
          className="dsh-rpanel-tool"
        >
          <Search />
        </button>
      </div>

      {searchOpen && renderSearchBar(true)}

      <div className="dsh-files-tree-scroll">
        {renderLevel('') ?? (
          <div className="px-2.5 py-6 text-center text-[13px] text-[var(--dsw-alias-label-tertiary)]">
            {filter.trim() ? '当前已展开目录中没有匹配文件' : '暂无文件'}
          </div>
        )}
      </div>
    </div>
  )
}
