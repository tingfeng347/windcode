import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api/client'
import { useWorkbenchStore } from '@/stores/workbenchStore'
import { WorkbenchDrawer } from './WorkbenchDrawer'

vi.mock('@/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/api/client')>('@/api/client')
  return {
    ...actual,
    api: vi.fn(),
  }
})

vi.mock('@/components/markdown/CodeViewer', () => ({
  CodeViewer: ({ code, filename }: { code: string; filename?: string }) => (
    <pre data-testid="mock-code-viewer" data-filename={filename}>
      {code}
    </pre>
  ),
}))

vi.mock('./TerminalTab', () => ({
  TerminalTab: () => <div data-testid="mock-terminal-tab" />,
}))

const mockApi = vi.mocked(api)

describe('WorkbenchDrawer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useWorkbenchStore.setState({
      open: true,
      fullscreen: false,
      width: 480,
      activeTab: 'files',
      selectedDiffPath: null,
      selectedFilePath: null,
    })

    mockApi.mockImplementation(async (path: string) => {
      if (path.includes('/files/tree')) {
        return {
          path: '',
          items: [
            { name: 'README.md', path: 'README.md', kind: 'file', size: 120 },
            { name: 'src', path: 'src', kind: 'dir', size: 0 },
            { name: 'package.json', path: 'package.json', kind: 'file', size: 42 },
          ],
        }
      }
      if (path.includes('/files/content')) {
        return {
          path: 'README.md',
          content: '# Windcode',
          binary: false,
          size: 10,
        }
      }
      if (path.includes('/git/changes')) {
        return { items: [] }
      }
      if (path.includes('/traces')) {
        return { traces: [] }
      }
      return {}
    })
  })

  it('renders DSH tabs without Preview and switches active tab cleanly', async () => {
    render(
      <WorkbenchDrawer
        workspaceId="w1"
        workspacePath="/tmp/windcode"
        runId={null}
        subagents={[]}
        onMentionFile={vi.fn()}
      />,
    )

    expect(screen.getByRole('tab', { name: '文件' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: '变更' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '终端' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '子智能体' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '追踪' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /Preview/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /预览/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: '变更' }))
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: '变更' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByText('工作区变更 (0)')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('tab', { name: '子智能体' }))
    expect(screen.getByRole('tab', { name: '子智能体' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('子智能体 (0)')).toBeInTheDocument()
  })

  it('browses files, searches, views file content, mentions to chat, and returns to tree', async () => {
    const onMentionFile = vi.fn()
    render(
      <WorkbenchDrawer
        workspaceId="w1"
        workspacePath="/tmp/windcode"
        runId={null}
        subagents={[]}
        onMentionFile={onMentionFile}
      />,
    )

    expect(await screen.findByText('package.json')).toBeInTheDocument()
    expect(screen.getByText('/tmp/windcode')).toBeInTheDocument()

    const searchBtn = screen.getByRole('button', { name: '搜索文件' })
    fireEvent.click(searchBtn)
    const searchInput = screen.getByPlaceholderText('筛选当前已展开文件...')
    fireEvent.change(searchInput, { target: { value: 'readme' } })

    expect(screen.queryByText('package.json')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /README\.md/ }))

    const viewer = await screen.findByTestId('mock-code-viewer')
    expect(viewer).toHaveTextContent('# Windcode')

    fireEvent.click(screen.getByRole('button', { name: '引用到对话' }))
    expect(onMentionFile).toHaveBeenCalledWith('README.md')

    fireEvent.click(screen.getByRole('button', { name: '返回文件列表' }))
    expect(useWorkbenchStore.getState().selectedFilePath).toBeNull()
    expect(screen.queryByTestId('mock-code-viewer')).not.toBeInTheDocument()
  })

  it('supports fullscreen toggle and panel collapse controls', async () => {
    render(
      <WorkbenchDrawer
        workspaceId="w1"
        workspacePath="/tmp/windcode"
        runId={null}
        subagents={[]}
        onMentionFile={vi.fn()}
      />,
    )

    await screen.findByText('README.md')

    fireEvent.click(screen.getByRole('button', { name: '全屏展开' }))
    expect(useWorkbenchStore.getState().fullscreen).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: '退出全屏' }))
    expect(useWorkbenchStore.getState().fullscreen).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: '收起右侧栏' }))
    expect(useWorkbenchStore.getState().open).toBe(false)
  })
})
