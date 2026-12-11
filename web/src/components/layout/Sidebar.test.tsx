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

  it('places collapse button inside macOS top drag strip separate from HARNESS badge', () => {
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
    expect(strip).not.toHaveTextContent('HARNESS')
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
    expect(screen.getByText('HARNESS')).toHaveClass('shrink-0')
  })
})
