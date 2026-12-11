import { create } from 'zustand'

export type IdeViewId = 'explorer' | 'search' | 'git' | 'agents'
export type IdeBottomPanel = 'terminal' | 'traces' | 'agents' | null
export type IdeChatSubTab = 'chat' | 'traces' | 'agents'

export interface IdeEditorTab {
  id: string
  kind: 'file' | 'diff' | 'preview'
  title: string
  path?: string
  url?: string
  markdownPreview?: boolean
}

const SIDE_WIDTH_KEY = 'windcode.ide.sideWidth'
const BOTTOM_HEIGHT_KEY = 'windcode.ide.bottomHeight'
const CHAT_WIDTH_KEY = 'windcode.ide.chatWidth'

function readClamped(key: string, fallback: number, min: number, max: number): number {
  try {
    const n = Number(localStorage.getItem(key))
    if (Number.isFinite(n) && n >= min && n <= max) return n
  } catch {
    // ignore
  }
  return fallback
}

function saveNumber(key: string, value: number) {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    // ignore
  }
}

function basename(target: string): string {
  const parts = target.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] ?? target
}

interface IdeState {
  activeView: IdeViewId
  primarySideVisible: boolean
  sideWidth: number
  bottomPanel: IdeBottomPanel
  bottomHeight: number
  chatVisible: boolean
  chatWidth: number
  chatSubTab: IdeChatSubTab
  diffMode: 'split' | 'inline'
  editorTabs: IdeEditorTab[]
  activeEditorTabId: string | null

  selectView: (view: IdeViewId) => void
  setPrimarySideVisible: (visible: boolean) => void
  setSideWidth: (width: number) => void
  toggleBottomPanel: (panel: Exclude<IdeBottomPanel, null>) => void
  setBottomHeight: (height: number) => void
  toggleChat: () => void
  setChatVisible: (visible: boolean) => void
  setChatWidth: (width: number) => void
  setChatSubTab: (tab: IdeChatSubTab) => void
  setDiffMode: (mode: 'split' | 'inline') => void
  openFileTab: (path: string, opts?: { preview?: boolean }) => void
  openDiffTab: (path: string) => void
  openPreviewTab: (url?: string) => void
  activateEditorTab: (id: string) => void
  closeEditorTab: (id: string) => void
  closeAllEditorTabs: () => void
  setTabMarkdownPreview: (id: string, preview: boolean) => void
  resetWorkspaceTabs: () => void
}

export const useIdeStore = create<IdeState>((set, get) => ({
  activeView: 'explorer',
  primarySideVisible: true,
  sideWidth: readClamped(SIDE_WIDTH_KEY, 232, 175, 420),
  bottomPanel: null,
  bottomHeight: readClamped(BOTTOM_HEIGHT_KEY, 250, 130, 560),
  chatVisible: true,
  chatWidth: readClamped(CHAT_WIDTH_KEY, 430, 320, 680),
  chatSubTab: 'chat',
  diffMode: 'split',
  editorTabs: [],
  activeEditorTabId: null,

  selectView(view) {
    const { activeView, primarySideVisible } = get()
    if (primarySideVisible && activeView === view) {
      set({ primarySideVisible: false })
      return
    }
    set({ activeView: view, primarySideVisible: true })
  },

  setPrimarySideVisible(primarySideVisible) {
    set({ primarySideVisible })
  },

  setSideWidth(width) {
    const clamped = Math.max(175, Math.min(420, Math.round(width)))
    saveNumber(SIDE_WIDTH_KEY, clamped)
    set({ sideWidth: clamped })
  },

  toggleBottomPanel(panel) {
    set(s => ({ bottomPanel: s.bottomPanel === panel ? null : panel }))
  },

  setBottomHeight(height) {
    const clamped = Math.max(130, Math.min(560, Math.round(height)))
    saveNumber(BOTTOM_HEIGHT_KEY, clamped)
    set({ bottomHeight: clamped })
  },

  toggleChat() {
    set(s => ({ chatVisible: !s.chatVisible }))
  },

  setChatVisible(chatVisible) {
    set({ chatVisible })
  },

  setChatWidth(width) {
    const clamped = Math.max(320, Math.min(680, Math.round(width)))
    saveNumber(CHAT_WIDTH_KEY, clamped)
    set({ chatWidth: clamped })
  },

  setChatSubTab(chatSubTab) {
    set({ chatSubTab })
  },

  setDiffMode(diffMode) {
    set({ diffMode })
  },

  openFileTab(path, opts) {
    const id = `file:${path}`
    const existing = get().editorTabs.find(t => t.id === id)
    if (existing) {
      set({
        activeEditorTabId: id,
        editorTabs:
          opts?.preview !== undefined
            ? get().editorTabs.map(t => (t.id === id ? { ...t, markdownPreview: opts.preview } : t))
            : get().editorTabs,
      })
      return
    }
    const isMd = /\.(md|mdx|markdown)$/i.test(path)
    const tab: IdeEditorTab = {
      id,
      kind: 'file',
      title: basename(path),
      path,
      markdownPreview: opts?.preview ?? (isMd ? true : undefined),
    }
    set(s => ({
      editorTabs: [...s.editorTabs, tab],
      activeEditorTabId: id,
    }))
  },

  openDiffTab(path) {
    const id = `diff:${path}`
    const existing = get().editorTabs.find(t => t.id === id)
    if (existing) {
      set({ activeEditorTabId: id })
      return
    }
    const tab: IdeEditorTab = {
      id,
      kind: 'diff',
      title: `${basename(path)} (Diff)`,
      path,
    }
    set(s => ({
      editorTabs: [...s.editorTabs, tab],
      activeEditorTabId: id,
    }))
  },

  openPreviewTab(url) {
    const id = 'preview:web'
    const existing = get().editorTabs.find(t => t.id === id)
    if (existing) {
      set({
        activeEditorTabId: id,
        editorTabs: url
          ? get().editorTabs.map(t => (t.id === id ? { ...t, url } : t))
          : get().editorTabs,
      })
      return
    }
    const tab: IdeEditorTab = {
      id,
      kind: 'preview',
      title: 'Web 预览',
      url: url ?? 'http://127.0.0.1:5173',
    }
    set(s => ({
      editorTabs: [...s.editorTabs, tab],
      activeEditorTabId: id,
    }))
  },

  activateEditorTab(id) {
    set({ activeEditorTabId: id })
  },

  closeEditorTab(id) {
    set(s => {
      const idx = s.editorTabs.findIndex(t => t.id === id)
      const next = s.editorTabs.filter(t => t.id !== id)
      let active = s.activeEditorTabId
      if (active === id) {
        active = next[Math.min(idx, next.length - 1)]?.id ?? null
      }
      return { editorTabs: next, activeEditorTabId: active }
    })
  },

  closeAllEditorTabs() {
    set({ editorTabs: [], activeEditorTabId: null })
  },

  setTabMarkdownPreview(id, markdownPreview) {
    set(s => ({
      editorTabs: s.editorTabs.map(t => (t.id === id ? { ...t, markdownPreview } : t)),
    }))
  },

  resetWorkspaceTabs() {
    set({ editorTabs: [], activeEditorTabId: null })
  },
}))
