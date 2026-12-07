import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  AtSign,
  ChevronDown,
  CircleStop,
  CornerDownRight,
  Cpu,
  FileText,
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

  let cacheHitPct = 0
  if (contextUsage && contextUsage.used_tokens > 0) {
    cacheHitPct = Math.min(100, Math.round((contextUsage.cached_tokens / contextUsage.used_tokens) * 100))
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
  contextUsage,
  turnsCount = 0,
  stepsCount = 0,
  latestTrace,
  onSend,
  onCancelRun,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const [plusOpen, setPlusOpen] = useState(false)
  const [modelOpen, setModelOpen] = useState(false)
  const [permOpen, setPermOpen] = useState(false)
  const [sendMode, setSendMode] = useState<'steer' | 'queue'>('steer')
  const [fileMatches, setFileMatches] = useState<Array<{ name: string; path: string }>>([])
  const [activeIdx, setActiveIdx] = useState(0)

  const trigger = useMemo(() => detectTrigger(prompt), [prompt])
  const telemetry = useMemo(
    () => computeTelemetry(contextUsage, turnsCount, stepsCount, latestTrace),
    [contextUsage, turnsCount, stepsCount, latestTrace],
  )

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(180, Math.max(40, el.scrollHeight))}px`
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

  return (
    <footer className="shrink-0 px-4 pt-1.5 pb-3 sm:px-8">
      <div className="relative mx-auto max-w-3xl">
        {suggestionsCount > 0 && (
          <div
            className="absolute right-0 bottom-full left-0 mb-2 max-h-60 overflow-y-auto rounded-2xl border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-layer-3)] p-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.16)]"
            style={{ zIndex: 'var(--z-popover)' }}
            role="listbox"
          >
            {trigger.kind === 'command' &&
              commandMatches.map((cmd, idx) => (
                <button
                  key={cmd.name}
                  type="button"
                  onClick={() => applySuggestion(idx)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs ${
                    idx === activeIdx
                      ? 'bg-[var(--accent-soft)] text-[var(--dsw-alias-link)]'
                      : 'text-[var(--dsw-alias-label-primary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]'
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
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-xs ${
                    idx === activeIdx
                      ? 'bg-[var(--accent-soft)] text-[var(--dsw-alias-link)]'
                      : 'text-[var(--dsw-alias-label-primary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]'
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
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left text-xs ${
                    idx === activeIdx
                      ? 'bg-[var(--accent-soft)] text-[var(--dsw-alias-link)]'
                      : 'text-[var(--dsw-alias-label-primary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]'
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

        <div
          data-composer-card=""
          className="rounded-2xl border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-specific-input-major)] px-3.5 pt-2.5 pb-2.5 shadow-[0_4px_20px_rgba(0,0,0,0.06)] transition-colors focus-within:border-[var(--dsw-alias-border-selected)]"
        >
          <textarea
            ref={textareaRef}
            data-composer-input=""
            value={prompt}
            onChange={e => onPromptChange(e.target.value)}
            onKeyDown={e => {
              if (suggestionsCount > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setActiveIdx(i => (i + 1) % suggestionsCount)
                  return
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setActiveIdx(i => (i - 1 + suggestionsCount) % suggestionsCount)
                  return
                }
                if (e.key === 'Tab') {
                  e.preventDefault()
                  applySuggestion(activeIdx)
                  return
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
            className="w-full resize-none bg-transparent px-1 py-1 text-[14px] leading-6 text-[var(--dsw-alias-label-primary)] placeholder:text-[var(--dsw-alias-label-tertiary)] outline-none disabled:opacity-50"
          />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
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
                  title="引用文件、指令或 Skill"
                  className="grid h-7 w-7 place-items-center rounded-full border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-module-platform)] text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
                >
                  <Plus size={14} />
                </button>
                {plusOpen && (
                  <div
                    className="dvw-set-menu"
                    style={{ left: 0, bottom: '100%', position: 'absolute', marginBottom: 8, minWidth: 184, zIndex: 70 }}
                  >
                    <button type="button" onClick={() => insertToken('@')}>
                      <span className="inline-flex items-center gap-2 text-[13px]">
                        <AtSign size={13} />
                        <span>引用工作区文件</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onPromptChange('/')
                        setPlusOpen(false)
                        textareaRef.current?.focus()
                      }}
                    >
                      <span className="inline-flex items-center gap-2 text-[13px]">
                        <Slash size={13} />
                        <span>调用斜杠命令</span>
                      </span>
                    </button>
                    <button type="button" onClick={() => insertToken('$')}>
                      <span className="inline-flex items-center gap-2 text-[13px]">
                        <Sparkles size={13} />
                        <span>调用已安装 Skill</span>
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Permission picker */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setPermOpen(v => !v)
                    setModelOpen(false)
                    setPlusOpen(false)
                  }}
                  className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-module-platform)] px-2.5 text-[12px] text-[var(--dsw-alias-label-primary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
                >
                  <Shield size={12} className="text-[var(--dsw-alias-label-secondary)]" />
                  <span>{PERMISSION_META[permission].label}</span>
                  <ChevronDown size={11} className="text-[var(--dsw-alias-label-tertiary)]" />
                </button>
                {permOpen && (
                  <div
                    className="absolute bottom-full left-0 mb-2 w-60 rounded-xl border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-layer-3)] p-1 shadow-[0_8px_28px_rgba(0,0,0,0.18)]"
                    style={{ zIndex: 'var(--z-dropdown)' }}
                  >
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
                        className={`flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left text-xs ${
                          id === permission
                            ? 'bg-[var(--accent-soft)] text-[var(--dsw-alias-link)]'
                            : 'text-[var(--dsw-alias-label-primary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]'
                        }`}
                      >
                        <span className="font-medium">{meta.label}</span>
                        <span className="text-[10.5px] text-[var(--dsw-alias-label-tertiary)]">
                          {meta.hint}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {activeRunId && (
                <div className="inline-flex h-7 items-center rounded-full border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-module-platform)] p-0.5 text-[11.5px]">
                  <button
                    type="button"
                    onClick={() => setSendMode('steer')}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${
                      sendMode === 'steer'
                        ? 'bg-[var(--dsw-alias-bg-base)] font-medium text-[var(--dsw-alias-link)] shadow-sm'
                        : 'text-[var(--dsw-alias-label-secondary)]'
                    }`}
                  >
                    <CornerDownRight size={11} />
                    <span>Steer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSendMode('queue')}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${
                      sendMode === 'queue'
                        ? 'bg-[var(--dsw-alias-bg-base)] font-medium text-[var(--dsw-alias-link)] shadow-sm'
                        : 'text-[var(--dsw-alias-label-secondary)]'
                    }`}
                  >
                    <ListPlus size={11} />
                    <span>排队</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {/* Model picker */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setModelOpen(v => !v)
                    setPermOpen(false)
                    setPlusOpen(false)
                  }}
                  className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-module-platform)] px-2.5 text-[12px] text-[var(--dsw-alias-label-primary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
                >
                  <Cpu size={12} className="text-[var(--dsw-alias-link)]" />
                  <span className="max-w-[160px] truncate font-medium">
                    {currentProvider
                      ? `${currentProvider.alias} · ${currentProvider.provider.model}`
                      : '未配置模型'}
                  </span>
                  <ChevronDown size={11} className="text-[var(--dsw-alias-label-tertiary)]" />
                </button>
                {modelOpen && (
                  <div
                    className="absolute right-0 bottom-full mb-2 w-64 rounded-xl border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-layer-3)] p-1 shadow-[0_8px_28px_rgba(0,0,0,0.18)]"
                    style={{ zIndex: 'var(--z-dropdown)' }}
                  >
                    {providers.map(p => (
                      <button
                        key={p.alias}
                        type="button"
                        onClick={() => {
                          onModelChange(p.alias)
                          setModelOpen(false)
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs ${
                          p.alias === model
                            ? 'bg-[var(--accent-soft)] text-[var(--dsw-alias-link)]'
                            : 'text-[var(--dsw-alias-label-primary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">{p.alias}</div>
                          <div className="truncate font-mono text-[10px] text-[var(--dsw-alias-label-tertiary)]">
                            {p.provider.model}
                          </div>
                        </div>
                        <span
                          className={`h-2 w-2 rounded-full ${
                            (p.status ?? p.health?.status) === 'ready'
                              ? 'bg-[var(--dsw-alias-state-success-primary)]'
                              : 'bg-[var(--dsw-alias-state-warn-primary)]'
                          }`}
                        />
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
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-[var(--status-red-soft)] px-2.5 text-xs font-medium text-[var(--dsw-alias-state-error-primary)] hover:opacity-90"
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
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--dsw-alias-button-primary-fill)] text-[var(--dsw-alias-label-primary-foreground)] transition-opacity hover:bg-[var(--dsw-alias-button-primary-hover)] disabled:opacity-35"
              >
                <ArrowUp size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* Below-composer real-time telemetry row */}
        <div className="mt-1.5 flex items-center justify-center gap-2 text-center text-[11.5px] text-[var(--dsw-alias-label-tertiary)] tabular-nums">
          <span>
            {telemetry.turns} 轮 {telemetry.steps} 步 · {telemetry.tokPerSec} tok/s
          </span>
          <span aria-hidden="true">|</span>
          <span>
            {telemetry.totalLabel} tok · 缓存命中 {telemetry.cacheHitPct}%
          </span>
          <span aria-hidden="true">|</span>
          <span>上下文占比 {telemetry.contextPct}%</span>
        </div>

        {error && (
          <div className="mt-1 px-2 text-center text-xs text-[var(--dsw-alias-state-error-primary)]">
            {error}
          </div>
        )}
      </div>
    </footer>
  )
}
