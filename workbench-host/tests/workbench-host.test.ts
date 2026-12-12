import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startWorkbenchHostServer, type StartedWorkbenchHost } from '../src/server.ts'
import { GIT_LOG_PAGE_SIZE } from '../src/shared/git.ts'
import type { GitCommit, GitRepository, GitStatus } from '../src/shared/types.ts'

async function startMockHarness(workspacePath: string): Promise<{
  server: Server
  url: string
  close(): Promise<void>
}> {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (url.pathname === '/api/v1/workspaces') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          selected: 'ws-main',
          items: [{ id: 'ws-main', name: path.basename(workspacePath), path: workspacePath }],
        }),
      )
      return
    }
    if (url.pathname === '/api/v1/auth/status') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ remote_enabled: false, is_loopback: true, requires_auth: false }))
      return
    }
    res.writeHead(404)
    res.end('not found')
  })

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()))
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw new Error('mock harness failed')
  return {
    server,
    url: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>(resolve => server.close(() => resolve())),
  }
}

describe('Windcode Workbench Host M1', () => {
  let repoDir = ''
  let harness: Awaited<ReturnType<typeof startMockHarness>>
  let hostServer: StartedWorkbenchHost

  beforeAll(async () => {
    repoDir = await mkdtemp(path.join(tmpdir(), 'windcode-wb-host-'))
    await mkdir(path.join(repoDir, 'src'), { recursive: true })
    await writeFile(path.join(repoDir, 'src', 'hello.ts'), 'export const greeting = "hello windcode"\n', 'utf8')
    await writeFile(path.join(repoDir, 'README.md'), '# Demo Repo\n', 'utf8')

    execFileSync('git', ['init'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['config', 'user.email', 'test@windcode.dev'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['config', 'user.name', 'Windcode Test'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['add', '.'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['commit', '-m', 'init'], { cwd: repoDir, stdio: 'ignore' })

    // Introduce an unstaged edit so git.status reports a real modification
    await writeFile(path.join(repoDir, 'README.md'), '# Demo Repo\n\nUpdated.\n', 'utf8')

    harness = await startMockHarness(repoDir)
    hostServer = await startWorkbenchHostServer({
      host: '127.0.0.1',
      port: 0,
      harnessUrl: harness.url,
    })
  })

  afterAll(async () => {
    await hostServer.close()
    await harness.close()
    await rm(repoDir, { recursive: true, force: true })
  })

  it('resolves GET and POST /dsh-vscode/api/workspace to the Windcode workspace cwd', async () => {
    const getRes = await fetch(`${hostServer.url}/dsh-vscode/api/workspace`)
    expect(getRes.status).toBe(200)
    const getBody = (await getRes.json()) as { ok: boolean; value: { cwd: string; name: string } }
    expect(getBody.ok).toBe(true)
    expect(getBody.value.cwd).toBe(repoDir)

    const postRes = await fetch(`${hostServer.url}/dsh-vscode/api/workspace`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: 'ws-main' }),
    })
    expect(postRes.status).toBe(200)
    const postBody = (await postRes.json()) as { ok: boolean; value: { cwd: string; name: string } }
    expect(postBody.ok).toBe(true)
    expect(postBody.value.cwd).toBe(repoDir)
    expect(postBody.value.name).toBe(path.basename(repoDir))
  })

  it('lists, reads, and saves workspace files with revision validation', async () => {
    const listRes = await fetch(`${hostServer.url}/dsh-vscode/api/fs.list`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: 'ws-main', path: '' }),
    })
    expect(listRes.status).toBe(200)
    const listBody = (await listRes.json()) as { ok: boolean; value: Array<{ name: string; kind: string }> }
    expect(listBody.ok).toBe(true)
    expect(listBody.value.some(entry => entry.name === 'src' && entry.kind === 'directory')).toBe(true)

    const readRes = await fetch(`${hostServer.url}/dsh-vscode/api/fs.read`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: 'ws-main', path: 'src/hello.ts' }),
    })
    expect(readRes.status).toBe(200)
    const readBody = (await readRes.json()) as { ok: boolean; value: { content: string; revision: string } }
    expect(readBody.ok).toBe(true)
    expect(readBody.value.content).toContain('hello windcode')

    const saveRes = await fetch(`${hostServer.url}/dsh-vscode/api/fs.save`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'ws-main',
        path: 'src/hello.ts',
        content: 'export const greeting = "updated windcode"\n',
        revision: readBody.value.revision,
      }),
    })
    expect(saveRes.status).toBe(200)
    const saveBody = (await saveRes.json()) as { ok: boolean; value: { revision: string } }
    expect(saveBody.ok).toBe(true)
    expect(saveBody.value.revision).not.toBe(readBody.value.revision)
  })

  it('searches workspace files with ripgrep', async () => {
    const res = await fetch(`${hostServer.url}/dsh-vscode/api/search`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: 'ws-main', query: 'updated windcode' }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      ok: boolean
      value: { matches: Array<{ path: string; line: number; preview: string }>; limited: boolean }
    }
    expect(body.ok).toBe(true)
    expect(body.value.matches.some(match => match.path === 'src/hello.ts')).toBe(true)
  })

  it('returns git.status for the Windcode workspace repository', async () => {
    const res = await fetch(`${hostServer.url}/dsh-vscode/api/git.status`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: 'ws-main' }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      ok: boolean
      value: { repository: string; branch: string; changes: Array<{ path: string }> }
    }
    expect(body.ok).toBe(true)
    expect(body.value.repository).toBeTruthy()
    expect(body.value.changes.some(change => change.path === 'README.md')).toBe(true)
  })

  it('discovers nested Git repositories and worktrees and scopes history and changes to the selected repository', async () => {
    const nested = path.join(repoDir, 'nested')
    const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
    const post = (method: string, body: Record<string, unknown> = {}) =>
      fetch(`${hostServer.url}/dsh-vscode/api/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: 'ws-main', ...body }),
      })
    async function value<T>(method: string, body?: Record<string, unknown>): Promise<T> {
      const response = await post(method, body)
      const result = await response.json() as { ok: boolean; value: T }
      expect(result.ok, JSON.stringify(result)).toBe(true)
      return result.value
    }

    await mkdir(nested)
    git(nested, 'init', '-q')
    git(nested, 'config', 'user.email', 'test@windcode.dev')
    git(nested, 'config', 'user.name', 'Windcode Test')
    await writeFile(path.join(nested, 'README.md'), '# Nested repository\n')
    await writeFile(path.join(nested, 'diagram.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><desc>nested</desc></svg>')
    git(nested, 'add', '.')
    git(nested, '-c', 'commit.gpgSign=false', 'commit', '-qm', 'nested initial')
    const rootCommit = git(nested, 'rev-parse', 'HEAD')
    const tree = git(nested, 'rev-parse', 'HEAD^{tree}')
    let head = rootCommit
    for (let index = 1; index <= GIT_LOG_PAGE_SIZE; index++) {
      head = git(nested, 'commit-tree', tree, '-p', head, '-m', `nested ${index}`)
    }
    git(nested, 'reset', '--hard', head)
    git(repoDir, 'worktree', 'add', '--quiet', '--detach', 'linked')
    if (process.platform !== 'win32') await symlink(nested, path.join(repoDir, 'alias'), 'dir')
    await writeFile(path.join(nested, 'README.md'), '# Nested change\n')

    const repositories = await value<GitRepository[]>('git.repositories')
    expect(repositories.map(repo => repo.path)).toEqual(['.', 'linked', 'nested'])
    const getLog = (skip: number) => value<GitCommit[]>('git.action', { action: 'log', repository: 'nested', skip })
    const first = await getLog(0)
    expect(first).toHaveLength(GIT_LOG_PAGE_SIZE)
    expect(first[0]?.hash).toBe(head)
    expect((await getLog(GIT_LOG_PAGE_SIZE)).map(commit => commit.hash)).toEqual([rootCommit])
    expect(await getLog(GIT_LOG_PAGE_SIZE * 2)).toEqual([])
    expect((await post('git.action', { action: 'log', repository: 'nested', skip: -1 })).status).toBe(400)

    const status = await value<GitStatus>('git.action', { action: 'stage', repository: 'nested', path: 'README.md' })
    expect(status.changes).toEqual([expect.objectContaining({ path: 'README.md', staged: true })])
    expect((await value<GitStatus>('git.status', { repository: '.' })).changes)
      .toContainEqual(expect.objectContaining({ path: 'README.md', staged: false }))

    const preview = await fetch(`${hostServer.url}/dsh-vscode/file?sessionId=ws-main&repository=nested&path=diagram.svg&commit=${rootCommit}`)
    expect(preview.status).toBe(200)
    expect(await preview.text()).toContain('<desc>nested</desc>')

    if (process.platform !== 'win32') expect((await post('git.status', { repository: 'alias' })).status).toBe(403)
    await rm(path.join(nested, '.git'), { recursive: true })
    expect((await post('git.action', { action: 'stage', repository: 'nested', path: 'README.md' })).status).toBe(404)
  })

  it('serves /dsh-vscode/health and static codicon font asset', async () => {
    const health = await fetch(`${hostServer.url}/dsh-vscode/health`)
    expect(health.status).toBe(200)
    const healthJson = (await health.json()) as { status: string }
    expect(healthJson.status).toBe('ok')

    const font = await fetch(`${hostServer.url}/dsh-vscode/codicons/codicon.ttf`)
    expect(font.status).toBe(200)
    expect((await font.arrayBuffer()).byteLength).toBeGreaterThan(1000)

    const fileIcon = await fetch(`${hostServer.url}/dsh-vscode/icon?name=package.json&kind=file`)
    expect(fileIcon.status).toBe(200)
    expect(fileIcon.headers.get('content-type')).toContain('image/svg+xml')
    expect(await fileIcon.text()).toContain('<svg')

    const dirIcon = await fetch(`${hostServer.url}/dsh-vscode/icon?name=src&kind=dir`)
    expect(dirIcon.status).toBe(200)
    expect(dirIcon.headers.get('content-type')).toContain('image/svg+xml')
    expect(await dirIcon.text()).toContain('<svg')

    const preview = await fetch(`${hostServer.url}/dsh-vscode/preview.js`)
    expect(preview.status).toBe(200)
    expect(preview.headers.get('content-type')).toContain('text/javascript')
    const previewBody = await preview.text()
    expect(previewBody.length).toBeGreaterThan(1000)
    expect(previewBody).not.toContain('placeholder')
  })

  it('rejects forwarded non-loopback requests when remote auth is disabled', async () => {
    const res = await fetch(`${hostServer.url}/dsh-vscode/api/workspace`, {
      headers: { 'x-forwarded-for': '203.0.113.10' },
    })
    expect(res.status).toBe(403)
  })
})
