import { create } from 'zustand'
import { api, jsonBody } from '@/api/client'
import type { Bootstrap, GitInfo, PermissionMode, SlashCommand, Workspace } from '@/types'

interface WorkspaceState {
  workspaces: Workspace[]
  workspace: Workspace | null
  bootstrap: Bootstrap | null
  gitInfo: GitInfo | null
  commands: SlashCommand[]
  selectedModel: string
  permissionMode: PermissionMode
  loading: boolean
  error: string

  loadInitial: () => Promise<void>
  loadWorkspace: (id?: string) => Promise<void>
  refreshGitInfo: () => Promise<void>
  addWorkspace: (path: string) => Promise<Workspace>
  selectWorkspace: (id: string) => Promise<void>
  deleteWorkspace: (id: string) => Promise<void>
  createWorktreeWorkspace: (branch: string, baseBranch?: string) => Promise<Workspace>
  setSelectedModel: (alias: string) => void
  setPermissionMode: (mode: PermissionMode) => void
}

let activeWorkspaceLoad: AbortController | undefined

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  workspaces: [],
  workspace: null,
  bootstrap: null,
  gitInfo: null,
  commands: [],
  selectedModel: '',
  permissionMode: 'default',
  loading: false,
  error: '',

  loadInitial: () => get().loadWorkspace(),

  async loadWorkspace(id) {
    activeWorkspaceLoad?.abort()
    const request = new AbortController()
    activeWorkspaceLoad = request
    const { signal } = request
    set({ loading: true })
    try {
      if (id === undefined) {
        const data = await api<{ selected?: string | null; items: Workspace[] }>(
          '/api/v1/workspaces', { signal },
        )
        if (signal.aborted) return
        set({ workspaces: data.items })
        if (!data.selected) {
          set({ workspace: null, bootstrap: null, gitInfo: null, commands: [], error: '' })
          return
        }
        id = data.selected
      }
      const workspaceId = encodeURIComponent(id)
      const [bootstrap, commands, gitInfo] = await Promise.all([
        api<Bootstrap>(`/api/v1/bootstrap?workspace_id=${workspaceId}`, { signal }),
        api<{ items: SlashCommand[] }>(`/api/v1/workspaces/${workspaceId}/commands`, { signal }),
        api<GitInfo>(`/api/v1/workspaces/${workspaceId}/git/info`, { signal }).catch(() => null),
      ])
      if (signal.aborted) return
      const defaultProvider =
        bootstrap.providers.find(p => p.is_default) ?? bootstrap.providers[0]
      set({
        bootstrap,
        workspace: bootstrap.workspace,
        workspaces: bootstrap.workspaces,
        permissionMode: bootstrap.permission_mode,
        commands: commands.items,
        gitInfo,
        selectedModel: defaultProvider?.alias ?? '',
        error: '',
      })
    } catch (err) {
      if (!signal.aborted) set({ error: err instanceof Error ? err.message : String(err) })
    } finally {
      if (activeWorkspaceLoad === request) {
        activeWorkspaceLoad = undefined
        request.abort()
        set({ loading: false })
      }
    }
  },

  async refreshGitInfo() {
    const ws = get().workspace
    if (!ws) return
    try {
      const gitInfo = await api<GitInfo>(`/api/v1/workspaces/${encodeURIComponent(ws.id)}/git/info`)
      set({ gitInfo })
    } catch {
      // ignore
    }
  },

  async addWorkspace(path) {
    const entry = await api<Workspace>('/api/v1/workspaces', jsonBody('POST', { path }))
    await get().loadWorkspace(entry.id)
    return entry
  },

  async selectWorkspace(id) {
    await api(`/api/v1/workspaces/${encodeURIComponent(id)}/select`, jsonBody('POST'))
    await get().loadWorkspace(id)
  },

  async deleteWorkspace(id) {
    await api(`/api/v1/workspaces/${encodeURIComponent(id)}`, jsonBody('DELETE', {}))
    const remaining = await api<{ selected?: string | null; items: Workspace[] }>(
      '/api/v1/workspaces',
    )
    set({ workspaces: remaining.items })
    if (remaining.selected) {
      await get().loadWorkspace(remaining.selected)
    } else {
      activeWorkspaceLoad?.abort()
      activeWorkspaceLoad = undefined
      set({ workspace: null, bootstrap: null, gitInfo: null, commands: [], error: '', loading: false })
    }
  },

  async createWorktreeWorkspace(branch, baseBranch) {
    const ws = get().workspace
    if (!ws) throw new Error('未选择工作区')
    const entry = await api<Workspace>(
      `/api/v1/workspaces/${encodeURIComponent(ws.id)}/git/worktrees`,
      jsonBody('POST', { branch, base_branch: baseBranch || null }),
    )
    await get().loadWorkspace(entry.id)
    return entry
  },

  setSelectedModel(alias) {
    set({ selectedModel: alias })
  },

  setPermissionMode(mode) {
    set({ permissionMode: mode })
  },
}))
