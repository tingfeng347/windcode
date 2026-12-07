import { useState } from 'react'
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Loader2,
  Terminal,
} from 'lucide-react'
import type { ToolCallItem } from '@/types'

function summarizeArgs(args: Record<string, unknown>): string {
  const path = args.path ?? args.pattern ?? args.command ?? args.query ?? args.title
  if (typeof path === 'string' && path.trim()) {
    return path.length > 72 ? `${path.slice(0, 72)}...` : path
  }
  const keys = Object.keys(args)
  return keys.length > 0 ? keys.join(', ') : ''
}

function StatusIcon({ status }: { status: ToolCallItem['status'] }) {
  return (
    <span className="inline-grid h-4 w-4 shrink-0 place-items-center">
      {status === 'running' ? (
        <Loader2 size={14} className="animate-spin text-[var(--accent)]" />
      ) : status === 'error' ? (
        <AlertCircle size={14} className="text-[var(--dsw-alias-state-error-primary,var(--status-red))]" />
      ) : (
        <Terminal size={14} className="text-current" />
      )}
    </span>
  )
}

function ToolDetailPanel({ tool }: { tool: ToolCallItem }) {
  return (
    <div className="mt-1.5 ml-1 overflow-hidden rounded-xl border border-[var(--dsw-alias-border-l1,var(--border-subtle))] bg-[var(--dsw-alias-markdown-code-block,var(--surface-code))] font-mono text-[11.5px]">
      <div className="grid max-h-44 grid-cols-[max-content_minmax(0,1fr)] gap-x-3.5 overflow-y-auto px-3.5 py-2.5">
        <span className="select-none text-[var(--dsw-alias-label-caption,var(--text-tertiary))]">
          输入
        </span>
        <pre className="m-0 min-w-0 whitespace-pre-wrap break-words text-[var(--dsw-alias-label-secondary,var(--text-secondary))]">
          {JSON.stringify(tool.arguments, null, 2)}
        </pre>
      </div>
      {tool.progress && (
        <div className="border-t border-[var(--dsw-alias-border-l2,var(--border-strong))] px-3.5 py-2 text-[var(--dsw-alias-label-secondary,var(--text-secondary))]">
          进度：{tool.progress}
        </div>
      )}
      {tool.output !== undefined && (
        <div className="grid max-h-44 grid-cols-[max-content_minmax(0,1fr)] gap-x-3.5 overflow-y-auto border-t border-[var(--dsw-alias-border-l2,var(--border-strong))] px-3.5 py-2.5">
          <span className="select-none text-[var(--dsw-alias-label-caption,var(--text-tertiary))]">
            输出
          </span>
          <pre
            className={`m-0 min-w-0 whitespace-pre-wrap break-words ${
              tool.status === 'error'
                ? 'text-[var(--dsw-alias-state-error-primary,var(--status-red))]'
                : 'text-[var(--dsw-alias-label-primary,var(--text-primary))]'
            }`}
          >
            {tool.output}
          </pre>
        </div>
      )}
    </div>
  )
}

export function ActivityGroup({ tools }: { tools: ToolCallItem[] }) {
  const hasRunning = tools.some(t => t.status === 'running')
  const hasError = tools.some(t => t.status === 'error')
  const isSingle = tools.length === 1
  const [expanded, setExpanded] = useState(isSingle ? hasError : hasRunning || hasError)
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null)

  if (tools.length === 0) return null

  const rowClass =
    'flex w-full items-center gap-1.5 py-0.5 text-left text-[13px] leading-6 text-[var(--dsw-alias-label-tertiary,var(--text-tertiary))] transition-colors hover:text-[var(--dsw-alias-label-secondary,var(--text-secondary))]'

  if (isSingle) {
    const tool = tools[0]
    const argSummary = summarizeArgs(tool.arguments)
    return (
      <div className="min-w-0">
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          aria-expanded={expanded}
          className={rowClass}
        >
          <StatusIcon status={tool.status} />
          <span className="shrink-0 font-medium text-[var(--dsw-alias-label-secondary,var(--text-secondary))]">
            {tool.name}
          </span>
          {argSummary ? (
            <>
              <span
                className="mx-1 h-0.5 w-0.5 shrink-0 rounded-full bg-[var(--dsw-alias-label-caption,var(--text-tertiary))]"
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate font-mono text-[12.5px]">
                {argSummary}
              </span>
            </>
          ) : (
            <span className="flex-1" />
          )}
          {tool.elapsedSeconds !== undefined && tool.elapsedSeconds > 0 && (
            <span className="shrink-0 tabular-nums text-[11.5px] text-[var(--dsw-alias-label-caption,var(--text-tertiary))]">
              {tool.elapsedSeconds.toFixed(1)}s
            </span>
          )}
          {tool.status === 'running' && (
            <span className="shrink-0 text-[11.5px] text-[var(--accent)]">执行中</span>
          )}
          {tool.status === 'error' && (
            <span className="shrink-0 text-[11.5px] text-[var(--dsw-alias-state-error-primary,var(--status-red))]">
              失败
            </span>
          )}
          {expanded ? (
            <ChevronDown size={13} className="shrink-0 opacity-70" />
          ) : (
            <ChevronRight size={13} className="shrink-0 opacity-70" />
          )}
        </button>

        {expanded && <ToolDetailPanel tool={tool} />}
      </div>
    )
  }

  const totalDuration = tools.reduce((acc, item) => acc + (item.elapsedSeconds ?? 0), 0)
  const summaryNames = Array.from(new Set(tools.map(t => t.name)))
    .slice(0, 3)
    .join(' · ')
  const groupStatus: ToolCallItem['status'] = hasRunning
    ? 'running'
    : hasError
      ? 'error'
      : 'done'

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        aria-expanded={expanded}
        className={rowClass}
      >
        <StatusIcon status={groupStatus} />
        <span className="shrink-0 font-medium text-[var(--dsw-alias-label-secondary,var(--text-secondary))]">
          {`${tools.length} 项工具活动`}
        </span>
        {summaryNames ? (
          <>
            <span
              className="mx-1 h-0.5 w-0.5 shrink-0 rounded-full bg-[var(--dsw-alias-label-caption,var(--text-tertiary))]"
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate font-mono text-[12.5px]">
              {summaryNames}
            </span>
          </>
        ) : (
          <span className="flex-1" />
        )}
        {totalDuration > 0 && (
          <span className="shrink-0 tabular-nums text-[11.5px] text-[var(--dsw-alias-label-caption,var(--text-tertiary))]">
            {totalDuration.toFixed(1)}s
          </span>
        )}
        {expanded ? (
          <ChevronDown size={13} className="shrink-0 opacity-70" />
        ) : (
          <ChevronRight size={13} className="shrink-0 opacity-70" />
        )}
      </button>

      {expanded && (
        <div className="mt-1 ml-2 space-y-1 border-l border-[var(--dsw-alias-border-l2,var(--border-strong))] pl-3">
          {tools.map(tool => {
            const isOpen = selectedCallId === tool.callId
            const argSummary = summarizeArgs(tool.arguments)
            return (
              <div key={tool.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedCallId(isOpen ? null : tool.callId)}
                  aria-expanded={isOpen}
                  className={rowClass}
                >
                  <StatusIcon status={tool.status} />
                  <span className="shrink-0 font-mono font-medium text-[var(--dsw-alias-label-secondary,var(--text-secondary))]">
                    {tool.name}
                  </span>
                  {argSummary ? (
                    <>
                      <span
                        className="mx-1 h-0.5 w-0.5 shrink-0 rounded-full bg-[var(--dsw-alias-label-caption,var(--text-tertiary))]"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate font-mono text-[12px]">
                        {argSummary}
                      </span>
                    </>
                  ) : (
                    <span className="flex-1" />
                  )}
                  {tool.status === 'running' && (
                    <span className="shrink-0 text-[11.5px] text-[var(--accent)]">执行中</span>
                  )}
                  {tool.status === 'error' && (
                    <span className="shrink-0 text-[11.5px] text-[var(--dsw-alias-state-error-primary,var(--status-red))]">
                      失败
                    </span>
                  )}
                  {isOpen ? (
                    <ChevronDown size={13} className="shrink-0 opacity-70" />
                  ) : (
                    <ChevronRight size={13} className="shrink-0 opacity-70" />
                  )}
                </button>
                {isOpen && <ToolDetailPanel tool={tool} />}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
