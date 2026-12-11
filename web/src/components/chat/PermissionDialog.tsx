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
  return (
    <div
      data-approval-key={item.requestId}
      className="overflow-hidden rounded-2xl border border-[var(--dsw-alias-state-warn-secondary,var(--status-amber))] bg-[var(--dsw-specific-input-major,var(--surface-elevated))] shadow-[var(--dsw-shadow-lv2,var(--shadow-md))]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--dsw-alias-state-warn-tertiary,var(--status-amber-soft))] px-4 py-2 text-[12.5px] font-medium text-[var(--dsw-alias-state-warn-primary,var(--status-amber))]">
        <div className="flex items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full bg-[var(--dsw-alias-state-warn-primary,var(--status-amber))]"
            aria-hidden="true"
          />
          <span>等待执行授权</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="rounded-full bg-[var(--dsw-alias-bg-layer-1,var(--surface-elevated))]/70 px-2 py-0.5 font-medium">
            风险: {item.risk}
          </span>
          {item.toolName && (
            <span className="rounded-md bg-[var(--dsw-alias-bg-layer-1,var(--surface-elevated))]/70 px-2 py-0.5 font-mono">
              {item.toolName}
            </span>
          )}
          {item.sandboxBackend && (
            <span className="rounded-md bg-[var(--dsw-alias-bg-layer-1,var(--surface-elevated))]/70 px-2 py-0.5">
              沙箱: {item.sandboxBackend}
            </span>
          )}
        </div>
      </div>

      <div className="space-y-2 px-4 pt-3 pb-1">
        <p className="m-0 text-[13.5px] font-medium text-[var(--dsw-alias-label-primary,var(--text-primary))]">
          {item.summary}
        </p>
        {item.argumentsSummary && (
          <pre className="m-0 overflow-x-auto rounded-lg border border-[var(--dsw-alias-border-l1,var(--border-subtle))] bg-[var(--dsw-alias-markdown-code-block,var(--surface-code))] px-3 py-2 font-mono text-[12px] text-[var(--dsw-alias-label-secondary,var(--text-secondary))]">
            {item.argumentsSummary}
          </pre>
        )}
        {item.cwd && (
          <div className="font-mono text-[11px] text-[var(--dsw-alias-label-tertiary,var(--text-tertiary))]">
            cwd: {item.cwd}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3">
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
                    ? 'border border-[var(--dsw-alias-border-l2,var(--border-strong))] bg-[var(--dsw-alias-bg-module-platform,var(--surface-subtle))] text-[var(--dsw-alias-label-primary,var(--text-primary))] hover:bg-[var(--dsw-alias-interactive-bg-hover,var(--surface-hover))]'
                    : 'border border-[var(--dsw-alias-border-l2,var(--border-subtle))] text-[var(--dsw-alias-label-secondary,var(--text-secondary))] hover:bg-[var(--dsw-alias-interactive-bg-hover-danger,var(--status-red-soft))] hover:text-[var(--dsw-alias-state-error-primary,var(--status-red))]'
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
