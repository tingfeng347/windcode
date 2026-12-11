import { useState } from 'react'
import { Check, ClipboardList, MessageSquareWarning, X } from 'lucide-react'
import { MarkdownRenderer } from '@/components/markdown/MarkdownRenderer'
import type { PermissionMode, TranscriptItem } from '@/types'

type PlanItem = Extract<TranscriptItem, { type: 'plan' }>

export function PlanModePreview({
  item,
  onDecide,
}: {
  item: PlanItem
  onDecide: (
    decision: 'approve' | 'revise' | 'reject',
    targetMode?: PermissionMode,
    feedback?: string,
  ) => void
}) {
  const [feedback, setFeedback] = useState('')
  const [revising, setRevising] = useState(false)

  return (
    <div className="my-3 overflow-hidden rounded-2xl border border-[var(--accent)]/40 bg-[var(--surface-elevated)] shadow-[var(--shadow-md)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--accent-soft)] px-4 py-2.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <ClipboardList size={16} className="text-[var(--accent)]" />
          <span>{item.title}</span>
        </div>
        <span className="rounded-full bg-[var(--surface-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
          Plan 审阅
        </span>
      </div>

      <div className="max-h-96 overflow-y-auto px-4 py-3">
        <MarkdownRenderer content={item.planMarkdown} />
      </div>

      {revising && (
        <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-4 py-3">
          <textarea
            value={feedback}
            onChange={e => setFeedback(e.target.value)}
            placeholder="说明希望调整或补充的计划细节..."
            rows={2}
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-sidebar)] px-4 py-2.5">
        <button
          type="button"
          onClick={() => onDecide('reject', undefined, '用户拒绝了该计划')}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--status-red-soft)] hover:text-[var(--status-red)]"
        >
          <X size={13} />
          <span>拒绝</span>
        </button>

        {revising ? (
          <button
            type="button"
            onClick={() => onDecide('revise', undefined, feedback.trim() || '请重新完善计划')}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <MessageSquareWarning size={13} />
            <span>提交修改意见</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setRevising(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <MessageSquareWarning size={13} />
            <span>提出修改意见</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onDecide('approve', 'default')}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
        >
          批准并按默认权限执行
        </button>

        <button
          type="button"
          onClick={() => onDecide('approve', item.recommendedMode)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
        >
          <Check size={13} />
          <span>批准并自动接受编辑</span>
        </button>
      </div>
    </div>
  )
}
