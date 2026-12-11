import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Check, ChevronRight, Clock3, Copy, Search, WrapText, X } from 'lucide-react'
import { api } from '@/api/client'
import { MarkdownRenderer } from '@/components/markdown/MarkdownRenderer'
import { formatTokens } from '@/lib/format'
import type { SubagentSnapshot, TraceSummary, TranscriptItem } from '@/types'
import {
  buildTrajectoryModel,
  deriveTimelineModel,
  formatTrajectoryDuration,
  matchTrajectorySearch,
  summarizeToolArgs,
  TRAJECTORY_KIND_LABELS,
  type TrajectoryCell,
  type TrajectoryRequestInfo,
  type TrajectoryStatus,
  type TrajectoryTimelineSpan,
  type TrajectoryUsage,
} from './trajectoryModel'
import './trajectory.css'

interface TrajectoryViewProps {
  workspaceId: string
  sessionId: string | null
  items: TranscriptItem[]
  traces: TraceSummary[]
  subagents: SubagentSnapshot[]
  activeRunId: string | null
  onOpenFile?: (path: string, line?: number) => void
}

type DetailTabId = 'overview' | 'preview' | 'input' | 'output' | 'raw' | 'usage' | 'timing'

interface TimelineRange {
  start: number
  end: number
}

type LedgerRow =
  | {
      type: 'cell'
      key: string
      cell: TrajectoryCell
      turnStart: boolean
      hasChildTools: boolean
      hasChildSubtools: boolean
    }
  | {
      type: 'summary'
      key: string
      kind: 'turn' | 'assistant' | 'tool'
      turn: number
      targetId: string
      text: string
    }

function statusLabel(status: TrajectoryStatus): string {
  if (status === 'running') return '等待中'
  if (status === 'error') return '失败'
  return '已完成'
}

function kindTagClass(kind: TrajectoryCell['kind']): string {
  return `dsh-traj-kind-tag is-${kind}`
}

function formatClockTime(ms?: number): string {
  if (ms === undefined || !Number.isFinite(ms)) return '未记录'
  return new Date(ms).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function CodeInspectCard({
  title,
  text,
  wrapped,
  onToggleWrap,
}: {
  title: string
  text: string
  wrapped: boolean
  onToggleWrap: () => void
}) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="dsh-traj-code-card">
      <div className="dsh-traj-code-toolbar">
        <span>{title}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleWrap}
            title="自动换行"
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] hover:bg-[var(--dsw-alias-interactive-bg-hover)] ${
              wrapped ? 'text-[var(--dsw-alias-label-primary)]' : ''
            }`}
          >
            <WrapText size={11} />
            <span>换行</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(text).then(() => {
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1200)
              })
            }}
            title="复制内容"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
          >
            {copied ? <Check size={11} /> : <Copy size={11} />}
            <span>{copied ? '已复制' : '复制'}</span>
          </button>
        </div>
      </div>
      <pre className={`dsh-traj-pre ${wrapped ? 'is-wrapped' : ''}`}>{text}</pre>
    </div>
  )
}

function UsageRows({ label, usage }: { label: string; usage?: TrajectoryUsage }) {
  if (!usage) return null
  return (
    <>
      {usage.input !== undefined && (
        <div className="dsh-traj-overview-row">
          <dt>{label} · 输入</dt>
          <dd>{formatTokens(usage.input)} tok</dd>
        </div>
      )}
      {usage.cacheRead !== undefined && usage.cacheRead > 0 && (
        <div className="dsh-traj-overview-row">
          <dt>{label} · 缓存读取</dt>
          <dd>{formatTokens(usage.cacheRead)} tok</dd>
        </div>
      )}
      {usage.cacheWrite !== undefined && usage.cacheWrite > 0 && (
        <div className="dsh-traj-overview-row">
          <dt>{label} · 缓存写入</dt>
          <dd>{formatTokens(usage.cacheWrite)} tok</dd>
        </div>
      )}
      {usage.output !== undefined && (
        <div className="dsh-traj-overview-row">
          <dt>{label} · 输出</dt>
          <dd>{formatTokens(usage.output)} tok</dd>
        </div>
      )}
    </>
  )
}

export function TrajectoryView({
  workspaceId,
  sessionId,
  items,
  traces,
  subagents,
  activeRunId,
  onOpenFile,
}: TrajectoryViewProps) {
  const [durationMode, setDurationMode] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [collapsedTurns, setCollapsedTurns] = useState<ReadonlySet<number>>(() => new Set())
  const [collapsedAssistants, setCollapsedAssistants] = useState<ReadonlySet<string>>(
    () => new Set(),
  )
  const [collapsedTools, setCollapsedTools] = useState<ReadonlySet<string>>(() => new Set())
  const [selectedCellId, setSelectedCellId] = useState<string | null>(null)
  const [selectedRequestNumber, setSelectedRequestNumber] = useState<number | null>(null)
  const [detailTab, setDetailTab] = useState<DetailTabId>('overview')
  const [wrapLines, setWrapLines] = useState(true)
  const [detailsWidth, setDetailsWidth] = useState<number | null>(null)
  const [timelineRange, setTimelineRange] = useState<TimelineRange | null>(null)
  const [timelineDraft, setTimelineDraft] = useState<TimelineRange | null>(null)
  const [hoverFraction, setHoverFraction] = useState<number | null>(null)
  const [traceEventsByRun, setTraceEventsByRun] = useState<
    Record<string, Record<string, unknown>[]>
  >({})

  const trackRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    anchorVal: number
    moved: boolean
  } | null>(null)
  const resizeRef = useRef<{
    pointerId: number
    startX: number
    startWidth: number
  } | null>(null)
  const rowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map())

  // Reset per-session inspection state when switching sessions
  useEffect(() => {
    setSelectedCellId(null)
    setSelectedRequestNumber(null)
    setTimelineRange(null)
    setTimelineDraft(null)
  }, [sessionId])

  // Lazy-load trace detail events for matched session traces (latest 3)
  useEffect(() => {
    const candidates = (sessionId ? traces.filter(t => t.session_id === sessionId) : traces).slice(
      0,
      3,
    )
    const missing = candidates.filter(t => traceEventsByRun[t.run_id] === undefined)
    if (missing.length === 0) return

    let cancelled = false
    for (const t of missing) {
      void api<{ events?: Record<string, unknown>[] }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/traces/${encodeURIComponent(t.run_id)}`,
      )
        .then(res => {
          if (cancelled || !Array.isArray(res.events)) return
          setTraceEventsByRun(prev => ({ ...prev, [t.run_id]: res.events! }))
        })
        .catch(() => undefined)
    }
    return () => {
      cancelled = true
    }
  }, [workspaceId, sessionId, traces, traceEventsByRun])

  const model = useMemo(
    () =>
      buildTrajectoryModel({
        items,
        traces,
        traceEventsByRun,
        subagents,
        sessionId,
      }),
    [items, traces, traceEventsByRun, subagents, sessionId],
  )

  const timeline = useMemo(
    () => deriveTimelineModel(model.turns, durationMode ? 'duration' : 'sequence'),
    [model.turns, durationMode],
  )

  const searchMatches = useMemo(() => {
    if (!searchQuery.trim()) return null
    const set = new Set<string>()
    for (const cell of model.cells) {
      if (matchTrajectorySearch(cell, searchQuery)) set.add(cell.id)
    }
    return set
  }, [model.cells, searchQuery])

  const activeRange = timelineDraft ?? timelineRange
  const timelineFocusIds = useMemo(() => {
    if (!activeRange) return null
    const set = new Set<string>()
    for (const span of timeline.spans) {
      if (span.end >= activeRange.start && span.start <= activeRange.end) {
        set.add(span.cellId)
      }
    }
    return set
  }, [activeRange, timeline.spans])

  // Collapsible IDs matching DSH toolbar fold actions
  const collapsibleTurnIds = useMemo(
    () => model.turns.filter(t => t.cells.length > 1).map(t => t.turn),
    [model.turns],
  )
  const allTurnsCollapsed =
    collapsibleTurnIds.length > 0 && collapsibleTurnIds.every(t => collapsedTurns.has(t))

  const toolsByAssistant = useMemo(() => {
    const map = new Map<string, TrajectoryCell[]>()
    for (const cell of model.cells) {
      if (cell.kind === 'tool' && cell.parentAssistantId) {
        const list = map.get(cell.parentAssistantId) ?? []
        list.push(cell)
        map.set(cell.parentAssistantId, list)
      }
    }
    return map
  }, [model.cells])

  const subtoolsByTool = useMemo(() => {
    const map = new Map<string, TrajectoryCell[]>()
    for (const cell of model.cells) {
      if (cell.kind === 'subtool' && cell.parentToolId) {
        const list = map.get(cell.parentToolId) ?? []
        list.push(cell)
        map.set(cell.parentToolId, list)
      }
    }
    return map
  }, [model.cells])

  const collapsibleAssistantIds = useMemo(() => Array.from(toolsByAssistant.keys()), [toolsByAssistant])
  const allCallsCollapsed =
    collapsibleAssistantIds.length > 0 &&
    collapsibleAssistantIds.every(id => collapsedAssistants.has(id))

  const collapsibleToolIds = useMemo(() => Array.from(subtoolsByTool.keys()), [subtoolsByTool])
  const allSubCallsCollapsed =
    collapsibleToolIds.length > 0 && collapsibleToolIds.every(id => collapsedTools.has(id))

  const toggleAllTurns = () => {
    setCollapsedTurns(curr => {
      const next = new Set(curr)
      if (allTurnsCollapsed) collapsibleTurnIds.forEach(t => next.delete(t))
      else collapsibleTurnIds.forEach(t => next.add(t))
      return next
    })
  }

  const toggleAllCalls = () => {
    setCollapsedAssistants(curr => {
      const next = new Set(curr)
      if (allCallsCollapsed) collapsibleAssistantIds.forEach(id => next.delete(id))
      else collapsibleAssistantIds.forEach(id => next.add(id))
      return next
    })
  }

  const toggleAllSubCalls = () => {
    setCollapsedTools(curr => {
      const next = new Set(curr)
      if (allSubCallsCollapsed) collapsibleToolIds.forEach(id => next.delete(id))
      else collapsibleToolIds.forEach(id => next.add(id))
      return next
    })
  }

  const toggleTurn = (turn: number) => {
    setCollapsedTurns(curr => {
      const next = new Set(curr)
      if (next.has(turn)) next.delete(turn)
      else next.add(turn)
      return next
    })
  }

  const toggleAssistant = (id: string) => {
    setCollapsedAssistants(curr => {
      const next = new Set(curr)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleTool = (id: string) => {
    setCollapsedTools(curr => {
      const next = new Set(curr)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // Visible rows honoring turn, assistant-call, and subcall fold state
  const ledgerRows = useMemo<LedgerRow[]>(() => {
    const rows: LedgerRow[] = []
    for (const turn of model.turns) {
      const isTurnCollapsed = turn.cells.length > 1 && collapsedTurns.has(turn.turn)
      if (isTurnCollapsed) {
        const first = turn.cells[0]
        rows.push({
          type: 'cell',
          key: first.id,
          cell: first,
          turnStart: true,
          hasChildTools: (toolsByAssistant.get(first.id)?.length ?? 0) > 0,
          hasChildSubtools: (subtoolsByTool.get(first.id)?.length ?? 0) > 0,
        })
        rows.push({
          type: 'summary',
          key: `summary-turn-${turn.turn}`,
          kind: 'turn',
          turn: turn.turn,
          targetId: String(turn.turn),
          text: `${turn.cells.length - 1} 个步骤`,
        })
        continue
      }

      const skippedIds = new Set<string>()
      for (let i = 0; i < turn.cells.length; i += 1) {
        const cell = turn.cells[i]
        if (skippedIds.has(cell.id)) continue

        const childTools = cell.kind === 'message' ? toolsByAssistant.get(cell.id) ?? [] : []
        const childSubtools = cell.kind === 'tool' ? subtoolsByTool.get(cell.id) ?? [] : []

        rows.push({
          type: 'cell',
          key: cell.id,
          cell,
          turnStart: i === 0,
          hasChildTools: childTools.length > 0,
          hasChildSubtools: childSubtools.length > 0,
        })

        if (cell.kind === 'message' && childTools.length > 0 && collapsedAssistants.has(cell.id)) {
          for (const tool of childTools) {
            skippedIds.add(tool.id)
            for (const sub of subtoolsByTool.get(tool.id) ?? []) {
              skippedIds.add(sub.id)
            }
          }
          rows.push({
            type: 'summary',
            key: `summary-assistant-${cell.id}`,
            kind: 'assistant',
            turn: turn.turn,
            targetId: cell.id,
            text: `${childTools.length} 个工具调用`,
          })
          continue
        }

        if (cell.kind === 'tool' && childSubtools.length > 0 && collapsedTools.has(cell.id)) {
          for (const sub of childSubtools) skippedIds.add(sub.id)
          rows.push({
            type: 'summary',
            key: `summary-tool-${cell.id}`,
            kind: 'tool',
            turn: turn.turn,
            targetId: cell.id,
            text: `${childSubtools.length} 个子调用`,
          })
        }
      }
    }
    return rows
  }, [
    model.turns,
    collapsedTurns,
    collapsedAssistants,
    collapsedTools,
    toolsByAssistant,
    subtoolsByTool,
  ])

  const selectedCell = useMemo(
    () => (selectedCellId ? model.cells.find(c => c.id === selectedCellId) : undefined),
    [model.cells, selectedCellId],
  )
  const selectedRequest: TrajectoryRequestInfo | undefined = useMemo(
    () =>
      selectedRequestNumber !== null
        ? model.requests.find(r => r.number === selectedRequestNumber)
        : undefined,
    [model.requests, selectedRequestNumber],
  )

  const selectCell = useCallback((cellId: string) => {
    setSelectedRequestNumber(null)
    setSelectedCellId(cellId)
    setDetailTab('overview')
  }, [])

  const selectRequest = useCallback((reqNum: number) => {
    setSelectedCellId(null)
    setSelectedRequestNumber(reqNum)
    setDetailTab('overview')
  }, [])

  const focusCellInLedger = useCallback(
    (span: TrajectoryTimelineSpan) => {
      selectCell(span.cellId)
      const rowEl = rowRefs.current.get(span.cellId)
      rowEl?.scrollIntoView({ block: 'nearest' })
    },
    [selectCell],
  )

  // Timeline drag / selection handlers
  const trackValueAt = (clientX: number): { fraction: number; value: number } => {
    const el = trackRef.current
    if (!el) return { fraction: 0, value: timeline.start }
    const rect = el.getBoundingClientRect()
    const fraction = rect.width > 0 ? Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) : 0
    const value = timeline.start + fraction * (timeline.end - timeline.start)
    return { fraction, value }
  }

  const handleTrackPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || model.cells.length === 0) return
    if ((e.target as HTMLElement).closest('button')) return
    const { value } = trackValueAt(e.clientX)
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      anchorVal: value,
      moved: false,
    }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const handleTrackPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const { fraction, value } = trackValueAt(e.clientX)
    setHoverFraction(fraction)
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    if (!drag.moved && Math.abs(e.clientX - drag.startX) >= 4) {
      drag.moved = true
    }
    if (drag.moved) {
      setTimelineDraft({
        start: Math.min(drag.anchorVal, value),
        end: Math.max(drag.anchorVal, value),
      })
    }
  }

  const handleTrackPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    dragRef.current = null
    if (drag.moved && timelineDraft) {
      setTimelineRange(timelineDraft)
    } else if (!drag.moved) {
      setTimelineRange(null)
    }
    setTimelineDraft(null)
  }

  const availableTabs = useMemo<Array<{ id: DetailTabId; label: string }>>(() => {
    if (selectedRequest) {
      return [
        { id: 'overview', label: '概述' },
        { id: 'usage', label: '用量' },
        { id: 'timing', label: '计时' },
      ]
    }
    if (!selectedCell) return []
    if (selectedCell.kind === 'tool' || selectedCell.kind === 'subtool') {
      return [
        { id: 'overview', label: '概述' },
        { id: 'input', label: '参数' },
        { id: 'output', label: '结果' },
        { id: 'timing', label: '计时' },
      ]
    }
    if (selectedCell.kind === 'message') {
      return [
        { id: 'overview', label: '概述' },
        { id: 'preview', label: '预览' },
        { id: 'raw', label: '原始内容' },
        ...(selectedCell.usage ? [{ id: 'usage' as const, label: '用量' }] : []),
        { id: 'timing', label: '计时' },
      ]
    }
    return [
      { id: 'overview', label: '概述' },
      { id: 'raw', label: '原始内容' },
    ]
  }, [selectedRequest, selectedCell])

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.some(t => t.id === detailTab)) {
      setDetailTab(availableTabs[0].id)
    }
  }, [availableTabs, detailTab])

  const timelineTotalSpan = Math.max(1, timeline.end - timeline.start)
  const lastTurnNumber = model.turns.at(-1)?.turn ?? null

  return (
    <div className="dsh-traj-root" data-active-run={activeRunId || undefined}>
      {/* Sticky DSH Toolbar */}
      <div className="dsh-traj-toolbar" role="toolbar" aria-label="轨迹工具栏">
        <div className="dsh-traj-toolbar-inner">
          <div className="dsh-traj-actions">
            <button
              type="button"
              className="dsh-traj-toggle"
              aria-label={durationMode ? '使用等宽操作' : '使用实际时长'}
              aria-pressed={durationMode}
              title={durationMode ? '使用等宽操作' : '使用实际时长'}
              onClick={() => {
                setDurationMode(v => !v)
                setTimelineRange(null)
              }}
            >
              <Clock3 size={12} />
              <span>时长</span>
            </button>
            <button
              type="button"
              className="dsh-traj-action"
              aria-label={allTurnsCollapsed ? '展开所有轮次' : '收起所有轮次'}
              aria-pressed={allTurnsCollapsed}
              onClick={toggleAllTurns}
            >
              <span aria-hidden="true">{allTurnsCollapsed ? '⊞' : '⊟'}</span>
              <span>轮次</span>
            </button>
            <button
              type="button"
              className="dsh-traj-action"
              aria-label={allCallsCollapsed ? '展开所有调用' : '收起所有调用'}
              aria-pressed={allCallsCollapsed}
              onClick={toggleAllCalls}
            >
              <span aria-hidden="true">{allCallsCollapsed ? '⊞' : '⊟'}</span>
              <span>调用</span>
            </button>
            <button
              type="button"
              className="dsh-traj-action"
              aria-label={allSubCallsCollapsed ? '展开所有子调用' : '收起所有子调用'}
              aria-pressed={allSubCallsCollapsed}
              onClick={toggleAllSubCalls}
            >
              <span aria-hidden="true">{allSubCallsCollapsed ? '⊞' : '⊟'}</span>
              <span>子调用</span>
            </button>
          </div>

          <div className="dsh-traj-search">
            <Search size={11} />
            <input
              type="search"
              className="dsh-traj-search-input"
              aria-label="搜索轨迹"
              placeholder="搜索"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* 3-Lane Interactive Timeline */}
      <section className="dsh-traj-timeline" aria-label="轨迹时间线">
        <div className="dsh-traj-timeline-plot">
          <div className="dsh-traj-timeline-labels" aria-hidden="true">
            <span>用户</span>
            <span>助手</span>
            <span>工具</span>
          </div>
          <div
            ref={trackRef}
            className="dsh-traj-timeline-track"
            tabIndex={0}
            aria-label="时间线概览；水平拖动可聚焦事件，双击清除范围"
            onKeyDown={e => {
              if (e.key === 'Escape') {
                setTimelineRange(null)
                setTimelineDraft(null)
              }
            }}
            onPointerDown={handleTrackPointerDown}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={handleTrackPointerUp}
            onPointerLeave={() => setHoverFraction(null)}
            onDoubleClick={() => setTimelineRange(null)}
          >
            {timeline.spans.length === 0 ? (
              <div className="dsh-traj-timeline-empty">无计时数据</div>
            ) : (
              <>
                {hoverFraction !== null && timelineDraft === null && (
                  <div
                    className="dsh-traj-timeline-hover"
                    style={{ left: `${hoverFraction * 100}%` }}
                  />
                )}
                {activeRange && (
                  <div
                    className="dsh-traj-timeline-selection"
                    style={{
                      left: `${((activeRange.start - timeline.start) / timelineTotalSpan) * 100}%`,
                      width: `${Math.max(0.5, ((activeRange.end - activeRange.start) / timelineTotalSpan) * 100)}%`,
                    }}
                  />
                )}
                <div className="dsh-traj-timeline-bounds" aria-hidden="true">
                  {timeline.turnBoundaries.map(b => (
                    <span
                      key={b.turn}
                      className="dsh-traj-timeline-bound"
                      style={{ left: `${((b.position - timeline.start) / timelineTotalSpan) * 100}%` }}
                    />
                  ))}
                </div>
                <div className="dsh-traj-timeline-lanes">
                  {timeline.spans.map(span => {
                    const leftPct = ((span.start - timeline.start) / timelineTotalSpan) * 100
                    const widthPct = ((span.end - span.start) / timelineTotalSpan) * 100
                    const isDimmed =
                      (timelineFocusIds !== null && !timelineFocusIds.has(span.cellId)) ||
                      (searchMatches !== null && !searchMatches.has(span.cellId))
                    const isSelected = selectedCellId === span.cellId
                    return (
                      <button
                        key={span.cellId}
                        type="button"
                        className="dsh-traj-timeline-span"
                        data-kind={span.kind}
                        data-error={span.isError || undefined}
                        data-selected={isSelected || undefined}
                        data-dimmed={isDimmed || undefined}
                        title={`${TRAJECTORY_KIND_LABELS[span.kind]} · ${span.label}${
                          span.durationMs !== undefined ? ` (${formatTrajectoryDuration(span.durationMs)})` : ''
                        }`}
                        aria-label={`时间线 ${TRAJECTORY_KIND_LABELS[span.kind]} ${span.label}`}
                        onClick={e => {
                          e.stopPropagation()
                          focusCellInLedger(span)
                        }}
                        style={{
                          top: `${span.lane * 14}px`,
                          left: `${leftPct}%`,
                          width: `max(3px, ${Math.max(0.6, widthPct - 0.15)}%)`,
                        }}
                      />
                    )
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Split Ledger + Resizable Event Details Inspector */}
      <div className="dsh-traj-split">
        <div className="dsh-traj-table-pane">
          {ledgerRows.length === 0 ? (
            <div className="dsh-traj-empty">
              <div>当前会话暂无轨迹记录</div>
              <div className="mt-1 text-[11px] opacity-75">
                发送消息或执行工具后，这里会展示每轮对话、工具调用和 Token 用量详情
              </div>
            </div>
          ) : (
            <table className="dsh-traj-table">
              <colgroup>
                <col className="dsh-traj-col-event" />
                <col className="dsh-traj-col-content" />
              </colgroup>
              <tbody>
                {ledgerRows.map(row => {
                  if (row.type === 'summary') {
                    return (
                      <tr
                        key={row.key}
                        data-collapsed-summary={row.kind}
                        onClick={() => {
                          if (row.kind === 'turn') toggleTurn(row.turn)
                          else if (row.kind === 'assistant') toggleAssistant(row.targetId)
                          else toggleTool(row.targetId)
                        }}
                      >
                        <td className="dsh-traj-event-cell" />
                        <td className="dsh-traj-content-cell">
                          <span className="flex items-center gap-1.5 text-[11.5px]">
                            <span className="font-semibold text-[var(--dsw-alias-label-tertiary)]">
                              …
                            </span>
                            <span>{row.text}</span>
                          </span>
                        </td>
                      </tr>
                    )
                  }

                  const { cell, turnStart, hasChildTools } = row
                  const reqInfo =
                    cell.kind === 'message' && cell.requestNumber !== undefined
                      ? model.requests.find(r => r.number === cell.requestNumber)
                      : undefined
                  const isSelected = selectedCellId === cell.id
                  const isDimmed =
                    (timelineFocusIds !== null && !timelineFocusIds.has(cell.id)) ||
                    (searchMatches !== null && !searchMatches.has(cell.id))
                  const isActiveTurn = cell.turn === lastTurnNumber
                  const toolArgsSummary = summarizeToolArgs(cell.toolArgs)
                  const inlineResult =
                    cell.toolOutput !== undefined && cell.toolOutput.trim()
                      ? cell.toolOutput.trim().replace(/\s+/g, ' ')
                      : cell.kind === 'tool' || cell.kind === 'subtool'
                        ? cell.status === 'running'
                          ? '执行中…'
                          : '无输出'
                        : undefined

                  return (
                    <tr
                      key={row.key}
                      ref={el => {
                        if (el) rowRefs.current.set(cell.id, el)
                        else rowRefs.current.delete(cell.id)
                      }}
                      data-kind={cell.kind}
                      data-turn-start={turnStart || undefined}
                      data-selected={isSelected || undefined}
                      data-dimmed={isDimmed || undefined}
                      onClick={() => selectCell(cell.id)}
                      onDoubleClick={() => {
                        if (cell.kind === 'message' && hasChildTools) {
                          toggleAssistant(cell.id)
                        } else if (turnStart) {
                          toggleTurn(cell.turn)
                        }
                      }}
                    >
                      <td className="dsh-traj-event-cell">
                        {isActiveTurn && <span className="dsh-traj-turn-rail" aria-hidden="true" />}
                        {isSelected && <span className="dsh-traj-sel-rail" aria-hidden="true" />}
                        {reqInfo && (
                          <button
                            type="button"
                            className="dsh-traj-req-dot"
                            aria-label={`请求 #${reqInfo.number}`}
                            title={`请求 #${reqInfo.number}${reqInfo.model ? ` · ${reqInfo.model}` : ''}`}
                            data-active={selectedRequestNumber === reqInfo.number || undefined}
                            data-error={reqInfo.status === 'error' || undefined}
                            onClick={e => {
                              e.stopPropagation()
                              selectRequest(reqInfo.number)
                            }}
                            onDoubleClick={e => e.stopPropagation()}
                          />
                        )}
                        {turnStart && (
                          <span
                            className={`dsh-traj-turn-badge ${isActiveTurn ? 'is-active' : ''}`}
                          >
                            第 {cell.turn} 轮
                          </span>
                        )}
                        <div className="dsh-traj-event-inner">
                          <span className={kindTagClass(cell.kind)}>
                            {TRAJECTORY_KIND_LABELS[cell.kind]}
                          </span>
                        </div>
                      </td>

                      <td className="dsh-traj-content-cell">
                        {cell.kind === 'tool' || cell.kind === 'subtool' ? (
                          <span className="dsh-traj-result-preview">
                            <span className="dsh-traj-tool-req">
                              <span className="dsh-traj-tool-name">{cell.toolName || cell.text}</span>
                              {toolArgsSummary && (
                                <span className="dsh-traj-tool-args">{toolArgsSummary}</span>
                              )}
                            </span>
                            {inlineResult !== undefined && (
                              <span
                                className={`dsh-traj-inline-result ${
                                  cell.isError ? 'is-error' : ''
                                }`}
                              >
                                <span className="dsh-traj-arrow">→</span>
                                <span className="dsh-traj-inline-result-text">{inlineResult}</span>
                              </span>
                            )}
                          </span>
                        ) : (
                          <span
                            className={`dsh-traj-content-text ${
                              cell.toolCallOnly ? 'dsh-traj-tool-only' : ''
                            }`}
                          >
                            {cell.text}
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {(selectedRequest || selectedCell) && (
          <aside
            className="dsh-traj-details"
            aria-label="事件详情"
            style={detailsWidth !== null ? { width: detailsWidth } : undefined}
          >
            <div
              className="dsh-traj-resizer"
              role="separator"
              aria-label="调整事件详情宽度"
              aria-orientation="vertical"
              title="拖动调整宽度；双击恢复默认"
              onDoubleClick={() => setDetailsWidth(null)}
              onPointerDown={e => {
                if (e.button !== 0) return
                const aside = e.currentTarget.parentElement
                if (!aside) return
                resizeRef.current = {
                  pointerId: e.pointerId,
                  startX: e.clientX,
                  startWidth: aside.getBoundingClientRect().width,
                }
                e.currentTarget.setPointerCapture?.(e.pointerId)
                e.preventDefault()
              }}
              onPointerMove={e => {
                const drag = resizeRef.current
                if (!drag || drag.pointerId !== e.pointerId) return
                const next = Math.max(260, Math.min(640, drag.startWidth + (drag.startX - e.clientX)))
                setDetailsWidth(next)
              }}
              onPointerUp={e => {
                if (resizeRef.current?.pointerId === e.pointerId) {
                  resizeRef.current = null
                }
              }}
            />

            <div className="dsh-traj-details-header">
              <div className="dsh-traj-details-title">
                {selectedRequest ? (
                  <>
                    <span className="h-2 w-2 rounded-full bg-[var(--dsw-alias-label-secondary)]" />
                    <span className="font-mono text-[12px] font-medium">
                      请求 #{selectedRequest.number}
                    </span>
                    <span className="dsh-traj-details-location">
                      第 {selectedRequest.turn} 轮 · {selectedRequest.group}
                    </span>
                  </>
                ) : selectedCell ? (
                  <>
                    <span className={kindTagClass(selectedCell.kind)}>
                      {TRAJECTORY_KIND_LABELS[selectedCell.kind]}
                    </span>
                    <span className="dsh-traj-details-location">
                      第 {selectedCell.turn} 轮 · {selectedCell.group}
                    </span>
                  </>
                ) : null}
              </div>
              <button
                type="button"
                className="dsh-traj-details-close"
                aria-label="关闭详情"
                onClick={() => {
                  setSelectedCellId(null)
                  setSelectedRequestNumber(null)
                }}
              >
                <X size={14} />
              </button>
            </div>

            <div className="dsh-traj-detail-tabs" role="tablist" aria-label="详情标签">
              {availableTabs.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={detailTab === tab.id}
                  className={`dsh-traj-detail-tab ${detailTab === tab.id ? 'is-active' : ''}`}
                  onClick={() => setDetailTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="dsh-traj-detail-body" role="tabpanel">
              {selectedRequest && (
                <>
                  {detailTab === 'overview' && (
                    <dl className="dsh-traj-overview">
                      <div className="dsh-traj-overview-row">
                        <dt>状态</dt>
                        <dd>{statusLabel(selectedRequest.status)}</dd>
                      </div>
                      {selectedRequest.provider && (
                        <div className="dsh-traj-overview-row">
                          <dt>提供方</dt>
                          <dd>{selectedRequest.provider}</dd>
                        </div>
                      )}
                      {selectedRequest.model && (
                        <div className="dsh-traj-overview-row">
                          <dt>模型</dt>
                          <dd>{selectedRequest.model}</dd>
                        </div>
                      )}
                      <div className="dsh-traj-overview-row">
                        <dt>工具调用</dt>
                        <dd>{selectedRequest.toolCallCount} 次</dd>
                      </div>
                      <div className="dsh-traj-overview-row">
                        <dt>时长</dt>
                        <dd>{formatTrajectoryDuration(selectedRequest.durationMs)}</dd>
                      </div>
                      <UsageRows label="本次请求" usage={selectedRequest.usage} />
                      {selectedRequest.error && (
                        <div className="mt-2 rounded-lg bg-[var(--status-red-soft)] px-2.5 py-1.5 text-[12px] text-[var(--status-red)]">
                          {selectedRequest.error}
                        </div>
                      )}
                    </dl>
                  )}
                  {detailTab === 'usage' && (
                    <dl className="dsh-traj-overview">
                      <UsageRows label="本次请求" usage={selectedRequest.usage} />
                      <UsageRows label="会话累计" usage={selectedRequest.cumulativeUsage} />
                      {!selectedRequest.usage && !selectedRequest.cumulativeUsage && (
                        <div className="text-xs text-[var(--dsw-alias-label-tertiary)]">
                          未报告用量
                        </div>
                      )}
                    </dl>
                  )}
                  {detailTab === 'timing' && (
                    <dl className="dsh-traj-overview">
                      <div className="dsh-traj-overview-row">
                        <dt>开始时间</dt>
                        <dd>{formatClockTime(selectedRequest.startedAt)}</dd>
                      </div>
                      <div className="dsh-traj-overview-row">
                        <dt>结束时间</dt>
                        <dd>{formatClockTime(selectedRequest.completedAt)}</dd>
                      </div>
                      <div className="dsh-traj-overview-row">
                        <dt>总时长</dt>
                        <dd>{formatTrajectoryDuration(selectedRequest.durationMs)}</dd>
                      </div>
                    </dl>
                  )}
                </>
              )}

              {selectedCell && (
                <>
                  {detailTab === 'overview' && (
                    <div>
                      <dl className="dsh-traj-overview">
                        <div className="dsh-traj-overview-row">
                          <dt>状态</dt>
                          <dd>{statusLabel(selectedCell.status)}</dd>
                        </div>
                        {selectedCell.requestNumber !== undefined && (
                          <div className="dsh-traj-overview-row">
                            <dt>来源</dt>
                            <dd>
                              <button
                                type="button"
                                className="dsh-traj-hierarchy-btn"
                                onClick={() => selectRequest(selectedCell.requestNumber!)}
                              >
                                <span>请求 #{selectedCell.requestNumber}</span>
                                <ChevronRight size={11} />
                              </button>
                            </dd>
                          </div>
                        )}
                        {(selectedCell.parentAssistantId || selectedCell.parentToolId) && (
                          <div className="dsh-traj-overview-row">
                            <dt>层级</dt>
                            <dd className="flex flex-wrap justify-end gap-1.5">
                              {selectedCell.parentAssistantId && (
                                <button
                                  type="button"
                                  className="dsh-traj-hierarchy-btn"
                                  onClick={() => selectCell(selectedCell.parentAssistantId!)}
                                >
                                  <span>助手消息</span>
                                  <ChevronRight size={11} />
                                </button>
                              )}
                              {selectedCell.parentToolId && (
                                <button
                                  type="button"
                                  className="dsh-traj-hierarchy-btn"
                                  onClick={() => selectCell(selectedCell.parentToolId!)}
                                >
                                  <span>工具调用</span>
                                  <ChevronRight size={11} />
                                </button>
                              )}
                            </dd>
                          </div>
                        )}
                        <div className="dsh-traj-overview-row">
                          <dt>时长</dt>
                          <dd>{formatTrajectoryDuration(selectedCell.durationMs)}</dd>
                        </div>
                        <UsageRows label="Token" usage={selectedCell.usage} />
                      </dl>

                      {selectedCell.reasoning && (
                        <CodeInspectCard
                          title="思考过程"
                          text={selectedCell.reasoning}
                          wrapped={wrapLines}
                          onToggleWrap={() => setWrapLines(v => !v)}
                        />
                      )}

                      {(selectedCell.kind === 'tool' || selectedCell.kind === 'subtool') && (
                        <>
                          <CodeInspectCard
                            title="参数 JSON"
                            text={JSON.stringify(selectedCell.toolArgs ?? {}, null, 2)}
                            wrapped={wrapLines}
                            onToggleWrap={() => setWrapLines(v => !v)}
                          />
                          {selectedCell.toolOutput !== undefined && (
                            <CodeInspectCard
                              title="输出结果"
                              text={selectedCell.toolOutput}
                              wrapped={wrapLines}
                              onToggleWrap={() => setWrapLines(v => !v)}
                            />
                          )}
                        </>
                      )}

                      {selectedCell.kind !== 'tool' && selectedCell.kind !== 'subtool' && (
                        <CodeInspectCard
                          title="内容摘要"
                          text={selectedCell.text}
                          wrapped={wrapLines}
                          onToggleWrap={() => setWrapLines(v => !v)}
                        />
                      )}
                    </div>
                  )}

                  {detailTab === 'preview' && (
                    <div className="text-[13px] leading-relaxed">
                      <MarkdownRenderer content={selectedCell.text} onOpenFile={onOpenFile} />
                    </div>
                  )}

                  {detailTab === 'input' && (
                    <CodeInspectCard
                      title="参数 JSON"
                      text={JSON.stringify(selectedCell.toolArgs ?? {}, null, 2)}
                      wrapped={wrapLines}
                      onToggleWrap={() => setWrapLines(v => !v)}
                    />
                  )}

                  {detailTab === 'output' && (
                    <CodeInspectCard
                      title="输出结果"
                      text={selectedCell.toolOutput ?? '（无输出）'}
                      wrapped={wrapLines}
                      onToggleWrap={() => setWrapLines(v => !v)}
                    />
                  )}

                  {detailTab === 'raw' && (
                    <CodeInspectCard
                      title="原始内容"
                      text={
                        selectedCell.rawPayload !== undefined
                          ? JSON.stringify(selectedCell.rawPayload, null, 2)
                          : selectedCell.text
                      }
                      wrapped={wrapLines}
                      onToggleWrap={() => setWrapLines(v => !v)}
                    />
                  )}

                  {detailTab === 'usage' && (
                    <dl className="dsh-traj-overview">
                      <UsageRows label="本次" usage={selectedCell.usage} />
                    </dl>
                  )}

                  {detailTab === 'timing' && (
                    <dl className="dsh-traj-overview">
                      <div className="dsh-traj-overview-row">
                        <dt>开始时间</dt>
                        <dd>{formatClockTime(selectedCell.startedAt)}</dd>
                      </div>
                      <div className="dsh-traj-overview-row">
                        <dt>时长</dt>
                        <dd>{formatTrajectoryDuration(selectedCell.durationMs)}</dd>
                      </div>
                    </dl>
                  )}
                </>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}
