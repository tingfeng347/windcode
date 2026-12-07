import http from 'node:http'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  LogRingBuffer,
  pickFreePort,
  resolveSidecarCommand,
  waitForHealth,
} from './sidecar'

describe('LogRingBuffer', () => {
  it('retains only the most recent bounded lines', () => {
    const ring = new LogRingBuffer(3)
    ring.push('line-1\nline-2\n')
    ring.push('line-3\nline-4')
    expect(ring.lines()).toEqual(['line-2', 'line-3', 'line-4'])
    ring.clear()
    expect(ring.lines()).toEqual([])
  })
})

describe('resolveSidecarCommand', () => {
  it('prefers WINDCODE_PYTHON_CMD override and appends -m windcode for python', () => {
    const resolved = resolveSidecarCommand({
      env: { WINDCODE_PYTHON_CMD: '/usr/bin/python3' },
      whichFn: () => null,
      existsFn: () => false,
    })
    expect(resolved).toEqual({
      command: '/usr/bin/python3',
      argsPrefix: ['-m', 'windcode'],
    })
  })

  it('uses direct windcode override without -m windcode', () => {
    const resolved = resolveSidecarCommand({
      env: { WINDCODE_PYTHON_CMD: '/opt/bin/windcode' },
      whichFn: () => null,
      existsFn: () => false,
    })
    expect(resolved).toEqual({
      command: '/opt/bin/windcode',
      argsPrefix: [],
    })
  })

  it('prefers repo .venv windcode executable when present', () => {
    const repo = '/tmp/windcode-repo'
    const resolved = resolveSidecarCommand({
      env: {},
      cwd: repo,
      platform: 'darwin',
      whichFn: () => '/usr/local/bin/windcode',
      existsFn: target =>
        target === path.join(repo, 'pyproject.toml') ||
        target === path.join(repo, 'src', 'windcode') ||
        target === path.join(repo, '.venv', 'bin', 'windcode'),
    })
    expect(resolved).toEqual({
      command: path.join(repo, '.venv', 'bin', 'windcode'),
      argsPrefix: [],
      cwd: repo,
    })
  })

  it('falls back to PATH windcode then uv run windcode', () => {
    const repo = '/tmp/windcode-repo'
    const fromPath = resolveSidecarCommand({
      env: {},
      cwd: repo,
      whichFn: cmd => (cmd === 'windcode' ? '/usr/local/bin/windcode' : null),
      existsFn: () => false,
    })
    expect(fromPath).toEqual({
      command: '/usr/local/bin/windcode',
      argsPrefix: [],
    })

    const fromUv = resolveSidecarCommand({
      env: {},
      cwd: repo,
      whichFn: cmd => (cmd === 'uv' ? '/usr/local/bin/uv' : null),
      existsFn: target =>
        target === path.join(repo, 'pyproject.toml') ||
        target === path.join(repo, 'src', 'windcode'),
    })
    expect(fromUv).toEqual({
      command: '/usr/local/bin/uv',
      argsPrefix: ['run', 'windcode'],
      cwd: repo,
    })
  })

  it('throws descriptive error when no runner can be resolved', () => {
    expect(() =>
      resolveSidecarCommand({
        env: {},
        cwd: '/tmp/empty',
        whichFn: () => null,
        existsFn: () => false,
      }),
    ).toThrow(/Unable to locate Windcode Python CLI/)
  })
})

describe('pickFreePort & waitForHealth', () => {
  it('picks a free loopback port and resolves once /health returns ok', async () => {
    const port = await pickFreePort('127.0.0.1')
    expect(port).toBeGreaterThan(0)

    let ready = false
    const server = http.createServer((req, res) => {
      if (req.url === '/health' && ready) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ status: 'ok', version: '0.4.5' }))
        return
      }
      res.writeHead(503)
      res.end('starting')
    })

    await new Promise<void>(resolve => server.listen(port, '127.0.0.1', () => resolve()))
    const timer = setTimeout(() => {
      ready = true
    }, 120)

    try {
      await waitForHealth(`http://127.0.0.1:${port}`, { timeoutMs: 3000, intervalMs: 40 })
    } finally {
      clearTimeout(timer)
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })

  it('aborts immediately when child exits prematurely', async () => {
    await expect(
      waitForHealth('http://127.0.0.1:1', {
        timeoutMs: 3000,
        shouldAbort: () => new Error('sidecar crashed'),
      }),
    ).rejects.toThrow('sidecar crashed')
  })
})
