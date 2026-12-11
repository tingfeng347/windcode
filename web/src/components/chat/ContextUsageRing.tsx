import { Minimize2 } from 'lucide-react'
import { formatTokens } from '@/lib/format'
import type { ContextUsage } from '@/types'

interface ContextUsageRingProps {
  usage: ContextUsage | null
  canCompact: boolean
  onCompact: () => void
}

export function ContextUsageRing({ usage, canCompact, onCompact }: ContextUsageRingProps) {
  if (!usage || !usage.max_tokens) return null
  const ratio = Math.min(1, Math.max(0, usage.used_tokens / usage.max_tokens))
  const percent = Math.round(ratio * 100)
  const radius = 8
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - ratio)
  const strokeColor =
    percent >= 80 ? 'var(--status-red)' : percent >= 65 ? 'var(--status-amber)' : 'var(--accent)'

  return (
    <div className="group relative inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2 py-1 text-[11px] text-[var(--text-secondary)]">
      <svg width="20" height="20" viewBox="0 0 20 20" className="-rotate-90">
        <circle
          cx="10"
          cy="10"
          r={radius}
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth="2.2"
        />
        <circle
          cx="10"
          cy="10"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.2"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
        />
      </svg>
      <span className="tabular-nums font-mono">{percent}%</span>
      {canCompact && (
        <button
          type="button"
          onClick={onCompact}
          title={`压缩上下文 (${formatTokens(usage.used_tokens)} / ${formatTokens(usage.max_tokens)})`}
          className="ml-0.5 rounded p-0.5 text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          <Minimize2 size={11} />
        </button>
      )}
    </div>
  )
}
