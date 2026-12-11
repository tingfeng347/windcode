import { useCallback, useEffect, useMemo, useRef } from 'react'
import { DshConversationPane } from '@/components/ide/DshConversationPane'
import { getDesktopHost } from '@/lib/desktopHost'
import { useUIStore } from '@/stores/uiStore'
import type {
  ContextUsage,
  ExtensionRecord,
  PermissionMode,
  ProviderItem,
  QueuedPrompt,
  SessionMeta,
  SlashCommand,
  SubagentSnapshot,
  TraceSummary,
  TranscriptItem,
  Workspace,
} from '@/types'
import { DebugPanel } from './debug/DebugPanel'
import { debugController, debugShortcut } from './debug/debug'
import { NativeBrowser } from './dsh/browser'
import { createWindcodeNavigation } from './dsh/dshNavigation'
import { SSHRemoteTerminalPanel } from './ssh/SSHRemoteTerminal'
import { TerminalPanel } from './terminal/TerminalPanel'
import { TerminalWorkspaces } from './terminal/terminal'
import { Workbench } from './workbench/Workbench'
import { WorkbenchController } from './workbench/service'
import { handleTerminalShortcut } from './workbench/shortcuts'
import { installStyles } from './workbench/styles'

export interface WindcodeWorkbenchOverlayProps {
  visible: boolean
  workspaces: Workspace[]
  workspace: Workspace | null
  sessions: SessionMeta[]
  activeSessionId: string | null
  sessionTitle: string
  items: TranscriptItem[]
  traces: TraceSummary[]
  activeRunId: string | null
  queuedPrompts: QueuedPrompt[]
  subagents: SubagentSnapshot[]
  contextUsage: ContextUsage | null
  turnsCount: number
  stepsCount: number
  latestTrace: TraceSummary | null
  prompt: string
  onPromptChange: (value: string) => void
  commands: SlashCommand[]
  skills: ExtensionRecord[]
  selectedModel: string
  onModelChange: (alias: string) => void
  providers: ProviderItem[]
  permissionMode: PermissionMode
  onPermissionChange: (mode: PermissionMode) => void
  modelReady: boolean
  wsError: string
  onRetryConnection: () => void
  retryingConnection: boolean
  onSend: (mode: 'start' | 'steer' | 'queue') => void
  onCancelRun: () => void
  onCompact: () => void
  onNewChat: () => void
  onSelectWorkspace: (id: string) => Promise<void> | void
  onAddWorkspace: (path: string) => Promise<void>
  onOpenSession: (workspaceId: string, sessionId: string, title: string) => void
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

/** Host container mounting the 1:1 ported dsh-vscode-workbench client inside Windcode. */
export function WindcodeWorkbenchOverlay(props: WindcodeWorkbenchOverlayProps) {
  const {
    visible,
    workspaces,
    workspace,
    sessions,
    activeSessionId,
    onSelectWorkspace,
    onAddWorkspace,
    onOpenSession,
    onNewChat,
  } = props

  const setLayoutMode = useUIStore(s => s.setLayoutMode)
  const openSettings = useUIStore(s => s.openSettings)

  const resourcesRef = useRef<{
    service: WorkbenchController
    terminals: TerminalWorkspaces
    browser: NativeBrowser
  } | null>(null)
  if (!resourcesRef.current) {
    resourcesRef.current = {
      service: new WorkbenchController(),
      terminals: new TerminalWorkspaces(),
      browser: new NativeBrowser(),
    }
  }
  const { service, terminals, browser } = resourcesRef.current

  useEffect(() => {
    const disposeStyles = installStyles()
    const disposeTerminal = service.registerBottomPanel({
      id: 'terminal',
      title: '终端',
      component: panelProps => (
        <TerminalPanel
          key={panelProps.sessionId}
          {...panelProps}
          workspace={terminals.get(panelProps.sessionId)}
        />
      ),
    })
    const disposeSshTerminal = service.registerBottomPanel({
      id: 'ssh-terminal',
      title: 'SSH 终端',
      component: panelProps => (
        <SSHRemoteTerminalPanel key={`${panelProps.sessionId}:ssh`} {...panelProps} />
      ),
    })
    const disposeDebug = service.registerBottomPanel({
      id: 'debug',
      title: '调试',
      component: panelProps => (
        <DebugPanel
          controller={debugController}
          sessionId={panelProps.sessionId ?? ''}
          onOpenFrame={(path, line) =>
            window.dispatchEvent(new CustomEvent('dvw-open-workspace-path', { detail: { path, line } }))
          }
        />
      ),
    })
    const disposeCmd = service.registerCommand({
      id: 'terminal.new',
      run() {
        window.dispatchEvent(new Event('dvw-terminal-new'))
      },
    })
    const onKeyDown = (event: KeyboardEvent) => {
      if (handleTerminalShortcut(event, service)) return
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
      if (!service.getSnapshot().visible) return
      const snapshot = debugController.getSnapshot()
      const action = debugShortcut(event.code, event.shiftKey, snapshot)
      if (action === undefined) return
      event.preventDefault()
      event.stopImmediatePropagation()
      switch (action.kind) {
        case 'resume':
          debugController.resume()
          return
        case 'stop':
          debugController.stop()
          return
        case 'start':
          debugController.start(
            snapshot.sessionId ?? '',
            snapshot.activePath ?? '',
            '',
            snapshot.adapterId,
          )
          return
        case 'step':
          debugController.step(action.step)
          return
        case 'swallow':
          return
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      disposeCmd()
      disposeDebug()
      disposeSshTerminal()
      disposeTerminal()
      disposeStyles()
      terminals.dispose()
      browser.dispose()
    }
  }, [service, terminals, browser])

  useEffect(() => {
    if (visible) {
      if (!service.getSnapshot().visible) service.show()
    } else if (service.getSnapshot().visible) {
      service.hide()
    }
  }, [visible, service])

  useEffect(() => {
    return service.subscribe(() => {
      if (!service.getSnapshot().visible && useUIStore.getState().layoutMode === 'vscode') {
        setLayoutMode('dsh')
      }
    })
  }, [service, setLayoutMode])

  const workbenchSessionId = useMemo(() => {
    if (!workspace) return undefined
    return activeSessionId ? `${workspace.id}:${activeSessionId}` : `ws:${workspace.id}`
  }, [workspace, activeSessionId])

  const navigation = useMemo(
    () =>
      createWindcodeNavigation({
        workspaces,
        activeWorkspaceId: workspace?.id ?? null,
        sessions,
        onSelectWorkspace,
        onOpenSession,
        onNewSession: () => onNewChat(),
      }),
    [workspaces, workspace?.id, sessions, onSelectWorkspace, onOpenSession, onNewChat],
  )

  const handleCreateWorkspace = useCallback(async () => {
    const host = getDesktopHost()
    const picked = host.isDesktop
      ? await host.pickDirectory()
      : window.prompt('请输入代码工作区绝对路径')
    if (picked) {
      await onAddWorkspace(picked)
    }
  }, [onAddWorkspace])

  const handleOpenFile = useCallback((path: string, line?: number) => {
    window.dispatchEvent(new CustomEvent('dvw-open-workspace-path', { detail: { path, line } }))
  }, [])

  if (!visible) {
    return null
  }

  if (!workspace) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col">
        <DshConversationPane
          workspaceId={null}
          sessionId={null}
          sessionTitle={props.sessionTitle}
          items={props.items}
          traces={props.traces}
          activeRunId={props.activeRunId}
          queuedPrompts={props.queuedPrompts}
          subagents={props.subagents}
          contextUsage={props.contextUsage}
          turnsCount={props.turnsCount}
          stepsCount={props.stepsCount}
          latestTrace={props.latestTrace}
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
          onRetryConnection={props.onRetryConnection}
          retryingConnection={props.retryingConnection}
          onSend={props.onSend}
          onCancelRun={props.onCancelRun}
          onCompact={props.onCompact}
          onNewChat={onNewChat}
          onAddWorkspace={onAddWorkspace}
          onSuggestion={props.onSuggestion}
          onApproval={props.onApproval}
          onQuestions={props.onQuestions}
          onPlanDecision={props.onPlanDecision}
          onRewind={props.onRewind}
        />
      </div>
    )
  }

  const conversationNode = (
    <DshConversationPane
      embeddedInWorkbench
      workspaceId={workspace.id}
      sessionId={activeSessionId}
      workbenchSessionId={workbenchSessionId}
      sessionTitle={props.sessionTitle}
      items={props.items}
      traces={props.traces}
      activeRunId={props.activeRunId}
      queuedPrompts={props.queuedPrompts}
      subagents={props.subagents}
      contextUsage={props.contextUsage}
      turnsCount={props.turnsCount}
      stepsCount={props.stepsCount}
      latestTrace={props.latestTrace}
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
      onRetryConnection={props.onRetryConnection}
      retryingConnection={props.retryingConnection}
      onSend={props.onSend}
      onCancelRun={props.onCancelRun}
      onCompact={props.onCompact}
      onNewChat={onNewChat}
      onAddWorkspace={onAddWorkspace}
      onSuggestion={props.onSuggestion}
      onApproval={props.onApproval}
      onQuestions={props.onQuestions}
      onPlanDecision={props.onPlanDecision}
      onRewind={props.onRewind}
      onOpenFile={handleOpenFile}
    />
  )

  return (
    <Workbench
      key={workspace.path}
      service={service}
      browser={browser}
      sessionId={workbenchSessionId}
      cwd={workspace.path}
      navigation={navigation}
      openSettings={() => openSettings('workbench')}
      onCreateWorkspace={handleCreateWorkspace}
      conversationNode={conversationNode}
    />
  )
}
