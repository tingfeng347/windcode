import { create } from 'zustand'
import { applyThemeToDocument, type ThemeId, type ThemePreference } from '@/theme/themes'

export type LayoutMode = 'vscode' | 'dsh'
export type DshSubTab = 'chat' | 'trajectory' | 'context'

export type SettingsSection =
  | 'general'
  | 'appearance'
  | 'providers'
  | 'workbench'
  | 'mcp'
  | 'extensions'
  | 'memory'
  | 'remote'

export type LegacySettingsSection = SettingsSection

export interface ToastMessage {
  id: string
  tone: 'info' | 'success' | 'error'
  text: string
}

const THEME_STORAGE_KEY = 'windcode.ui.theme'
const SIDEBAR_WIDTH_KEY = 'windcode.ui.sidebarWidth'
const LAYOUT_MODE_KEY = 'windcode.ui.layoutMode'
const DEFAULT_LAYOUT_MODE_KEY = 'windcode.ui.defaultLayoutMode'
const EDITOR_FONT_SIZE_KEY = 'windcode.ui.editorFontSize'

function normalizeSettingsSection(section?: LegacySettingsSection): SettingsSection | undefined {
  if (!section) return undefined
  if (section === 'appearance') return 'general'
  if (section === 'mcp') return 'extensions'
  return section
}

function readStoredTheme(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    if (
      raw === 'system' ||
      raw === 'white' ||
      raw === 'paper' ||
      raw === 'celadon' ||
      raw === 'eyecare' ||
      raw === 'ink' ||
      raw === 'midnight' ||
      raw === 'graphite'
    ) {
      return raw
    }
  } catch {
    // ignore
  }
  return 'system'
}

function readStoredDefaultLayoutMode(): LayoutMode {
  try {
    const raw = localStorage.getItem(DEFAULT_LAYOUT_MODE_KEY)
    if (raw === 'vscode' || raw === 'dsh') return raw
  } catch {
    // ignore
  }
  return 'dsh'
}

function readStoredLayoutMode(): LayoutMode {
  try {
    const raw = localStorage.getItem(LAYOUT_MODE_KEY)
    if (raw === 'vscode' || raw === 'dsh') return raw
  } catch {
    // ignore
  }
  return readStoredDefaultLayoutMode()
}

function readStoredSidebarWidth(): number {
  try {
    const n = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY))
    if (Number.isFinite(n) && n >= 220 && n <= 420) return n
  } catch {
    // ignore
  }
  return 264
}

function readStoredEditorFontSize(): number {
  try {
    const n = Number(localStorage.getItem(EDITOR_FONT_SIZE_KEY))
    if (Number.isFinite(n) && n >= 12 && n <= 20) return n
  } catch {
    // ignore
  }
  return 14
}

interface UIState {
  layoutMode: LayoutMode
  defaultLayoutMode: LayoutMode
  dshSubTab: DshSubTab
  themePreference: ThemePreference
  resolvedTheme: ThemeId
  editorFontSize: number
  sidebarOpen: boolean
  sidebarWidth: number
  commandPaletteOpen: boolean
  workspaceSwitcherOpen: boolean
  settingsOpen: boolean
  settingsSection: SettingsSection
  toasts: ToastMessage[]
  setLayoutMode: (mode: LayoutMode) => void
  setDefaultLayoutMode: (mode: LayoutMode) => void
  setDshSubTab: (tab: DshSubTab) => void
  toggleLayoutMode: () => void
  setThemePreference: (pref: ThemePreference) => void
  setEditorFontSize: (size: number) => void
  syncSystemTheme: () => void
  toggleSidebar: () => void
  setSidebarOpen: (open: boolean) => void
  setSidebarWidth: (width: number) => void
  setCommandPaletteOpen: (open: boolean) => void
  setWorkspaceSwitcherOpen: (open: boolean) => void
  openSettings: (section?: LegacySettingsSection) => void
  closeSettings: () => void
  pushToast: (text: string, tone?: ToastMessage['tone']) => void
  dismissToast: (id: string) => void
}

const initialThemePref = readStoredTheme()
const initialResolved = applyThemeToDocument(initialThemePref)

export const useUIStore = create<UIState>((set, get) => ({
  layoutMode: readStoredLayoutMode(),
  defaultLayoutMode: readStoredDefaultLayoutMode(),
  dshSubTab: 'chat',
  themePreference: initialThemePref,
  resolvedTheme: initialResolved,
  editorFontSize: readStoredEditorFontSize(),
  sidebarOpen: true,
  sidebarWidth: readStoredSidebarWidth(),
  commandPaletteOpen: false,
  workspaceSwitcherOpen: false,
  settingsOpen: false,
  settingsSection: 'general',
  toasts: [],

  setLayoutMode(mode) {
    try {
      localStorage.setItem(LAYOUT_MODE_KEY, mode)
    } catch {
      // ignore
    }
    set({ layoutMode: mode })
  },

  setDefaultLayoutMode(mode) {
    try {
      localStorage.setItem(DEFAULT_LAYOUT_MODE_KEY, mode)
    } catch {
      // ignore
    }
    set({ defaultLayoutMode: mode })
  },

  setDshSubTab(dshSubTab) {
    set({ dshSubTab })
  },

  toggleLayoutMode() {
    const next: LayoutMode = get().layoutMode === 'vscode' ? 'dsh' : 'vscode'
    get().setLayoutMode(next)
  },

  setThemePreference(pref) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, pref)
    } catch {
      // ignore
    }
    const resolved = applyThemeToDocument(pref)
    set({ themePreference: pref, resolvedTheme: resolved })
  },

  setEditorFontSize(size) {
    const clamped = Math.max(12, Math.min(20, Math.round(size)))
    try {
      localStorage.setItem(EDITOR_FONT_SIZE_KEY, String(clamped))
    } catch {
      // ignore
    }
    set({ editorFontSize: clamped })
  },

  syncSystemTheme() {
    if (get().themePreference === 'system') {
      set({ resolvedTheme: applyThemeToDocument('system') })
    }
  },

  toggleSidebar() {
    set(s => ({ sidebarOpen: !s.sidebarOpen }))
  },

  setSidebarOpen(open) {
    set({ sidebarOpen: open })
  },

  setSidebarWidth(width) {
    const clamped = Math.max(220, Math.min(420, Math.round(width)))
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(clamped))
    } catch {
      // ignore
    }
    set({ sidebarWidth: clamped })
  },

  setCommandPaletteOpen(open) {
    set({ commandPaletteOpen: open })
  },

  setWorkspaceSwitcherOpen(open) {
    set({ workspaceSwitcherOpen: open })
  },

  openSettings(section) {
    const normalized = normalizeSettingsSection(section)
    set(s => ({
      settingsOpen: true,
      settingsSection: normalized ?? s.settingsSection,
    }))
  },

  closeSettings() {
    set({ settingsOpen: false })
  },

  pushToast(text, tone = 'info') {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    set(s => ({ toasts: [...s.toasts.slice(-3), { id, tone, text }] }))
    window.setTimeout(() => {
      get().dismissToast(id)
    }, 3600)
  },

  dismissToast(id) {
    set(s => ({ toasts: s.toasts.filter(item => item.id !== id) }))
  },
}))
