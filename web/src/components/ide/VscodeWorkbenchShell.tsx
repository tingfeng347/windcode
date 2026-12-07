import { Columns3, Search } from 'lucide-react'
import { WindcodeLogo } from '@/components/common/WindcodeLogo'
import { getDesktopHost } from '@/lib/desktopHost'
import { useIdeStore } from '@/stores/ideStore'
import { useUIStore } from '@/stores/uiStore'
import type {
  ContextUsage,
  ExtensionRecord,
  GitInfo,
  PermissionMode,
  ProviderItem,
  QueuedPrompt,
  SlashCommand,
  SubagentSnapshot,
  TranscriptItem,
  Workspace,
} from '@/types'
import { DshConversationPane } from './DshConversationPane'
import { VscodeActivityBar } from './VscodeActivityBar'
import { VscodeBottomPanel } from './VscodeBottomPanel'
import { VscodeEditorArea } from './VscodeEditorArea'
import { VscodeSidebar } from './VscodeSidebar'
import { VscodeStatusBar } from './VscodeStatusBar'

interface VscodeWorkbenchShellProps {
  workspace: Workspace | null
  gitInfo: GitInfo | null
  connected: boolean
  sessionTitle: string
  items: TranscriptItem[]
  activeRunId: string | null
  queuedPrompts: QueuedPrompt[]
  subagents: SubagentSnapshot[]
  contextUsage: ContextUsage | null
  prompt: string
  onPromptChange: (v: string) => void
  onMentionFile: (path: string) => void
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
}

export function VscodeWorkbenchShell(props: VscodeWorkbenchShellProps) {
  const { workspace, gitInfo, connected, activeRunId, subagents, onMentionFile } = props
  const chatVisible = useIdeStore(s => s.chatVisible)
  const chatWidth = useIdeStore(s => s.chatWidth)
  const setChatWidth = useIdeStore(s => s.setChatWidth)
  const setChatVisible = useIdeStore(s => s.setChatVisible)
  const setLayoutMode = useUIStore(s => s.setLayoutMode)
  const setCommandPaletteOpen = useUIStore(s => s.setCommandPaletteOpen)
  const host = getDesktopHost()

  const startChatResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const initial = chatWidth
    const onMove = (ev: MouseEvent) => setChatWidth(initial + (startX - ev.clientX))
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--surface-canvas)] text-[var(--text-primary)]">
      {/* Top titlebar (Electron macOS traffic-light clearance) */}
      <header
        className={`electron-drag flex h-[38px] shrink-0 items-center justify-between gap-2 px-3 text-xs text-[var(--text-secondary)] select-none ${
          host.isDesktop && host.platform === 'darwin' ? 'pl-20' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <WindcodeLogo className="h-4 w-4 shrink-0" />
          <strong className="font-semibold text-[var(--text-primary)]">Windcode</strong>
          {workspace && (
            <span className="truncate text-[11.5px] text-[var(--text-tertiary)]">
              {workspace.name}
            </span>
          )}
        </div>

        <div className="electron-no-drag flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="inline-flex h-6 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-sidebar)] px-2 text-[11px] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <Search size={11} />
            <kbd className="font-mono text-[10px]">⌘K</kbd>
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode('dsh')}
            title="切换到 DSH 对话模式 (Cmd/Ctrl+Shift+V)"
            className="inline-flex h-6 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-sidebar)] px-2 text-[11px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <Columns3 size={11} />
            <span>DSH 模式</span>
          </button>
        </div>
      </header>

      {/* Main 4-region rounded-panel workspace */}
      <div className="flex min-h-0 flex-1 gap-[3px] px-1.5">
        {workspace && (
          <>
            <div className="flex h-full shrink-0">
              <VscodeActivityBar />
              <VscodeSidebar
                workspaceId={workspace.id}
                workspaceName={workspace.name}
                gitInfo={gitInfo}
                subagents={subagents}
                onMentionFile={onMentionFile}
              />
            </div>

            <main className="flex min-w-0 flex-1 flex-col gap-1">
              <VscodeEditorArea workspaceId={workspace.id} onMentionFile={onMentionFile} />
              <VscodeBottomPanel
                workspaceId={workspace.id}
                runId={activeRunId}
                subagents={subagents}
              />
            </main>
          </>
        )}

        {(chatVisible || !workspace) && (
          <div
            style={workspace ? { width: chatWidth } : undefined}
            className={`relative flex h-full min-h-0 flex-col ${
              workspace ? 'shrink-0' : 'min-w-0 flex-1'
            }`}
          >
            {workspace && (
              <div
                onMouseDown={startChatResize}
                className="absolute top-0 bottom-0 -left-1 z-10 w-2 cursor-ew-resize transition-colors hover:bg-[var(--accent)]/40"
              />
            )}
            <DshConversationPane
              workspaceId={workspace?.id ?? null}
              sessionTitle={props.sessionTitle}
              items={props.items}
              activeRunId={activeRunId}
              queuedPrompts={props.queuedPrompts}
              subagents={subagents}
              contextUsage={props.contextUsage}
              prompt={props.prompt}
              onPromptChange={props.onPromptChange}
              commands={props.commands}
              skills={props.skills}
              selectedModel={props.selectedModel}
              onModelChange={props.onModelChange}
              providers={props.providers}
              permissionMode={props.permissionMode}
              onPermissionChange={props.onPermissionChange}
              modelReady={props.modelReady}
              wsError={props.wsError}
              onSend={props.onSend}
              onCancelRun={props.onCancelRun}
              onCompact={props.onCompact}
              onNewChat={props.onNewChat}
              onAddWorkspace={props.onAddWorkspace}
              onSuggestion={props.onSuggestion}
              onApproval={props.onApproval}
              onQuestions={props.onQuestions}
              onPlanDecision={props.onPlanDecision}
              onRewind={props.onRewind}
              onClosePane={workspace ? () => setChatVisible(false) : undefined}
            />
          </div>
        )}
      </div>

      <VscodeStatusBar gitInfo={gitInfo} connected={connected} activeRunId={activeRunId} />
    </div>
  )
}
