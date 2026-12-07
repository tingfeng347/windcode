import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  CircleAlert,
  Code2,
  Copy,
  FolderPlus,
  RotateCcw,
  Shield,
  Wrench,
} from 'lucide-react'
import { WindcodeLogo } from '@/components/common/WindcodeLogo'
import { MarkdownRenderer } from '@/components/markdown/MarkdownRenderer'
import { getDesktopHost } from '@/lib/desktopHost'
import { formatTokens } from '@/lib/format'
import { groupTranscriptItems } from '@/lib/transcript'
import type { PermissionMode, QueuedPrompt, TranscriptItem } from '@/types'
import { ActivityGroup } from './ActivityGroup'
import { AskUserQuestionCard } from './AskUserQuestionCard'
import { PermissionDialog } from './PermissionDialog'
import { PlanModePreview } from './PlanModePreview'
import { ThinkingBlock } from './ThinkingBlock'
import { TurnChangeCard } from './TurnChangeCard'

interface MessageListProps {
  hasWorkspace: boolean
  items: TranscriptItem[]
  activeRunId: string | null
  queuedPrompts: QueuedPrompt[]
  latestTraceTokens?: number | null
  onAddWorkspace: (path: string) => Promise<void>
  onSuggestion: (prompt: string) => void
  onApproval: (requestId: string, decision: string) => void
  onQuestions: (requestId: string, answers: Record<string, string>) => void
  onPlanDecision: (
    requestId: string,
    decision: 'approve' | 'revise' | 'reject',
    targetMode?: PermissionMode,
    feedback?: string,
  ) => void
  onRewind: (recordId: string) => void
  onOpenFile?: (path: string, line?: number) => void
}

const SUGGESTIONS: Array<[string, typeof Code2, string, string]> = [
  ['分析这个项目的架构与核心模块，给出可执行的重构或优化建议', Code2, '分析项目架构', '梳理模块边界与依赖'],
  ['检查当前 Git 变更与未提交改动，指出潜在风险', Shield, '审阅当前变更', '检查 Diff 与边界条件'],
  ['运行测试套件并定位修复失败项', Wrench, '运行并修复测试', '执行验证并总结结果'],
]

function EmptyWorkspaceHero({ onAdd }: { onAdd: (path: string) => Promise<void> }) {
  const [path, setPath] = useState('')
  const [error, setError] = useState('')
  const host = getDesktopHost()

  const handleBrowse = async () => {
    const picked = await host.pickDirectory()
    if (picked) {
      try {
        await onAdd(picked)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    }
  }

  return (
    <div className="mx-auto flex h-full max-w-lg flex-col items-center justify-center px-6 text-center">
      <WindcodeLogo className="mb-4 h-12 w-12" />
      <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
        打开一个代码工作区
      </h1>
      <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
        输入本地项目路径或通过原生选择器打开目录，即可开始编码协作。
      </p>
      <form
        onSubmit={e => {
          e.preventDefault()
          if (!path.trim()) return
          setError('')
          void onAdd(path.trim()).catch(err => setError(err instanceof Error ? err.message : String(err)))
        }}
        className="mt-5 flex w-full gap-2"
      >
        <input
          value={path}
          onChange={e => setPath(e.target.value)}
          placeholder="/path/to/your/project"
          className="min-w-0 flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
        >
          <FolderPlus size={14} />
          <span>打开</span>
        </button>
        {host.isDesktop && (
          <button
            type="button"
            onClick={() => void handleBrowse()}
            className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            浏览...
          </button>
        )}
      </form>
      {error && <p className="mt-2 text-xs text-[var(--status-red)]">{error}</p>}
    </div>
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1200)
        })
      }}
      title="复制内容"
      className="rounded-md p-1 text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
    >
      {copied ? <Check size={12} className="text-[var(--status-green)]" /> : <Copy size={12} />}
    </button>
  )
}

function formatMsgTime(iso?: string): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function MessageList({
  hasWorkspace,
  items,
  activeRunId,
  queuedPrompts,
  latestTraceTokens,
  onAddWorkspace,
  onSuggestion,
  onApproval,
  onQuestions,
  onPlanDecision,
  onRewind,
  onOpenFile,
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const displayItems = useMemo(() => groupTranscriptItems(items), [items])
  const lastAssistantId = useMemo(() => {
    for (let i = displayItems.length - 1; i >= 0; i -= 1) {
      if (displayItems[i].type === 'assistant') return displayItems[i].id
    }
    return null
  }, [displayItems])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [displayItems.length, queuedPrompts.length])

  if (!hasWorkspace) {
    return (
      <section className="min-h-0 flex-1 overflow-y-auto">
        <EmptyWorkspaceHero onAdd={onAddWorkspace} />
      </section>
    )
  }

  return (
    <section className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-4">
        {displayItems.length === 0 && (
          <div className="flex flex-col items-center py-12 text-center">
            <WindcodeLogo className="mb-4 h-12 w-12" />
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              今天想一起构建什么？
            </h1>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              Pi 极简内核驱动 · 支持 Plan 审批、Worktree 隔离子代理、实时 Diff 审阅与中途 Steer 纠偏
            </p>
            <div className="mt-6 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-3">
              {SUGGESTIONS.map(([prompt, Icon, title, desc]) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => onSuggestion(prompt)}
                  className="group flex flex-col items-start rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3.5 text-left transition-all hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:shadow-[var(--shadow-sm)]"
                >
                  <Icon
                    size={16}
                    className="mb-2 text-[var(--accent)] transition-transform group-hover:scale-105"
                  />
                  <div className="text-xs font-medium text-[var(--text-primary)]">{title}</div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">{desc}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {displayItems.map(item => {
          if (item.type === 'user') {
            const msgTime = formatMsgTime(item.createdAt)
            return (
              <div key={item.id} className="group flex flex-col items-end">
                <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-[var(--dsw-specific-bubble)] px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-[var(--dsw-alias-label-primary)]">
                  {item.text}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--dsw-alias-label-tertiary)] opacity-0 transition-opacity group-hover:opacity-100">
                  {msgTime && <span className="tabular-nums">{msgTime}</span>}
                  <CopyButton text={item.text} />
                  {item.recordId && !activeRunId && (
                    <button
                      type="button"
                      onClick={() => onRewind(item.recordId!)}
                      title="回退到此消息"
                      className="rounded-md p-1 text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                </div>
              </div>
            )
          }

          if (item.type === 'assistant') {
            const msgTime = formatMsgTime(item.createdAt)
            const showTok =
              item.id === lastAssistantId &&
              typeof latestTraceTokens === 'number' &&
              latestTraceTokens > 0
            return (
              <article key={item.id} className="group flex items-start gap-3">
                <WindcodeLogo className="mt-0.5 h-7 w-7 shrink-0" />
                <div className="min-w-0 flex-1">
                  <MarkdownRenderer content={item.text} onOpenFile={onOpenFile} />
                  {item.streaming && activeRunId && (
                    <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-[var(--accent)] align-middle" />
                  )}
                  {!item.streaming && (
                    <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[var(--dsw-alias-label-tertiary)] opacity-0 transition-opacity group-hover:opacity-100">
                      <CopyButton text={item.text} />
                      {showTok && (
                        <span className="rounded-md bg-[var(--dsw-alias-bg-module-platform)] px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums">
                          {formatTokens(latestTraceTokens!)} tok
                        </span>
                      )}
                      {msgTime && <span className="tabular-nums">{msgTime}</span>}
                      {item.recordId && !activeRunId && (
                        <button
                          type="button"
                          onClick={() => onRewind(item.recordId!)}
                          title="回退到此轮"
                          className="rounded-md p-1 text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                        >
                          <RotateCcw size={12} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            )
          }

          if (item.type === 'reasoning') {
            return (
              <div key={item.id} className="pl-10">
                <ThinkingBlock text={item.text} streaming={item.streaming} />
              </div>
            )
          }

          if (item.type === 'activity_group') {
            return (
              <div key={item.id} className="pl-10">
                <ActivityGroup tools={item.tools} />
              </div>
            )
          }

          if (item.type === 'approval') {
            return (
              <div key={item.id} className="pl-10">
                <PermissionDialog
                  item={item}
                  onDecision={decision => onApproval(item.requestId, decision)}
                />
              </div>
            )
          }

          if (item.type === 'question') {
            return (
              <div key={item.id} className="pl-10">
                <AskUserQuestionCard
                  item={item}
                  onSubmit={answers => onQuestions(item.requestId, answers)}
                />
              </div>
            )
          }

          if (item.type === 'plan') {
            return (
              <div key={item.id} className="pl-10">
                <PlanModePreview
                  item={item}
                  onDecide={(decision, targetMode, feedback) =>
                    onPlanDecision(item.requestId, decision, targetMode, feedback)
                  }
                />
              </div>
            )
          }

          if (item.type === 'turn_changes') {
            return (
              <div key={item.id} className="pl-10">
                <TurnChangeCard
                  files={item.files}
                  verification={item.verification}
                  status={item.status}
                />
              </div>
            )
          }

          if (item.type === 'notice') {
            return (
              <div key={item.id} className="pl-10">
                <div
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                    item.tone === 'error'
                      ? 'border-[var(--status-red)]/30 bg-[var(--status-red-soft)] text-[var(--status-red)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  <CircleAlert size={14} className="shrink-0" />
                  <span className="whitespace-pre-wrap">{item.text}</span>
                </div>
              </div>
            )
          }

          return null
        })}

        {queuedPrompts.length > 0 && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/70 px-3 py-2 text-xs text-[var(--text-secondary)]">
            <div className="mb-1 text-[11px] font-medium text-[var(--text-tertiary)]">
              排队中 ({queuedPrompts.length})
            </div>
            {queuedPrompts.map(q => (
              <div key={q.id} className="truncate font-mono text-[11.5px]">
                • {q.prompt}
              </div>
            ))}
          </div>
        )}

        <div ref={bottomRef} />
      </div>
    </section>
  )
}
