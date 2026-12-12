import { create } from 'zustand'
import { api, jsonBody } from '@/api/client'
import { applyEnvelope, recordsToTranscript, type EventEnvelope } from '@/lib/transcript'
import type {
  ContextUsage,
  PermissionMode,
  QueuedPrompt,
  SessionRecord,
  SessionStateSnapshot,
  SubagentSnapshot,
  TranscriptItem,
} from '@/types'

export interface SessionChatSlice {
  items: TranscriptItem[]
  loaded: boolean
  activeRunId: string | null
  status: string
  contextUsage: ContextUsage | null
  queuedPrompts: QueuedPrompt[]
  subagents: SubagentSnapshot[]
  lastSequence: number
  error: string
}

function emptySlice(): SessionChatSlice {
  return {
    items: [],
    loaded: false,
    activeRunId: null,
    status: 'idle',
    contextUsage: null,
    queuedPrompts: [],
    subagents: [],
    lastSequence: 0,
    error: '',
  }
}

function mergePendingFromSnapshot(
  items: TranscriptItem[],
  snapshot: SessionStateSnapshot,
): TranscriptItem[] {
  let next = [...items]
  for (const raw of snapshot.pending_approvals) {
    next = applyEnvelope(next, { type: 'run.event', run_id: snapshot.run_id, payload: raw })
  }
  for (const raw of snapshot.pending_questions) {
    next = applyEnvelope(next, { type: 'run.event', run_id: snapshot.run_id, payload: raw })
  }
  for (const raw of snapshot.pending_plans) {
    next = applyEnvelope(next, { type: 'run.event', run_id: snapshot.run_id, payload: raw })
  }
  return next
}

interface ChatState {
  bySession: Record<string, SessionChatSlice>
  draftItems: TranscriptItem[]

  getSlice: (sessionId: string | null) => SessionChatSlice
  loadSession: (workspaceId: string, sessionId: string) => Promise<void>
  applySessionEnvelope: (sessionId: string, envelope: EventEnvelope) => void
  applyStateSnapshot: (sessionId: string, snapshot: SessionStateSnapshot) => void
  appendDraftUserMessage: (text: string) => void
  appendPendingUserMessage: (sessionId: string, text: string) => void
  appendNotice: (sessionId: string | null, text: string, tone?: 'info' | 'error') => void
  clearItems: (sessionId: string | null) => void
  promoteDraftToSession: (sessionId: string, runId: string) => void
  respondApproval: (
    workspaceId: string,
    sessionId: string,
    runId: string,
    requestId: string,
    decision: string,
  ) => Promise<void>
  respondQuestions: (
    workspaceId: string,
    sessionId: string,
    runId: string,
    requestId: string,
    answers: Record<string, string>,
  ) => Promise<void>
  respondPlan: (
    workspaceId: string,
    sessionId: string,
    runId: string,
    requestId: string,
    decision: 'approve' | 'revise' | 'reject',
    targetMode?: PermissionMode,
    feedback?: string,
  ) => Promise<void>
  rewindToRecord: (
    workspaceId: string,
    sessionId: string,
    recordId: string,
  ) => Promise<void>
}

export const useChatStore = create<ChatState>((set, get) => ({
  bySession: {},
  draftItems: [],

  getSlice(sessionId) {
    if (!sessionId) {
      return { ...emptySlice(), items: get().draftItems, loaded: true }
    }
    return get().bySession[sessionId] ?? emptySlice()
  },

  async loadSession(workspaceId, sessionId) {
    const contextBeforeLoad = get().bySession[sessionId]?.contextUsage ?? null
    const res = await api<{
      session_id: string
      records: SessionRecord[]
      state?: SessionStateSnapshot
    }>(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/sessions/${encodeURIComponent(sessionId)}`)
    const baseItems = recordsToTranscript(res.records)
    const mergedItems = res.state ? mergePendingFromSnapshot(baseItems, res.state) : baseItems
    let savedContext: ContextUsage | null = null
    for (let index = res.records.length - 1; index >= 0; index--) {
      const { record_type, payload } = res.records[index]
      if (record_type === 'agent_event' && payload.kind === 'context_usage_updated') {
        savedContext = payload as unknown as ContextUsage
        break
      }
    }
    set(s => {
      const prev = s.bySession[sessionId] ?? emptySlice()
      return {
        bySession: {
          ...s.bySession,
          [sessionId]: {
            ...prev,
            items: mergedItems,
            loaded: true,
            activeRunId: res.state?.run_id ?? prev.activeRunId,
            status: res.state?.status ?? prev.status,
            contextUsage: prev.contextUsage !== contextBeforeLoad
              ? prev.contextUsage
              : res.state?.context_usage ?? savedContext,
            queuedPrompts: res.state?.queued_prompts ?? prev.queuedPrompts,
            subagents: res.state?.active_subagents ?? prev.subagents,
          },
        },
      }
    })
  },

  applyStateSnapshot(sessionId, snapshot) {
    set(s => {
      const prev = s.bySession[sessionId] ?? emptySlice()
      return {
        bySession: {
          ...s.bySession,
          [sessionId]: {
            ...prev,
            activeRunId: snapshot.run_id,
            status: snapshot.status,
            contextUsage: snapshot.context_usage ?? prev.contextUsage,
            queuedPrompts: snapshot.queued_prompts,
            subagents: snapshot.active_subagents,
            items: mergePendingFromSnapshot(prev.items, snapshot),
          },
        },
      }
    })
  },

  applySessionEnvelope(sessionId, envelope) {
    set(s => {
      const prev = s.bySession[sessionId] ?? emptySlice()
      const seq =
        typeof envelope.stream_sequence === 'number'
          ? Math.max(prev.lastSequence, envelope.stream_sequence)
          : prev.lastSequence
      const nextItems = applyEnvelope(prev.items, envelope)
      let nextRunId = prev.activeRunId
      let nextStatus = prev.status
      let nextContext = prev.contextUsage
      let nextQueue = prev.queuedPrompts
      let nextSubagents = prev.subagents

      if (envelope.type === 'queue.updated') {
        const qp = envelope.payload.queued_prompts
        if (Array.isArray(qp)) nextQueue = qp as QueuedPrompt[]
      } else if (envelope.type === 'session.status') {
        nextStatus = String(envelope.payload.status ?? nextStatus)
      } else if (envelope.type === 'run.finished') {
        nextRunId = null
        nextStatus = 'idle'
      } else if (envelope.type === 'run.event') {
        const kind = String(envelope.payload.kind ?? '')
        if (kind === 'run_started') {
          nextRunId = envelope.run_id ?? nextRunId
          nextStatus = 'running'
        } else if (kind === 'context_usage_updated') {
          nextContext = envelope.payload as unknown as ContextUsage
        } else if (kind === 'approval_requested') {
          nextStatus = 'waiting_approval'
        } else if (kind === 'user_input_requested') {
          nextStatus = 'waiting_input'
        } else if (kind === 'plan_proposed') {
          nextStatus = 'waiting_plan'
        } else if (kind === 'run_completed' || kind === 'run_failed' || kind === 'run_cancelled') {
          nextRunId = null
          nextStatus = 'idle'
        } else if (kind.startsWith('subagent_')) {
          const sid = String(envelope.payload.subagent_id ?? '')
          if (sid) {
            const idx = nextSubagents.findIndex(item => item.subagent_id === sid)
            const statusMap: Record<string, string> = {
              subagent_queued: 'queued',
              subagent_started: 'running',
              subagent_blocked: 'blocked',
              subagent_completed: 'completed',
              subagent_failed: 'failed',
              subagent_cancelled: 'cancelled',
              subagent_integrated: 'integrated',
              subagent_conflict: 'conflict',
            }
            const existing: SubagentSnapshot =
              idx >= 0
                ? nextSubagents[idx]
                : {
                    subagent_id: sid,
                    task_name: String(envelope.payload.task_name ?? sid),
                    role: String(envelope.payload.role ?? 'worker'),
                    kind: 'read',
                    status: 'running',
                    branch: null,
                    tool_calls: 0,
                    usage: {
                      input_tokens: 0,
                      output_tokens: 0,
                      cache_read_tokens: 0,
                      cache_write_tokens: 0,
                    },
                    recent_activities: [],
                    error_message: null,
                  }
            const activity = envelope.payload.activity ? String(envelope.payload.activity) : null
            const updated: SubagentSnapshot = {
              ...existing,
              status: statusMap[kind] ?? existing.status,
              tool_calls:
                typeof envelope.payload.tool_calls === 'number'
                  ? envelope.payload.tool_calls
                  : existing.tool_calls,
              usage:
                typeof envelope.payload.usage === 'object' && envelope.payload.usage !== null
                  ? (envelope.payload.usage as SubagentSnapshot['usage'])
                  : existing.usage,
              recent_activities:
                activity && activity !== 'model usage'
                  ? [...existing.recent_activities, activity].slice(-5)
                  : existing.recent_activities,
              error_message: envelope.payload.message
                ? String(envelope.payload.message)
                : existing.error_message,
            }
            nextSubagents =
              idx >= 0
                ? nextSubagents.map((item, i) => (i === idx ? updated : item))
                : [...nextSubagents, updated]
          }
        }
      }

      return {
        bySession: {
          ...s.bySession,
          [sessionId]: {
            ...prev,
            items: nextItems,
            lastSequence: seq,
            activeRunId: nextRunId,
            status: nextStatus,
            contextUsage: nextContext,
            queuedPrompts: nextQueue,
            subagents: nextSubagents,
          },
        },
      }
    })
  },

  appendDraftUserMessage(text) {
    set(s => ({
      draftItems: [
        ...s.draftItems,
        { id: `pending-${Date.now()}`, type: 'user', text },
      ],
    }))
  },

  appendPendingUserMessage(sessionId, text) {
    set(s => {
      const prev = s.bySession[sessionId] ?? emptySlice()
      return {
        bySession: {
          ...s.bySession,
          [sessionId]: {
            ...prev,
            items: [...prev.items, { id: `pending-${Date.now()}`, type: 'user', text }],
          },
        },
      }
    })
  },

  appendNotice(sessionId, text, tone = 'info') {
    const notice: TranscriptItem = { id: `notice-${Date.now()}`, type: 'notice', tone, text }
    if (!sessionId) {
      set(s => ({ draftItems: [...s.draftItems, notice] }))
      return
    }
    set(s => {
      const prev = s.bySession[sessionId] ?? emptySlice()
      return {
        bySession: {
          ...s.bySession,
          [sessionId]: { ...prev, items: [...prev.items, notice] },
        },
      }
    })
  },

  clearItems(sessionId) {
    if (!sessionId) {
      set({ draftItems: [] })
      return
    }
    set(s => {
      const prev = s.bySession[sessionId] ?? emptySlice()
      return {
        bySession: {
          ...s.bySession,
          [sessionId]: { ...prev, items: [] },
        },
      }
    })
  },

  promoteDraftToSession(sessionId, runId) {
    set(s => {
      const prev = s.bySession[sessionId] ?? emptySlice()
      return {
        draftItems: [],
        bySession: {
          ...s.bySession,
          [sessionId]: {
            ...prev,
            loaded: true,
            activeRunId: runId,
            status: 'running',
            items: [...prev.items, ...s.draftItems],
          },
        },
      }
    })
  },

  async respondApproval(workspaceId, sessionId, runId, requestId, decision) {
    await api(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/runs/${encodeURIComponent(runId)}/approval`,
      jsonBody('POST', { request_id: requestId, decision }),
    )
    set(s => {
      const prev = s.bySession[sessionId]
      if (!prev) return s
      return {
        bySession: {
          ...s.bySession,
          [sessionId]: {
            ...prev,
            status: 'running',
            items: prev.items.filter(
              item => !(item.type === 'approval' && item.requestId === requestId),
            ),
          },
        },
      }
    })
  },

  async respondQuestions(workspaceId, sessionId, runId, requestId, answers) {
    await api(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/runs/${encodeURIComponent(runId)}/answers`,
      jsonBody('POST', { request_id: requestId, answers }),
    )
    set(s => {
      const prev = s.bySession[sessionId]
      if (!prev) return s
      return {
        bySession: {
          ...s.bySession,
          [sessionId]: {
            ...prev,
            status: 'running',
            items: prev.items.filter(
              item => !(item.type === 'question' && item.requestId === requestId),
            ),
          },
        },
      }
    })
  },

  async respondPlan(workspaceId, sessionId, runId, requestId, decision, targetMode, feedback) {
    await api(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/runs/${encodeURIComponent(runId)}/plan`,
      jsonBody('POST', {
        request_id: requestId,
        decision,
        target_mode: targetMode ?? null,
        feedback: feedback ?? null,
      }),
    )
    set(s => {
      const prev = s.bySession[sessionId]
      if (!prev) return s
      return {
        bySession: {
          ...s.bySession,
          [sessionId]: {
            ...prev,
            status: 'running',
            items: prev.items.filter(
              item => !(item.type === 'plan' && item.requestId === requestId),
            ),
          },
        },
      }
    })
  },

  async rewindToRecord(workspaceId, sessionId, recordId) {
    await api(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/sessions/${encodeURIComponent(sessionId)}/rewind?record_id=${encodeURIComponent(recordId)}`,
      jsonBody('POST'),
    )
    await get().loadSession(workspaceId, sessionId)
  },
}))
