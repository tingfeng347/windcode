import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  ChevronDown,
  CircleStop,
  CornerDownRight,
  Cpu,
  FileText,
  ListPlus,
  Shield,
  Sparkles,
} from 'lucide-react'
import { api } from '@/api/client'
import type { ExtensionRecord, PermissionMode, ProviderItem, SlashCommand } from '@/types'

const PERMISSION_META: Record<PermissionMode, { label: string; hint: string }> = {
  plan: { label: '计划 (Plan)', hint: '只读调研，提交计划审批后再执行' },
  default: { label: '默认 (Default)', hint: '修改文件与危险命令需确认' },
  accept_edits: { label: '自动编辑', hint: '自动允许工作区文件编辑' },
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
  onSend,
  onCancelRun,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const [modelOpen, setModelOpen] = useState(false)
  const [permOpen, setPermOpen] = useState(false)
  const [sendMode, setSendMode] = useState<'steer' | 'queue'>('steer')
  const [fileMatches, setFileMatches] = useState<Array<{ name: string; path: string }>>([])
  const [activeIdx, setActiveIdx] = useState(0)

  const trigger = useMemo(() => detectTrigger(prompt), [prompt])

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

  const currentProvider = providers.find(p => p.alias === model)

  return (
    <footer className="shrink-0 px-4 pt-2 pb-4 sm:px-8">
      <div className="relative mx-auto max-w-3xl">
        {suggestionsCount > 0 && (
          <div
            className="absolute right-0 bottom-full left-0 mb-2 max-h-60 overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-1.5 shadow-[var(--shadow-lg)]"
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
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <code className="font-mono font-medium">/{cmd.name}</code>
                  <span className="truncate pl-4 text-[11px] text-[var(--text-secondary)]">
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
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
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
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 font-mono font-medium">
                    <Sparkles size={12} />${skill.public_name}
                  </span>
                  <span className="truncate text-[11px] text-[var(--text-secondary)]">
                    {skill.description || skill.source_id}
                  </span>
                </button>
              ))}
          </div>
        )}

        <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-2.5 shadow-[var(--shadow-md)] transition-colors focus-within:border-[var(--accent)]">
          <textarea
            ref={textareaRef}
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
                  : '输入任务、/ 命令、@ 引用文件、$ 调用 Skill...'
            }
            disabled={!modelReady}
            rows={1}
            className="w-full resize-none bg-transparent px-1.5 py-1 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] outline-none disabled:opacity-50"
          />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Model picker */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setModelOpen(v => !v)
                    setPermOpen(false)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <Cpu size={12} className="text-[var(--accent)]" />
                  <span className="max-w-[160px] truncate font-medium">
                    {currentProvider ? `${currentProvider.alias} · ${currentProvider.provider.model}` : '未配置模型'}
                  </span>
                  <ChevronDown size={12} className="text-[var(--text-tertiary)]" />
                </button>
                {modelOpen && (
                  <div
                    className="absolute bottom-full left-0 mb-1.5 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-1 shadow-[var(--shadow-lg)]"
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
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">{p.alias}</div>
                          <div className="truncate font-mono text-[10px] text-[var(--text-tertiary)]">
                            {p.provider.model}
                          </div>
                        </div>
                        <span
                          className={`h-2 w-2 rounded-full ${
                            (p.status ?? p.health?.status) === 'ready'
                              ? 'bg-[var(--status-green)]'
                              : 'bg-[var(--status-amber)]'
                          }`}
                        />
                      </button>
                    ))}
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
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <Shield size={12} className="text-[var(--text-secondary)]" />
                  <span>{PERMISSION_META[permission].label}</span>
                  <ChevronDown size={12} className="text-[var(--text-tertiary)]" />
                </button>
                {permOpen && (
                  <div
                    className="absolute bottom-full left-0 mb-1.5 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-1 shadow-[var(--shadow-lg)]"
                    style={{ zIndex: 'var(--z-dropdown)' }}
                  >
                    {(Object.entries(PERMISSION_META) as Array<[PermissionMode, { label: string; hint: string }]>).map(
                      ([id, meta]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            onPermissionChange(id)
                            setPermOpen(false)
                          }}
                          className={`flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left text-xs ${
                            id === permission
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                          }`}
                        >
                          <span className="font-medium">{meta.label}</span>
                          <span className="text-[10px] text-[var(--text-tertiary)]">{meta.hint}</span>
                        </button>
                      ),
                    )}
                  </div>
                )}
              </div>

              {activeRunId && (
                <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSendMode('steer')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                      sendMode === 'steer'
                        ? 'bg-[var(--surface-elevated)] font-medium text-[var(--accent)] shadow-sm'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <CornerDownRight size={11} />
                    <span>Steer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSendMode('queue')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                      sendMode === 'queue'
                        ? 'bg-[var(--surface-elevated)] font-medium text-[var(--accent)] shadow-sm'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <ListPlus size={11} />
                    <span>排队</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {activeRunId && (
                <button
                  type="button"
                  onClick={onCancelRun}
                  aria-label="停止"
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--status-red-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--status-red)] hover:opacity-90"
                >
                  <CircleStop size={14} />
                  <span>停止</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onSend(activeRunId ? sendMode : 'start')}
                disabled={!prompt.trim() || !modelReady}
                aria-label="发送"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)] transition-opacity hover:bg-[var(--accent-hover)] disabled:opacity-35"
              >
                <ArrowUp size={16} />
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-1.5 px-2 text-xs text-[var(--status-red)]">{error}</div>
        )}
      </div>
    </footer>
  )
}
