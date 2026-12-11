export type ThemeId =
  | 'white'
  | 'paper'
  | 'celadon'
  | 'eyecare'
  | 'ink'
  | 'midnight'
  | 'graphite'
export type ThemePreference = 'system' | ThemeId

export interface ThemeMeta {
  id: ThemeId
  name: string
  subtitle: string
  appearance: 'light' | 'dark'
  preview: {
    bg: string
    sidebar: string
    surface: string
    accent: string
    text: string
  }
}

export const THEMES: readonly ThemeMeta[] = [
  {
    id: 'white',
    name: '纯白',
    subtitle: 'DSH / VS Code 极简清透',
    appearance: 'light',
    preview: { bg: '#ffffff', sidebar: '#f9fafb', surface: '#ffffff', accent: '#0066cc', text: '#171717' },
  },
  {
    id: 'paper',
    name: '纸墨',
    subtitle: 'Claude 温润阅读',
    appearance: 'light',
    preview: { bg: '#f8f6f1', sidebar: '#f1ede4', surface: '#fdfcf9', accent: '#c96442', text: '#211f1c' },
  },
  {
    id: 'celadon',
    name: '青瓷',
    subtitle: '淡青静谧护眼',
    appearance: 'light',
    preview: { bg: '#f3f7f6', sidebar: '#eaf1ef', surface: '#fafcfc', accent: '#0d7a72', text: '#162422' },
  },
  {
    id: 'eyecare',
    name: '护眼',
    subtitle: '暖纸微黄柔和护眼',
    appearance: 'light',
    preview: { bg: '#f7ebc8', sidebar: '#f1e2b8', surface: '#f7ebc8', accent: '#9c6b1e', text: '#3b3324' },
  },
  {
    id: 'ink',
    name: '墨夜',
    subtitle: 'DSH / VS Code 深邃暗夜',
    appearance: 'dark',
    preview: { bg: '#191a1b', sidebar: '#121314', surface: '#202122', accent: '#3794ff', text: '#bfbfbf' },
  },
  {
    id: 'midnight',
    name: '墨夜蓝',
    subtitle: '深海蓝调专注',
    appearance: 'dark',
    preview: { bg: '#0b1220', sidebar: '#0f182a', surface: '#131f35', accent: '#60a5fa', text: '#e7eefc' },
  },
  {
    id: 'graphite',
    name: '深灰',
    subtitle: '中性暗色工作室',
    appearance: 'dark',
    preview: { bg: '#18181b', sidebar: '#1f1f23', surface: '#242429', accent: '#38bdf8', text: '#f4f4f5' },
  },
] as const

export function resolveThemeId(pref: ThemePreference): ThemeId {
  if (pref !== 'system') return pref
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'ink'
  }
  return 'white'
}

export function isDarkTheme(id: ThemeId): boolean {
  return id === 'ink' || id === 'midnight' || id === 'graphite'
}

function detectPlatform(): string {
  if (typeof window !== 'undefined' && window.desktopHost?.platform) {
    if (window.desktopHost.platform === 'darwin') return 'darwin'
    if (window.desktopHost.platform === 'win32') return 'win32'
    if (window.desktopHost.platform === 'linux') return 'linux'
  }
  if (typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || navigator.userAgent)) {
    return 'darwin'
  }
  return 'web'
}

export function applyThemeToDocument(pref: ThemePreference): ThemeId {
  const resolved = resolveThemeId(pref)
  const dark = isDarkTheme(resolved)
  if (typeof document !== 'undefined') {
    const root = document.documentElement
    root.dataset.theme = resolved
    root.dataset.appearance = dark ? 'dark' : 'light'
    root.dataset.platform = detectPlatform()
    root.style.colorScheme = dark ? 'dark' : 'light'
    if (document.body) {
      if (dark) {
        document.body.setAttribute('data-ds-dark-theme', '')
      } else {
        document.body.removeAttribute('data-ds-dark-theme')
      }
      document.body.setAttribute(
        'data-dvw-palette',
        resolved === 'eyecare' ? 'eyecare' : dark ? 'dark' : 'light',
      )
    }
  }
  return resolved
}

export function getXtermTheme(id: ThemeId) {
  const dark = isDarkTheme(id)
  if (dark) {
    return {
      background: id === 'midnight' ? '#0b1220' : id === 'graphite' ? '#18181b' : '#121314',
      foreground: id === 'ink' ? '#d4d4d4' : '#e5e9f0',
      cursor: '#3794ff',
      selectionBackground: 'rgba(55, 148, 255, 0.28)',
      black: '#1e222a',
      red: '#f87171',
      green: '#4ade80',
      yellow: '#fbbf24',
      blue: '#60a5fa',
      magenta: '#c084fc',
      cyan: '#22d3ee',
      white: '#e5e7eb',
      brightBlack: '#6b7280',
      brightRed: '#fca5a5',
      brightGreen: '#86efac',
      brightYellow: '#fde68a',
      brightBlue: '#93c5fd',
      brightMagenta: '#d8b4fe',
      brightCyan: '#67e8f9',
      brightWhite: '#ffffff',
    }
  }
  return {
    background:
      id === 'paper'
        ? '#fdfcf9'
        : id === 'celadon'
          ? '#fafcfc'
          : id === 'eyecare'
            ? '#f7ebc8'
            : '#ffffff',
    foreground: id === 'eyecare' ? '#3b3324' : '#171717',
    cursor: id === 'eyecare' ? '#9c6b1e' : '#0066cc',
    selectionBackground:
      id === 'eyecare' ? 'rgba(156, 107, 30, 0.2)' : 'rgba(0, 102, 204, 0.18)',
    black: '#171717',
    red: '#dc2626',
    green: '#16a34a',
    yellow: '#ca8a04',
    blue: '#0066cc',
    magenta: '#9333ea',
    cyan: '#0891b2',
    white: '#e5e7eb',
    brightBlack: '#6b7280',
    brightRed: '#ef4444',
    brightGreen: '#22c55e',
    brightYellow: '#eab308',
    brightBlue: '#3b82f6',
    brightMagenta: '#a855f7',
    brightCyan: '#06b6d4',
    brightWhite: '#ffffff',
  }
}
