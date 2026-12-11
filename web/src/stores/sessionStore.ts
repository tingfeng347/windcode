import { create } from 'zustand'
import { api, jsonBody } from '@/api/client'
import type { SessionMeta } from '@/types'

interface SessionState {
  sessions: SessionMeta[]
  query: string
  loading: boolean
  fetchSessions: (workspaceId: string) => Promise<void>
  setQuery: (query: string) => void
  updateRuntimeStatus: (sessionId: string, status: string) => void
  deleteSession: (workspaceId: string, sessionId: string) => Promise<void>
  clearAll: (workspaceId: string) => Promise<number>
}

export const useSessionStore = create<SessionState>(set => ({
  sessions: [],
  query: '',
  loading: false,

  async fetchSessions(workspaceId) {
    set({ loading: true })
    try {
      const items = await api<SessionMeta[]>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/sessions`,
      )
      set({ sessions: items })
    } finally {
      set({ loading: false })
    }
  },

  setQuery(query) {
    set({ query })
  },

  updateRuntimeStatus(sessionId, status) {
    set(s => ({
      sessions: s.sessions.map(item =>
        item.session_id === sessionId ? { ...item, runtime_status: status } : item,
      ),
    }))
  },

  async deleteSession(workspaceId, sessionId) {
    await api<{ deleted: boolean }>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/sessions/${encodeURIComponent(sessionId)}`,
      jsonBody('DELETE'),
    )
    set(s => ({
      sessions: s.sessions.filter(item => item.session_id !== sessionId),
    }))
  },

  async clearAll(workspaceId) {
    const res = await api<{ deleted: number }>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/sessions`,
      jsonBody('DELETE'),
    )
    set({ sessions: [] })
    return res.deleted
  },
}))
