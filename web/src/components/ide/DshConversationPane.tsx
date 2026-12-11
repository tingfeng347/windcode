import { useMemo } from 'react'
import { Columns3, FolderOpen, Plus, X } from 'lucide-react'
import { Composer } from '@/components/chat/Composer'
import { ContextUsageRing } from '@/components/chat/ContextUsageRing'
import { MessageList } from '@/components/chat/MessageList'
import { PermissionDialog } from '@/components/chat/PermissionDialog'
import { AgentsTab } from '@/components/workbench/AgentsTab'
import { TracesTab } from '@/components/workbench/TracesTab'
import { useIdeStore } from '@/stores/ideStore'
import { useUIStore } from '@/stores/uiStore'
import type {
  ContextUsage,
  ExtensionRecord,
  PermissionMode,
  ProviderItem,
  QueuedPrompt,
  SlashCommand,
  SubagentSnapshot,
  TranscriptItem,
} from '@/types'

interface DshConversationPaneProps {
  workspaceId: string | null
  sessionTitle: string
  items: TranscriptItem[]
  activeRunId: string | null
  queuedPrompts: QueuedPrompt[]
  subagents: SubagentSnapshot[]
  contextUsage: ContextUsage | null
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
  onClosePane?: () => void
}

export function DshConversationPane({
  workspaceId,
  sessionTitle,
  items,
  activeRunId,
  queuedPrompts,
  subagents,
  contextUsage,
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
  onClosePane,
}: DshConversationPaneProps) {
  const chatSubTab = useIdeStore(s => s.chatSubTab)
  const setChatSubTab = useIdeStore(s => s.setChatSubTab)
  const setWorkspaceSwitcherOpen = useUIStore(s => s.setWorkspaceSwitcherOpen)
  const toggleLayoutMode = useUIStore(s => s.toggleLayoutMode)
  const pendingApprovals = useMemo(
    () =>
      items.filter(
        (item): item is Extract<TranscriptItem, { type: 'approval' }> => item.type === 'approval',
      ),
    [items],
  )

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)]">
      {/* Header matching DSH conversation style */}
      <header className="shrink-0 border-b border-[var(--border-subtle)] px-4 pt-2">
        <div className="flex h-8 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">
              {sessionTitle || '新对话'}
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
                  className="grid h-7 w-7 place-items-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <Plus size={14} />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setWorkspaceSwitcherOpen(true)}
              title="切换工作区 / 会话"
              className="grid h-7 w-7 place-items-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <FolderOpen size={14} />
            </button>
            <button
              type="button"
              onClick={toggleLayoutMode}
              title="切换到 DSH 纯对话模式"
              className="grid h-7 w-7 place-items-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <Columns3 size={14} />
            </button>
            {onClosePane && (
              <button
                type="button"
                onClick={onClosePane}
                title="收起对话栏"
                className="grid h-7 w-7 place-items-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="mt-0.5 flex items-center gap-6">
          <button
            type="button"
            onClick={() => setChatSubTab('chat')}
            className={`dvw-conv-tab ${chatSubTab === 'chat' ? 'is-active' : ''}`}
          >
            对话
          </button>
          <button
            type="button"
            onClick={() => setChatSubTab('traces')}
            className={`dvw-conv-tab ${chatSubTab === 'traces' ? 'is-active' : ''}`}
          >
            轨迹
          </button>
          <button
            type="button"
            onClick={() => setChatSubTab('agents')}
            className={`dvw-conv-tab gap-1 ${chatSubTab === 'agents' ? 'is-active' : ''}`}
          >
            <span>子智能体</span>
            {subagents.length > 0 && (
              <span className="rounded-full bg-[var(--accent-soft)] px-1.5 text-[10px] text-[var(--accent)]">
                {subagents.length}
              </span>
            )}
          </button>
        </div>
      </header>

      {chatSubTab === 'chat' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <MessageList
            hasWorkspace={Boolean(workspaceId)}
            items={items}
            activeRunId={activeRunId}
            queuedPrompts={queuedPrompts}
            hideApprovals
            onAddWorkspace={onAddWorkspace}
            onSuggestion={onSuggestion}
            onApproval={onApproval}
            onQuestions={onQuestions}
            onPlanDecision={onPlanDecision}
            onRewind={onRewind}
          />

          {pendingApprovals.length > 0 && (
            <div data-testid="approval-dock" className="shrink-0 px-4 pt-2 pb-1 sm:px-8">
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
              onSend={onSend}
              onCancelRun={onCancelRun}
            />
          )}
        </div>
      ) : chatSubTab === 'traces' && workspaceId ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <TracesTab workspaceId={workspaceId} />
        </div>
      ) : workspaceId ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <AgentsTab workspaceId={workspaceId} runId={activeRunId} subagents={subagents} />
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-xs text-[var(--text-tertiary)]">
          请先打开工作区
        </div>
      )}
    </div>
  )
}
