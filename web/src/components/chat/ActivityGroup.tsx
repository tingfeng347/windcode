import { useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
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

export function ActivityGroup({ tools }: { tools: ToolCallItem[] }) {
  const hasRunning = tools.some(t => t.status === 'running')
  const hasError = tools.some(t => t.status === 'error')
  const [expanded, setExpanded] = useState(hasRunning || hasError)
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null)

  const totalDuration = tools.reduce((acc, item) => acc + (item.elapsedSeconds ?? 0), 0)
  const summaryNames = Array.from(new Set(tools.map(t => t.name))).slice(0, 3).join(' · ')

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] shadow-[var(--shadow-sm)]">
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--surface-hover)]"
      >
        {hasRunning ? (
          <Loader2 size={14} className="shrink-0 animate-spin text-[var(--accent)]" />
        ) : hasError ? (
          <AlertCircle size={14} className="shrink-0 text-[var(--status-red)]" />
        ) : (
          <CheckCircle2 size={14} className="shrink-0 text-[var(--status-green)]" />
        )}
        <span className="font-medium text-[var(--text-primary)]">
          {tools.length === 1 ? tools[0].name : `${tools.length} 项工具活动`}
        </span>
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--text-tertiary)]">
          {tools.length === 1 ? summarizeArgs(tools[0].arguments) : summaryNames}
        </span>
        {totalDuration > 0 && (
          <span className="tabular-nums text-[11px] text-[var(--text-tertiary)]">
            {totalDuration.toFixed(1)}s
          </span>
        )}
        {expanded ? (
          <ChevronDown size={14} className="text-[var(--text-tertiary)]" />
        ) : (
          <ChevronRight size={14} className="text-[var(--text-tertiary)]" />
        )}
      </button>

      {expanded && (
        <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] bg-[var(--surface-canvas)]/50">
          {tools.map(tool => {
            const isOpen = selectedCallId === tool.callId
            return (
              <div key={tool.id} className="text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedCallId(isOpen ? null : tool.callId)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
                >
                  <Terminal size={12} className="shrink-0 text-[var(--text-tertiary)]" />
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {tool.name}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--text-tertiary)]">
                    {summarizeArgs(tool.arguments)}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                      tool.status === 'running'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : tool.status === 'error'
                          ? 'bg-[var(--status-red-soft)] text-[var(--status-red)]'
                          : 'bg-[var(--status-green-soft)] text-[var(--status-green)]'
                    }`}
                  >
                    {tool.status === 'running' ? '执行中' : tool.status === 'error' ? '失败' : '完成'}
                  </span>
                </button>
                {isOpen && (
                  <div className="space-y-2 border-t border-[var(--border-subtle)] bg-[var(--surface-code)] px-3 py-2 font-mono text-[11px]">
                    <div>
                      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                        输入参数
                      </div>
                      <pre className="m-0 max-h-40 overflow-auto whitespace-pre-wrap text-[var(--text-secondary)]">
                        {JSON.stringify(tool.arguments, null, 2)}
                      </pre>
                    </div>
                    {tool.progress && (
                      <div className="text-[var(--text-secondary)]">进度：{tool.progress}</div>
                    )}
                    {tool.output !== undefined && (
                      <div>
                        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                          输出结果
                        </div>
                        <pre className="m-0 max-h-64 overflow-auto whitespace-pre-wrap text-[var(--text-primary)]">
                          {tool.output}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
