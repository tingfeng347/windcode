import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
      expect(screen.getByRole('navigation', { name: '工作台活动栏' })).toBeInTheDocument()
    })

    // Switch to DSH mode via header button
    fireEvent.click(screen.getByTitle('切换到 DSH 对话模式 (Cmd/Ctrl+Shift+V)'))
    await waitFor(() => {
      expect(
        screen.getByTitle('切换到 VS Code 工作台模式 (Cmd/Ctrl+Shift+V)'),
      ).toBeInTheDocument()
    })

    // Switch back to VS Code mode
    fireEvent.click(screen.getByTitle('切换到 VS Code 工作台模式 (Cmd/Ctrl+Shift+V)'))
    await waitFor(() => {
      expect(screen.getByRole('navigation', { name: '工作台活动栏' })).toBeInTheDocument()
    })
  })
})
