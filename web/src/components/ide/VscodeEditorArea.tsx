import { useEffect, useState } from 'react'
import { AtSign, Code2, Columns2, Eye, FolderOpen, Rows2, Terminal, X } from 'lucide-react'
import ReactDiffViewer from 'react-diff-viewer-continued'
import { api } from '@/api/client'
import { CodeViewer } from '@/components/markdown/CodeViewer'
import { MarkdownRenderer } from '@/components/markdown/MarkdownRenderer'
import { PreviewTab } from '@/components/workbench/PreviewTab'
import { useIdeStore, type IdeEditorTab } from '@/stores/ideStore'
import { useUIStore } from '@/stores/uiStore'
import { isDarkTheme } from '@/theme/themes'
import type { FileContentPayload, GitDiffPayload } from '@/types'
import { FileBadge } from './FileBadge'

interface VscodeEditorAreaProps {
  workspaceId: string
  onMentionFile: (path: string) => void
}

function FileTabBody({
  workspaceId,
  tab,
  onMentionFile,
}: {
  workspaceId: string
  tab: IdeEditorTab
  onMentionFile: (path: string) => void
}) {
  const setTabMarkdownPreview = useIdeStore(s => s.setTabMarkdownPreview)
  const [payload, setPayload] = useState<FileContentPayload | null>(null)
  const [error, setError] = useState('')
  const path = tab.path ?? ''
  const isMarkdown = /\.(md|mdx|markdown)$/i.test(path)

  useEffect(() => {
    let cancelled = false
    setPayload(null)
    setError('')
    void api<FileContentPayload>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/files/content?path=${encodeURIComponent(path)}`,
    )
      .then(res => {
        if (!cancelled) setPayload(res)
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, path])

  const ext = path.split('.').pop()?.toLowerCase() ?? 'text'

  return (
    <div className="flex h-full flex-col bg-[var(--surface-canvas)]">
      <div className="flex h-[35px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3 text-xs">
        <span className="truncate font-mono text-[11.5px] text-[var(--text-secondary)]">
          {path}
          {payload?.truncated ? ' (仅展示前 1 MB)' : ''}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onMentionFile(path)}
            className="inline-flex h-[26px] items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <AtSign size={12} />
            <span>引用</span>
          </button>
          {isMarkdown && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTabMarkdownPreview(tab.id, false)}
                className={`inline-flex h-[26px] items-center gap-1 rounded-md px-2 text-[11.5px] ${
                  !tab.markdownPreview
                    ? 'border border-[var(--border-strong)] bg-[var(--surface-active)] font-medium text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <Code2 size={12} />
                <span>源码</span>
              </button>
              <button
                type="button"
                onClick={() => setTabMarkdownPreview(tab.id, true)}
                className={`inline-flex h-[26px] items-center gap-1 rounded-md px-2 text-[11.5px] ${
                  tab.markdownPreview
                    ? 'border border-[var(--border-strong)] bg-[var(--surface-active)] font-medium text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <Eye size={12} />
                <span>预览</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {error ? (
          <div className="p-4 text-xs text-[var(--status-red)]">{error}</div>
        ) : !payload ? (
          <div className="p-4 text-xs text-[var(--text-tertiary)]">正在读取文件...</div>
        ) : payload.binary ? (
          <div className="p-6 text-center text-xs text-[var(--text-tertiary)]">
            二进制文件 ({payload.size} bytes)，暂不支持文本预览
          </div>
        ) : isMarkdown && tab.markdownPreview ? (
          <div className="mx-auto max-w-3xl px-8 py-6">
            <MarkdownRenderer content={payload.content} />
          </div>
        ) : (
          <div className="p-2">
            <CodeViewer code={payload.content} language={ext} showHeader={false} />
          </div>
        )}
      </div>
    </div>
  )
}

function DiffTabBody({ workspaceId, path }: { workspaceId: string; path: string }) {
  const diffMode = useIdeStore(s => s.diffMode)
  const setDiffMode = useIdeStore(s => s.setDiffMode)
  const resolvedTheme = useUIStore(s => s.resolvedTheme)
  const [diff, setDiff] = useState<GitDiffPayload | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setDiff(null)
    setError('')
    void api<GitDiffPayload>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/git/diff?path=${encodeURIComponent(path)}`,
    )
      .then(res => {
        if (!cancelled) setDiff(res)
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, path])

  return (
    <div className="flex h-full flex-col bg-[var(--surface-canvas)]">
      <div className="flex h-[35px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3 text-xs">
        <span className="truncate font-mono text-[11.5px] text-[var(--text-secondary)]">
          HEAD ⇄ 工作区 · {path}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setDiffMode('inline')}
            className={`inline-flex h-[26px] items-center gap-1 rounded-md px-2 text-[11.5px] ${
              diffMode === 'inline'
                ? 'border border-[var(--border-strong)] bg-[var(--surface-active)] font-medium text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            <Rows2 size={12} />
            <span>内联</span>
          </button>
          <button
            type="button"
            onClick={() => setDiffMode('split')}
            className={`inline-flex h-[26px] items-center gap-1 rounded-md px-2 text-[11.5px] ${
              diffMode === 'split'
                ? 'border border-[var(--border-strong)] bg-[var(--surface-active)] font-medium text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            <Columns2 size={12} />
            <span>并排</span>
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto text-[12px]">
        {error ? (
          <div className="p-4 text-xs text-[var(--status-red)]">{error}</div>
        ) : !diff ? (
          <div className="p-4 text-xs text-[var(--text-tertiary)]">正在加载 Diff...</div>
        ) : diff.binary ? (
          <div className="p-6 text-center text-xs text-[var(--text-tertiary)]">
            二进制文件变更，无法展示文本差异
          </div>
        ) : (
          <ReactDiffViewer
            oldValue={diff.old_text}
            newValue={diff.new_text}
            splitView={diffMode === 'split'}
            useDarkTheme={isDarkTheme(resolvedTheme)}
            leftTitle="HEAD"
            rightTitle="工作区"
          />
        )}
      </div>
    </div>
  )
}

export function VscodeEditorArea({ workspaceId, onMentionFile }: VscodeEditorAreaProps) {
  const editorTabs = useIdeStore(s => s.editorTabs)
  const activeTabId = useIdeStore(s => s.activeEditorTabId)
  const activateEditorTab = useIdeStore(s => s.activateEditorTab)
  const closeEditorTab = useIdeStore(s => s.closeEditorTab)
  const toggleBottomPanel = useIdeStore(s => s.toggleBottomPanel)
  const setWorkspaceSwitcherOpen = useUIStore(s => s.setWorkspaceSwitcherOpen)
  const setLayoutMode = useUIStore(s => s.setLayoutMode)

  const activeTab = editorTabs.find(t => t.id === activeTabId) ?? editorTabs[0] ?? null

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)]">
      {editorTabs.length > 0 && (
        <div className="dvw-tabs">
          <div
            className="dvw-tab-list"
            onWheel={e => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.currentTarget.scrollLeft += e.deltaY
              }
            }}
          >
            {editorTabs.map(tab => {
              const active = tab.id === activeTab?.id
              return (
                <div
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  data-active={active}
                  onClick={() => activateEditorTab(tab.id)}
                  onAuxClick={e => {
                    if (e.button === 1) {
                      e.preventDefault()
                      closeEditorTab(tab.id)
                    }
                  }}
                  title={tab.path ?? tab.url ?? tab.title}
                  className="dvw-tab"
                >
                  {tab.kind === 'preview' ? (
                    <Eye size={13} className="shrink-0 text-[var(--accent)]" />
                  ) : (
                    <FileBadge name={tab.path?.split('/').pop() ?? tab.title} kind="file" />
                  )}
                  <span className="min-w-0 flex-1 truncate">{tab.title}</span>
                  <button
                    type="button"
                    aria-label={`关闭 ${tab.title}`}
                    onClick={e => {
                      e.stopPropagation()
                      closeEditorTab(tab.id)
                    }}
                    className="dvw-tab-close"
                  >
                    <X size={11} />
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-hidden">
        {!activeTab ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center text-[var(--text-tertiary)] select-none">
            <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-sidebar)] shadow-[var(--shadow-sm)]">
              <img src="/windcode-neon-wind-core.svg" alt="Windcode" className="h-11 w-11" />
            </div>
            <div className="text-lg font-semibold text-[var(--text-primary)]">
              Windcode Workbench
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              从左侧资源管理器、搜索结果或 Git 变更打开文件
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => toggleBottomPanel('terminal')}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-xs text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                <Terminal size={13} />
                <span>新建终端</span>
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceSwitcherOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-xs text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                <FolderOpen size={13} />
                <span>打开工作区</span>
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('dsh')}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-xs text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                <span>切换到 DSH 模式</span>
              </button>
            </div>
          </div>
        ) : activeTab.kind === 'file' ? (
          <FileTabBody workspaceId={workspaceId} tab={activeTab} onMentionFile={onMentionFile} />
        ) : activeTab.kind === 'diff' ? (
          <DiffTabBody workspaceId={workspaceId} path={activeTab.path ?? ''} />
        ) : (
          <PreviewTab />
        )}
      </div>
    </div>
  )
}
