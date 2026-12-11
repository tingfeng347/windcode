import { useState, type FormEvent } from 'react'
import { HelpCircle } from 'lucide-react'
import type { TranscriptItem } from '@/types'

type QuestionItem = Extract<TranscriptItem, { type: 'question' }>

export function AskUserQuestionCard({
  item,
  onSubmit,
}: {
  item: QuestionItem
  onSubmit: (answers: Record<string, string>) => void
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({})

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit(answers)
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="my-2.5 space-y-3 rounded-2xl border border-[var(--accent)]/35 bg-[var(--surface-elevated)] p-4 shadow-[var(--shadow-md)]"
    >
      <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
        <HelpCircle size={16} className="text-[var(--accent)]" />
        <span>需要你的确认</span>
      </div>

      {item.questions.map((q, idx) => {
        const id = String(q.id ?? `question_${idx}`)
        const label = String(q.question ?? q.prompt ?? `问题 ${idx + 1}`)
        const options = Array.isArray(q.options) ? q.options.map(String) : []
        const selected = answers[id] ?? ''
        return (
          <div key={id} className="space-y-2">
            <div className="text-xs font-medium text-[var(--text-primary)]">{label}</div>
            {options.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {options.map(opt => {
                  const active = selected === opt
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setAnswers(prev => ({ ...prev, [id]: opt }))}
                      className={`rounded-xl border px-3 py-1.5 text-xs transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                          : 'border-[var(--border-strong)] bg-[var(--surface-canvas)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      {opt}
                    </button>
                  )
                })}
              </div>
            ) : (
              <input
                value={selected}
                onChange={e => setAnswers(prev => ({ ...prev, [id]: e.target.value }))}
                required
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                placeholder="输入回答..."
              />
            )}
          </div>
        )
      })}

      <div className="flex justify-end">
        <button
          type="submit"
          className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
        >
          提交回答
        </button>
      </div>
    </form>
  )
}
