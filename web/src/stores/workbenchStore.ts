import { create } from 'zustand'

export type WorkbenchTabId = 'changes' | 'files' | 'terminal' | 'preview' | 'agents' | 'traces'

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

interface WorkbenchState {
  open: boolean
  fullscreen: boolean
  width: number
  activeTab: WorkbenchTabId
  selectedDiffPath: string | null
  selectedFilePath: string | null
  previewUrl: string
  setOpen: (open: boolean) => void
  toggleOpen: () => void
  setFullscreen: (full: boolean) => void
  setWidth: (width: number) => void
  setActiveTab: (tab: WorkbenchTabId) => void
  openDiffFile: (path: string) => void
  openPreviewFile: (path: string) => void
  setPreviewUrl: (url: string) => void
}

export const useWorkbenchStore = create<WorkbenchState>(set => ({
  open: false,
  fullscreen: false,
  width: readWidth(),
  activeTab: 'changes',
  selectedDiffPath: null,
  selectedFilePath: null,
  previewUrl: 'http://127.0.0.1:5173',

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
    set({ activeTab, open: true })
  },

  openDiffFile(path) {
    set({ open: true, activeTab: 'changes', selectedDiffPath: path })
  },

  openPreviewFile(path) {
    set({ open: true, activeTab: 'files', selectedFilePath: path })
  },

  setPreviewUrl(previewUrl) {
    set({ previewUrl })
  },
}))
