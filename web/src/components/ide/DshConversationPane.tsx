import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Columns3, FolderOpen, Plus, X } from 'lucide-react'
import { Composer } from '@/components/chat/Composer'
import { ContextTab } from '@/components/chat/ContextTab'
import { ContextUsageRing } from '@/components/chat/ContextUsageRing'
import { MessageList } from '@/components/chat/MessageList'
import { PermissionDialog } from '@/components/chat/PermissionDialog'
import { TrajectoryView } from '@/components/chat/TrajectoryView'
import { useUIStore } from '@/stores/uiStore'
import {
  DshConversationOpenIcon,
  DshNativeSidebarOpenIcon,
} from '@/workbench/dsh/DshConversationPanel'
import type {
  ContextUsage,
  ExtensionRecord,
  PermissionMode,
  ProviderItem,
  QueuedPrompt,
  SlashCommand,
  SubagentSnapshot,
  TraceSummary,
  TranscriptItem,
} from '@/types'

export interface DshConversationPaneProps {
  workspaceId: string | null
  sessionId?: string | null
  workbenchSessionId?: string
  sessionTitle: string
  items: TranscriptItem[]
  traces?: TraceSummary[]
  activeRunId: string | null
  queuedPrompts: QueuedPrompt[]
  subagents: SubagentSnapshot[]
  contextUsage: ContextUsage | null
  turnsCount?: number
  stepsCount?: number
  latestTrace?: TraceSummary | null
  prompt: string
  onPromptChange: (v: string) => void
  commands: SlashCommand[]
  skills: ExtensionRecord[]
  selectedModel: string
  onModelChange: (alias: string) => void
  providers: ProviderItem[]
  permissionMode: PermissionMode
  onPermissionChange: (mode: PermissionMode) => void
  modelReady: boolean
  wsError: string
  onRetryConnection?: () => void
  retryingConnection?: boolean
  onSend: (mode: 'start' | 'steer' | 'queue') => void
  onCancelRun: () => void
  onCompact: () => void
  onNewChat: () => void
  onAddWorkspace: (path: string) => Promise<void>
  onSuggestion: (prompt: string) => void
  onApproval: (requestId: string, decision: string) => void
  onQuestions: (requestId: string, answers: Record<string, string>) => void
  onPlanDecision: (
    requestId: string,
    decision: 'approve' | 'revise' | 'reject',
    targetMode?: PermissionMode,
    feedback?: string,
  ) => void
  onRewind: (recordId: string) => void
  onOpenFile?: (path: string, line?: number) => void
  onClosePane?: () => void
  embeddedInWorkbench?: boolean
}

export function DshConversationPane({
  workspaceId,
  sessionId = null,
  workbenchSessionId,
  sessionTitle,
  items,
  traces = [],
  activeRunId,
  queuedPrompts,
  subagents,
  contextUsage,
  turnsCount,
  stepsCount,
  latestTrace = null,
  prompt,
  onPromptChange,
  commands,
  skills,
  selectedModel,
  onModelChange,
  providers,
  permissionMode,
  onPermissionChange,
  modelReady,
  wsError,
  onRetryConnection,
  retryingConnection,
  onSend,
  onCancelRun,
  onCompact,
  onNewChat,
  onAddWorkspace,
  onSuggestion,
  onApproval,
  onQuestions,
  onPlanDecision,
  onRewind,
  onOpenFile,
  onClosePane,
  embeddedInWorkbench = false,
}: DshConversationPaneProps) {
  const dshSubTab = useUIStore(s => s.dshSubTab)
  const setDshSubTab = useUIStore(s => s.setDshSubTab)
  const setWorkspaceSwitcherOpen = useUIStore(s => s.setWorkspaceSwitcherOpen)
  const toggleLayoutMode = useUIStore(s => s.toggleLayoutMode)
  const rootRef = useRef<HTMLDivElement>(null)
  const [inEditor, setInEditor] = useState(false)

  useLayoutEffect(() => {
    if (!embeddedInWorkbench || !rootRef.current) {
      setInEditor(false)
      return
    }
    setInEditor(rootRef.current.closest('[data-dvw-conversation-editor]') !== null)
  }, [embeddedInWorkbench])

  const pendingApprovals = useMemo(
    () =>
      items.filter(
        (item): item is Extract<TranscriptItem, { type: 'approval' }> => item.type === 'approval',
      ),
    [items],
  )
  const latestTraceTokens = latestTrace?.usage
    ? (latestTrace.usage.input_tokens ?? 0) + (latestTrace.usage.output_tokens ?? 0)
    : null
  const computedTurns = useMemo(
    () => turnsCount ?? items.filter(item => item.type === 'user').length,
    [items, turnsCount],
  )
  const computedSteps = useMemo(
    () => stepsCount ?? items.filter(item => item.type === 'tool').length,
    [items, stepsCount],
  )

  const dispatchPlacementAction = (action: 'open-editor' | 'return-sidebar' | 'close') => {
    if (!workbenchSessionId) return
    window.dispatchEvent(
      new CustomEvent('dvw-workbench-conversation-action', {
        detail: { sessionId: workbenchSessionId, action },
      }),
    )
  }

  return (
    <div
      ref={rootRef}
      className={
        embeddedInWorkbench
          ? 'flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--dsw-alias-bg-base)]'
          : 'flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)]'
      }
    >
      {/* Header matching DSH conversation style */}
      <header className="shrink-0 border-b border-[var(--dsw-alias-border-l2)] px-4 pt-2">
        <div className="flex h-8 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[13.5px] font-medium text-[var(--dsw-alias-label-primary)]">
              {sessionTitle || '新会话'}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {workspaceId && (
              <>
                <ContextUsageRing
                  usage={contextUsage}
                  canCompact={Boolean(workspaceId && activeRunId)}
                  onCompact={onCompact}
                />
                <button
                  type="button"
                  onClick={onNewChat}
                  title="新建对话"
                  className="grid h-7 w-7 place-items-center rounded-md text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
                >
                  <Plus size={14} />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setWorkspaceSwitcherOpen(true)}
              title="切换工作区 / 会话"
              className="grid h-7 w-7 place-items-center rounded-md text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
            >
              <FolderOpen size={14} />
            </button>
            {embeddedInWorkbench && workbenchSessionId && (
              <button
                type="button"
                onClick={() =>
                  dispatchPlacementAction(inEditor ? 'return-sidebar' : 'open-editor')
                }
                title={inEditor ? '移回侧栏' : '在编辑区打开对话'}
                aria-label={inEditor ? '移回侧栏' : '在编辑区打开对话'}
                className="grid h-7 w-7 place-items-center rounded-md text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
              >
                {inEditor ? <DshNativeSidebarOpenIcon /> : <DshConversationOpenIcon />}
              </button>
            )}
            <button
              type="button"
              onClick={toggleLayoutMode}
              title="切换到 DSH 对话模式 (Cmd/Ctrl+Shift+V)"
              className="grid h-7 w-7 place-items-center rounded-md text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
            >
              <Columns3 size={14} />
            </button>
            {(onClosePane || (embeddedInWorkbench && workbenchSessionId)) && (
              <button
                type="button"
                onClick={() => {
                  if (embeddedInWorkbench && workbenchSessionId) {
                    dispatchPlacementAction('close')
                  } else {
                    onClosePane?.()
                  }
                }}
                title="关闭对话栏"
                aria-label="关闭对话栏"
                className="grid h-7 w-7 place-items-center rounded-md text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="mt-0.5 flex items-center gap-6">
          <button
            type="button"
            onClick={() => setDshSubTab('chat')}
            className={`dvw-conv-tab ${dshSubTab === 'chat' ? 'is-active' : ''}`}
          >
            对话
          </button>
          <button
            type="button"
            onClick={() => setDshSubTab('trajectory')}
            className={`dvw-conv-tab gap-1 ${dshSubTab === 'trajectory' ? 'is-active' : ''}`}
          >
            <span>轨迹</span>
            {subagents.length > 0 && (
              <span className="rounded-full bg-[var(--accent-soft)] px-1.5 text-[10px] text-[var(--accent)]">
                {subagents.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setDshSubTab('context')}
            className={`dvw-conv-tab gap-1.5 ${dshSubTab === 'context' ? 'is-active' : ''}`}
          >
            <span>上下文</span>
            {contextUsage && contextUsage.max_tokens > 0 && (
              <span className="rounded-full bg-[var(--dsw-alias-bg-module-platform)] px-1.5 py-0.5 text-[10px] font-normal text-[var(--dsw-alias-label-secondary)]">
                {Math.min(100, Math.round((contextUsage.used_tokens / contextUsage.max_tokens) * 100))}%
              </span>
            )}
          </button>
        </div>
      </header>

      {dshSubTab === 'chat' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <MessageList
            hasWorkspace={Boolean(workspaceId)}
            items={items}
            activeRunId={activeRunId}
            queuedPrompts={queuedPrompts}
            latestTraceTokens={latestTraceTokens}
            hideApprovals
            onAddWorkspace={onAddWorkspace}
            onSuggestion={onSuggestion}
            onApproval={onApproval}
            onQuestions={onQuestions}
            onPlanDecision={onPlanDecision}
            onRewind={onRewind}
            onOpenFile={onOpenFile}
          />

          {pendingApprovals.length > 0 && (
            <div data-testid="approval-dock" className="shrink-0 px-4 pt-2 pb-1 sm:px-6">
              <div className="mx-auto max-w-3xl space-y-2">
                {pendingApprovals.map(item => (
                  <PermissionDialog
                    key={item.id}
                    item={item}
                    onDecision={decision => onApproval(item.requestId, decision)}
                  />
                ))}
              </div>
            </div>
          )}

          {workspaceId && (
            <Composer
              workspaceId={workspaceId}
              prompt={prompt}
              onPromptChange={onPromptChange}
              commands={commands}
              skills={skills}
              model={selectedModel}
              onModelChange={onModelChange}
              providers={providers}
              permission={permissionMode}
              onPermissionChange={onPermissionChange}
              modelReady={modelReady}
              activeRunId={activeRunId}
              error={wsError}
              onRetryConnection={onRetryConnection}
              retryingConnection={retryingConnection}
              contextUsage={contextUsage}
              turnsCount={computedTurns}
              stepsCount={computedSteps}
              latestTrace={latestTrace}
              onSend={onSend}
              onCancelRun={onCancelRun}
            />
          )}
        </div>
      ) : dshSubTab === 'trajectory' && workspaceId ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <TrajectoryView
            workspaceId={workspaceId}
            sessionId={sessionId}
            items={items}
            traces={traces}
            subagents={subagents}
            activeRunId={activeRunId}
            onOpenFile={onOpenFile}
          />
        </div>
      ) : (
        <ContextTab
          contextUsage={contextUsage}
          items={items}
          activeRunId={activeRunId}
          onCompact={onCompact}
          onOpenFile={onOpenFile}
        />
      )}
    </div>
  )
}
