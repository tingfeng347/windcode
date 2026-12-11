import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, Folder, MessageSquare, Plus, X } from 'lucide-react'
import { api } from '@/api/client'
import { getDesktopHost } from '@/lib/desktopHost'
import { useUIStore } from '@/stores/uiStore'
import type { SessionMeta, Workspace } from '@/types'

interface WorkspaceSwitcherModalProps {
  workspaces: Workspace[]
  activeWorkspace: Workspace | null
  activeSessionId: string | null
  activeSessions: SessionMeta[]
  onSelectWorkspace: (id: string) => Promise<void>
  onAddWorkspace: (path: string) => Promise<void>
  onOpenSession: (workspaceId: string, session: SessionMeta) => void
  onNewSession: (workspaceId: string) => void
}

export function WorkspaceSwitcherModal({
  workspaces,
  activeWorkspace,
  activeSessionId,
  activeSessions,
  onSelectWorkspace,
  onAddWorkspace,
  onOpenSession,
  onNewSession,
}: WorkspaceSwitcherModalProps) {
  const open = useUIStore(s => s.workspaceSwitcherOpen)
  const setOpen = useUIStore(s => s.setWorkspaceSwitcherOpen)
  const pushToast = useUIStore(s => s.pushToast)

  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [sessionsByWs, setSessionsByWs] = useState<Record<string, SessionMeta[]>>({})
  const [addingPath, setAddingPath] = useState(false)
  const [manualPath, setManualPath] = useState('')
  const host = getDesktopHost()

  useEffect(() => {
    if (!open) return
    const targetId = activeWorkspace?.id ?? workspaces[0]?.id ?? null
    setExpandedId(targetId)
    setAddingPath(false)
    if (activeWorkspace) {
      setSessionsByWs(prev => ({ ...prev, [activeWorkspace.id]: activeSessions }))
    }
  }, [open, activeWorkspace, workspaces, activeSessions])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  if (!open) return null

  const toggleExpand = async (wsId: string) => {
    if (expandedId === wsId) {
      setExpandedId(null)
      return
    }
    setExpandedId(wsId)
    if (!sessionsByWs[wsId]) {
      try {
        const res = await api<SessionMeta[] | { items?: SessionMeta[] }>(
          `/api/v1/workspaces/${encodeURIComponent(wsId)}/sessions`,
        )
        const list = Array.isArray(res) ? res : (res.items ?? [])
        setSessionsByWs(prev => ({ ...prev, [wsId]: list }))
      } catch {
        // ignore
      }
    }
  }

  const handleCreateWorkspace = async () => {
    if (host.isDesktop) {
      const picked = await host.pickDirectory()
      if (picked) {
        try {
          await onAddWorkspace(picked)
          setOpen(false)
        } catch (err) {
          pushToast(err instanceof Error ? err.message : String(err), 'error')
        }
      }
      return
    }
    setAddingPath(v => !v)
  }

  const targetWsId = expandedId ?? activeWorkspace?.id ?? workspaces[0]?.id ?? null

  return (
    <div
      className="fixed inset-0 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
      style={{ zIndex: 'var(--z-dialog)' }}
      onClick={() => setOpen(false)}
    >
      <div
        className="flex max-h-[min(640px,82vh)] w-full max-w-[560px] flex-col overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-lg)]"
        onClick={e => e.stopPropagation()}
      >
        <header className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4">
          <h2 className="text-sm font-semibold">打开工作区</h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X size={15} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
          {workspaces.map(ws => {
            const expanded = expandedId === ws.id
            const rows =
              ws.id === activeWorkspace?.id ? activeSessions : sessionsByWs[ws.id] ?? []
            return (
              <div key={ws.id}>
                <div className="group flex items-center gap-1 rounded-lg hover:bg-[var(--surface-hover)]">
                  <button
                    type="button"
                    onClick={() => void toggleExpand(ws.id)}
                    className="flex h-9 min-w-0 flex-1 items-center gap-2 px-2.5 text-left text-xs"
                  >
                    <Folder size={14} className="shrink-0 text-[var(--text-secondary)]" />
                    <span className="shrink-0 font-semibold text-[var(--text-primary)]">
                      {ws.name}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--text-tertiary)]">
                      {ws.path}
                    </span>
                    {expanded ? (
                      <ChevronDown size={13} className="shrink-0 text-[var(--text-tertiary)]" />
                    ) : (
                      <ChevronRight size={13} className="shrink-0 text-[var(--text-tertiary)]" />
                    )}
                  </button>
                  {ws.id !== activeWorkspace?.id && (
                    <button
                      type="button"
                      onClick={() => {
                        void onSelectWorkspace(ws.id).then(() => setOpen(false))
                      }}
                      className="mr-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-0.5 text-[11px] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--surface-hover)]"
                    >
                      进入
                    </button>
                  )}
                </div>

                {expanded && (
                  <div className="space-y-0.5 py-1 pl-6">
                    {rows.length === 0 ? (
                      <div className="px-2 py-1 text-[11px] text-[var(--text-tertiary)]">
                        暂无历史会话
                      </div>
                    ) : (
                      rows.slice(0, 12).map(s => {
                        const isCurrent = ws.id === activeWorkspace?.id && s.session_id === activeSessionId
                        return (
                          <button
                            key={s.session_id}
                            type="button"
                            onClick={() => {
                              const openSession = () => {
                                onOpenSession(ws.id, s)
                                setOpen(false)
                              }
                              if (ws.id !== activeWorkspace?.id) {
                                void onSelectWorkspace(ws.id).then(openSession)
                              } else {
                                openSession()
                              }
                            }}
                            className={`flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-xs ${
                              isCurrent
                                ? 'bg-[var(--surface-active)] font-medium text-[var(--text-primary)]'
                                : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                            }`}
                          >
                            <MessageSquare size={12} className="shrink-0 text-[var(--text-tertiary)]" />
                            <span className="min-w-0 flex-1 truncate">
                              {s.summary || '未命名会话'}
                            </span>
                            {isCurrent && (
                              <span className="rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                                当前
                              </span>
                            )}
                          </button>
                        )
                      })
                    )}
                  </div>
                )}
              </div>
            )
          })}

          {addingPath && (
            <form
              onSubmit={e => {
                e.preventDefault()
                if (!manualPath.trim()) return
                void onAddWorkspace(manualPath.trim())
                  .then(() => {
                    setManualPath('')
                    setAddingPath(false)
                    setOpen(false)
                  })
                  .catch(err =>
                    pushToast(err instanceof Error ? err.message : String(err), 'error'),
                  )
              }}
              className="mt-2 flex gap-2 px-2"
            >
              <input
                value={manualPath}
                onChange={e => setManualPath(e.target.value)}
                placeholder="/path/to/workspace"
                autoFocus
                className="min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--on-accent)]"
              >
                打开
              </button>
            </form>
          )}
        </div>

        <footer className="flex shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--surface-sidebar)] px-3.5 py-2.5">
          <button
            type="button"
            disabled={!targetWsId}
            onClick={() => {
              if (!targetWsId) return
              const start = () => {
                onNewSession(targetWsId)
                setOpen(false)
              }
              if (targetWsId !== activeWorkspace?.id) {
                void onSelectWorkspace(targetWsId).then(start)
              } else {
                start()
              }
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3 text-xs font-medium hover:bg-[var(--surface-hover)] disabled:opacity-45"
          >
            <Plus size={13} />
            <span>新建会话</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCreateWorkspace()}
              className="h-8 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
            >
              新建工作区...
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-8 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3 text-xs hover:bg-[var(--surface-hover)]"
            >
              取消
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
