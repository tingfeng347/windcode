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
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        aria-expanded={expanded}
        className="flex w-full items-center gap-1.5 py-0.5 text-left text-[13px] leading-6 text-[var(--dsw-alias-label-tertiary,var(--text-tertiary))] transition-colors hover:text-[var(--dsw-alias-label-secondary,var(--text-secondary))]"
      >
        <span className="inline-grid h-4 w-4 shrink-0 place-items-center">
          <Sparkles
            size={14}
            className={streaming ? 'animate-pulse text-[var(--accent)]' : 'text-current'}
          />
        </span>
        <span className="shrink-0 font-medium text-[var(--dsw-alias-label-secondary,var(--text-secondary))]">
          {streaming ? '正在推理...' : '思考过程'}
        </span>
        {!expanded && firstLine ? (
          <>
            <span
              className="mx-1 h-0.5 w-0.5 shrink-0 rounded-full bg-[var(--dsw-alias-label-caption,var(--text-tertiary))]"
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate text-[12.5px]">{firstLine}</span>
          </>
        ) : (
          <span className="flex-1" />
        )}
        {expanded ? (
          <ChevronDown size={13} className="shrink-0 opacity-70" />
        ) : (
          <ChevronRight size={13} className="shrink-0 opacity-70" />
        )}
      </button>
      {expanded && (
        <div className="mt-1 ml-2 border-l border-[var(--dsw-alias-border-l2,var(--border-strong))] py-0.5 pl-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-[var(--dsw-alias-label-secondary,var(--text-secondary))]">
          {text}
        </div>
      )}
    </div>
  )
}
