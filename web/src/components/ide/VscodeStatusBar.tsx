import { useEffect, useRef, useState } from 'react'
import { Check, Columns3, GitBranch, MessageSquare, Search } from 'lucide-react'
import { useUIStore } from '@/stores/uiStore'
import { isDarkTheme, THEMES, type ThemePreference } from '@/theme/themes'
import type { GitInfo } from '@/types'

interface VscodeStatusBarProps {
  gitInfo: GitInfo | null
  connected: boolean
  activeRunId: string | null
}

const QUICK_THEMES: Array<{
  id: ThemePreference
  title: string
  desc: string
  orbClass: string
}> = [
  { id: 'system', title: '跟随系统', desc: '随系统深浅色自动切换', orbClass: '' },
  { id: 'white', title: '浅色主题', desc: '明亮高对比白昼界面', orbClass: 'light' },
  { id: 'ink', title: '深色主题', desc: '经典深邃护眼夜色', orbClass: 'dark' },
  { id: 'eyecare', title: '护眼主题', desc: '柔和暖黄纸质底色', orbClass: 'eyecare' },
  { id: 'paper', title: '纸墨主题', desc: 'Claude 温润米白编辑感', orbClass: 'light' },
]

export function VscodeStatusBar({
  gitInfo,
  connected,
  activeRunId,
}: VscodeStatusBarProps) {
  const layoutMode = useUIStore(s => s.layoutMode)
  const toggleLayoutMode = useUIStore(s => s.toggleLayoutMode)
  const themePreference = useUIStore(s => s.themePreference)
  const resolvedTheme = useUIStore(s => s.resolvedTheme)
  const setThemePreference = useUIStore(s => s.setThemePreference)
  const setCommandPaletteOpen = useUIStore(s => s.setCommandPaletteOpen)

  const [themeMenuOpen, setThemeMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!themeMenuOpen) return
    const close = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false)
      }
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [themeMenuOpen])

  const orbClass =
    resolvedTheme === 'eyecare'
      ? 'eyecare'
      : isDarkTheme(resolvedTheme)
        ? 'dark'
        : 'light'
  const currentThemeName =
    themePreference === 'system'
      ? '跟随系统'
      : THEMES.find(t => t.id === themePreference)?.name ?? resolvedTheme

  return (
    <footer className="flex h-[28px] shrink-0 items-center justify-between gap-3 px-2.5 text-[11.5px] text-[var(--text-secondary)] select-none">
      <div className="flex min-w-0 items-center gap-3">
        <span className="inline-flex items-center gap-1.5">
          <span
            className={`h-2 w-2 rounded-full ${
              activeRunId
                ? 'animate-pulse bg-[var(--accent)]'
                : connected
                  ? 'bg-[var(--status-green)]'
                  : 'bg-[var(--text-tertiary)]'
            }`}
          />
          <span>{activeRunId ? 'Agent 运行中' : connected ? '已连接' : '离线'}</span>
        </span>

        {gitInfo?.is_git && gitInfo.branch && (
          <span className="inline-flex items-center gap-1 font-mono text-[var(--text-primary)]">
            <GitBranch size={12} />
            <span>{gitInfo.branch}</span>
            {gitInfo.dirty_count > 0 && (
              <span className="rounded bg-[var(--status-amber-soft)] px-1 text-[10px] text-[var(--status-amber)]">
                *{gitInfo.dirty_count}
              </span>
            )}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          title="全局命令与会话检索 (Cmd+K)"
          className="inline-flex h-[22px] items-center gap-1 rounded px-2 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          <Search size={11} />
          <span className="font-mono text-[10.5px]">⌘K</span>
        </button>

        <button
          type="button"
          onClick={toggleLayoutMode}
          title="切换工作台模式 (Cmd/Ctrl+Shift+V)"
          className="inline-flex h-[22px] items-center gap-1.5 rounded px-2 text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
        >
          {layoutMode === 'vscode' ? <MessageSquare size={12} /> : <Columns3 size={12} />}
          <span>{layoutMode === 'vscode' ? 'DSH 模式' : 'VS Code 模式'}</span>
        </button>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setThemeMenuOpen(v => !v)}
            className="inline-flex h-[22px] items-center gap-1.5 rounded px-2 text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <span className={`dvw-theme-orb ${orbClass}`} />
            <span>{currentThemeName}</span>
          </button>

          {themeMenuOpen && (
            <div
              className="absolute right-0 bottom-8 w-56 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-1.5 shadow-[var(--shadow-lg)]"
              style={{ zIndex: 'var(--z-dropdown)' }}
            >
              {QUICK_THEMES.map(item => {
                const selected = themePreference === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setThemePreference(item.id)
                      setThemeMenuOpen(false)
                    }}
                    className="grid w-full grid-cols-[26px_1fr_16px] items-center rounded-lg px-2 py-1.5 text-left hover:bg-[var(--surface-hover)]"
                  >
                    <span
                      className={`h-4 w-4 rounded border border-[var(--border-strong)] ${
                        item.orbClass === 'dark'
                          ? 'bg-[#191a1b]'
                          : item.orbClass === 'eyecare'
                            ? 'bg-[#f7ebc8]'
                            : item.orbClass === 'light'
                              ? 'bg-white'
                              : 'bg-[linear-gradient(135deg,#191a1b_0_50%,#fff_50%)]'
                      }`}
                    />
                    <span className="min-w-0">
                      <strong className="block text-xs font-medium text-[var(--text-primary)]">
                        {item.title}
                      </strong>
                      <small className="block truncate text-[10.5px] text-[var(--text-tertiary)]">
                        {item.desc}
                      </small>
                    </span>
                    {selected && <Check size={13} className="text-[var(--accent)]" />}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </footer>
  )
}
