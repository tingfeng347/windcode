import { useState } from 'react'
import { ChevronDown, ChevronRight, Sparkles } from 'lucide-react'

interface ThinkingBlockProps {
  text: string
  streaming?: boolean
}

export function ThinkingBlock({ text, streaming }: ThinkingBlockProps) {
  const [expanded, setExpanded] = useState(false)
  const firstLine = text.split('\n').find(l => l.trim())?.trim() ?? '思考过程'

  return (
    <div className="my-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/60">
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
      >
        <Sparkles
          size={13}
          className={streaming ? 'animate-pulse text-[var(--accent)]' : 'text-[var(--text-tertiary)]'}
        />
        <span className="font-medium text-[var(--text-secondary)]">
          {streaming ? '正在推理...' : '推理过程'}
        </span>
        <span className="min-w-0 flex-1 truncate text-[11px] text-[var(--text-tertiary)]">
          {!expanded ? firstLine : ''}
        </span>
        {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </button>
      {expanded && (
        <div className="border-t border-[var(--border-subtle)] px-3 py-2 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-[var(--text-secondary)]">
          {text}
        </div>
      )}
    </div>
  )
}
