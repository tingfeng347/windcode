import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  AtSign,
  Check,
  ChevronDown,
  CircleStop,
  CornerDownRight,
  Database,
  FileText,
  Gauge,
  ListPlus,
  Plus,
  Shield,
  Slash,
  Sparkles,
} from 'lucide-react'
import { api } from '@/api/client'
import { formatTokens } from '@/lib/format'
import type {
  ContextUsage,
  ExtensionRecord,
  PermissionMode,
  ProviderItem,
  SlashCommand,
  TraceSummary,
} from '@/types'
import './composer.css'

const PERMISSION_META: Record<PermissionMode, { label: string; hint: string }> = {
  default: { label: '标准模式', hint: '修改文件与危险命令需确认' },
  accept_edits: { label: '工作区内修改', hint: '自动允许工作区文件编辑' },
  plan: { label: '计划模式', hint: '只读调研，提交计划审批后再执行' },
  full_access: { label: '完全访问', hint: '自动允许大部分操作' },
}

interface ComposerProps {
  workspaceId: string | null
  prompt: string
  onPromptChange: (value: string) => void
  commands: SlashCommand[]
  skills: ExtensionRecord[]
  model: string
  onModelChange: (value: string) => void
  providers: ProviderItem[]
  permission: PermissionMode
  onPermissionChange: (mode: PermissionMode) => void
  modelReady: boolean
  activeRunId: string | null
  error: string
  onRetryConnection?: () => void
  retryingConnection?: boolean
  contextUsage?: ContextUsage | null
  turnsCount?: number
  stepsCount?: number
  latestTrace?: TraceSummary | null
  onSend: (mode: 'start' | 'steer' | 'queue') => void
  onCancelRun: () => void
}

type TriggerKind = 'command' | 'file' | 'skill' | null

function detectTrigger(value: string): { kind: TriggerKind; query: string; startIdx: number } {
  if (value.startsWith('/') && !value.includes(' ') && !value.includes('\n')) {
    return { kind: 'command', query: value.slice(1).toLowerCase(), startIdx: 0 }
  }
  const matchAt = /(?:^|\s)@([^\s@]*)$/.exec(value)
  if (matchAt) {
    return {
      kind: 'file',
      query: matchAt[1],
      startIdx: value.length - matchAt[1].length - 1,
    }
  }
  const matchSkill = /(?:^|\s)\$([^\s$]*)$/.exec(value)
  if (matchSkill) {
    return {
      kind: 'skill',
      query: matchSkill[1].toLowerCase(),
      startIdx: value.length - matchSkill[1].length - 1,
    }
  }
  return { kind: null, query: '', startIdx: -1 }
}

function computeTelemetry(
  contextUsage?: ContextUsage | null,
  turnsCount = 0,
  stepsCount = 0,
  latestTrace?: TraceSummary | null,
) {
  let tokPerSec = '—'
  if (latestTrace?.started_at && latestTrace.ended_at && latestTrace.usage?.output_tokens) {
    const startMs = new Date(latestTrace.started_at).getTime()
    const endMs = new Date(latestTrace.ended_at).getTime()
    const sec = (endMs - startMs) / 1000
    if (sec > 0.1) {
      tokPerSec = `${(latestTrace.usage.output_tokens / sec).toFixed(1)}`
    }
  }

  const traceTokens = latestTrace?.usage
    ? (latestTrace.usage.input_tokens ?? 0) + (latestTrace.usage.output_tokens ?? 0)
    : 0
  const usedTokens = contextUsage?.used_tokens ?? traceTokens
  const totalLabel = usedTokens > 0 ? formatTokens(usedTokens) : '0'

  let cacheHitPct: number | null = 0
  const promptTokens = contextUsage?.prompt_tokens ?? contextUsage?.used_tokens ?? 0
  if (contextUsage?.prompt_tokens === null) {
    cacheHitPct = null
  } else if (contextUsage && promptTokens > 0) {
    cacheHitPct = Math.min(100, Math.round((contextUsage.cached_tokens / promptTokens) * 100))
  } else if (latestTrace?.usage && latestTrace.usage.input_tokens + latestTrace.usage.cache_read_tokens > 0) {
    const denom = latestTrace.usage.input_tokens + latestTrace.usage.cache_read_tokens
    cacheHitPct = Math.min(100, Math.round((latestTrace.usage.cache_read_tokens / denom) * 100))
  }

  const contextPct =
    contextUsage && contextUsage.max_tokens > 0
      ? Math.min(100, Math.round((contextUsage.used_tokens / contextUsage.max_tokens) * 100))
      : 0

  return {
    turns: turnsCount,
    steps: stepsCount,
    tokPerSec,
    totalLabel,
    cacheHitPct,
    contextPct,
  }
}

const RING_RADIUS = 5
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

export function Composer({
  workspaceId,
  prompt,
  onPromptChange,
  commands,
  skills,
  model,
  onModelChange,
  providers,
  permission,
  onPermissionChange,
  modelReady,
  activeRunId,
  error,
  onRetryConnection,
  retryingConnection = false,
  contextUsage,
  turnsCount = 0,
  stepsCount = 0,
  latestTrace,
  onSend,
  onCancelRun,
}: ComposerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const [plusOpen, setPlusOpen] = useState(false)
  const [modelOpen, setModelOpen] = useState(false)
  const [permOpen, setPermOpen] = useState(false)
  const [sendMode, setSendMode] = useState<'steer' | 'queue'>('steer')
  const [fileMatches, setFileMatches] = useState<Array<{ name: string; path: string }>>([])
  const [activeIdx, setActiveIdx] = useState(0)
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false)

  const trigger = useMemo(() => detectTrigger(prompt), [prompt])
  const telemetry = useMemo(
    () => computeTelemetry(contextUsage, turnsCount, stepsCount, latestTrace),
    [contextUsage, turnsCount, stepsCount, latestTrace],
  )

  useEffect(() => {
    setSuggestionsDismissed(false)
  }, [prompt])

  useEffect(() => {
    if (!plusOpen && !modelOpen && !permOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && rootRef.current?.contains(e.target)) return
      setPlusOpen(false)
      setModelOpen(false)
      setPermOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlusOpen(false)
        setModelOpen(false)
        setPermOpen(false)
      }
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [plusOpen, modelOpen, permOpen])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(180, Math.max(36, el.scrollHeight))}px`
  }, [prompt])

  useEffect(() => {
    setActiveIdx(0)
    if (trigger.kind !== 'file' || !workspaceId) {
      setFileMatches([])
      return
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      void api<{ items: Array<{ name: string; path: string }> }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/files/search?q=${encodeURIComponent(trigger.query)}&limit=8`,
      )
        .then(res => {
          if (!cancelled) setFileMatches(res.items)
        })
        .catch(() => {
          if (!cancelled) setFileMatches([])
        })
    }, 80)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [trigger.kind, trigger.query, workspaceId])

  const commandMatches = useMemo(
    () =>
      trigger.kind === 'command'
        ? commands.filter(c => c.name.startsWith(trigger.query)).slice(0, 8)
        : [],
    [commands, trigger.kind, trigger.query],
  )

  const skillMatches = useMemo(
    () =>
      trigger.kind === 'skill'
        ? skills
            .filter(
              s =>
                s.kind === 'skill' &&
                s.enabled &&
                s.public_name.toLowerCase().includes(trigger.query),
            )
            .slice(0, 8)
        : [],
    [skills, trigger.kind, trigger.query],
  )

  const suggestionsCount =
    trigger.kind === 'command'
      ? commandMatches.length
      : trigger.kind === 'file'
        ? fileMatches.length
        : trigger.kind === 'skill'
          ? skillMatches.length
          : 0
  const safeActiveIdx = suggestionsCount > 0 ? Math.min(activeIdx, suggestionsCount - 1) : 0
  const suggestionsVisible = suggestionsCount > 0 && !suggestionsDismissed

  useEffect(() => {
    setActiveIdx(0)
  }, [trigger.kind, trigger.query])

  const applySuggestion = (idx: number) => {
    if (trigger.kind === 'command' && commandMatches[idx]) {
      onPromptChange(`/${commandMatches[idx].name} `)
    } else if (trigger.kind === 'file' && fileMatches[idx]) {
      const prefix = prompt.slice(0, trigger.startIdx)
      onPromptChange(`${prefix}@${fileMatches[idx].path} `)
    } else if (trigger.kind === 'skill' && skillMatches[idx]) {
      const prefix = prompt.slice(0, trigger.startIdx)
      onPromptChange(`${prefix}$${skillMatches[idx].public_name} `)
    }
    textareaRef.current?.focus()
  }

  const insertToken = (token: string) => {
    const needsSpace = prompt.length > 0 && !/\s$/.test(prompt)
    onPromptChange(`${prompt}${needsSpace ? ' ' : ''}${token}`)
    setPlusOpen(false)
    textareaRef.current?.focus()
  }

  const currentProvider = providers.find(p => p.alias === model)
  const ringOffset = RING_CIRCUMFERENCE * (1 - telemetry.contextPct / 100)

  return (
    <footer className="dsh-composer-root">
      <div ref={rootRef} className="dsh-composer-inner">
        {suggestionsVisible && (
          <div
            className="dsh-composer-popover right-0 left-0 max-h-60 overflow-y-auto"
            role="listbox"
          >
            {trigger.kind === 'command' &&
              commandMatches.map((cmd, idx) => (
                <button
                  key={cmd.name}
                  type="button"
                  onClick={() => applySuggestion(idx)}
                  className={`dsh-composer-menu-item ${
                    idx === safeActiveIdx ? 'is-selected' : ''
                  }`}
                >
                  <code className="font-mono font-medium">/{cmd.name}</code>
                  <span className="truncate pl-4 text-[11px] text-[var(--dsw-alias-label-secondary)]">
                    {cmd.description}
                  </span>
                </button>
              ))}

            {trigger.kind === 'file' &&
              fileMatches.map((file, idx) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => applySuggestion(idx)}
                  className={`dsh-composer-menu-item justify-start ${
                    idx === safeActiveIdx ? 'is-selected' : ''
                  }`}
                >
                  <FileText size={13} className="shrink-0 opacity-70" />
                  <span className="truncate font-mono">{file.path}</span>
                </button>
              ))}

            {trigger.kind === 'skill' &&
              skillMatches.map((skill, idx) => (
                <button
                  key={skill.capability_id}
                  type="button"
                  onClick={() => applySuggestion(idx)}
                  className={`dsh-composer-menu-item ${
                    idx === safeActiveIdx ? 'is-selected' : ''
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 font-mono font-medium">
                    <Sparkles size={12} />${skill.public_name}
                  </span>
                  <span className="truncate text-[11px] text-[var(--dsw-alias-label-secondary)]">
                    {skill.description || skill.source_id}
                  </span>
                </button>
              ))}
          </div>
        )}

        <div data-composer-card="" className="dsh-composer-card">
          <textarea
            ref={textareaRef}
            data-composer-input=""
            value={prompt}
            onChange={e => onPromptChange(e.target.value)}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return

              if (suggestionsVisible) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setActiveIdx((safeActiveIdx + 1) % suggestionsCount)
                  return
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setActiveIdx((safeActiveIdx - 1 + suggestionsCount) % suggestionsCount)
                  return
                }
                if (e.key === 'Escape') {
                  e.preventDefault()
                  setSuggestionsDismissed(true)
                  return
                }
                if (e.key === 'Tab') {
                  e.preventDefault()
                  applySuggestion(safeActiveIdx)
                  return
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  if (trigger.kind === 'file' || trigger.kind === 'skill') {
                    e.preventDefault()
                    applySuggestion(safeActiveIdx)
                    return
                  }
                  if (trigger.kind === 'command') {
                    const selected = commandMatches[safeActiveIdx]
                    if (selected && selected.name !== trigger.query) {
                      e.preventDefault()
                      applySuggestion(safeActiveIdx)
                      return
                    }
                  }
                }
              }

              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                if (prompt.trim() && modelReady) {
                  onSend(activeRunId ? sendMode : 'start')
                }
              }
            }}
            placeholder={
              !modelReady
                ? '请先在设置中配置模型 Provider...'
                : activeRunId
                  ? '运行中：输入内容按 Enter 进行 Steer 纠偏或排队发送...'
                  : '发消息或创建任务, / 调用指令, @ 文件或对话'
            }
            disabled={!modelReady}
            rows={1}
            className="dsh-composer-textarea"
          />

          <div className="dsh-composer-row">
            <div className="dsh-composer-left">
              {/* + reference / command inserter */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setPlusOpen(v => !v)
                    setModelOpen(false)
                    setPermOpen(false)
                  }}
                  aria-label="插入引用或指令"
                  aria-expanded={plusOpen}
                  title="引用文件、指令或 Skill"
                  className="dsh-composer-add"
                >
                  <Plus size={16} />
                </button>
                {plusOpen && (
                  <div className="dsh-composer-popover left-0 w-48" role="menu">
                    <button
                      type="button"
                      onClick={() => insertToken('@')}
                      className="dsh-composer-menu-item justify-start"
                    >
                      <AtSign size={13} className="shrink-0 text-[var(--dsw-alias-label-secondary)]" />
                      <span>引用工作区文件</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onPromptChange('/')
                        setPlusOpen(false)
                        textareaRef.current?.focus()
                      }}
                      className="dsh-composer-menu-item justify-start"
                    >
                      <Slash size={13} className="shrink-0 text-[var(--dsw-alias-label-secondary)]" />
                      <span>调用斜杠命令</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => insertToken('$')}
                      className="dsh-composer-menu-item justify-start"
                    >
                      <Sparkles size={13} className="shrink-0 text-[var(--dsw-alias-label-secondary)]" />
                      <span>调用已安装 Skill</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Permission picker (DSH borderless chip) */}
              <div className="relative min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setPermOpen(v => !v)
                    setModelOpen(false)
                    setPlusOpen(false)
                  }}
                  aria-expanded={permOpen}
                  title={PERMISSION_META[permission].label}
                  className={`dsh-composer-chip ${permOpen ? 'is-open' : ''}`}
                >
                  <Shield size={14} className="shrink-0 text-[var(--dsw-alias-label-secondary)]" />
                  <span className="dsh-composer-chip-label dsh-composer-perm-label">
                    {PERMISSION_META[permission].label}
                  </span>
                  <ChevronDown size={12} className="dsh-composer-chip-chevron" />
                </button>
                {permOpen && (
                  <div className="dsh-composer-popover left-0 w-60" role="menu">
                    {(
                      Object.entries(PERMISSION_META) as Array<
                        [PermissionMode, { label: string; hint: string }]
                      >
                    ).map(([id, meta]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          onPermissionChange(id)
                          setPermOpen(false)
                        }}
                        className={`dsh-composer-menu-item ${
                          id === permission ? 'is-selected' : ''
                        }`}
                      >
                        <div className="flex min-w-0 flex-col">
                          <span className="font-medium text-[var(--dsw-alias-label-primary)]">
                            {meta.label}
                          </span>
                          <span className="text-[11px] text-[var(--dsw-alias-label-tertiary)]">
                            {meta.hint}
                          </span>
                        </div>
                        {id === permission && (
                          <Check size={14} className="shrink-0 text-[var(--dsw-alias-state-business-primary)]" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {activeRunId && (
                <div className="dsh-composer-runmode">
                  <button
                    type="button"
                    onClick={() => setSendMode('steer')}
                    className={`dsh-composer-runmode-btn ${sendMode === 'steer' ? 'is-active' : ''}`}
                  >
                    <CornerDownRight size={11} />
                    <span>Steer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSendMode('queue')}
                    className={`dsh-composer-runmode-btn ${sendMode === 'queue' ? 'is-active' : ''}`}
                  >
                    <ListPlus size={11} />
                    <span>排队</span>
                  </button>
                </div>
              )}
            </div>

            <div className="dsh-composer-right">
              {/* Model picker (DSH borderless chip) */}
              <div className="relative min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setModelOpen(v => !v)
                    setPermOpen(false)
                    setPlusOpen(false)
                  }}
                  aria-expanded={modelOpen}
                  title={
                    currentProvider
                      ? `${currentProvider.alias} · ${currentProvider.provider.model}`
                      : '未配置模型'
                  }
                  className={`dsh-composer-chip is-model ${modelOpen ? 'is-open' : ''}`}
                >
                  <span className="dsh-composer-chip-label">
                    {currentProvider ? currentProvider.provider.model : '未配置模型'}
                  </span>
                  <ChevronDown size={12} className="dsh-composer-chip-chevron" />
                </button>
                {modelOpen && (
                  <div className="dsh-composer-popover right-0 w-64" role="menu">
                    {providers.map(p => (
                      <button
                        key={p.alias}
                        type="button"
                        onClick={() => {
                          onModelChange(p.alias)
                          setModelOpen(false)
                        }}
                        className={`dsh-composer-menu-item ${
                          p.alias === model ? 'is-selected' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{p.alias}</div>
                          <div className="truncate font-mono text-[10.5px] text-[var(--dsw-alias-label-tertiary)]">
                            {p.provider.model}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              (p.status ?? p.health?.status) === 'ready'
                                ? 'bg-[var(--dsw-alias-state-success-primary)]'
                                : 'bg-[var(--dsw-alias-state-warn-primary)]'
                            }`}
                          />
                          {p.alias === model && (
                            <Check size={14} className="text-[var(--dsw-alias-state-business-primary)]" />
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {activeRunId && (
                <button
                  type="button"
                  onClick={onCancelRun}
                  aria-label="停止"
                  className="dsh-composer-stop"
                >
                  <CircleStop size={13} />
                  <span>停止</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onSend(activeRunId ? sendMode : 'start')}
                disabled={!prompt.trim() || !modelReady}
                aria-label="发送"
                className="dsh-composer-send"
              >
                <ArrowUp size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* Below-composer DSH telemetry dock */}
        <div className="dsh-composer-dock">
          <span className="dsh-composer-stat">
            <Gauge size={12} className="shrink-0 opacity-75" />
            <span>
              {telemetry.turns} 轮 {telemetry.steps} 步 · {telemetry.tokPerSec} tok/s
            </span>
          </span>
          <span className="dsh-composer-stat">
            <Database size={12} className="shrink-0 opacity-75" />
            <span>
              {telemetry.totalLabel} tok · 缓存命中 {telemetry.cacheHitPct === null ? '—' : `${telemetry.cacheHitPct}%`}
            </span>
          </span>
          <span className="dsh-composer-stat">
            <svg
              className="dsh-composer-ring"
              width="13"
              height="13"
              viewBox="0 0 14 14"
              aria-hidden="true"
            >
              <circle className="dsh-composer-ring-track" cx="7" cy="7" r={RING_RADIUS} />
              <circle
                className={`dsh-composer-ring-fill ${telemetry.contextPct >= 80 ? 'is-warn' : ''}`}
                cx="7"
                cy="7"
                r={RING_RADIUS}
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 7 7)"
              />
            </svg>
            <span>上下文占比 {telemetry.contextPct}%</span>
          </span>
        </div>

        {error && (
          <div role="status" className="mt-1 px-2 text-center text-xs text-[var(--dsw-alias-state-error-primary)]">
            {error}
            {onRetryConnection && (
              <button
                type="button"
                className="ml-2 underline underline-offset-2 disabled:cursor-wait"
                disabled={retryingConnection}
                aria-busy={retryingConnection || undefined}
                onClick={onRetryConnection}
              >
                重试连接
              </button>
            )}
          </div>
        )}
      </div>
    </footer>
  )
}
