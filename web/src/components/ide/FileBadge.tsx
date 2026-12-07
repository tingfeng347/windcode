import { Folder, FolderOpen } from 'lucide-react'

interface BadgeStyle {
  label: string
  color: string
}

const EXT_BADGES: Record<string, BadgeStyle> = {
  ts: { label: 'TS', color: '#3178c6' },
  tsx: { label: '⚛', color: '#38bdf8' },
  js: { label: 'JS', color: '#eab308' },
  jsx: { label: '⚛', color: '#eab308' },
  mjs: { label: 'JS', color: '#eab308' },
  cjs: { label: 'JS', color: '#eab308' },
  py: { label: 'PY', color: '#3b82f6' },
  json: { label: '{}', color: '#ca8a04' },
  md: { label: 'M↓', color: '#5b8def' },
  mdx: { label: 'M↓', color: '#5b8def' },
  yaml: { label: 'YM', color: '#e11d48' },
  yml: { label: 'YM', color: '#e11d48' },
  toml: { label: 'TM', color: '#f97316' },
  css: { label: '#', color: '#0ea5e9' },
  scss: { label: '#', color: '#ec4899' },
  html: { label: '<>', color: '#ea580c' },
  rs: { label: 'RS', color: '#f97316' },
  go: { label: 'GO', color: '#06b6d4' },
  sh: { label: '$_', color: '#16a34a' },
  zsh: { label: '$_', color: '#16a34a' },
  sql: { label: 'DB', color: '#8b5cf6' },
  svg: { label: 'SV', color: '#f59e0b' },
  png: { label: 'IM', color: '#10b981' },
  jpg: { label: 'IM', color: '#10b981' },
  jpeg: { label: 'IM', color: '#10b981' },
  webp: { label: 'IM', color: '#10b981' },
  lock: { label: 'LK', color: '#71717a' },
}

const FOLDER_COLORS: Record<string, string> = {
  src: '#22c55e',
  tests: '#f43f5e',
  test: '#f43f5e',
  docs: '#3b82f6',
  assets: '#f59e0b',
  scripts: '#14b8a6',
  web: '#6366f1',
  desktop: '#8b5cf6',
}

export function FileBadge({
  name,
  kind,
  expanded = false,
}: {
  name: string
  kind: 'dir' | 'file'
  expanded?: boolean
}) {
  if (kind === 'dir') {
    const color = FOLDER_COLORS[name.toLowerCase()] ?? 'var(--text-secondary)'
    return expanded ? (
      <FolderOpen size={15} className="shrink-0" style={{ color }} />
    ) : (
      <Folder size={15} className="shrink-0" style={{ color }} />
    )
  }

  const lower = name.toLowerCase()
  const ext = lower.includes('.') ? lower.split('.').pop() ?? '' : ''
  const badge =
    lower === 'license'
      ? { label: 'LC', color: '#eab308' }
      : lower.startsWith('.git')
        ? { label: 'GT', color: '#f97316' }
        : EXT_BADGES[ext] ?? { label: '•', color: 'var(--text-tertiary)' }

  return (
    <span
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center font-mono text-[9.5px] font-bold tracking-tighter"
      style={{ color: badge.color }}
      aria-hidden="true"
    >
      {badge.label}
    </span>
  )
}
