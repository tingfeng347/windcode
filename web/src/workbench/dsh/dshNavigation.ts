import type { SessionMeta, Workspace } from '@/types'

/** Access to workspace and session stores for the in-workbench switcher. */
export interface WorkspaceChoice {
  id: string
  title: string
  path: string
  sessions: SessionChoice[]
}

export interface SessionChoice {
  id: string
  title: string
  blank: boolean
  active: boolean
}

interface SessionSummary {
  title?: string
  blank?: boolean
  projectionValues?: { title?: string }
}

interface WorkspacesSnapshot {
  items?: readonly { workspaceId: string; title: string; path: string; sessionIds: readonly string[] }[]
  phase?: string
}

interface SessionsSnapshot {
  ids: readonly string[]
  byId: Record<string, SessionSummary>
  phase?: string
}

export interface DshNavigation {
  available: boolean
  choices(activeSessionId?: string): WorkspaceChoice[]
  openSession(id: string): boolean
  openWorkspace(id: string): boolean
  startSession(workspaceId?: string): boolean
}

/** Build display rows from snapshot stores, keeping workspace and session order. */
export function buildWorkspaceChoices(workspaces: WorkspacesSnapshot | undefined, sessions: SessionsSnapshot | undefined, activeSessionId?: string): WorkspaceChoice[] {
  if (workspaces?.items === undefined || sessions === undefined) return []
  return workspaces.items.map(workspace => ({
    id: workspace.workspaceId,
    title: workspace.title,
    path: workspace.path,
    sessions: workspace.sessionIds.flatMap(id => {
      const summary = sessions.byId[id]
      if (summary === undefined) return []
      return [{ id, title: summary.title ?? summary.projectionValues?.title ?? '未命名会话', blank: summary.blank === true, active: id === activeSessionId }]
    }),
  }))
}

export interface WindcodeNavigationSource {
  workspaces: readonly Workspace[]
  activeWorkspaceId: string | null
  sessions: readonly SessionMeta[]
  onSelectWorkspace(workspaceId: string): Promise<void> | void
  onOpenSession(workspaceId: string, sessionId: string, title: string): void
  onNewSession(workspaceId: string): void
}

/** Build a DshNavigation adapter backed by Windcode's workspace and session stores. */
export function createWindcodeNavigation(source: WindcodeNavigationSource): DshNavigation {
  return {
    available: true,
    choices(activeSessionId?: string): WorkspaceChoice[] {
      const bareActive = activeSessionId?.includes(':')
        ? activeSessionId.slice(activeSessionId.indexOf(':') + 1)
        : activeSessionId
      return source.workspaces.map(ws => {
        const isCurrent = ws.id === source.activeWorkspaceId
        return {
          id: ws.id,
          title: ws.name,
          path: ws.path,
          sessions: isCurrent
            ? source.sessions.map(session => ({
                id: `${ws.id}:${session.session_id}`,
                title: session.summary || '未命名会话',
                blank: (session.record_count ?? 0) === 0,
                active: session.session_id === bareActive,
              }))
            : [],
        }
      })
    },
    openSession(id: string): boolean {
      const colonIdx = id.indexOf(':')
      const wsId = colonIdx > 0 ? id.slice(0, colonIdx) : source.activeWorkspaceId
      const sessionId = colonIdx > 0 ? id.slice(colonIdx + 1) : id
      if (!wsId) return false
      const matched = source.sessions.find(s => s.session_id === sessionId)
      source.onOpenSession(wsId, sessionId, matched?.summary || '会话')
      return true
    },
    openWorkspace(id: string): boolean {
      void source.onSelectWorkspace(id)
      return true
    },
    startSession(workspaceId?: string): boolean {
      const targetWs = workspaceId ?? source.activeWorkspaceId
      if (!targetWs) return false
      if (targetWs !== source.activeWorkspaceId) {
        void Promise.resolve(source.onSelectWorkspace(targetWs)).then(() => source.onNewSession(targetWs))
      } else {
        source.onNewSession(targetWs)
      }
      return true
    },
  }
}
