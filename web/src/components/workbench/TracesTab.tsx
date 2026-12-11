import { useEffect, useState } from 'react'
import { Activity, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react'
import { api } from '@/api/client'
import { formatRelativeTime, formatTokens } from '@/lib/format'
import { useSettingsStore } from '@/stores/settingsStore'

export function TracesTab({ workspaceId }: { workspaceId: string }) {
  const traces = useSettingsStore(s => s.traces)
  const fetchTraces = useSettingsStore(s => s.fetchTraces)
  const [expandedRun, setExpandedRun] = useState<string | null>(null)
  const [eventsMap, setEventsMap] = useState<Record<string, Record<string, unknown>[]>>({})
  const [loading, setLoading] = useState(false)

  const refresh = async () => {
    setLoading(true)
    try {
      await fetchTraces(workspaceId)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void fetchTraces(workspaceId)
  }, [workspaceId, fetchTraces])

  const toggleDetail = async (runId: string) => {
    if (expandedRun === runId) {
      setExpandedRun(null)
      return
    }
    setExpandedRun(runId)
    if (!eventsMap[runId]) {
      const res = await api<{ events: Record<string, unknown>[] }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/traces/${encodeURIComponent(runId)}`,
      )
      setEventsMap(prev => ({ ...prev, [runId]: res.events }))
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="dsh-rpanel-subheader">
        <span className="dsh-rpanel-path is-file">运行追踪 ({traces.length})</span>
        <button
          type="button"
          onClick={() => void refresh()}
          title="刷新 Traces"
          aria-label="刷新 Traces"
          className="dsh-rpanel-tool"
        >
          <RefreshCw className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {traces.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-[13px] text-[var(--dsw-alias-label-tertiary)]">
          <Activity size={24} className="mb-2 opacity-50" />
          <div>暂无本地 Trace 记录</div>
        </div>
      ) : (
        <div
          className="min-h-0 flex-1 overflow-y-auto"
          style={{ borderTop: '0 solid transparent' }}
        >
          {traces.map(trace => {
            const isOpen = expandedRun === trace.run_id
            const detail = eventsMap[trace.run_id]
            return (
              <div
                key={trace.run_id}
                className="text-xs"
                style={{ borderBottom: '0.5px solid var(--dsw-alias-border-l3)' }}
              >
                <button
                  type="button"
                  onClick={() => void toggleDetail(trace.run_id)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
                >
                  {isOpen ? (
                    <ChevronDown size={13} className="text-[var(--dsw-alias-label-tertiary)]" />
                  ) : (
                    <ChevronRight size={13} className="text-[var(--dsw-alias-label-tertiary)]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-mono text-[11.5px] font-medium text-[var(--dsw-alias-label-primary)]">
                        {trace.models.join(', ') || trace.run_id.slice(0, 10)}
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                          trace.status === 'completed'
                            ? 'bg-[var(--status-green-soft)] text-[var(--status-green)]'
                            : trace.status === 'failed'
                              ? 'bg-[var(--status-red-soft)] text-[var(--status-red)]'
                              : 'bg-[var(--dsw-alias-markdown-tag)] text-[var(--dsw-alias-label-secondary)]'
                        }`}
                      >
                        {trace.status}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-3 font-mono text-[10.5px] text-[var(--dsw-alias-label-tertiary)]">
                      <span>in {formatTokens(trace.usage.input_tokens)}</span>
                      <span>out {formatTokens(trace.usage.output_tokens)}</span>
                      {trace.usage.cache_read_tokens > 0 && (
                        <span className="text-[var(--status-green)]">
                          cache {formatTokens(trace.usage.cache_read_tokens)}
                        </span>
                      )}
                      <span>{formatRelativeTime(trace.started_at)}</span>
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div
                    className="bg-[var(--dsw-alias-bg-layer-1)] p-2.5"
                    style={{ borderTop: '0.5px solid var(--dsw-alias-border-l3)' }}
                  >
                    {trace.error_message && (
                      <div className="mb-2 rounded-lg bg-[var(--status-red-soft)] px-2 py-1 text-[11px] text-[var(--status-red)]">
                        {trace.error_message}
                      </div>
                    )}
                    {detail ? (
                      <div className="max-h-60 space-y-1 overflow-y-auto font-mono text-[10.5px]">
                        {detail.map((ev, i) => {
                          const kind = String(ev.kind ?? 'event')
                          const detailText =
                            typeof ev.tool_name === 'string' && ev.tool_name
                              ? ev.tool_name
                              : typeof ev.model === 'string' && ev.model
                                ? ev.model
                                : typeof ev.message === 'string' && ev.message
                                  ? ev.message
                                  : ''
                          const elapsed =
                            typeof ev.elapsed_seconds === 'number'
                              ? `${ev.elapsed_seconds.toFixed(2)}s`
                              : null
                          return (
                            <div
                              key={i}
                              className="flex items-center justify-between gap-2 rounded px-1.5 py-0.5 hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
                            >
                              <span className="min-w-0 truncate text-[var(--dsw-alias-label-primary)]">
                                <span>{kind}</span>
                                {detailText && (
                                  <span className="ml-1.5 text-[var(--dsw-alias-label-secondary)]">
                                    {detailText}
                                  </span>
                                )}
                              </span>
                              <span className="shrink-0 text-[var(--dsw-alias-label-tertiary)] tabular-nums">
                                {elapsed ? `${elapsed} · ` : ''}t={String(ev.turn ?? 0)}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="text-[11px] text-[var(--dsw-alias-label-tertiary)]">加载中...</div>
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
