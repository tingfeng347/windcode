import { create } from 'zustand'
import { api, jsonBody } from '@/api/client'
import type {
  ExtensionRecord,
  MemoryRecord,
  ProviderItem,
  RemoteConfigState,
  TraceSummary,
} from '@/types'

interface SettingsState {
  providers: ProviderItem[]
  fallbackChain: string[]
  extensions: ExtensionRecord[]
  mcpServers: Record<string, Record<string, unknown>>
  mcpStates: Record<string, string>
  memories: MemoryRecord[]
  memoryEnabled: boolean
  traces: TraceSummary[]
  remoteConfig: RemoteConfigState | null
  loading: boolean

  fetchProviders: (workspaceId: string) => Promise<void>
  fetchExtensions: (workspaceId: string) => Promise<void>
  fetchMcp: (workspaceId: string) => Promise<void>
  fetchMemories: (workspaceId: string) => Promise<void>
  fetchTraces: (workspaceId: string) => Promise<void>
  fetchRemoteConfig: () => Promise<void>
  consolidateMemories: (workspaceId: string) => Promise<{
    scanned: number
    deduplicated: string[]
    archived_stale: string[]
    promoted: string[]
  }>
  toggleExtension: (workspaceId: string, capabilityId: string, enabled: boolean) => Promise<void>
  trustExtension: (workspaceId: string, capabilityId: string, trusted: boolean) => Promise<void>
  probeMcp: (workspaceId: string, serverId: string) => Promise<string>
  deleteMcp: (workspaceId: string, serverId: string) => Promise<void>
  promoteMemory: (workspaceId: string, memoryId: string) => Promise<void>
  deleteMemory: (workspaceId: string, memoryId: string) => Promise<void>
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  providers: [],
  fallbackChain: [],
  extensions: [],
  mcpServers: {},
  mcpStates: {},
  memories: [],
  memoryEnabled: true,
  traces: [],
  remoteConfig: null,
  loading: false,

  async fetchProviders(workspaceId) {
    const providers = await api<ProviderItem[]>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/providers`,
    )
    set({ providers })
  },

  async fetchExtensions(workspaceId) {
    const extensions = await api<ExtensionRecord[]>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/extensions`,
    )
    set({ extensions })
  },

  async fetchMcp(workspaceId) {
    const res = await api<{
      servers: Record<string, Record<string, unknown>>
      states: Record<string, string>
    }>(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/mcp`)
    set({ mcpServers: res.servers, mcpStates: res.states })
  },

  async fetchMemories(workspaceId) {
    const res = await api<{ enabled: boolean; items: MemoryRecord[] }>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/memory`,
    )
    set({ memoryEnabled: res.enabled, memories: res.items })
  },

  async fetchTraces(workspaceId) {
    const res = await api<{ items?: TraceSummary[] }>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/traces`,
    )
    set({ traces: Array.isArray(res.items) ? res.items : [] })
  },

  async fetchRemoteConfig() {
    const remoteConfig = await api<RemoteConfigState>('/api/v1/remote/config')
    set({ remoteConfig })
  },

  async consolidateMemories(workspaceId) {
    const report = await api<{
      scanned: number
      deduplicated: string[]
      archived_stale: string[]
      promoted: string[]
    }>(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/memory/consolidate`, jsonBody('POST'))
    await get().fetchMemories(workspaceId)
    return report
  },

  async toggleExtension(workspaceId, capabilityId, enabled) {
    await api(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/extensions/${encodeURIComponent(capabilityId)}`,
      jsonBody('PATCH', { enabled }),
    )
    await get().fetchExtensions(workspaceId)
  },

  async trustExtension(workspaceId, capabilityId, trusted) {
    await api(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/extensions/${encodeURIComponent(capabilityId)}/trust`,
      jsonBody('POST', { trusted }),
    )
    await get().fetchExtensions(workspaceId)
  },

  async probeMcp(workspaceId, serverId) {
    const res = await api<{ state: string }>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/mcp/${encodeURIComponent(serverId)}/probe`,
      jsonBody('POST'),
    )
    await get().fetchMcp(workspaceId)
    return res.state
  },

  async deleteMcp(workspaceId, serverId) {
    await api(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/mcp/${encodeURIComponent(serverId)}`,
      jsonBody('DELETE'),
    )
    await get().fetchMcp(workspaceId)
  },

  async promoteMemory(workspaceId, memoryId) {
    await api(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/memory/${encodeURIComponent(memoryId)}/promote`,
      jsonBody('POST'),
    )
    await get().fetchMemories(workspaceId)
  },

  async deleteMemory(workspaceId, memoryId) {
    await api(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/memory/${encodeURIComponent(memoryId)}`,
      jsonBody('DELETE'),
    )
    await get().fetchMemories(workspaceId)
  },
}))
