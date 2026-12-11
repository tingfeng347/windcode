import { ShieldAlert } from 'lucide-react'
import type { TranscriptItem } from '@/types'

type ApprovalItem = Extract<TranscriptItem, { type: 'approval' }>

const choiceLabel: Record<string, string> = {
  allow_once: '仅本次允许',
  allow_session: '本会话允许',
  allow_project: '本项目永久允许',
  deny: '拒绝',
  cancel: '取消任务',
}

export function PermissionDialog({
  item,
  onDecision,
}: {
  item: ApprovalItem
  onDecision: (decision: string) => void
}) {
  const riskColor =
    item.risk === 'critical' || item.risk === 'high'
      ? 'bg-[var(--status-red-soft)] text-[var(--status-red)]'
      : item.risk === 'medium'
        ? 'bg-[var(--status-amber-soft)] text-[var(--status-amber)]'
        : 'bg-[var(--accent-soft)] text-[var(--accent)]'

  return (
    <div className="my-2.5 rounded-2xl border border-[var(--status-amber)]/40 bg-[var(--surface-elevated)] p-4 shadow-[var(--shadow-md)]">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-lg bg-[var(--status-amber-soft)] p-2 text-[var(--status-amber)]">
          <ShieldAlert size={18} />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-[var(--text-primary)]">需要执行授权</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${riskColor}`}>
              风险: {item.risk}
            </span>
            {item.toolName && (
              <span className="rounded-md bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                {item.toolName}
              </span>
            )}
            {item.sandboxBackend && (
              <span className="rounded-md bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-tertiary)]">
                沙箱: {item.sandboxBackend}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-primary)]">{item.summary}</p>
          {item.argumentsSummary && (
            <pre className="m-0 overflow-x-auto rounded-lg bg-[var(--surface-code)] p-2 font-mono text-[11px] text-[var(--text-secondary)]">
              {item.argumentsSummary}
            </pre>
          )}
          {item.cwd && (
            <div className="font-mono text-[11px] text-[var(--text-tertiary)]">cwd: {item.cwd}</div>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {item.choices.map(choice => {
          const isAllow = choice.startsWith('allow')
          const isPrimary = choice === 'allow_once'
          return (
            <button
              key={choice}
              type="button"
              onClick={() => onDecision(choice)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                isPrimary
                  ? 'bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]'
                  : isAllow
                    ? 'border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                    : 'border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--status-red-soft)] hover:text-[var(--status-red)]'
              }`}
            >
              {choiceLabel[choice] ?? choice}
            </button>
          )
        })}
      </div>
    </div>
  )
}
