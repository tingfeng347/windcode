import { create } from 'zustand'

export interface WorkspaceTab {
  id: string
  workspaceId: string
  sessionId: string | null
  title: string
}

const STORAGE_KEY = 'windcode.tabs.v1'

function createDraftTab(workspaceId: string, title = '新会话'): WorkspaceTab {
  return {
    id: `draft-${workspaceId}-${Date.now()}`,
    workspaceId,
    sessionId: null,
    title,
  }
}

function readStoredTabs(): { tabs: WorkspaceTab[]; activeTabId: string | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { tabs: [], activeTabId: null }
    const parsed = JSON.parse(raw) as { tabs?: WorkspaceTab[]; activeTabId?: string | null }
    if (Array.isArray(parsed.tabs)) {
      return {
        tabs: parsed.tabs.filter(t => t && typeof t.id === 'string' && typeof t.workspaceId === 'string'),
        activeTabId: typeof parsed.activeTabId === 'string' ? parsed.activeTabId : null,
      }
    }
  } catch {
    // ignore
  }
  return { tabs: [], activeTabId: null }
}

function persistTabs(tabs: WorkspaceTab[], activeTabId: string | null) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ tabs: tabs.slice(-16), activeTabId }))
  } catch {
    // ignore
  }
}

interface TabState {
  tabs: WorkspaceTab[]
  activeTabId: string | null
  ensureWorkspaceTab: (workspaceId: string) => WorkspaceTab
  openSessionTab: (workspaceId: string, sessionId: string, title: string) => WorkspaceTab
  newDraftTab: (workspaceId: string) => WorkspaceTab
  activateTab: (tabId: string) => void
  closeTab: (tabId: string) => void
  bindDraftToSession: (tabId: string, sessionId: string, title?: string) => void
  updateTabTitle: (sessionId: string, title: string) => void
  closeSessionTab: (workspaceId: string, sessionId: string) => void
  clearWorkspaceTabs: (workspaceId: string) => void
}

const initial = readStoredTabs()

export const useTabStore = create<TabState>((set, get) => ({
  tabs: initial.tabs,
  activeTabId: initial.activeTabId,

  ensureWorkspaceTab(workspaceId) {
    const state = get()
    const existing = state.tabs.filter(t => t.workspaceId === workspaceId)
    const active = existing.find(t => t.id === state.activeTabId) ?? existing[0]
    if (active) {
      if (state.activeTabId !== active.id) {
        persistTabs(state.tabs, active.id)
        set({ activeTabId: active.id })
      }
      return active
    }
    const created = createDraftTab(workspaceId)
    const nextTabs = [...state.tabs, created]
    persistTabs(nextTabs, created.id)
    set({ tabs: nextTabs, activeTabId: created.id })
    return created
  },

  openSessionTab(workspaceId, sessionId, title) {
    const state = get()
    const existing = state.tabs.find(
      t => t.workspaceId === workspaceId && t.sessionId === sessionId,
    )
    if (existing) {
      persistTabs(state.tabs, existing.id)
      set({ activeTabId: existing.id })
      return existing
    }
    const nextTab: WorkspaceTab = {
      id: `sess-${sessionId}`,
      workspaceId,
      sessionId,
      title: title || '会话',
    }
    const nextTabs = [...state.tabs, nextTab]
    persistTabs(nextTabs, nextTab.id)
    set({ tabs: nextTabs, activeTabId: nextTab.id })
    return nextTab
  },

  newDraftTab(workspaceId) {
    const state = get()
    const created = createDraftTab(workspaceId)
    const nextTabs = [...state.tabs, created]
    persistTabs(nextTabs, created.id)
    set({ tabs: nextTabs, activeTabId: created.id })
    return created
  },

  activateTab(tabId) {
    const state = get()
    if (!state.tabs.some(t => t.id === tabId)) return
    persistTabs(state.tabs, tabId)
    set({ activeTabId: tabId })
  },

  closeTab(tabId) {
    const state = get()
    const target = state.tabs.find(t => t.id === tabId)
    if (!target) return
    const nextTabs = state.tabs.filter(t => t.id !== tabId)
    let nextActive = state.activeTabId
    if (nextActive === tabId) {
      const sibling = nextTabs.find(t => t.workspaceId === target.workspaceId) ?? nextTabs[0]
      nextActive = sibling?.id ?? null
    }
    if (!nextTabs.some(t => t.workspaceId === target.workspaceId)) {
      const replacement = createDraftTab(target.workspaceId)
      nextTabs.push(replacement)
      nextActive = replacement.id
    }
    persistTabs(nextTabs, nextActive)
    set({ tabs: nextTabs, activeTabId: nextActive })
  },

  bindDraftToSession(tabId, sessionId, title) {
    set(state => {
      const nextTabs = state.tabs.map(t =>
        t.id === tabId
          ? { ...t, id: `sess-${sessionId}`, sessionId, title: title ?? t.title }
          : t,
      )
      const nextActive = state.activeTabId === tabId ? `sess-${sessionId}` : state.activeTabId
      persistTabs(nextTabs, nextActive)
      return { tabs: nextTabs, activeTabId: nextActive }
    })
  },

  updateTabTitle(sessionId, title) {
    set(state => {
      const nextTabs = state.tabs.map(t =>
        t.sessionId === sessionId ? { ...t, title } : t,
      )
      persistTabs(nextTabs, state.activeTabId)
      return { tabs: nextTabs }
    })
  },

  closeSessionTab(workspaceId, sessionId) {
    const target = get().tabs.find(
      t => t.workspaceId === workspaceId && t.sessionId === sessionId,
    )
    if (target) {
      get().closeTab(target.id)
    }
  },

  clearWorkspaceTabs(workspaceId) {
    set(state => {
      const kept = state.tabs.filter(t => t.workspaceId !== workspaceId)
      const replacement = createDraftTab(workspaceId)
      const nextTabs = [...kept, replacement]
      persistTabs(nextTabs, replacement.id)
      return { tabs: nextTabs, activeTabId: replacement.id }
    })
  },
}))
