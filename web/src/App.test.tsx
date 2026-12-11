import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUIStore } from '@/stores/uiStore'
import { App } from './App'

describe('App shell', () => {
  beforeEach(() => {
    localStorage.clear()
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
      expect(screen.getByText('HARNESS')).toBeInTheDocument()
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
