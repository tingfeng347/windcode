import type { SubagentSnapshot, TraceSummary, TranscriptItem } from '@/types'

export type TrajectoryCellKind =
  | 'system'
  | 'user'
  | 'context'
  | 'compacted'
  | 'message'
  | 'tool'
  | 'subtool'

export type TrajectoryStatus = 'complete' | 'running' | 'error'

export interface TrajectoryUsage {
  input?: number
  cacheRead?: number
  cacheWrite?: number
  output?: number
}

export interface TrajectoryRequestInfo {
  id: string
  number: number
  turn: number
  step: number
  group: string
  status: TrajectoryStatus
  model?: string
  provider?: string
  startedAt?: number
  completedAt?: number
  durationMs?: number
  usage?: TrajectoryUsage
  cumulativeUsage?: TrajectoryUsage
  toolCallCount: number
  error?: string
  runId?: string
}

export interface TrajectoryCell {
  id: string
  index: number
  turn: number
  step: number
  group: string
  kind: TrajectoryCellKind
  text: string
  reasoning?: string
  toolName?: string
  toolArgs?: Record<string, unknown>
  toolOutput?: string
  progress?: string
  isError?: boolean
  status: TrajectoryStatus
  startedAt?: number
  durationMs?: number
  requestNumber?: number
  usage?: TrajectoryUsage
  parentAssistantId?: string
  parentToolId?: string
  toolCallOnly?: boolean
  rawPayload?: unknown
  sourceKind?: string
}

export interface TrajectoryTurn {
  turn: number
  cells: TrajectoryCell[]
}

export interface TrajectoryTimelineSpan {
  index: number
  cellId: string
  kind: TrajectoryCellKind
  lane: 0 | 1 | 2
  start: number
  end: number
  turn: number
  isError?: boolean
  label: string
  durationMs?: number
  startedAt?: number
}

export interface TrajectoryTimelineModel {
  spans: TrajectoryTimelineSpan[]
  turnBoundaries: Array<{ turn: number; position: number }>
  start: number
  end: number
}

export interface TrajectoryModel {
  turns: TrajectoryTurn[]
  cells: TrajectoryCell[]
  requests: TrajectoryRequestInfo[]
  matchedTraces: TraceSummary[]
}

export const TRAJECTORY_KIND_LABELS: Record<TrajectoryCellKind, string> = {
  system: '系统',
  user: '用户',
  context: '上下文',
  compacted: '已压缩',
  message: '助手',
  tool: '工具',
  subtool: '子工具',
}

function parseTimestampMs(raw?: string | null): number | undefined {
  if (!raw) return undefined
  const ms = Date.parse(raw)
  return Number.isFinite(ms) ? ms : undefined
}

function normalizeUsage(raw?: {
  input_tokens?: number
  output_tokens?: number
  cache_read_tokens?: number
  cache_write_tokens?: number
} | null): TrajectoryUsage | undefined {
  if (!raw) return undefined
  const input = typeof raw.input_tokens === 'number' ? raw.input_tokens : undefined
  const output = typeof raw.output_tokens === 'number' ? raw.output_tokens : undefined
  const cacheRead = typeof raw.cache_read_tokens === 'number' ? raw.cache_read_tokens : undefined
  const cacheWrite = typeof raw.cache_write_tokens === 'number' ? raw.cache_write_tokens : undefined
  if (
    input === undefined &&
    output === undefined &&
    cacheRead === undefined &&
    cacheWrite === undefined
  ) {
    return undefined
  }
  return { input, cacheRead, cacheWrite, output }
}

function addUsage(
  acc: TrajectoryUsage | undefined,
  next: TrajectoryUsage | undefined,
): TrajectoryUsage | undefined {
  if (!next) return acc
  return {
    input: (acc?.input ?? 0) + (next.input ?? 0),
    cacheRead: (acc?.cacheRead ?? 0) + (next.cacheRead ?? 0),
    cacheWrite: (acc?.cacheWrite ?? 0) + (next.cacheWrite ?? 0),
    output: (acc?.output ?? 0) + (next.output ?? 0),
  }
}

export function summarizeToolArgs(args?: Record<string, unknown>): string {
  if (!args) return ''
  const preferred = args.command ?? args.path ?? args.pattern ?? args.query ?? args.title ?? args.url
  if (typeof preferred === 'string' && preferred.trim()) {
    return preferred.trim()
  }
  const entries = Object.entries(args)
  if (entries.length === 0) return ''
  return entries
    .slice(0, 3)
    .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(' ')
}

export function formatTrajectoryDuration(ms?: number): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)}s`
  const mins = Math.floor(ms / 60_000)
  const secs = ((ms % 60_000) / 1000).toFixed(1)
  return `${mins}m ${secs}s`
}

interface BuildTrajectoryModelInput {
  items: TranscriptItem[]
  traces: TraceSummary[]
  traceEventsByRun?: Record<string, Record<string, unknown>[]>
  subagents: SubagentSnapshot[]
  sessionId: string | null
}

export function buildTrajectoryModel({
  items,
  traces,
  traceEventsByRun = {},
  subagents,
  sessionId,
}: BuildTrajectoryModelInput): TrajectoryModel {
  const matchedTraces = (
    sessionId ? traces.filter(t => t.session_id === sessionId) : traces
  ).slice()
  matchedTraces.sort((a, b) => {
    const ta = parseTimestampMs(a.started_at) ?? 0
    const tb = parseTimestampMs(b.started_at) ?? 0
    return ta - tb
  })

  const cells: TrajectoryCell[] = []
  let currentTurn = 0
  let step = 0
  let pendingReasoning: string | null = null
  let currentAssistantCell: TrajectoryCell | null = null
  let lastToolCell: TrajectoryCell | null = null

  const pushCell = (cell: Omit<TrajectoryCell, 'index'>): TrajectoryCell => {
    const full: TrajectoryCell = { ...cell, index: cells.length + 1 }
    cells.push(full)
    return full
  }

  for (const item of items) {
    if (item.type === 'user') {
      if (pendingReasoning) {
        step += 1
        pushCell({
          id: `reasoning-orphan-${cells.length + 1}`,
          turn: Math.max(1, currentTurn),
          step,
          group: `第 ${step} 步`,
          kind: 'message',
          text: '（推理）',
          reasoning: pendingReasoning,
          status: 'complete',
          sourceKind: 'reasoning',
        })
        pendingReasoning = null
      }
      currentTurn += 1
      step = 0
      currentAssistantCell = null
      lastToolCell = null
      pushCell({
        id: item.id,
        turn: currentTurn,
        step: 0,
        group: '消息',
        kind: 'user',
        text: item.text,
        status: 'complete',
        startedAt: parseTimestampMs(item.createdAt),
        rawPayload: item,
        sourceKind: 'user',
      })
      continue
    }

    const turn = Math.max(1, currentTurn)
    if (currentTurn === 0) currentTurn = 1

    if (item.type === 'reasoning') {
      pendingReasoning = pendingReasoning ? `${pendingReasoning}\n${item.text}` : item.text
      continue
    }

    if (item.type === 'assistant') {
      step += 1
      const assistantCell = pushCell({
        id: item.id,
        turn,
        step,
        group: `第 ${step} 步`,
        kind: 'message',
        text: item.text.trim() || '（空响应）',
        reasoning: pendingReasoning ?? undefined,
        status: item.streaming ? 'running' : 'complete',
        startedAt: parseTimestampMs(item.createdAt),
        rawPayload: item,
        sourceKind: 'assistant',
      })
      pendingReasoning = null
      currentAssistantCell = assistantCell
      lastToolCell = null
      continue
    }

    if (item.type === 'tool') {
      if (!currentAssistantCell) {
        step += 1
        currentAssistantCell = pushCell({
          id: `assistant-synth-${item.id}`,
          turn,
          step,
          group: `第 ${step} 步`,
          kind: 'message',
          text: '（仅工具调用）',
          toolCallOnly: true,
          reasoning: pendingReasoning ?? undefined,
          status: item.status === 'running' ? 'running' : 'complete',
          sourceKind: 'assistant',
        })
        pendingReasoning = null
      }
      const toolStatus: TrajectoryStatus =
        item.status === 'running' ? 'running' : item.status === 'error' ? 'error' : 'complete'
      const toolCell = pushCell({
        id: item.id,
        turn,
        step: currentAssistantCell.step,
        group: currentAssistantCell.group,
        kind: 'tool',
        text: item.name,
        toolName: item.name,
        toolArgs: item.arguments,
        toolOutput: item.output,
        progress: item.progress,
        isError: item.status === 'error',
        status: toolStatus,
        durationMs: typeof item.elapsedSeconds === 'number' ? item.elapsedSeconds * 1000 : undefined,
        parentAssistantId: currentAssistantCell.id,
        rawPayload: item,
        sourceKind: 'tool',
      })
      lastToolCell = toolCell
      continue
    }

    if (item.type === 'notice') {
      currentAssistantCell = null
      const isCompacted = item.text.includes('上下文已压缩')
      pushCell({
        id: item.id,
        turn,
        step,
        group: isCompacted ? '压缩' : '通知',
        kind: isCompacted ? 'compacted' : 'context',
        text: item.text,
        isError: item.tone === 'error',
        status: item.tone === 'error' ? 'error' : 'complete',
        rawPayload: item,
        sourceKind: isCompacted ? 'compacted' : 'notice',
      })
      continue
    }

    if (item.type === 'turn_changes') {
      currentAssistantCell = null
      const summary =
        item.files.length > 0
          ? `本轮变更 ${item.files.length} 个文件（${item.files.slice(0, 3).join(', ')}）`
          : `本轮验证状态：${item.status}`
      pushCell({
        id: item.id,
        turn,
        step,
        group: '变更汇总',
        kind: 'context',
        text: summary,
        status: 'complete',
        rawPayload: item,
        sourceKind: 'turn_changes',
      })
      continue
    }

    if (item.type === 'approval') {
      pushCell({
        id: item.id,
        turn,
        step,
        group: '权限审批',
        kind: 'context',
        text: `${item.toolName ? `${item.toolName}: ` : ''}${item.summary}`,
        status: 'complete',
        rawPayload: item,
        sourceKind: 'approval',
      })
      continue
    }

    if (item.type === 'question') {
      pushCell({
        id: item.id,
        turn,
        step,
        group: '用户确认',
        kind: 'context',
        text: `等待确认 ${item.questions.length} 个问题`,
        status: 'complete',
        rawPayload: item,
        sourceKind: 'question',
      })
      continue
    }

    if (item.type === 'plan') {
      pushCell({
        id: item.id,
        turn,
        step,
        group: '计划审阅',
        kind: 'context',
        text: item.title,
        status: 'complete',
        rawPayload: item,
        sourceKind: 'plan',
      })
    }
  }

  if (pendingReasoning) {
    step += 1
    currentAssistantCell = pushCell({
      id: `reasoning-tail-${cells.length + 1}`,
      turn: Math.max(1, currentTurn),
      step,
      group: `第 ${step} 步`,
      kind: 'message',
      text: '（正在推理...）',
      reasoning: pendingReasoning,
      status: 'running',
      sourceKind: 'reasoning',
    })
  }

  // Attach subagent dispatches as subtool cells inside the latest turn
  if (subagents.length > 0) {
    const subTurn = Math.max(1, currentTurn)
    const subStep = Math.max(1, step)
    for (const sub of subagents) {
      const status: TrajectoryStatus =
        sub.status === 'running' || sub.status === 'queued'
          ? 'running'
          : sub.status === 'failed' || Boolean(sub.error_message)
            ? 'error'
            : 'complete'
      pushCell({
        id: `subagent-${sub.subagent_id}`,
        turn: subTurn,
        step: subStep,
        group: currentAssistantCell?.group ?? `第 ${subStep} 步`,
        kind: 'subtool',
        text: sub.role || sub.task_name,
        toolName: sub.role || sub.kind || 'subagent',
        toolArgs: {
          task: sub.task_name,
          kind: sub.kind,
          ...(sub.branch ? { branch: sub.branch } : {}),
          tool_calls: sub.tool_calls,
        },
        toolOutput:
          sub.error_message ||
          (sub.recent_activities.length > 0 ? sub.recent_activities.join('\n') : undefined),
        isError: status === 'error',
        status,
        usage: normalizeUsage(sub.usage),
        parentAssistantId: currentAssistantCell?.id,
        parentToolId: lastToolCell?.id,
        rawPayload: sub,
        sourceKind: 'subagent',
      })
    }
  }

  // Build request ledger from assistant message cells + trace summaries/events
  const assistantCells = cells.filter(c => c.kind === 'message')
  const toolCountsByAssistant = new Map<string, number>()
  for (const cell of cells) {
    if (cell.kind === 'tool' && cell.parentAssistantId) {
      toolCountsByAssistant.set(
        cell.parentAssistantId,
        (toolCountsByAssistant.get(cell.parentAssistantId) ?? 0) + 1,
      )
    }
  }

  // Flatten trace usage snapshots per turn/event if available, or fall back to TraceSummary
  interface TraceStepMeta {
    runId: string
    model?: string
    provider?: string
    usage?: TrajectoryUsage
    startedAt?: number
    completedAt?: number
    durationMs?: number
    status: TrajectoryStatus
    error?: string
  }

  const traceSteps: TraceStepMeta[] = []
  for (const trace of matchedTraces) {
    const events = traceEventsByRun[trace.run_id]
    const traceStart = parseTimestampMs(trace.started_at)
    const traceEnd = parseTimestampMs(trace.ended_at)
    const traceStatus: TrajectoryStatus =
      trace.status === 'failed' ? 'error' : trace.status === 'running' ? 'running' : 'complete'
    const baseModel = trace.models[0]
    const baseProvider = trace.providers?.[0]

    if (events && events.length > 0) {
      const modelByTurn = new Map<number, string>()
      const usageByTurn = new Map<number, TrajectoryUsage>()
      let currentModel = baseModel
      for (const ev of events) {
        const tNum = typeof ev.turn === 'number' ? ev.turn : 1
        const kind = String(ev.kind ?? '')
        if (kind === 'model_started') {
          if (typeof ev.model === 'string' && ev.model) currentModel = ev.model
          if (currentModel) modelByTurn.set(tNum, currentModel)
        } else if (kind === 'usage_updated') {
          const u = normalizeUsage(ev.usage as Parameters<typeof normalizeUsage>[0])
          if (u) {
            usageByTurn.set(tNum, u)
          }
        }
      }
      if (usageByTurn.size > 0) {
        for (const [tNum, usage] of usageByTurn.entries()) {
          traceSteps.push({
            runId: trace.run_id,
            model: modelByTurn.get(tNum) ?? currentModel,
            provider: baseProvider,
            usage,
            startedAt: traceStart,
            completedAt: traceEnd,
            durationMs:
              traceStart !== undefined && traceEnd !== undefined && traceEnd >= traceStart
                ? traceEnd - traceStart
                : undefined,
            status: traceStatus,
            error: trace.error_message ?? undefined,
          })
        }
        continue
      }
    }

    traceSteps.push({
      runId: trace.run_id,
      model: baseModel,
      provider: baseProvider,
      usage: normalizeUsage(trace.usage),
      startedAt: traceStart,
      completedAt: traceEnd,
      durationMs:
        traceStart !== undefined && traceEnd !== undefined && traceEnd >= traceStart
          ? traceEnd - traceStart
          : undefined,
      status: traceStatus,
      error: trace.error_message ?? undefined,
    })
  }

  const requests: TrajectoryRequestInfo[] = []
  let cumulativeUsage: TrajectoryUsage | undefined
  for (let i = 0; i < assistantCells.length; i += 1) {
    const cell = assistantCells[i]
    const reqNum = i + 1
    const meta = traceSteps[i] ?? (i === assistantCells.length - 1 ? traceSteps.at(-1) : undefined)
    const usage = meta?.usage
    cumulativeUsage = addUsage(cumulativeUsage, usage)
    cell.requestNumber = reqNum
    if (usage) cell.usage = usage
    if (cell.durationMs === undefined && meta?.durationMs !== undefined) {
      cell.durationMs = meta.durationMs
    }
    if (cell.startedAt === undefined && meta?.startedAt !== undefined) {
      cell.startedAt = meta.startedAt
    }

    requests.push({
      id: `req-${reqNum}`,
      number: reqNum,
      turn: cell.turn,
      step: cell.step,
      group: cell.group,
      status: cell.status === 'running' ? 'running' : meta?.status ?? cell.status,
      model: meta?.model,
      provider: meta?.provider,
      startedAt: cell.startedAt ?? meta?.startedAt,
      completedAt: meta?.completedAt,
      durationMs: cell.durationMs ?? meta?.durationMs,
      usage,
      cumulativeUsage,
      toolCallCount: toolCountsByAssistant.get(cell.id) ?? 0,
      error: meta?.error,
      runId: meta?.runId,
    })
  }

  // Group cells into turns preserving order
  const turnMap = new Map<number, TrajectoryTurn>()
  for (const cell of cells) {
    let bucket = turnMap.get(cell.turn)
    if (!bucket) {
      bucket = { turn: cell.turn, cells: [] }
      turnMap.set(cell.turn, bucket)
    }
    bucket.cells.push(cell)
  }

  return {
    turns: Array.from(turnMap.values()),
    cells,
    requests,
    matchedTraces,
  }
}

export function cellLane(kind: TrajectoryCellKind): 0 | 1 | 2 {
  if (kind === 'message') return 1
  if (kind === 'tool' || kind === 'subtool') return 2
  return 0
}

export function deriveTimelineModel(
  turns: TrajectoryTurn[],
  mode: 'sequence' | 'duration',
): TrajectoryTimelineModel {
  const flat = turns.flatMap(t => t.cells)
  if (flat.length === 0) {
    return { spans: [], turnBoundaries: [], start: 0, end: 1 }
  }

  const spans: TrajectoryTimelineSpan[] = []
  const turnBoundaries: Array<{ turn: number; position: number }> = []
  let cursor = 0
  let prevTurn: number | null = null

  for (const cell of flat) {
    if (prevTurn !== null && cell.turn !== prevTurn) {
      turnBoundaries.push({ turn: cell.turn, position: cursor })
    }
    prevTurn = cell.turn

    const fallbackWeight =
      cell.kind === 'message' ? 420 : cell.kind === 'tool' || cell.kind === 'subtool' ? 220 : 110
    const weight = mode === 'sequence' ? 1 : Math.max(60, cell.durationMs ?? fallbackWeight)
    const start = cursor
    const end = cursor + weight
    cursor = end

    spans.push({
      index: cell.index,
      cellId: cell.id,
      kind: cell.kind,
      lane: cellLane(cell.kind),
      start,
      end,
      turn: cell.turn,
      isError: cell.isError,
      label:
        cell.kind === 'tool' || cell.kind === 'subtool'
          ? `${cell.toolName ?? cell.text} ${summarizeToolArgs(cell.toolArgs)}`.trim()
          : cell.text,
      durationMs: cell.durationMs,
      startedAt: cell.startedAt,
    })
  }

  return {
    spans,
    turnBoundaries,
    start: 0,
    end: Math.max(1, cursor),
  }
}

export function matchTrajectorySearch(cell: TrajectoryCell, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return true
  const haystack = [
    TRAJECTORY_KIND_LABELS[cell.kind],
    cell.text,
    cell.toolName ?? '',
    cell.toolArgs ? JSON.stringify(cell.toolArgs) : '',
    cell.toolOutput ?? '',
    cell.reasoning ?? '',
    cell.group,
  ]
    .join('\n')
    .toLowerCase()
  return haystack.includes(q)
}
