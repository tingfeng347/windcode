import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { GIT_LOG_PAGE_SIZE } from '../shared/git.ts'
import type { GitCommit, GitStatus } from '../shared/types.ts'
import { ApiError, api } from '../transport/api.ts'
import { GitView } from './Workbench.tsx'

vi.mock('@xterm/xterm', () => ({ Terminal: vi.fn() }))
vi.mock('../transport/api.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../transport/api.ts')>(),
  api: vi.fn(),
}))

const workspace = '/project'
const repositories = [{ path: '.', name: 'project' }, { path: 'nested', name: 'nested' }]

function commit(repository: string, index: number): GitCommit {
  return {
    hash: `${repository}-${index}`,
    parents: [],
    author: 'Test',
    date: '2026-12-01T00:00:00Z',
    subject: `${repository} commit ${index}`,
    refs: [],
  }
}

function renderGit(visible = true) {
  return <GitView visible={visible} cwd={workspace} sessionId="workspace" statusSlot={null}
    preferences={{ detail: 'standard', language: 'auto' }} changesView="list" setChangesView={vi.fn()}
    modelAvailable={false} modelConfigured={false} modelHint="" onOpenFile={vi.fn()} onDiff={vi.fn()} />
}

beforeEach(() => {
  localStorage.clear()
  vi.mocked(api).mockReset().mockImplementation(async (method, body) => {
    const repository = String(body.repository ?? '.')
    if (method === 'git.repositories') return repositories
    if (method === 'git.status') {
      return { repository, branch: 'main', ahead: 0, behind: 0, changes: [] } satisfies GitStatus
    }
    if (method === 'git.action' && body.action === 'log') {
      return body.skip === 0
        ? Array.from({ length: GIT_LOG_PAGE_SIZE }, (_, index) => commit(repository, index))
        : [commit(repository, GIT_LOG_PAGE_SIZE)]
    }
    throw new Error(`Unexpected request: ${method}`)
  })
})

it('pages the selected repository when the shared commit graph scrolls near the end', async () => {
  const { container, rerender } = render(renderGit())
  const repositoryPicker = await screen.findByRole('combobox', { name: '选择图表仓库' })
  await screen.findByRole('button', { name: '. commit 0' })
  fireEvent.change(repositoryPicker, { target: { value: 'nested' } })
  await screen.findByRole('button', { name: 'nested commit 0' })
  expect(screen.queryByRole('button', { name: '. commit 0' })).toBeNull()

  const graph = container.querySelector('.dvw-graph-list')!
  Object.defineProperties(graph, {
    clientHeight: { value: 300 },
    scrollHeight: { value: 1500 },
    scrollTop: { value: 1170 },
  })
  fireEvent.scroll(graph)
  fireEvent.scroll(graph)
  await screen.findByRole('button', { name: `nested commit ${GIT_LOG_PAGE_SIZE}` })
  expect(vi.mocked(api).mock.calls.filter(([, body]) => body.skip === GIT_LOG_PAGE_SIZE)).toEqual([
    ['git.action', { sessionId: 'workspace', repository: 'nested', action: 'log', skip: GIT_LOG_PAGE_SIZE }],
  ])
  expect(screen.getByRole('button', { name: 'nested commit 0' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '加载更多提交' })).toBeNull()
  rerender(renderGit(false))
  expect(screen.queryByRole('combobox', { name: '选择图表仓库' })).toBeNull()
})

it('persists closed repositories and reopens them with their own commit graph', async () => {
  const initial = render(renderGit())
  const nested = await screen.findByRole('region', { name: 'Git 仓库：nested（nested）' })
  fireEvent.click(await within(nested).findByRole('button', { name: '更多操作' }))
  fireEvent.click(within(nested).getByRole('menuitem', { name: '关闭仓库' }))
  await waitFor(() => expect(nested).not.toBeInTheDocument())
  initial.unmount()

  render(renderGit())
  fireEvent.click(await screen.findByRole('button', { name: '仓库操作' }))
  expect(screen.queryByRole('region', { name: 'Git 仓库：nested（nested）' })).toBeNull()
  fireEvent.click(screen.getByRole('menuitem', { name: '重新打开已关闭的仓库' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'nested（nested）' }))
  expect(await screen.findByRole('region', { name: 'Git 仓库：nested（nested）' })).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'nested commit 0' })).toBeInTheDocument()
})

it('opens the single-repository view when the running host predates repository discovery', async () => {
  const currentHost = vi.mocked(api).getMockImplementation()!
  let outdated = true
  vi.mocked(api).mockImplementation(async (...args) => {
    const [method, body] = args
    if (outdated && method === 'git.repositories') {
      throw new ApiError('not-found', 'unknown workbench API method git.repositories')
    }
    if (outdated && method === 'git.action' && body.action === 'log') {
      return [commit('.', 0)]
    }
    return currentHost(...args)
  })

  render(renderGit())
  expect(await screen.findByRole('button', { name: '. commit 0' })).toBeInTheDocument()
  expect(screen.getByText('当前工作台宿主仅支持单仓库。重启 Windcode 后可使用多仓库管理。'))
    .toBeInTheDocument()
  expect(screen.queryByRole('alert')).toBeNull()

  outdated = false
  fireEvent.click(screen.getByRole('button', { name: '刷新 Git 仓库' }))
  expect(await screen.findByRole('combobox', { name: '选择图表仓库' })).toBeInTheDocument()
  expect(screen.queryByText(/当前工作台宿主仅支持单仓库/)).toBeNull()
})
