import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as websocket from '@/api/websocket'
import { useUIStore } from '@/stores/uiStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'
import { App } from './App'

function mockWorkspaceRefresh() {
  const workspace = { id: 'ws-refresh', name: 'refresh', path: '/tmp/refresh' }
  const respondToBootstrap = vi.fn(async () => Response.json({
    version: '0.4.5',
    workspace,
    workspaces: [workspace],
    permission_mode: 'default',
    providers: [],
    primary_provider: null,
    fallback_chain: [],
    model_ready: false,
    mcp_status: { total: 0, loaded: 0, failed_servers: [], lazy: 0 },
    skill_roots: [],
  }))
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'http://localhost').pathname
    if (path === '/api/v1/workspaces') return Response.json({ selected: workspace.id, items: [workspace] })
    if (path === '/api/v1/bootstrap') return respondToBootstrap()
    if (path.endsWith('/commands')) return Response.json({ items: [] })
    if (path.endsWith('/sessions') || path.endsWith('/traces')) return Response.json([])
    return Response.json({})
  }))
  let handlers: websocket.SocketHandlers
  let sequence = 0
  const createSocket = vi.spyOn(websocket, 'createWorkspaceSocket').mockImplementation((_id, _after, nextHandlers) => {
    handlers = nextHandlers
    const socket = new websocket.ResilientWebSocket(async () => '', nextHandlers)
    vi.spyOn(socket, 'connect').mockImplementation(() => nextHandlers.onStateChange?.('connected'))
    return socket
  })
  return {
    respondToBootstrap,
    createSocket,
    publishChange: () => handlers.onMessage({ type: 'extensions.changed', stream_sequence: ++sequence }),
    reconnect: () => handlers.onStateChange?.('connected'),
  }
}

describe('App shell', () => {
  beforeEach(() => {
    localStorage.clear()
    useWorkspaceStore.setState(useWorkspaceStore.getInitialState())
    useUIStore.setState({ layoutMode: 'vscode' })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/api/v1/auth/status')) {
          return new Response(
            JSON.stringify({ remote_enabled: false, is_loopback: true, requires_auth: false }),
          )
        }
        if (url.includes('/api/v1/workspaces')) {
          return new Response(JSON.stringify({ selected: null, items: [] }))
        }
        return new Response(JSON.stringify({}))
      }),
    )
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('keeps the connection error visible until the failed bootstrap request really recovers', async () => {
    useUIStore.setState({ layoutMode: 'dsh', dshSubTab: 'chat', settingsOpen: false })
    const { createSocket, publishChange, reconnect, respondToBootstrap } = mockWorkspaceRefresh()
    render(<App />)
    await waitFor(() => expect(createSocket).toHaveBeenCalledTimes(1))
    vi.useFakeTimers()
    for (let attempt = 0; attempt < 7; attempt++) {
      respondToBootstrap.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    }
    await act(async () => {
      publishChange()
      await vi.advanceTimersByTimeAsync(16_000)
    })
    const error = /无法连接 Windcode 服务（GET \/api\/v1\/bootstrap）/
    expect(screen.getByText(error)).toBeInTheDocument()

    const bootstrap = await respondToBootstrap.getMockImplementation()!()
    let recover: (response: Response) => void = () => {}
    respondToBootstrap.mockImplementationOnce(() => new Promise(resolve => { recover = resolve }))
    act(reconnect)
    expect(screen.getByText(error)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重试连接' })).toBeDisabled()
    await act(async () => recover(bootstrap))
    expect(screen.queryByText(error)).not.toBeInTheDocument()
  })

  it('keeps the workspace socket subscribed when a configuration event refreshes the same workspace', async () => {
    useUIStore.setState({ layoutMode: 'dsh', dshSubTab: 'chat', settingsOpen: false })
    const { createSocket, publishChange, respondToBootstrap } = mockWorkspaceRefresh()
    render(<App />)
    await waitFor(() => expect(createSocket).toHaveBeenCalledTimes(1))
    await act(async () => publishChange())
    expect(respondToBootstrap).toHaveBeenCalledTimes(2)
    expect(createSocket).toHaveBeenCalledTimes(1)
  })

  it('ignores a late bootstrap failure after a newer refresh has succeeded', async () => {
    useUIStore.setState({ layoutMode: 'dsh', dshSubTab: 'chat', settingsOpen: false })
    const { createSocket, publishChange, respondToBootstrap } = mockWorkspaceRefresh()
    render(<App />)
    await waitFor(() => expect(createSocket).toHaveBeenCalledTimes(1))

    let fail: (error: Error) => void = () => {}
    respondToBootstrap.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject }))
    act(publishChange)
    await act(async () => publishChange())
    expect(respondToBootstrap).toHaveBeenCalledTimes(3)
    await act(async () => fail(new Error('Previous bootstrap request failed')))
    expect(screen.queryByText('Previous bootstrap request failed')).not.toBeInTheDocument()
  })

  it('renders empty workspace hero when no workspace is selected', async () => {
    render(<App />)
    await waitFor(() => {
      expect(screen.getByText('打开一个代码工作区')).toBeInTheDocument()
    })
  })

  it('switches cleanly between VS Code mode and DSH mode', async () => {
    const ws = { id: 'w1', name: 'demo', path: '/tmp/demo' }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/dsh-vscode/api/workspace')) {
          return new Response(JSON.stringify({ ok: true, value: { cwd: '/tmp/demo', name: 'demo' } }))
        }
        if (url.includes('/dsh-vscode/api/fs.list')) {
          return new Response(JSON.stringify({ ok: true, value: [] }))
        }
        if (url.includes('/dsh-vscode/api/git.status')) {
          return new Response(
            JSON.stringify({
              ok: true,
              value: { repository: '/tmp/demo', branch: 'main', dirty: false, changes: [], branches: ['main'], ahead: 0, behind: 0 },
            }),
          )
        }
        if (url.includes('/dsh-vscode/api/lsp.status')) {
          return new Response(JSON.stringify({ ok: true, value: [] }))
        }
        if (url.includes('/dsh-vscode/api/review.feed')) {
          return new Response(JSON.stringify({ ok: true, value: { seq: 0, changes: [] } }))
        }
        if (url.includes('/dsh-vscode/api/commit.models')) {
          return new Response(JSON.stringify({ ok: true, value: { models: [], unavailable: [] } }))
        }
        if (url.includes('/dsh-vscode/api/')) {
          return new Response(JSON.stringify({ ok: true, value: {} }))
        }
        if (url.includes('/api/v1/auth/status')) {
          return new Response(
            JSON.stringify({ remote_enabled: false, is_loopback: true, requires_auth: false }),
          )
        }
        if (url.includes('/api/v1/workspaces/w1/commands')) {
          return new Response(JSON.stringify({ items: [] }))
        }
        if (url.includes('/api/v1/workspaces/w1/git/info')) {
          return new Response(
            JSON.stringify({ is_git: true, branch: 'main', dirty_count: 0, branches: ['main'], worktrees: [] }),
          )
        }
        if (url.includes('/api/v1/workspaces/w1/sessions')) {
          return new Response(JSON.stringify([]))
        }
        if (url.includes('/api/v1/workspaces/w1/files/tree')) {
          return new Response(JSON.stringify({ path: '', items: [] }))
        }
        if (url.includes('/api/v1/workspaces/w1/extensions')) {
          return new Response(JSON.stringify([]))
        }
        if (url.includes('/api/v1/workspaces')) {
          return new Response(JSON.stringify({ selected: 'w1', items: [ws] }))
        }
        if (url.includes('/api/v1/bootstrap')) {
          return new Response(
            JSON.stringify({
              version: '0.4.5',
              workspace: ws,
              workspaces: [ws],
              permission_mode: 'default',
              providers: [],
              primary_provider: null,
              fallback_chain: [],
              model_ready: false,
              mcp_status: { total: 0, loaded: 0, failed_servers: [], lazy: 0 },
              skill_roots: [],
            }),
          )
        }
        return new Response(JSON.stringify({}))
      }),
    )

    render(<App />)
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'VS Code 工作台' })).toBeInTheDocument()
      expect(screen.getAllByTitle('资源管理器').length).toBeGreaterThan(0)
      expect(screen.getByTitle('源代码管理')).toBeInTheDocument()
    })

    // Switch to DSH mode via Workbench bottom Home button
    fireEvent.click(screen.getAllByTitle('返回对话')[0]!)
    await waitFor(() => {
      expect(
        screen.getByTitle('切换到 VS Code 工作台模式 (Cmd/Ctrl+Shift+V)'),
      ).toBeInTheDocument()
    })

    // Switch back to VS Code mode
    fireEvent.click(screen.getByTitle('切换到 VS Code 工作台模式 (Cmd/Ctrl+Shift+V)'))
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'VS Code 工作台' })).toBeInTheDocument()
    })
  })

  it('renders DSH home sidebar, conversation sub-tabs, and unified settings modal', async () => {
    const ws = { id: 'w1', name: 'demo', path: '/tmp/demo' }
    useUIStore.setState({ layoutMode: 'dsh', dshSubTab: 'chat', settingsOpen: false })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/api/v1/auth/status')) {
          return new Response(
            JSON.stringify({ remote_enabled: false, is_loopback: true, requires_auth: false }),
          )
        }
        if (url.includes('/api/v1/workspaces/w1/commands')) {
          return new Response(JSON.stringify({ items: [] }))
        }
        if (url.includes('/api/v1/workspaces/w1/git/info')) {
          return new Response(
            JSON.stringify({ is_git: true, branch: 'main', dirty_count: 0, branches: ['main'], worktrees: [] }),
          )
        }
        if (url.includes('/api/v1/workspaces/w1/sessions')) {
          return new Response(JSON.stringify([]))
        }
        if (url.includes('/api/v1/workspaces/w1/extensions')) {
          return new Response(JSON.stringify([]))
        }
        if (url.includes('/api/v1/workspaces/w1/traces')) {
          return new Response(JSON.stringify({ items: [] }))
        }
        if (url.includes('/api/v1/workspaces')) {
          return new Response(JSON.stringify({ selected: 'w1', items: [ws] }))
        }
        if (url.includes('/api/v1/bootstrap')) {
          return new Response(
            JSON.stringify({
              version: '0.4.5',
              workspace: ws,
              workspaces: [ws],
              permission_mode: 'default',
              providers: [],
              primary_provider: null,
              fallback_chain: [],
              model_ready: false,
              mcp_status: { total: 0, loaded: 0, failed_servers: [], lazy: 0 },
              skill_roots: [],
            }),
          )
        }
        return new Response(JSON.stringify({}))
      }),
    )

    render(<App />)
    await waitFor(() => {
      expect(screen.getByText('windcode')).toBeInTheDocument()
    })

    expect(screen.getByRole('button', { name: '新会话' })).toBeInTheDocument()
    expect(screen.getByText('VS Code 工作台')).toBeInTheDocument()
    expect(screen.getByText('工作区')).toBeInTheDocument()

    // Switch sub-tabs: 对话 -> 轨迹 -> 上下文
    fireEvent.click(screen.getByRole('tab', { name: /轨迹/ }))
    await waitFor(() => {
      expect(screen.getByRole('toolbar', { name: '轨迹工具栏' })).toBeInTheDocument()
      expect(screen.getByRole('region', { name: '轨迹时间线' })).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('tab', { name: /上下文/ }))
    await waitFor(() => {
      expect(screen.getByText('上下文窗口占用')).toBeInTheDocument()
      expect(screen.getByText('本会话产物与关联文件')).toBeInTheDocument()
    })

    // Open unified settings modal and visit 工作台 section
    fireEvent.click(screen.getByText('更多 / 设置'))
    const dialog = await screen.findByRole('dialog', { name: 'Windcode 设置' })
    fireEvent.click(within(dialog).getByRole('button', { name: '工作台' }))
    expect(within(dialog).getByText('Git 对比样式')).toBeInTheDocument()
  })
})
