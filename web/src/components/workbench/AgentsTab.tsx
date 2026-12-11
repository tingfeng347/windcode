import { Bot, GitBranch, GitMerge, StopCircle, Wrench } from 'lucide-react'
import { api, jsonBody } from '@/api/client'
import { formatTokens } from '@/lib/format'
import { useUIStore } from '@/stores/uiStore'
import type { SubagentSnapshot } from '@/types'

interface AgentsTabProps {
  workspaceId: string
  runId: string | null
  subagents: SubagentSnapshot[]
}

export function AgentsTab({ workspaceId, runId, subagents }: AgentsTabProps) {
  const pushToast = useUIStore(s => s.pushToast)

  const handleCancel = async (subagentId: string) => {
    if (!runId) return
    try {
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/runs/${encodeURIComponent(runId)}/subagents/${encodeURIComponent(subagentId)}/cancel`,
        jsonBody('POST'),
      )
      pushToast('已请求取消子智能体', 'info')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const handleIntegrate = async (subagentId: string) => {
    if (!runId) return
    try {
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/runs/${encodeURIComponent(runId)}/subagents/${encodeURIComponent(subagentId)}/integrate`,
        jsonBody('POST'),
      )
      pushToast('已完成子智能体 Worktree 集成', 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="dsh-rpanel-subheader">
        <span className="dsh-rpanel-path is-file">子智能体 ({subagents.length})</span>
      </div>

      {subagents.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-[13px] text-[var(--dsw-alias-label-tertiary)]">
          <Bot size={24} className="mb-2 opacity-50" />
          <div>当前会话暂无活动 Subagent / Agent Team 任务</div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
          {subagents.map(agent => {
            const running = agent.status === 'running' || agent.status === 'queued'
            const completed = agent.status === 'completed'
            const totalTokens = agent.usage.input_tokens + agent.usage.output_tokens
            return (
              <div
                key={agent.subagent_id}
                style={{ border: '0.5px solid var(--dsw-alias-border-l3)' }}
                className="rounded-[var(--dsw-radius-md)] bg-[var(--dsw-alias-bg-layer-1)] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-mono text-xs font-semibold text-[var(--dsw-alias-label-primary)]">
                        {agent.task_name}
                      </span>
                      <span className="rounded bg-[var(--dsw-alias-markdown-tag)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--dsw-alias-label-secondary)]">
                        {agent.role}
                      </span>
                    </div>
                    {agent.branch && (
                      <div className="mt-1 flex items-center gap-1 font-mono text-[10px] text-[var(--dsw-alias-label-tertiary)]">
                        <GitBranch size={10} />
                        <span className="truncate">{agent.branch}</span>
                      </div>
                    )}
                  </div>

                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      running
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : completed || agent.status === 'integrated'
                          ? 'bg-[var(--status-green-soft)] text-[var(--status-green)]'
                          : 'bg-[var(--status-red-soft)] text-[var(--status-red)]'
                    }`}
                  >
                    {agent.status}
                  </span>
                </div>

                <div className="mt-2 flex items-center gap-4 text-[11px] text-[var(--dsw-alias-label-secondary)]">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Wrench size={11} /> {agent.tool_calls} 次调用
                  </span>
                  <span className="tabular-nums font-mono">{formatTokens(totalTokens)} tokens</span>
                </div>

                {agent.recent_activities.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {agent.recent_activities.map((act, idx) => (
                      <span
                        key={`${act}-${idx}`}
                        className="rounded bg-[var(--dsw-alias-markdown-tag)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--dsw-alias-label-secondary)]"
                      >
                        {act}
                      </span>
                    ))}
                  </div>
                )}

                {agent.error_message && (
                  <div className="mt-2 rounded-lg bg-[var(--status-red-soft)] px-2 py-1 text-[11px] text-[var(--status-red)]">
                    {agent.error_message}
                  </div>
                )}

                {runId && (running || (completed && agent.kind === 'write')) && (
                  <div
                    className="mt-2.5 flex justify-end gap-1.5 pt-2"
                    style={{ borderTop: '0.5px solid var(--dsw-alias-border-l3)' }}
                  >
                    {running && (
                      <button
                        type="button"
                        onClick={() => void handleCancel(agent.subagent_id)}
                        style={{ border: '0.5px solid var(--dsw-alias-border-l3)' }}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--status-red)] hover:bg-[var(--status-red-soft)]"
                      >
                        <StopCircle size={11} />
                        <span>取消</span>
                      </button>
                    )}
                    {completed && agent.kind === 'write' && (
                      <button
                        type="button"
                        onClick={() => void handleIntegrate(agent.subagent_id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
                      >
                        <GitMerge size={11} />
                        <span>集成改动</span>
                      </button>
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
