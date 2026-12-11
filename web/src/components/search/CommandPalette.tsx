import { useEffect, useState } from 'react'
import { FileText, MessageSquare, Palette, Plus, Search, Settings, Terminal, X } from 'lucide-react'
import { api } from '@/api/client'
import { useUIStore } from '@/stores/uiStore'
import { useWorkbenchStore } from '@/stores/workbenchStore'
import { THEMES } from '@/theme/themes'

interface CommandPaletteProps {
  workspaceId: string | null
  onNewChat: () => void
  onOpenSession: (sessionId: string, title: string) => void
}

interface SessionHit {
  session_id: string
  summary: string
  snippet: string
}

interface FileHit {
  name: string
  path: string
}

export function CommandPalette({
  workspaceId,
  onNewChat,
  onOpenSession,
}: CommandPaletteProps) {
  const open = useUIStore(s => s.commandPaletteOpen)
  const setOpen = useUIStore(s => s.setCommandPaletteOpen)
  const setThemePreference = useUIStore(s => s.setThemePreference)
  const openSettings = useUIStore(s => s.openSettings)
  const openPreviewFile = useWorkbenchStore(s => s.openPreviewFile)
  const setWorkbenchTab = useWorkbenchStore(s => s.setActiveTab)

  const [query, setQuery] = useState('')
  const [sessionHits, setSessionHits] = useState<SessionHit[]>([])
  const [fileHits, setFileHits] = useState<FileHit[]>([])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(!useUIStore.getState().commandPaletteOpen)
      } else if (e.key === 'Escape' && useUIStore.getState().commandPaletteOpen) {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [setOpen])

  useEffect(() => {
    if (!open) {
      setQuery('')
      setSessionHits([])
      setFileHits([])
      return
    }
    if (!workspaceId) return
    const q = query.trim()
    const timer = window.setTimeout(() => {
      if (q) {
        void api<{ items: SessionHit[] }>(
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/search?q=${encodeURIComponent(q)}&limit=8`,
        )
          .then(res => setSessionHits(res.items))
          .catch(() => setSessionHits([]))
      } else {
        setSessionHits([])
      }
      void api<{ items: FileHit[] }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/files/search?q=${encodeURIComponent(q)}&limit=8`,
      )
        .then(res => setFileHits(res.items))
        .catch(() => setFileHits([]))
    }, 100)
    return () => window.clearTimeout(timer)
  }, [open, query, workspaceId])

  if (!open) return null

  const close = () => setOpen(false)

  return (
    <div
      className="fixed inset-0 flex items-start justify-center bg-black/45 pt-20 backdrop-blur-[2px]"
      style={{ zIndex: 'var(--z-dialog)' }}
      onClick={close}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] shadow-[var(--shadow-lg)]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search size={16} className="text-[var(--text-tertiary)]" />
          <input
            autoFocus
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="搜索历史会话、工作区文件、主题或快捷指令..."
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] outline-none"
          />
          <button
            type="button"
            onClick={close}
            className="rounded-lg p-1 text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)]"
          >
            <X size={14} />
          </button>
        </div>

        <div className="max-h-96 space-y-3 overflow-y-auto p-2.5 text-xs">
          {sessionHits.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                命中会话
              </div>
              {sessionHits.map((hit, idx) => (
                <button
                  key={`${hit.session_id}-${idx}`}
                  type="button"
                  onClick={() => {
                    onOpenSession(hit.session_id, hit.summary)
                    close()
                  }}
                  className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--surface-hover)]"
                >
                  <MessageSquare size={14} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-[var(--text-primary)]">
                      {hit.summary}
                    </div>
                    <div className="truncate text-[11px] text-[var(--text-secondary)]">
                      {hit.snippet}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {fileHits.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                工作区文件
              </div>
              {fileHits.map(file => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => {
                    openPreviewFile(file.path)
                    close()
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left hover:bg-[var(--surface-hover)]"
                >
                  <FileText size={13} className="shrink-0 text-[var(--text-tertiary)]" />
                  <span className="truncate font-mono text-[var(--text-primary)]">{file.path}</span>
                </button>
              ))}
            </div>
          )}

          <div>
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              快捷操作
            </div>
            <button
              type="button"
              onClick={() => {
                onNewChat()
                close()
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <Plus size={14} className="text-[var(--accent)]" />
              <span>新建对话会话</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setWorkbenchTab('terminal')
                close()
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <Terminal size={14} className="text-[var(--text-secondary)]" />
              <span>打开集成终端</span>
            </button>
            <button
              type="button"
              onClick={() => {
                openSettings('providers')
                close()
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <Settings size={14} className="text-[var(--text-secondary)]" />
              <span>打开设置中心</span>
            </button>
          </div>

          <div>
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              切换配色主题
            </div>
            <div className="grid grid-cols-3 gap-1.5 px-1">
              {THEMES.map(theme => (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => {
                    setThemePreference(theme.id)
                    close()
                  }}
                  className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-2.5 py-1.5 text-left hover:bg-[var(--surface-hover)]"
                >
                  <Palette size={12} style={{ color: theme.preview.accent }} />
                  <span className="text-[var(--text-primary)]">{theme.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
