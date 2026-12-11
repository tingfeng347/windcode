import type {
  PermissionMode,
  SessionRecord,
  ToolCallItem,
  TranscriptItem,
} from '@/types'

export type DisplayItem =
  | TranscriptItem
  | { id: string; type: 'activity_group'; tools: ToolCallItem[] }

export interface EventEnvelope {
  stream_sequence?: number
  type: string
  workspace_id?: string
  session_id?: string | null
  run_id?: string | null
  payload: Record<string, unknown>
}

export function recordsToTranscript(records: SessionRecord[]): TranscriptItem[] {
  const items: TranscriptItem[] = []
  const toolIndexByCallId = new Map<string, number>()

  for (const record of records) {
    if (record.record_type !== 'conversation_message') continue
    const role = String(record.payload.role ?? '')
    const content = record.payload.content
    if (!Array.isArray(content)) continue

    if (role === 'user') {
      const text = content
        .filter((b): b is Record<string, unknown> => typeof b === 'object' && b !== null)
        .filter(b => b.type === 'text')
        .map(b => String(b.text ?? ''))
        .filter(Boolean)
        .join('\n')
      if (text) {
        items.push({
          id: record.record_id,
          recordId: record.record_id,
          type: 'user',
          text,
          createdAt: record.created_at,
        })
      }
      continue
    }

    if (role === 'assistant') {
      const textParts: string[] = []
      const reasoningParts: string[] = []
      const toolCalls: ToolCallItem[] = []
      for (const rawBlock of content) {
        if (typeof rawBlock !== 'object' || rawBlock === null) continue
        const block = rawBlock as Record<string, unknown>
        if (block.type === 'text') {
          textParts.push(String(block.text ?? ''))
        } else if (block.type === 'reasoning') {
          reasoningParts.push(String(block.summary ?? ''))
        } else if (block.type === 'tool_call') {
          const callId = String(block.call_id ?? `${record.record_id}-${toolCalls.length}`)
          toolCalls.push({
            id: `tool-${callId}`,
            type: 'tool',
            callId,
            name: String(block.name ?? 'tool'),
            arguments:
              typeof block.arguments === 'object' && block.arguments !== null
                ? (block.arguments as Record<string, unknown>)
                : {},
            status: 'done',
          })
        }
      }
      if (reasoningParts.join('').trim()) {
        items.push({
          id: `reasoning-${record.record_id}`,
          type: 'reasoning',
          text: reasoningParts.join('\n'),
          streaming: false,
        })
      }
      for (const tool of toolCalls) {
        toolIndexByCallId.set(tool.callId, items.length)
        items.push(tool)
      }
      const text = textParts.join('\n').trim()
      if (text) {
        items.push({
          id: record.record_id,
          recordId: record.record_id,
          type: 'assistant',
          text,
          streaming: false,
          createdAt: record.created_at,
        })
      }
      continue
    }

    if (role === 'tool') {
      for (const rawBlock of content) {
        if (typeof rawBlock !== 'object' || rawBlock === null) continue
        const block = rawBlock as Record<string, unknown>
        if (block.type !== 'tool_result') continue
        const callId = String(block.call_id ?? '')
        const idx = toolIndexByCallId.get(callId)
        if (idx !== undefined) {
          const existing = items[idx]
          if (existing && existing.type === 'tool') {
            items[idx] = {
              ...existing,
              status: block.is_error ? 'error' : 'done',
              output: String(block.content ?? block.output ?? ''),
              artifactRef: block.artifact_ref ? String(block.artifact_ref) : null,
            }
          }
        }
      }
    }
  }
  return items
}

export function applyEnvelope(items: TranscriptItem[], envelope: EventEnvelope): TranscriptItem[] {
  if (envelope.type === 'error') {
    return [
      ...items,
      {
        id: `error-${envelope.stream_sequence ?? Date.now()}`,
        type: 'notice',
        tone: 'error',
        text: String(envelope.payload.message ?? '运行失败'),
      },
    ]
  }
  if (envelope.type === 'run.finished') {
    const prefix = `assistant-${envelope.run_id ?? ''}-`
    return items.map(item =>
      item.type === 'assistant' && item.id.startsWith(prefix)
        ? { ...item, streaming: false }
        : item.type === 'reasoning'
          ? { ...item, streaming: false }
          : item,
    )
  }
  if (envelope.type !== 'run.event') return items

  const payload = envelope.payload
  const kind = String(payload.kind ?? '')
  const id = String(payload.event_id ?? `${kind}-${envelope.stream_sequence ?? Date.now()}`)
  const turn = String(payload.turn ?? 0)
  const runId = envelope.run_id ?? id

  if (kind === 'run_started') {
    const prompt = String(payload.prompt ?? '')
    const duplicate = items.some(
      item => item.type === 'user' && item.text === prompt && item.id.startsWith('pending-'),
    )
    return duplicate ? items : [...items, { id, type: 'user', text: prompt }]
  }

  if (kind === 'steering_injected') {
    const text = String(payload.text ?? '')
    const duplicate = items.some(
      item => item.type === 'user' && item.text === text && item.id.startsWith('pending-'),
    )
    return duplicate ? items : [...items, { id, type: 'user', text }]
  }

  if (kind === 'text_delta') {
    const assistantId = `assistant-${runId}-${turn}`
    const index = items.findIndex(item => item.id === assistantId)
    if (index === -1) {
      const assistant: TranscriptItem = {
        id: assistantId,
        type: 'assistant',
        text: String(payload.text ?? ''),
        streaming: true,
      }
      const settled = items.map(item =>
        item.type === 'assistant' && item.id.startsWith(`assistant-${runId}-`)
          ? { ...item, streaming: false }
          : item.type === 'reasoning'
            ? { ...item, streaming: false }
            : item,
      )
      const reasoningIndex = settled.findIndex(item => item.id === `reasoning-${runId}-${turn}`)
      if (reasoningIndex === -1) return [...settled, assistant]
      return [
        ...settled.slice(0, reasoningIndex + 1),
        assistant,
        ...settled.slice(reasoningIndex + 1),
      ]
    }
    const next = [...items]
    const current = next[index]
    if (current.type === 'assistant') {
      next[index] = { ...current, text: current.text + String(payload.text ?? '') }
    }
    return next
  }

  if (kind === 'reasoning_status') {
    const reasoningId = `reasoning-${runId}-${turn}`
    const index = items.findIndex(item => item.id === reasoningId)
    if (index === -1) {
      const reasoning: TranscriptItem = {
        id: reasoningId,
        type: 'reasoning',
        text: String(payload.status ?? ''),
        streaming: true,
      }
      const assistantIndex = items.findIndex(item => item.id === `assistant-${runId}-${turn}`)
      if (assistantIndex === -1) return [...items, reasoning]
      return [...items.slice(0, assistantIndex), reasoning, ...items.slice(assistantIndex)]
    }
    const next = [...items]
    const current = next[index]
    if (current.type === 'reasoning') {
      next[index] = { ...current, text: current.text + String(payload.status ?? '') }
    }
    return next
  }

  if (kind === 'tool_started') {
    const callId = String(payload.call_id ?? '')
    if (items.some(item => item.type === 'tool' && item.callId === callId)) return items
    return [
      ...items,
      {
        id: `tool-${callId || id}`,
        type: 'tool',
        callId,
        name: String(payload.tool_name ?? 'tool'),
        arguments:
          typeof payload.arguments === 'object' && payload.arguments !== null
            ? (payload.arguments as Record<string, unknown>)
            : {},
        status: 'running',
      },
    ]
  }

  if (kind === 'tool_progress') {
    const callId = String(payload.call_id ?? '')
    return items.map(item =>
      item.type === 'tool' && item.callId === callId
        ? { ...item, progress: String(payload.message ?? '') }
        : item,
    )
  }

  if (kind === 'tool_finished') {
    const callId = String(payload.call_id ?? '')
    const result =
      typeof payload.result === 'object' && payload.result !== null
        ? (payload.result as Record<string, unknown>)
        : {}
    return items.map(item =>
      item.type === 'tool' && item.callId === callId
        ? {
            ...item,
            status: result.is_error ? 'error' : 'done',
            output: String(result.output ?? ''),
            artifactRef: result.artifact_ref ? String(result.artifact_ref) : null,
            elapsedSeconds:
              typeof result.elapsed_seconds === 'number' ? result.elapsed_seconds : undefined,
          }
        : item,
    )
  }

  if (kind === 'approval_requested') {
    const requestId = String(payload.request_id ?? '')
    if (items.some(item => item.type === 'approval' && item.requestId === requestId)) return items
    return [
      ...items,
      {
        id: `approval-${requestId || id}`,
        type: 'approval',
        requestId,
        summary: String(payload.summary ?? ''),
        risk: String(payload.risk ?? 'medium'),
        choices: Array.isArray(payload.choices) ? payload.choices.map(String) : [],
        toolName: payload.tool_name ? String(payload.tool_name) : undefined,
        argumentsSummary: payload.arguments_summary ? String(payload.arguments_summary) : undefined,
        cwd: payload.cwd ? String(payload.cwd) : undefined,
        sandboxBackend: payload.sandbox_backend ? String(payload.sandbox_backend) : undefined,
      },
    ]
  }

  if (kind === 'user_input_requested') {
    const requestId = String(payload.request_id ?? '')
    if (items.some(item => item.type === 'question' && item.requestId === requestId)) return items
    return [
      ...items,
      {
        id: `question-${requestId || id}`,
        type: 'question',
        requestId,
        questions: Array.isArray(payload.questions)
          ? (payload.questions as Record<string, unknown>[])
          : [],
      },
    ]
  }

  if (kind === 'plan_proposed') {
    const requestId = String(payload.request_id ?? '')
    if (items.some(item => item.type === 'plan' && item.requestId === requestId)) return items
    return [
      ...items,
      {
        id: `plan-${requestId || id}`,
        type: 'plan',
        requestId,
        title: String(payload.title ?? '执行计划'),
        planMarkdown: String(payload.plan_markdown ?? ''),
        recommendedMode: (String(payload.recommended_mode ?? 'accept_edits') as PermissionMode),
      },
    ]
  }

  if (kind === 'context_compacted') {
    const before = Number(payload.before_tokens ?? 0)
    const after = Number(payload.after_tokens ?? 0)
    return [
      ...items,
      {
        id,
        type: 'notice',
        tone: 'info',
        text: `上下文已压缩（${before.toLocaleString()} → ${after.toLocaleString()} tokens）`,
      },
    ]
  }

  if (kind === 'run_completed') {
    const res =
      typeof payload.result === 'object' && payload.result !== null
        ? (payload.result as Record<string, unknown>)
        : {}
    const files = Array.isArray(res.changed_files) ? res.changed_files.map(String) : []
    const verification = Array.isArray(res.verification) ? res.verification.map(String) : []
    const status = String(res.status ?? 'completed')
    if (files.length === 0 && verification.length === 0) return items
    return [
      ...items,
      {
        id: `changes-${runId}-${id}`,
        type: 'turn_changes',
        files,
        verification,
        status,
      },
    ]
  }

  if (kind === 'run_failed' || kind === 'run_cancelled') {
    return [
      ...items,
      {
        id,
        type: 'notice',
        tone: kind === 'run_failed' ? 'error' : 'info',
        text: String(payload.message ?? payload.reason ?? '运行已结束'),
      },
    ]
  }

  return items
}

export function groupTranscriptItems(items: TranscriptItem[]): DisplayItem[] {
  const result: DisplayItem[] = []
  let buffer: ToolCallItem[] = []

  const flush = () => {
    if (buffer.length === 0) return
    result.push({
      id: `group-${buffer[0].id}`,
      type: 'activity_group',
      tools: buffer,
    })
    buffer = []
  }

  for (const item of items) {
    if (item.type === 'tool') {
      buffer.push(item)
    } else {
      flush()
      result.push(item)
    }
  }
  flush()
  return result
}
