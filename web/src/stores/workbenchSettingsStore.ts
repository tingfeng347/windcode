import { create } from 'zustand'
import { useIdeStore } from './ideStore'

export type WorkbenchThemePref = 'dsh' | 'dark' | 'light' | 'eyecare'
export type WorkbenchDiffStyle = 'ribbon' | 'classic'
export type WorkbenchMarkdownView = 'preview' | 'source'
export type WorkbenchReviewMode = 'all' | 'latest' | 'none'
export type WorkbenchDefaultBrowser = 'builtin' | 'system'
export type WorkbenchOpenMode = 'current' | 'floating'
export type CommitDetail = 'concise' | 'standard' | 'detailed'
export type CommitLanguage = 'auto' | 'zh' | 'en'
export type InlineCompletionMode = 'off' | 'manual' | 'auto'

export interface WorkbenchSettingsValues {
  theme: WorkbenchThemePref
  fontSize: number
  minimap: boolean
  gitDiffStyle: WorkbenchDiffStyle
  gitLineBlame: boolean
  markdownView: WorkbenchMarkdownView
  reviewMode: WorkbenchReviewMode
  reviewFollow: boolean
  openMode: WorkbenchOpenMode
  primarySideVisible: boolean
  chatVisible: boolean
  conversationNavigation: boolean
  statusVisible: boolean
  defaultBrowser: WorkbenchDefaultBrowser
  commitDetail: CommitDetail
  commitLanguage: CommitLanguage
  inlineCompletionMode: InlineCompletionMode
}

export interface WorkbenchSettingsState extends WorkbenchSettingsValues {
  setTheme: (value: WorkbenchThemePref) => void
  setFontSize: (value: number) => void
  setMinimap: (value: boolean) => void
  setGitDiffStyle: (value: WorkbenchDiffStyle) => void
  setGitLineBlame: (value: boolean) => void
  setMarkdownView: (value: WorkbenchMarkdownView) => void
  setReviewMode: (value: WorkbenchReviewMode) => void
  setReviewFollow: (value: boolean) => void
  setOpenMode: (value: WorkbenchOpenMode) => void
  resetFloatWindow: () => void
  setPrimarySideVisible: (value: boolean) => void
  setChatVisible: (value: boolean) => void
  setConversationNavigation: (value: boolean) => void
  setStatusVisible: (value: boolean) => void
  setDefaultBrowser: (value: WorkbenchDefaultBrowser) => void
  setCommitDetail: (value: CommitDetail) => void
  setCommitLanguage: (value: CommitLanguage) => void
  setInlineCompletionMode: (value: InlineCompletionMode) => void
}

const STORAGE_KEY = 'windcode.workbench.settings.v1'

const DEFAULT_VALUES: WorkbenchSettingsValues = {
  theme: 'dsh',
  fontSize: 13,
  minimap: true,
  gitDiffStyle: 'ribbon',
  gitLineBlame: true,
  markdownView: 'preview',
  reviewMode: 'latest',
  reviewFollow: true,
  openMode: 'current',
  primarySideVisible: true,
  chatVisible: true,
  conversationNavigation: true,
  statusVisible: true,
  defaultBrowser: 'builtin',
  commitDetail: 'standard',
  commitLanguage: 'auto',
  inlineCompletionMode: 'manual',
}

function readStoredSettings(): WorkbenchSettingsValues {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_VALUES }
    const parsed = JSON.parse(raw) as Partial<WorkbenchSettingsValues>
    return {
      ...DEFAULT_VALUES,
      ...parsed,
      fontSize:
        typeof parsed.fontSize === 'number'
          ? Math.max(11, Math.min(20, Math.round(parsed.fontSize)))
          : DEFAULT_VALUES.fontSize,
    }
  } catch {
    return { ...DEFAULT_VALUES }
  }
}

function persistSettings(state: WorkbenchSettingsValues): void {
  try {
    const payload: WorkbenchSettingsValues = {
      theme: state.theme,
      fontSize: state.fontSize,
      minimap: state.minimap,
      gitDiffStyle: state.gitDiffStyle,
      gitLineBlame: state.gitLineBlame,
      markdownView: state.markdownView,
      reviewMode: state.reviewMode,
      reviewFollow: state.reviewFollow,
      openMode: state.openMode,
      primarySideVisible: state.primarySideVisible,
      chatVisible: state.chatVisible,
      conversationNavigation: state.conversationNavigation,
      statusVisible: state.statusVisible,
      defaultBrowser: state.defaultBrowser,
      commitDetail: state.commitDetail,
      commitLanguage: state.commitLanguage,
      inlineCompletionMode: state.inlineCompletionMode,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // ignore storage errors
  }
}

export const useWorkbenchSettingsStore = create<WorkbenchSettingsState>((set, get) => {
  const initial = readStoredSettings()

  const update = <K extends keyof WorkbenchSettingsValues>(
    key: K,
    value: WorkbenchSettingsValues[K],
  ) => {
    set({ [key]: value } as Partial<WorkbenchSettingsState>)
    persistSettings(get())
  }

  return {
    ...initial,
    setTheme: value => update('theme', value),
    setFontSize: value => update('fontSize', Math.max(11, Math.min(20, Math.round(value)))),
    setMinimap: value => update('minimap', value),
    setGitDiffStyle: value => {
      update('gitDiffStyle', value)
      useIdeStore.getState().setDiffMode(value === 'ribbon' ? 'split' : 'inline')
    },
    setGitLineBlame: value => update('gitLineBlame', value),
    setMarkdownView: value => update('markdownView', value),
    setReviewMode: value => update('reviewMode', value),
    setReviewFollow: value => update('reviewFollow', value),
    setOpenMode: value => update('openMode', value),
    resetFloatWindow: () => {
      try {
        localStorage.removeItem('windcode.workbench.floatWindow')
      } catch {
        // ignore
      }
    },
    setPrimarySideVisible: value => {
      update('primarySideVisible', value)
      useIdeStore.getState().setPrimarySideVisible(value)
    },
    setChatVisible: value => {
      update('chatVisible', value)
      useIdeStore.getState().setChatVisible(value)
    },
    setConversationNavigation: value => update('conversationNavigation', value),
    setStatusVisible: value => update('statusVisible', value),
    setDefaultBrowser: value => update('defaultBrowser', value),
    setCommitDetail: value => update('commitDetail', value),
    setCommitLanguage: value => update('commitLanguage', value),
    setInlineCompletionMode: value => update('inlineCompletionMode', value),
  }
})
