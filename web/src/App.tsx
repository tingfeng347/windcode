import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, jsonBody, setAuthRequiredHandler, setServerBaseUrl } from '@/api/client'
import {
  createSessionSocket,
  createWorkspaceSocket,
  type ResilientWebSocket,
} from '@/api/websocket'
import { RemoteLoginGate } from '@/components/auth/RemoteLoginGate'
import { Composer } from '@/components/chat/Composer'
import { ContextTab } from '@/components/chat/ContextTab'
import { DshConversationHeader } from '@/components/chat/DshConversationHeader'
import { MessageList } from '@/components/chat/MessageList'
import { PermissionDialog } from '@/components/chat/PermissionDialog'
import { TrajectoryView } from '@/components/chat/TrajectoryView'
import { Sidebar } from '@/components/layout/Sidebar'
import { ToastContainer } from '@/components/layout/ToastContainer'
import { CommandPalette } from '@/components/search/CommandPalette'
import { SettingsModal } from '@/components/settings/SettingsModal'
import { WorkspaceSwitcherModal } from '@/components/ide/WorkspaceSwitcherModal'
import { WorkbenchDrawer } from '@/components/workbench/WorkbenchDrawer'
import { WindcodeWorkbenchOverlay } from '@/workbench/WindcodeWorkbenchOverlay'
import { getDesktopHost } from '@/lib/desktopHost'
import type { EventEnvelope } from '@/lib/transcript'
import { useChatStore } from '@/stores/chatStore'
import { useIdeStore } from '@/stores/ideStore'
import { useSessionStore } from '@/stores/sessionStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useTabStore } from '@/stores/tabStore'
import { useUIStore } from '@/stores/uiStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'
import type {
  PermissionMode,
  SessionMeta,
  SessionStateSnapshot,
  TranscriptItem,
  Workspace,
} from '@/types'

const COMMAND_BLOCKLIST_WHILE_RUNNING = new Set([
  'new',
  'resume',
  'rewind',
  'model',
  'extensions',
  'memory',
])

export function App() {
  const [authNeeded, setAuthNeeded] = useState(false)
  const [connected, setConnected] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [bootstrapped, setBootstrapped] = useState(false)

  const layoutMode = useUIStore(s => s.layoutMode)
  const setLayoutMode = useUIStore(s => s.setLayoutMode)
  const dshSubTab = useUIStore(s => s.dshSubTab)
  const toggleLayoutMode = useUIStore(s => s.toggleLayoutMode)
  const sidebarOpen = useUIStore(s => s.sidebarOpen)
  const syncSystemTheme = useUIStore(s => s.syncSystemTheme)
  const openSettings = useUIStore(s => s.openSettings)
  const pushToast = useUIStore(s => s.pushToast)
  const resetIdeTabs = useIdeStore(s => s.resetWorkspaceTabs)

  const workspaces = useWorkspaceStore(s => s.workspaces)
  const workspace = useWorkspaceStore(s => s.workspace)
  const workspaceId = workspace?.id
  const bootstrap = useWorkspaceStore(s => s.bootstrap)
  const gitInfo = useWorkspaceStore(s => s.gitInfo)
  const commands = useWorkspaceStore(s => s.commands)
  const selectedModel = useWorkspaceStore(s => s.selectedModel)
  const permissionMode = useWorkspaceStore(s => s.permissionMode)
  const wsError = useWorkspaceStore(s => s.error)
  const workspaceLoading = useWorkspaceStore(s => s.loading)

  const loadInitial = useWorkspaceStore(s => s.loadInitial)
  const loadWorkspace = useWorkspaceStore(s => s.loadWorkspace)
  const refreshGitInfo = useWorkspaceStore(s => s.refreshGitInfo)
  const addWorkspace = useWorkspaceStore(s => s.addWorkspace)
  const selectWorkspace = useWorkspaceStore(s => s.selectWorkspace)
  const deleteWorkspace = useWorkspaceStore(s => s.deleteWorkspace)
  const createWorktreeWorkspace = useWorkspaceStore(s => s.createWorktreeWorkspace)
  const setSelectedModel = useWorkspaceStore(s => s.setSelectedModel)
  const setPermissionMode = useWorkspaceStore(s => s.setPermissionMode)

  const sessions = useSessionStore(s => s.sessions)
  const sessionQuery = useSessionStore(s => s.query)
  const setSessionQuery = useSessionStore(s => s.setQuery)
  const fetchSessions = useSessionStore(s => s.fetchSessions)
  const updateRuntimeStatus = useSessionStore(s => s.updateRuntimeStatus)
  const deleteSingleSession = useSessionStore(s => s.deleteSession)
  const clearAllSessions = useSessionStore(s => s.clearAll)

  const allTabs = useTabStore(s => s.tabs)
  const activeTabId = useTabStore(s => s.activeTabId)
  const ensureWorkspaceTab = useTabStore(s => s.ensureWorkspaceTab)
  const openSessionTab = useTabStore(s => s.openSessionTab)
  const newDraftTab = useTabStore(s => s.newDraftTab)
  const activateTab = useTabStore(s => s.activateTab)
  const closeTab = useTabStore(s => s.closeTab)
  const bindDraftToSession = useTabStore(s => s.bindDraftToSession)
  const updateTabTitle = useTabStore(s => s.updateTabTitle)
  const closeSessionTab = useTabStore(s => s.closeSessionTab)
  const clearWorkspaceTabs = useTabStore(s => s.clearWorkspaceTabs)

  const bySession = useChatStore(s => s.bySession)
  const draftItems = useChatStore(s => s.draftItems)
  const loadSession = useChatStore(s => s.loadSession)
  const applySessionEnvelope = useChatStore(s => s.applySessionEnvelope)
  const applyStateSnapshot = useChatStore(s => s.applyStateSnapshot)
  const appendDraftUserMessage = useChatStore(s => s.appendDraftUserMessage)
  const appendPendingUserMessage = useChatStore(s => s.appendPendingUserMessage)
  const appendNotice = useChatStore(s => s.appendNotice)
  const clearItems = useChatStore(s => s.clearItems)
  const promoteDraftToSession = useChatStore(s => s.promoteDraftToSession)
  const respondApproval = useChatStore(s => s.respondApproval)
  const respondQuestions = useChatStore(s => s.respondQuestions)
  const respondPlan = useChatStore(s => s.respondPlan)
  const rewindToRecord = useChatStore(s => s.rewindToRecord)

  const extensions = useSettingsStore(s => s.extensions)
  const traces = useSettingsStore(s => s.traces)
  const fetchExtensions = useSettingsStore(s => s.fetchExtensions)
  const fetchTraces = useSettingsStore(s => s.fetchTraces)

  const pairParam = useMemo(() => {
    if (typeof window === 'undefined') return ''
    return new URLSearchParams(window.location.search).get('pair') ?? ''
  }, [])

  // Sync OS appearance changes when theme is set to 'system'
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return
    const handler = () => syncSystemTheme()
    mq.addEventListener?.('change', handler)
    return () => mq.removeEventListener?.('change', handler)
  }, [syncSystemTheme])

  const initApp = useCallback(async () => {
    const host = getDesktopHost()
    const info = await host.getServerInfo()
    if (host.isDesktop && info.serverUrl) {
      setServerBaseUrl(info.serverUrl)
    }
    const authStatus = await api<{ requires_auth: boolean; remote_enabled: boolean }>(
      '/api/v1/auth/status',
    ).catch(() => ({ requires_auth: false, remote_enabled: false }))
    if (pairParam && authStatus.requires_auth) {
      setAuthNeeded(true)
      setBootstrapped(true)
      return
    }
    await loadInitial()
    setAuthNeeded(false)
    setBootstrapped(true)
  }, [loadInitial, pairParam])

  useEffect(() => {
    setAuthRequiredHandler(() => {
      setAuthNeeded(true)
    })
    void initApp()
    return () => setAuthRequiredHandler(null)
  }, [initApp])

  // Load workspace-scoped sessions & extensions whenever workspace switches
  useEffect(() => {
    if (!workspaceId) return
    resetIdeTabs()
    ensureWorkspaceTab(workspaceId)
    void fetchSessions(workspaceId).catch(() => {})
    void fetchExtensions(workspaceId).catch(() => {})
    void fetchTraces(workspaceId).catch(() => {})
  }, [workspaceId, resetIdeTabs, ensureWorkspaceTab, fetchSessions, fetchExtensions, fetchTraces])

  // Set macOS desktop top clearance so Workbench titlebar clears traffic lights
  useEffect(() => {
    const host = getDesktopHost()
    if (host.isDesktop && host.platform === 'darwin') {
      document.documentElement.style.setProperty('--dsh-frame-top-clearance', '38px')
    }
  }, [])

  // Accept file / selection references pushed from Workbench Explorer, Editor, Terminal, or Problems
  useEffect(() => {
    const onInsert = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string }>).detail
      const text = detail?.text?.trim()
      if (!text) return
      event.preventDefault()
      setPrompt(prev => (prev.trim() ? `${prev.trimEnd()}\n${text} ` : `${text} `))
    }
    window.addEventListener('dvw-insert-composer', onInsert)
    return () => window.removeEventListener('dvw-insert-composer', onInsert)
  }, [])

  // Global mode switch shortcut (Shift+Cmd/Ctrl+V); native workbench shortcuts are handled inside Workbench.tsx
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const cmdOrCtrl = e.metaKey || e.ctrlKey
      if (cmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'v') {
        e.preventDefault()
        toggleLayoutMode()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleLayoutMode])

  const workspaceTabs = useMemo(
    () => (workspace ? allTabs.filter(t => t.workspaceId === workspace.id) : []),
    [allTabs, workspace],
  )
  const activeTab = workspaceTabs.find(t => t.id === activeTabId) ?? workspaceTabs[0] ?? null
  const activeSessionId = activeTab?.sessionId ?? null
  const currentSlice = activeSessionId ? bySession[activeSessionId] : undefined
  const items = activeSessionId ? (currentSlice?.items ?? []) : draftItems
  const activeRunId = currentSlice?.activeRunId ?? null
  const contextUsage = currentSlice?.contextUsage ?? null
  const queuedPrompts = currentSlice?.queuedPrompts ?? []
  const subagents = currentSlice?.subagents ?? []
  const latestTrace = useMemo(() => {
    if (activeSessionId) {
      const matched = traces.find(t => t.session_id === activeSessionId)
      if (matched) return matched
    }
    return traces[0] ?? null
  }, [traces, activeSessionId])
  const latestTraceTokens = latestTrace?.usage
    ? (latestTrace.usage.input_tokens ?? 0) + (latestTrace.usage.output_tokens ?? 0)
    : null
  const turnsCount = useMemo(() => items.filter(item => item.type === 'user').length, [items])
  const stepsCount = useMemo(() => items.filter(item => item.type === 'tool').length, [items])
  const pendingApprovals = useMemo(
    () =>
      items.filter(
        (item): item is Extract<TranscriptItem, { type: 'approval' }> => item.type === 'approval',
      ),
    [items],
  )
  const handleOpenFileInWorkbench = useCallback(
    (filePath: string, line?: number) => {
      const wasVscode = useUIStore.getState().layoutMode === 'vscode'
      setLayoutMode('vscode')
      const dispatchOpen = () =>
        window.dispatchEvent(
          new CustomEvent('dvw-open-workspace-path', { detail: { path: filePath, line } }),
        )
      if (wasVscode) {
        dispatchOpen()
      } else {
        requestAnimationFrame(() => window.setTimeout(dispatchOpen, 60))
      }
    },
    [setLayoutMode],
  )

  // Load historical session records when opening an uncached session tab
  useEffect(() => {
    if (!workspaceId || !activeSessionId) return
    if (currentSlice?.loaded) return
    void loadSession(workspaceId, activeSessionId).catch(err => {
      pushToast(err instanceof Error ? err.message : String(err), 'error')
    })
  }, [workspaceId, activeSessionId, currentSlice?.loaded, loadSession, pushToast])

  // Workspace-level WebSocket for sidebar status badges & extension reloads
  const wsSeqRef = useRef(0)
  useEffect(() => {
    if (!workspaceId) return
    wsSeqRef.current = 0
    const sock = createWorkspaceSocket(
      workspaceId,
      () => wsSeqRef.current,
      {
        onStateChange(st) {
          const isConnected = st === 'connected'
          setConnected(isConnected)
          const { error, loading } = useWorkspaceStore.getState()
          if (isConnected && error && !loading) void loadWorkspace(workspaceId)
        },
        onMessage(raw) {
          const seq = raw.stream_sequence
          if (typeof seq === 'number') wsSeqRef.current = Math.max(wsSeqRef.current, seq)
          const type = String(raw.type ?? '')
          const sid = raw.session_id ? String(raw.session_id) : null
          const payload = (raw.payload ?? {}) as Record<string, unknown>
          if (type === 'session.status' && sid) {
            updateRuntimeStatus(sid, String(payload.status ?? 'idle'))
          } else if (type === 'run.finished') {
            if (sid) updateRuntimeStatus(sid, 'idle')
            void fetchSessions(workspaceId).catch(() => {})
            void refreshGitInfo()
          } else if (type === 'provider.changed' || type === 'extensions.changed') {
            void loadWorkspace(workspaceId)
          }
        },
      },
    )
    sock.connect()
    return () => sock.close()
  }, [workspaceId, updateRuntimeStatus, fetchSessions, refreshGitInfo, loadWorkspace])

  // Active Session WebSocket with sync_state & heartbeat
  const sessionSocketRef = useRef<ResilientWebSocket | null>(null)
  useEffect(() => {
    if (!workspaceId || !activeSessionId) {
      sessionSocketRef.current = null
      return
    }
    const sock = createSessionSocket(
      workspaceId,
      activeSessionId,
      () => useChatStore.getState().bySession[activeSessionId]?.lastSequence ?? 0,
      {
        onMessage(raw) {
          const type = String(raw.type ?? '')
          if (type === 'state_snapshot') {
            applyStateSnapshot(activeSessionId, raw.payload as unknown as SessionStateSnapshot)
            return
          }
          if (type === 'permission.updated') {
            const p = raw.payload as { mode?: PermissionMode }
            if (p.mode) setPermissionMode(p.mode)
            return
          }
          applySessionEnvelope(activeSessionId, raw as unknown as EventEnvelope)
        },
      },
    )
    sessionSocketRef.current = sock
    sock.connect()
    return () => {
      sock.close()
      if (sessionSocketRef.current === sock) sessionSocketRef.current = null
    }
  }, [workspaceId, activeSessionId, applyStateSnapshot, applySessionEnvelope, setPermissionMode])

  const statusBySession = useMemo(() => {
    const map: Record<string, string> = {}
    for (const s of sessions) {
      map[s.session_id] = s.runtime_status ?? 'idle'
    }
    for (const [sid, slice] of Object.entries(bySession)) {
      if (slice.status && slice.status !== 'idle') map[sid] = slice.status
    }
    return map
  }, [sessions, bySession])

  const executeSlashCommand = async (rawText: string) => {
    if (!workspace) return
    const [rawName, ...args] = rawText.slice(1).trim().split(/\s+/)
    const name = rawName.toLowerCase()
    const command = commands.find(c => c.name === name)
    if (!command) {
      appendNotice(activeSessionId, `未知命令: /${name}`, 'error')
      return
    }
    if (activeRunId && COMMAND_BLOCKLIST_WHILE_RUNNING.has(name)) {
      appendNotice(activeSessionId, `任务运行期间不能执行 /${name}`, 'error')
      return
    }
    if (command.target) {
      const [kind, selector] = command.target.split(':', 2)
      const prefix = kind === 'skill' ? '$' : kind === 'prompt' ? '@prompt:' : '@capability:'
      setPrompt([`${prefix}${selector}`, ...args].join(' '))
      return
    }
    if (name === 'new') {
      newDraftTab(workspace.id)
      return
    }
    if (name === 'clear') {
      clearItems(activeSessionId)
      return
    }
    if (name === 'model') {
      if (args[0] && bootstrap?.providers.some(p => p.alias === args[0])) {
        setSelectedModel(args[0])
        appendNotice(activeSessionId, `已切换模型为 ${args[0]}`)
      } else {
        openSettings('providers')
      }
      return
    }
    if (name === 'compact') {
      if (!activeRunId) {
        appendNotice(activeSessionId, '压缩上下文需要在任务运行期间触发', 'error')
        return
      }
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspace.id)}/runs/${encodeURIComponent(activeRunId)}/compact`,
        jsonBody('POST'),
      )
      appendNotice(activeSessionId, '已请求压缩上下文')
      return
    }
    if (name === 'extensions') {
      openSettings('extensions')
      return
    }
    if (name === 'memory') {
      openSettings('memory')
      return
    }
    if (name === 'status') {
      appendNotice(
        activeSessionId,
        `会话: ${activeSessionId ?? '新会话'} · 模型: ${selectedModel || '未选'} · 权限: ${permissionMode} · 连接: ${connected ? '已连接' : '断开'}`,
      )
      return
    }
    if (name === 'help') {
      appendNotice(
        activeSessionId,
        `可用命令:\n${commands.map(c => `/${c.name}  ${c.description}`).join('\n')}`,
      )
    }
  }

  const handleSend = async (mode: 'start' | 'steer' | 'queue') => {
    if (!workspace || !prompt.trim()) return
    const text = prompt.trim()
    setPrompt('')
    if (text.startsWith('/')) {
      await executeSlashCommand(text)
      return
    }
    try {
      if (activeSessionId && activeRunId) {
        if (mode === 'steer') {
          appendPendingUserMessage(activeSessionId, text)
        }
        await api(
          `/api/v1/workspaces/${encodeURIComponent(workspace.id)}/sessions/${encodeURIComponent(activeSessionId)}/steer`,
          jsonBody('POST', {
            prompt: text,
            mode: mode === 'queue' ? 'queue' : 'steer',
            model: selectedModel || null,
            permission_mode: permissionMode,
          }),
        )
        return
      }

      if (activeSessionId) {
        appendPendingUserMessage(activeSessionId, text)
      } else {
        appendDraftUserMessage(text)
      }

      const res = await api<{ session_id: string; run_id: string }>(
        `/api/v1/workspaces/${encodeURIComponent(workspace.id)}/runs`,
        jsonBody('POST', {
          prompt: text,
          session_id: activeSessionId,
          model: selectedModel || null,
          permission_mode: permissionMode,
        }),
      )
      if (!activeSessionId && activeTab) {
        const title = text.slice(0, 28) + (text.length > 28 ? '...' : '')
        promoteDraftToSession(res.session_id, res.run_id)
        bindDraftToSession(activeTab.id, res.session_id, title)
      }
      void fetchSessions(workspace.id)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const handleOpenSession = (session: SessionMeta) => {
    if (!workspace) return
    openSessionTab(workspace.id, session.session_id, session.summary || '会话')
  }

  const handleClearHistory = async () => {
    if (!workspace) return
    if (!window.confirm('确定清空当前工作区的全部历史会话吗？此操作无法撤销。')) return
    try {
      await clearAllSessions(workspace.id)
      clearWorkspaceTabs(workspace.id)
      pushToast('已清空工作区历史会话', 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const handleDeleteSession = async (session: SessionMeta) => {
    if (!workspace) return
    const label = session.summary || '未命名会话'
    if (!window.confirm(`确定删除会话“${label}”吗？`)) return
    try {
      await deleteSingleSession(workspace.id, session.session_id)
      closeSessionTab(workspace.id, session.session_id)
      pushToast('已删除会话', 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const handleDeleteWorkspace = async (target: Workspace) => {
    if (!window.confirm(`确定从列表中移除工作区“${target.name}”吗？（不会删除本地目录文件）`)) return
    try {
      await deleteWorkspace(target.id)
      pushToast(`已移除工作区 ${target.name}`, 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const handlePermissionChange = async (mode: PermissionMode) => {
    setPermissionMode(mode)
    if (workspace && activeRunId) {
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspace.id)}/runs/${encodeURIComponent(activeRunId)}/permission`,
        jsonBody('PATCH', { mode }),
      ).catch(() => {})
    }
  }

  if (!bootstrapped) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[var(--surface-canvas)] text-xs text-[var(--text-secondary)]">
        正在初始化 Windcode 工作台...
      </div>
    )
  }

  if (authNeeded) {
    return (
      <RemoteLoginGate
        initialPairCode={pairParam}
        onAuthenticated={() => {
          setAuthNeeded(false)
          void initApp()
        }}
      />
    )
  }

  const handleApproval = (reqId: string, decision: string) => {
    if (workspace && activeSessionId && activeRunId) {
      void respondApproval(workspace.id, activeSessionId, activeRunId, reqId, decision)
    }
  }

  const handleQuestions = (reqId: string, answers: Record<string, string>) => {
    if (workspace && activeSessionId && activeRunId) {
      void respondQuestions(workspace.id, activeSessionId, activeRunId, reqId, answers)
    }
  }

  const handlePlanDecision = (
    reqId: string,
    decision: 'approve' | 'revise' | 'reject',
    targetMode?: PermissionMode,
    feedback?: string,
  ) => {
    if (workspace && activeSessionId && activeRunId) {
      void respondPlan(
        workspace.id,
        activeSessionId,
        activeRunId,
        reqId,
        decision,
        targetMode,
        feedback,
      ).then(() => {
        if (decision === 'approve' && targetMode) setPermissionMode(targetMode)
      })
    }
  }

  const handleRewind = (recordId: string) => {
    if (workspace && activeSessionId && !activeRunId) {
      void rewindToRecord(workspace.id, activeSessionId, recordId).then(() => {
        pushToast('已回退到选定历史节点', 'success')
        void fetchSessions(workspace.id)
      })
    }
  }

  const handleCompactRun = () => {
    if (workspace && activeRunId) {
      void api(
        `/api/v1/workspaces/${encodeURIComponent(workspace.id)}/runs/${encodeURIComponent(activeRunId)}/compact`,
        jsonBody('POST'),
      )
      pushToast('已触发上下文压缩', 'info')
    }
  }

  const handleCancelRun = () => {
    if (workspace && activeRunId) {
      void api(
        `/api/v1/workspaces/${encodeURIComponent(workspace.id)}/runs/${encodeURIComponent(activeRunId)}/cancel`,
        jsonBody('POST'),
      )
    }
  }

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-[var(--surface-canvas)] text-[var(--text-primary)]">
      {layoutMode === 'vscode' ? (
        <WindcodeWorkbenchOverlay
          visible
          workspaces={workspaces}
          workspace={workspace}
          sessions={sessions}
          activeSessionId={activeSessionId}
          sessionTitle={activeTab?.title ?? '新会话'}
          items={items}
          traces={traces}
          activeRunId={activeRunId}
          queuedPrompts={queuedPrompts}
          subagents={subagents}
          contextUsage={contextUsage}
          turnsCount={turnsCount}
          stepsCount={stepsCount}
          latestTrace={latestTrace}
          prompt={prompt}
          onPromptChange={setPrompt}
          commands={commands}
          skills={extensions}
          selectedModel={selectedModel}
          onModelChange={setSelectedModel}
          providers={bootstrap?.providers ?? []}
          permissionMode={permissionMode}
          onPermissionChange={mode => void handlePermissionChange(mode)}
          modelReady={bootstrap?.model_ready ?? false}
          wsError={wsError}
          onRetryConnection={() => void loadInitial()}
          retryingConnection={workspaceLoading}
          onSend={mode => void handleSend(mode)}
          onCancelRun={handleCancelRun}
          onCompact={handleCompactRun}
          onNewChat={() => workspace && newDraftTab(workspace.id)}
          onSelectWorkspace={id => selectWorkspace(id)}
          onAddWorkspace={async p => {
            await addWorkspace(p)
          }}
          onOpenSession={(wsId, sid, title) => openSessionTab(wsId, sid, title)}
          onSuggestion={text => setPrompt(text)}
          onApproval={handleApproval}
          onQuestions={handleQuestions}
          onPlanDecision={handlePlanDecision}
          onRewind={handleRewind}
        />
      ) : (
        <>
          {sidebarOpen && (
            <Sidebar
              workspaces={workspaces}
              workspace={workspace}
              gitInfo={gitInfo}
              sessions={sessions}
              activeSessionId={activeSessionId}
              sessionQuery={sessionQuery}
              selectedModel={selectedModel}
              modelReady={bootstrap?.model_ready ?? false}
              connected={connected}
              onSessionQueryChange={setSessionQuery}
              onSelectWorkspace={id => void selectWorkspace(id)}
              onAddWorkspace={async p => {
                await addWorkspace(p)
              }}
              onDeleteWorkspace={ws => void handleDeleteWorkspace(ws)}
              onCreateWorktree={async branch => {
                await createWorktreeWorkspace(branch)
                pushToast(`已创建隔离 Worktree: ${branch}`, 'success')
              }}
              onNewChat={() => workspace && newDraftTab(workspace.id)}
              onOpenSession={handleOpenSession}
              onDeleteSession={session => void handleDeleteSession(session)}
              onClearHistory={() => void handleClearHistory()}
            />
          )}

          <main className="flex min-w-0 flex-1 flex-col bg-[var(--dsw-alias-bg-base)]">
            <DshConversationHeader
              tabs={workspaceTabs}
              activeTabId={activeTab?.id ?? null}
              sessionTitle={activeTab?.title ?? '新会话'}
              statusBySession={statusBySession}
              permissionMode={permissionMode}
              gitInfo={gitInfo}
              contextUsage={contextUsage}
              subagents={subagents}
              connected={connected}
              onActivateTab={activateTab}
              onCloseTab={closeTab}
              onNewTab={() => workspace && newDraftTab(workspace.id)}
              onPermissionChange={mode => void handlePermissionChange(mode)}
            />

            {dshSubTab === 'chat' && (
              <>
                <MessageList
                  hasWorkspace={Boolean(workspace)}
                  items={items}
                  activeRunId={activeRunId}
                  queuedPrompts={queuedPrompts}
                  latestTraceTokens={latestTraceTokens}
                  hideApprovals
                  onAddWorkspace={async p => {
                    await addWorkspace(p)
                  }}
                  onSuggestion={text => setPrompt(text)}
                  onApproval={handleApproval}
                  onQuestions={handleQuestions}
                  onPlanDecision={handlePlanDecision}
                  onRewind={handleRewind}
                  onOpenFile={handleOpenFileInWorkbench}
                />

                {pendingApprovals.length > 0 && (
                  <div data-testid="approval-dock" className="shrink-0 px-4 pt-2 pb-1 sm:px-8">
                    <div className="mx-auto max-w-3xl space-y-2">
                      {pendingApprovals.map(item => (
                        <PermissionDialog
                          key={item.id}
                          item={item}
                          onDecision={decision => handleApproval(item.requestId, decision)}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {workspace && (
                  <Composer
                    workspaceId={workspace.id}
                    prompt={prompt}
                    onPromptChange={setPrompt}
                    commands={commands}
                    skills={extensions}
                    model={selectedModel}
                    onModelChange={setSelectedModel}
                    providers={bootstrap?.providers ?? []}
                    permission={permissionMode}
                    onPermissionChange={mode => void handlePermissionChange(mode)}
                    modelReady={bootstrap?.model_ready ?? false}
                    activeRunId={activeRunId}
                    error={wsError}
                    onRetryConnection={() => void loadInitial()}
                    retryingConnection={workspaceLoading}
                    contextUsage={contextUsage}
                    turnsCount={turnsCount}
                    stepsCount={stepsCount}
                    latestTrace={latestTrace}
                    onSend={mode => void handleSend(mode)}
                    onCancelRun={handleCancelRun}
                  />
                )}
              </>
            )}

            {dshSubTab === 'trajectory' && workspace && (
              <div className="min-h-0 flex-1 overflow-hidden">
                <TrajectoryView
                  workspaceId={workspace.id}
                  sessionId={activeSessionId}
                  items={items}
                  traces={traces}
                  subagents={subagents}
                  activeRunId={activeRunId}
                  onOpenFile={handleOpenFileInWorkbench}
                />
              </div>
            )}

            {dshSubTab === 'context' && (
              <ContextTab
                contextUsage={contextUsage}
                items={items}
                activeRunId={activeRunId}
                onCompact={handleCompactRun}
                onOpenFile={handleOpenFileInWorkbench}
              />
            )}
          </main>

          {workspace && (
            <WorkbenchDrawer
              workspaceId={workspace.id}
              workspacePath={workspace.path}
              runId={activeRunId}
              subagents={subagents}
              onMentionFile={path => {
                setPrompt(prev => (prev.trim() ? `${prev.trimEnd()} @${path} ` : `@${path} `))
              }}
            />
          )}
        </>
      )}

      <WorkspaceSwitcherModal
        workspaces={workspaces}
        activeWorkspace={workspace}
        activeSessionId={activeSessionId}
        activeSessions={sessions}
        onSelectWorkspace={id => selectWorkspace(id)}
        onAddWorkspace={async p => {
          await addWorkspace(p)
        }}
        onOpenSession={(wsId, session) => {
          openSessionTab(wsId, session.session_id, session.summary || '会话')
        }}
        onNewSession={wsId => newDraftTab(wsId)}
      />

      <SettingsModal
        workspaceId={workspace?.id ?? null}
        onRefreshBootstrap={async () => {
          if (workspace) await loadWorkspace(workspace.id)
        }}
      />

      <CommandPalette
        workspaceId={workspace?.id ?? null}
        onNewChat={() => workspace && newDraftTab(workspace.id)}
        onOpenSession={(sid, summary) => {
          if (workspace) {
            openSessionTab(workspace.id, sid, summary)
            updateTabTitle(sid, summary)
          }
        }}
      />

      <ToastContainer />
    </div>
  )
}
