import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUIStore } from '@/stores/uiStore'
import { Sidebar } from './Sidebar'

function renderSidebar() {
  return render(
    <Sidebar
      workspaces={[{ id: 'w1', name: 'windcode', path: '/tmp/windcode' }]}
      workspace={{ id: 'w1', name: 'windcode', path: '/tmp/windcode' }}
      gitInfo={null}
      sessions={[]}
      activeSessionId={null}
      sessionQuery=""
      onSessionQueryChange={vi.fn()}
      onSelectWorkspace={vi.fn()}
      onAddWorkspace={vi.fn(async () => undefined)}
      onCreateWorktree={vi.fn(async () => undefined)}
      onNewChat={vi.fn()}
      onOpenSession={vi.fn()}
      onClearHistory={vi.fn()}
    />,
  )
}

describe('Sidebar', () => {
  const originalDesktopHost = window.desktopHost

  beforeEach(() => {
    useUIStore.setState({ sidebarOpen: true, sidebarWidth: 264 })
  })

  afterEach(() => {
    if (originalDesktopHost === undefined) {
      delete window.desktopHost
    } else {
      window.desktopHost = originalDesktopHost
    }
  })

  it('places collapse button inside macOS top drag strip without HARNESS badge', () => {
    window.desktopHost = {
      isDesktop: true,
      platform: 'darwin',
      supportsNativePreview: true,
      pickDirectory: vi.fn(async () => null),
      openExternal: vi.fn(async () => undefined),
      getServerInfo: vi.fn(async () => ({
        serverUrl: 'http://127.0.0.1:8765',
        workspace: null,
        token: null,
      })),
    }

    renderSidebar()

    const strip = screen.getByTestId('sidebar-macos-strip')
    const collapseBtn = screen.getByRole('button', { name: '收起侧边栏' })
    expect(strip).toContainElement(collapseBtn)
    expect(screen.getAllByText('windcode').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('HARNESS')).not.toBeInTheDocument()
    expect(collapseBtn).toHaveClass('shrink-0')

    fireEvent.click(collapseBtn)
    expect(useUIStore.getState().sidebarOpen).toBe(false)
  })

  it('renders non-overlapping shrink-0 collapse button in web mode', () => {
    delete window.desktopHost
    useUIStore.setState({ sidebarOpen: true, sidebarWidth: 220 })

    renderSidebar()

    expect(screen.queryByTestId('sidebar-macos-strip')).not.toBeInTheDocument()
    const collapseBtn = screen.getByRole('button', { name: '收起侧边栏' })
    expect(collapseBtn).toHaveClass('shrink-0')
    expect(screen.getAllByText('windcode').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('HARNESS')).not.toBeInTheDocument()
  })

  it('renders delete buttons per session without triggering open and disables running sessions', () => {
    delete window.desktopHost
    const onOpenSession = vi.fn()
    const onDeleteSession = vi.fn()

    render(
      <Sidebar
        workspaces={[{ id: 'w1', name: 'windcode', path: '/tmp/windcode' }]}
        workspace={{ id: 'w1', name: 'windcode', path: '/tmp/windcode' }}
        gitInfo={null}
        sessions={[
          {
            session_id: 's1',
            created_at: '2026-12-07T10:00:00Z',
            updated_at: '2026-12-07T10:00:00Z',
            status: 'active',
            summary: '现在的时间',
            runtime_status: 'idle',
          },
          {
            session_id: 's2',
            created_at: '2026-12-07T10:05:00Z',
            updated_at: '2026-12-07T10:05:00Z',
            status: 'active',
            summary: '运行中任务',
            runtime_status: 'running',
          },
        ]}
        activeSessionId="s1"
        sessionQuery=""
        onSessionQueryChange={vi.fn()}
        onSelectWorkspace={vi.fn()}
        onAddWorkspace={vi.fn(async () => undefined)}
        onCreateWorktree={vi.fn(async () => undefined)}
        onNewChat={vi.fn()}
        onOpenSession={onOpenSession}
        onDeleteSession={onDeleteSession}
        onClearHistory={vi.fn()}
      />,
    )

    const delIdle = screen.getByRole('button', { name: '删除会话 现在的时间' })
    fireEvent.click(delIdle)
    expect(onDeleteSession).toHaveBeenCalledTimes(1)
    expect(onDeleteSession).toHaveBeenCalledWith(expect.objectContaining({ session_id: 's1' }))
    expect(onOpenSession).not.toHaveBeenCalled()

    const delRunning = screen.getByRole('button', { name: '删除会话 运行中任务' })
    expect(delRunning).toBeDisabled()
  })

  it('renders remove button per workspace without triggering workspace selection', () => {
    delete window.desktopHost
    const onSelectWorkspace = vi.fn()
    const onDeleteWorkspace = vi.fn()

    render(
      <Sidebar
        workspaces={[
          { id: 'w1', name: 'windcode', path: '/tmp/windcode' },
          { id: 'w2', name: 'project', path: '/tmp/pytest-project' },
        ]}
        workspace={{ id: 'w1', name: 'windcode', path: '/tmp/windcode' }}
        gitInfo={null}
        sessions={[]}
        activeSessionId={null}
        sessionQuery=""
        onSessionQueryChange={vi.fn()}
        onSelectWorkspace={onSelectWorkspace}
        onAddWorkspace={vi.fn(async () => undefined)}
        onDeleteWorkspace={onDeleteWorkspace}
        onCreateWorktree={vi.fn(async () => undefined)}
        onNewChat={vi.fn()}
        onOpenSession={vi.fn()}
        onClearHistory={vi.fn()}
      />,
    )

    const removeBtn = screen.getByRole('button', { name: '移除工作区 project' })
    fireEvent.click(removeBtn)
    expect(onDeleteWorkspace).toHaveBeenCalledTimes(1)
    expect(onDeleteWorkspace).toHaveBeenCalledWith(expect.objectContaining({ id: 'w2', name: 'project' }))
    expect(onSelectWorkspace).not.toHaveBeenCalled()
  })
})
