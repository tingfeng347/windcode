import { create } from 'zustand'

export type WorkbenchTabId = 'files' | 'changes' | 'terminal' | 'agents' | 'traces'

const WIDTH_KEY = 'windcode.workbench.width'

function readWidth(): number {
  try {
    const n = Number(localStorage.getItem(WIDTH_KEY))
    if (Number.isFinite(n) && n >= 320 && n <= 860) return n
  } catch {
    // ignore
  }
  return 480
}

function normalizeTabId(tab: string): WorkbenchTabId {
  if (tab === 'files' || tab === 'changes' || tab === 'terminal' || tab === 'agents' || tab === 'traces') {
    return tab
  }
  return 'files'
}

interface WorkbenchState {
  open: boolean
  fullscreen: boolean
  width: number
  activeTab: WorkbenchTabId
  selectedDiffPath: string | null
  selectedFilePath: string | null
  setOpen: (open: boolean) => void
  toggleOpen: () => void
  setFullscreen: (full: boolean) => void
  setWidth: (width: number) => void
  setActiveTab: (tab: WorkbenchTabId) => void
  openDiffFile: (path: string) => void
  openPreviewFile: (path: string) => void
  clearSelectedFile: () => void
}

export const useWorkbenchStore = create<WorkbenchState>(set => ({
  open: false,
  fullscreen: false,
  width: readWidth(),
  activeTab: 'files',
  selectedDiffPath: null,
  selectedFilePath: null,

  setOpen(open) {
    set({ open, ...(open ? {} : { fullscreen: false }) })
  },

  toggleOpen() {
    set(s => ({ open: !s.open, fullscreen: s.open ? false : s.fullscreen }))
  },

  setFullscreen(fullscreen) {
    set({ fullscreen, open: true })
  },

  setWidth(width) {
    const clamped = Math.max(320, Math.min(860, Math.round(width)))
    try {
      localStorage.setItem(WIDTH_KEY, String(clamped))
    } catch {
      // ignore
    }
    set({ width: clamped })
  },

  setActiveTab(activeTab) {
    set({ activeTab: normalizeTabId(activeTab), open: true })
  },

  openDiffFile(path) {
    set({ open: true, activeTab: 'changes', selectedDiffPath: path })
  },

  openPreviewFile(path) {
    set({ open: true, activeTab: 'files', selectedFilePath: path })
  },

  clearSelectedFile() {
    set({ selectedFilePath: null })
  },
}))
