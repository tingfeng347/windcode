import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'

export interface SidecarCommand {
  command: string
  argsPrefix: string[]
  cwd?: string
  env?: NodeJS.ProcessEnv
}

export interface SidecarInfo {
  serverUrl: string
  harnessUrl: string
  workbenchUrl: string
  workspace: string | null
  port: number | null
}

export interface ResolveSidecarOptions {
  env?: NodeJS.ProcessEnv
  cwd?: string
  platform?: NodeJS.Platform
  whichFn?: (cmd: string) => string | null
  existsFn?: (targetPath: string) => boolean
}

export class LogRingBuffer {
  private readonly maxLines: number
  private buffer: string[] = []

  constructor(maxLines = 200) {
    this.maxLines = Math.max(1, maxLines)
  }

  push(chunk: string): void {
    const normalized = chunk.replace(/\r\n/g, '\n')
    for (const rawLine of normalized.split('\n')) {
      const line = rawLine.trimEnd()
      if (!line) continue
      this.buffer.push(line)
      if (this.buffer.length > this.maxLines) {
        this.buffer.shift()
      }
    }
  }

  lines(): string[] {
    return [...this.buffer]
  }

  clear(): void {
    this.buffer = []
  }
}

export function defaultWhich(cmd: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const tool = process.platform === 'win32' ? 'where' : 'which'
  const res = spawnSync(tool, [cmd], { env, encoding: 'utf-8' })
  if (res.status !== 0 || !res.stdout) return null
  const firstLine = res.stdout
    .split(/\r?\n/)
    .map(line => line.trim())
    .find(Boolean)
  return firstLine ?? null
}

function splitCommand(raw: string): string[] {
  const parts: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (quote) {
      if (ch === quote) quote = null
      else current += ch
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (/\s/.test(ch)) {
      if (current) {
        parts.push(current)
        current = ''
      }
      continue
    }
    current += ch
  }
  if (current) parts.push(current)
  return parts
}

function findRepoRoot(startDir: string, existsFn: (p: string) => boolean): string | null {
  let cursor = path.resolve(startDir)
  for (let depth = 0; depth < 6; depth += 1) {
    if (existsFn(path.join(cursor, 'pyproject.toml')) && existsFn(path.join(cursor, 'src', 'windcode'))) {
      return cursor
    }
    const parent = path.dirname(cursor)
    if (parent === cursor) break
    cursor = parent
  }
  return null
}

export function resolveSidecarCommand(options: ResolveSidecarOptions = {}): SidecarCommand {
  const env = options.env ?? process.env
  const startCwd = options.cwd ?? process.cwd()
  const platform = options.platform ?? process.platform
  const whichFn = options.whichFn ?? (cmd => defaultWhich(cmd, env))
  const existsFn = options.existsFn ?? existsSync

  const override = env.WINDCODE_PYTHON_CMD?.trim()
  if (override) {
    const tokens = splitCommand(override)
    if (tokens.length > 0) {
      const [command, ...rest] = tokens
      const base = path.basename(command).toLowerCase()
      const isPython = base === 'python' || base === 'python3' || base.startsWith('python3.') || base === 'python.exe'
      const argsPrefix = isPython && !rest.includes('-m') ? [...rest, '-m', 'windcode'] : rest
      return { command, argsPrefix }
    }
  }

  const repoRoot = findRepoRoot(startCwd, existsFn)
  if (repoRoot) {
    const venvBin =
      platform === 'win32'
        ? path.join(repoRoot, '.venv', 'Scripts', 'windcode.exe')
        : path.join(repoRoot, '.venv', 'bin', 'windcode')
    if (existsFn(venvBin)) {
      return { command: venvBin, argsPrefix: [], cwd: repoRoot }
    }
  }

  const globalWindcode = whichFn('windcode')
  if (globalWindcode) {
    return { command: globalWindcode, argsPrefix: [] }
  }

  if (repoRoot) {
    const uvBin = whichFn('uv')
    if (uvBin) {
      return { command: uvBin, argsPrefix: ['run', 'windcode'], cwd: repoRoot }
    }
  }

  throw new Error(
    'Unable to locate Windcode Python CLI (tried WINDCODE_PYTHON_CMD, .venv, PATH windcode, and uv). Run "uv sync" or install windcode.',
  )
}

export function resolveWorkbenchHostCommand(options: ResolveSidecarOptions = {}): SidecarCommand | null {
  const env = options.env ?? process.env
  const startCwd = options.cwd ?? process.cwd()
  const whichFn = options.whichFn ?? (cmd => defaultWhich(cmd, env))
  const existsFn = options.existsFn ?? existsSync

  const override = env.WINDCODE_WORKBENCH_CMD?.trim()
  if (override) {
    const tokens = splitCommand(override)
    if (tokens.length > 0) {
      const [command, ...argsPrefix] = tokens
      return { command, argsPrefix }
    }
  }

  const repoRoot = findRepoRoot(startCwd, existsFn)
  if (!repoRoot) return null

  const distEntry = path.join(repoRoot, 'workbench-host', 'dist', 'server.mjs')
  const srcEntry = path.join(repoRoot, 'workbench-host', 'src', 'server.ts')
  const entry = existsFn(distEntry) ? distEntry : existsFn(srcEntry) ? srcEntry : null
  if (!entry) return null

  const nodeBin = whichFn('node')
  if (nodeBin) {
    return { command: nodeBin, argsPrefix: [entry], cwd: repoRoot }
  }

  return {
    command: process.execPath,
    argsPrefix: [entry],
    cwd: repoRoot,
    env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
  }
}

function parseOptionalPort(raw: string | undefined): number | null {
  if (!raw) return null
  const num = Number(raw.trim())
  return Number.isInteger(num) && num >= 1 && num <= 65535 ? num : null
}

export function pickFreePort(host = '127.0.0.1'): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', err => reject(err))
    server.listen(0, host, () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Failed to determine ephemeral port')))
        return
      }
      const { port } = address
      server.close(err => {
        if (err) reject(err)
        else resolve(port)
      })
    })
  })
}

export interface WaitForHealthOptions {
  timeoutMs?: number
  intervalMs?: number
  path?: string
  shouldAbort?: () => Error | null
}

function probeHealthOnce(healthUrl: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const req = http.get(healthUrl, { timeout: 1500 }, res => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', chunk => {
        body += chunk
      })
      res.on('end', () => {
        if (res.statusCode !== 200) {
          resolve(false)
          return
        }
        try {
          const parsed = JSON.parse(body) as { status?: string }
          resolve(parsed.status === 'ok')
        } catch {
          resolve(false)
        }
      })
    })
    req.on('timeout', () => {
      req.destroy(new Error('health probe timeout'))
    })
    req.on('error', err => reject(err))
  })
}

export async function waitForHealth(
  serverUrl: string,
  options: WaitForHealthOptions = {},
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 30_000
  const intervalMs = options.intervalMs ?? 150
  const healthPath = options.path ?? '/health'
  const deadline = Date.now() + timeoutMs
  const healthUrl = `${serverUrl.replace(/\/+$/, '')}${healthPath}`
  let lastReason = 'not listening yet'

  while (Date.now() < deadline) {
    const abortErr = options.shouldAbort?.()
    if (abortErr) {
      throw abortErr
    }
    try {
      const ok = await probeHealthOnce(healthUrl)
      if (ok) return
      lastReason = `unexpected non-ok ${healthPath} response`
    } catch (err) {
      lastReason = err instanceof Error ? err.message : String(err)
    }
    await new Promise(resolve => setTimeout(resolve, intervalMs))
  }

  throw new Error(`Timed out waiting for Windcode sidecar health (${lastReason})`)
}

export interface DualEngineProxy {
  server: http.Server
  port: number
  url: string
  close(): Promise<void>
}

export async function createDualEngineProxy(
  harnessPort: number,
  workbenchPort: number | null,
  host = '127.0.0.1',
): Promise<DualEngineProxy> {
  const pickTargetPort = (url: string | undefined): number => {
    if (workbenchPort !== null && url && (url === '/dsh-vscode' || url.startsWith('/dsh-vscode/'))) {
      return workbenchPort
    }
    return harnessPort
  }

  const upstreamAgent = new http.Agent({ keepAlive: false })
  const loopbackOriginPattern = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i

  const server = http.createServer((req, res) => {
    const targetPort = pickTargetPort(req.url)
    const upstreamHeaders: http.OutgoingHttpHeaders = { ...req.headers }
    delete upstreamHeaders.connection
    delete upstreamHeaders['keep-alive']

    const proxyReq = http.request(
      {
        hostname: host,
        port: targetPort,
        path: req.url ?? '/',
        method: req.method ?? 'GET',
        headers: upstreamHeaders,
        agent: upstreamAgent,
      },
      proxyRes => {
        res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers)
        proxyRes.pipe(res)
      },
    )
    req.on('aborted', () => {
      proxyReq.destroy()
    })
    res.on('close', () => {
      if (!res.writableEnded) {
        proxyReq.destroy()
      }
    })
    proxyReq.on('error', err => {
      if (!res.headersSent) {
        const headers: http.OutgoingHttpHeaders = {
          'content-type': 'text/plain; charset=utf-8',
        }
        const origin = typeof req.headers.origin === 'string' ? req.headers.origin : ''
        if (loopbackOriginPattern.test(origin)) {
          headers['access-control-allow-origin'] = origin
          headers['access-control-allow-credentials'] = 'true'
          headers.vary = 'Origin'
        }
        res.writeHead(502, headers)
      }
      res.end(`Proxy error: ${err.message}`)
    })
    req.pipe(proxyReq)
  })

  // Keep idle HTTP keep-alive sockets open longer than Chromium's socket pool
  // to avoid half-closed connection races on loopback requests.
  server.keepAliveTimeout = 65_000
  server.headersTimeout = 66_000

  server.on('upgrade', (req, socket, head) => {
    const targetPort = pickTargetPort(req.url)
    const upstream = net.connect(targetPort, host, () => {
      const headerLines = [`${req.method ?? 'GET'} ${req.url ?? '/'} HTTP/${req.httpVersion}`]
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        headerLines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1] ?? ''}`)
      }
      upstream.write(`${headerLines.join('\r\n')}\r\n\r\n`)
      if (head.length > 0) upstream.write(head)
      upstream.pipe(socket)
      socket.pipe(upstream)
    })
    const destroyBoth = () => {
      socket.destroy()
      upstream.destroy()
    }
    upstream.on('error', destroyBoth)
    socket.on('error', destroyBoth)
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, host, () => {
      server.removeListener('error', reject)
      resolve()
    })
  })

  const addr = server.address()
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind dual-engine gateway proxy')
  }

  return {
    server,
    port: addr.port,
    url: `http://${host}:${addr.port}`,
    close: () =>
      new Promise<void>(resolve => {
        upstreamAgent.destroy()
        server.closeAllConnections?.()
        server.close(() => resolve())
      }),
  }
}

async function stopChildProcess(child: ChildProcess | null): Promise<void> {
  if (!child || child.exitCode !== null || child.killed) {
    return
  }
  await new Promise<void>(resolve => {
    let settled = false
    const finish = () => {
      if (!settled) {
        settled = true
        resolve()
      }
    }
    const killTimer = setTimeout(() => {
      try {
        child.kill('SIGKILL')
      } catch {
        // ignore
      }
      finish()
    }, 3000)

    child.once('exit', () => {
      clearTimeout(killTimer)
      finish()
    })
    try {
      child.kill('SIGTERM')
    } catch {
      clearTimeout(killTimer)
      finish()
    }
  })
}

export class SidecarManager {
  private child: ChildProcess | null = null
  private workbenchChild: ChildProcess | null = null
  private proxy: DualEngineProxy | null = null
  private port: number | null = null
  private serverUrl = ''
  private harnessUrl = ''
  private workbenchUrl = ''
  private workspace: string | null = null
  private readonly logBuffer = new LogRingBuffer(200)
  private exitError: Error | null = null
  private workbenchExitError: Error | null = null

  getInfo(): SidecarInfo {
    return {
      serverUrl: this.serverUrl,
      harnessUrl: this.harnessUrl,
      workbenchUrl: this.workbenchUrl,
      workspace: this.workspace,
      port: this.port,
    }
  }

  getLogs(): string[] {
    return this.logBuffer.lines()
  }

  async start(workspace: string): Promise<SidecarInfo> {
    await this.stop()
    this.logBuffer.clear()
    this.exitError = null
    this.workbenchExitError = null

    const resolvedWorkspace = path.resolve(workspace)
    const harnessPort = parseOptionalPort(process.env.WINDCODE_HARNESS_PORT) ?? await pickFreePort('127.0.0.1')
    const { command, argsPrefix, cwd } = resolveSidecarCommand()
    const args = [
      ...argsPrefix,
      'server',
      resolvedWorkspace,
      '--host',
      '127.0.0.1',
      '--port',
      String(harnessPort),
    ]

    const child = spawn(command, args, {
      cwd: cwd ?? resolvedWorkspace,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    this.child = child
    this.workspace = resolvedWorkspace
    this.harnessUrl = `http://127.0.0.1:${harnessPort}`

    child.stdout?.on('data', (chunk: Buffer) => {
      this.logBuffer.push(chunk.toString('utf8'))
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      this.logBuffer.push(chunk.toString('utf8'))
    })
    child.on('exit', (code, signal) => {
      const tail = this.logBuffer.lines().slice(-10).join('\n')
      this.exitError = new Error(
        `Windcode sidecar exited prematurely (code=${String(code)}, signal=${String(signal)})${
          tail ? `\n${tail}` : ''
        }`,
      )
      if (this.child === child) {
        this.child = null
      }
    })

    try {
      await waitForHealth(this.harnessUrl, {
        timeoutMs: 30_000,
        shouldAbort: () => this.exitError,
      })

      let workbenchPort: number | null = null
      const wbCmd = resolveWorkbenchHostCommand({ cwd: cwd ?? resolvedWorkspace })
      if (wbCmd) {
        workbenchPort = parseOptionalPort(process.env.WINDCODE_WORKBENCH_PORT) ?? await pickFreePort('127.0.0.1')
        const wbUrl = `http://127.0.0.1:${workbenchPort}`
        const wbArgs = [
          ...wbCmd.argsPrefix,
          '--host',
          '127.0.0.1',
          '--port',
          String(workbenchPort),
          '--harness-url',
          this.harnessUrl,
          '--workspace',
          resolvedWorkspace,
        ]
        const wbChild = spawn(wbCmd.command, wbArgs, {
          cwd: wbCmd.cwd ?? resolvedWorkspace,
          env: wbCmd.env ?? process.env,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        this.workbenchChild = wbChild
        this.workbenchUrl = wbUrl
        wbChild.stdout?.on('data', (chunk: Buffer) => {
          this.logBuffer.push(`[workbench] ${chunk.toString('utf8')}`)
        })
        wbChild.stderr?.on('data', (chunk: Buffer) => {
          this.logBuffer.push(`[workbench] ${chunk.toString('utf8')}`)
        })
        wbChild.on('exit', (code, signal) => {
          this.workbenchExitError = new Error(
            `Windcode workbench host exited prematurely (code=${String(code)}, signal=${String(signal)})`,
          )
          if (this.workbenchChild === wbChild) {
            this.workbenchChild = null
          }
        })
        await waitForHealth(wbUrl, {
          timeoutMs: 15_000,
          path: '/dsh-vscode/health',
          shouldAbort: () => this.workbenchExitError,
        })
      } else {
        this.workbenchUrl = ''
        this.logBuffer.push('[workbench] workbench-host entrypoint not found; running Python Harness only')
      }

      const proxy = await createDualEngineProxy(harnessPort, workbenchPort)
      this.proxy = proxy
      this.port = proxy.port
      this.serverUrl = proxy.url
    } catch (err) {
      await this.stop()
      const tail = this.logBuffer.lines().slice(-10).join('\n')
      const baseMsg = err instanceof Error ? err.message : String(err)
      throw new Error(tail && !baseMsg.includes(tail) ? `${baseMsg}\n${tail}` : baseMsg)
    }

    return this.getInfo()
  }

  async restart(workspace?: string): Promise<SidecarInfo> {
    const target = workspace ?? this.workspace ?? process.cwd()
    return this.start(target)
  }

  async stop(): Promise<void> {
    const proxy = this.proxy
    this.proxy = null
    const wbChild = this.workbenchChild
    this.workbenchChild = null
    const child = this.child
    this.child = null
    await Promise.all([
      proxy ? proxy.close() : Promise.resolve(),
      stopChildProcess(wbChild),
      stopChildProcess(child),
    ])
  }
}
