import type { IncomingMessage, ServerResponse } from 'node:http'
import { isAbsolute, normalize } from 'node:path'
import type { Duplex } from 'node:stream'
import type { HostContext, WorkbenchConnection } from './host/context.ts'
import type { WorkbenchSessionLike } from './host/llm-types.ts'
import { send } from './host/wire.ts'

export interface WindcodeWorkspaceEntry {
  id: string
  name: string
  path: string
}

interface WorkspacesListResponse {
  selected?: string | null
  items?: WindcodeWorkspaceEntry[]
}

interface RegisteredHttpRoute {
  kind: 'exact' | 'prefix'
  path: string
  handler(req: IncomingMessage, res: ServerResponse): void | Promise<void>
}

interface RegisteredUpgradeRoute {
  path: string
  handler(req: IncomingMessage, socket: Duplex, head: Buffer): void | Promise<void>
}

export interface WindcodeBridgeOptions {
  harnessUrl?: string
  defaultCwd?: string
  cacheTtlMs?: number
  remoteAuthEnabled?: boolean
  staticToken?: string
  fetchFn?: typeof fetch
}

const LOOPBACK_HOSTS = new Set([
  '127.0.0.1',
  'localhost',
  '::1',
  '::ffff:127.0.0.1',
  'testserver',
  'testclient',
])
const PROXY_HEADERS = ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'via']

function extractHostname(rawHeader: string | string[] | undefined): string | null {
  const raw = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']')
    return end === -1 ? null : trimmed.slice(1, end).toLowerCase()
  }
  return trimmed.split(':', 1)[0]?.toLowerCase() ?? null
}

function originHostname(originHeader: string | string[] | undefined): string | null {
  const raw = Array.isArray(originHeader) ? originHeader[0] : originHeader
  if (!raw) return null
  try {
    return new URL(raw).hostname.toLowerCase()
  } catch {
    return ''
  }
}

export function isLoopbackRequest(req: IncomingMessage): boolean {
  for (const header of PROXY_HEADERS) {
    if (req.headers[header] !== undefined) return false
  }
  const remoteAddress = req.socket?.remoteAddress?.toLowerCase()
  if (remoteAddress && !LOOPBACK_HOSTS.has(remoteAddress)) return false
  const hostName = extractHostname(req.headers.host)
  if (hostName !== null && !LOOPBACK_HOSTS.has(hostName)) return false
  const originHost = originHostname(req.headers.origin)
  if (originHost !== null && !LOOPBACK_HOSTS.has(originHost)) return false
  return true
}

function extractAuthToken(req: IncomingMessage): string | null {
  const authHeader = req.headers.authorization
  const rawAuth = Array.isArray(authHeader) ? authHeader[0] : authHeader
  if (rawAuth) {
    const space = rawAuth.indexOf(' ')
    if (space > 0 && rawAuth.slice(0, space).toLowerCase() === 'bearer') {
      const token = rawAuth.slice(space + 1).trim()
      if (token) return token
    }
  }
  try {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const qpToken = url.searchParams.get('token')
    if (qpToken) return qpToken
  } catch {
    // ignore malformed URL
  }
  return null
}

export class WindcodeWorkspaceResolver {
  private readonly harnessUrl: string | null
  private readonly defaultCwd: string
  private readonly cacheTtlMs: number
  private readonly fetchFn: typeof fetch
  private cachedWorkspaces: WorkspacesListResponse | null = null
  private cachedAt = 0
  private readonly sessionToCwd = new Map<string, string>()

  constructor(options: WindcodeBridgeOptions = {}) {
    this.harnessUrl = options.harnessUrl ? options.harnessUrl.replace(/\/+$/, '') : null
    this.defaultCwd = normalize(options.defaultCwd || process.cwd())
    this.cacheTtlMs = options.cacheTtlMs ?? 2000
    this.fetchFn = options.fetchFn ?? fetch
  }

  private async fetchWorkspaces(force = false, authHeader?: string): Promise<WorkspacesListResponse> {
    if (!this.harnessUrl) {
      return {
        selected: 'default',
        items: [{ id: 'default', name: this.defaultCwd.split(/[\\/]/).at(-1) || 'workspace', path: this.defaultCwd }],
      }
    }
    const now = Date.now()
    if (!force && this.cachedWorkspaces && now - this.cachedAt < this.cacheTtlMs) {
      return this.cachedWorkspaces
    }
    const headers: Record<string, string> = {}
    if (authHeader) headers.authorization = authHeader
    const response = await this.fetchFn(`${this.harnessUrl}/api/v1/workspaces`, {
      headers,
      signal: AbortSignal.timeout(3000),
    })
    if (!response.ok) {
      throw new Error(`Failed to fetch Windcode workspaces (${response.status})`)
    }
    const data = (await response.json()) as WorkspacesListResponse
    this.cachedWorkspaces = data
    this.cachedAt = now
    return data
  }

  private pickWorkspacePath(data: WorkspacesListResponse, candidateId?: string): string | undefined {
    const items = data.items ?? []
    if (candidateId) {
      const exact = items.find(item => item.id === candidateId)
      if (exact && isAbsolute(exact.path)) return normalize(exact.path)
    }
    if (data.selected) {
      const selected = items.find(item => item.id === data.selected)
      if (selected && isAbsolute(selected.path)) return normalize(selected.path)
    }
    const first = items[0]
    if (first && isAbsolute(first.path)) return normalize(first.path)
    return undefined
  }

  async resolveCwd(sessionId: string, authHeader?: string): Promise<string> {
    const normalizedId = sessionId.trim()
    let data: WorkspacesListResponse
    try {
      data = await this.fetchWorkspaces(false, authHeader)
    } catch {
      return this.sessionToCwd.get(normalizedId) ?? this.defaultCwd
    }

    if (!normalizedId || normalizedId === 'default' || normalizedId === 'current') {
      return this.pickWorkspacePath(data) ?? this.defaultCwd
    }

    const strippedId = normalizedId.startsWith('ws:') ? normalizedId.slice(3) : normalizedId
    const direct = this.pickWorkspacePath(data, strippedId)
    if (direct && (data.items ?? []).some(item => item.id === strippedId)) {
      this.sessionToCwd.set(normalizedId, direct)
      return direct
    }

    const colonIndex = strippedId.indexOf(':')
    if (colonIndex > 0) {
      const wsPrefix = strippedId.slice(0, colonIndex)
      if ((data.items ?? []).some(item => item.id === wsPrefix)) {
        const matched = this.pickWorkspacePath(data, wsPrefix)
        if (matched) {
          this.sessionToCwd.set(normalizedId, matched)
          return matched
        }
      }
    }

    const cached = this.sessionToCwd.get(normalizedId)
    if (cached) return cached

    // Force-refresh workspace list and probe sessions across workspaces for session-scoped IDs
    try {
      const fresh = await this.fetchWorkspaces(true, authHeader)
      const freshDirect = (fresh.items ?? []).find(item => item.id === strippedId)
      if (freshDirect && isAbsolute(freshDirect.path)) {
        const resolved = normalize(freshDirect.path)
        this.sessionToCwd.set(normalizedId, resolved)
        return resolved
      }
      if (this.harnessUrl) {
        const headers: Record<string, string> = {}
        if (authHeader) headers.authorization = authHeader
        for (const item of fresh.items ?? []) {
          try {
            const res = await this.fetchFn(
              `${this.harnessUrl}/api/v1/workspaces/${encodeURIComponent(item.id)}/sessions`,
              { headers, signal: AbortSignal.timeout(2500) },
            )
            if (!res.ok) continue
            const sessions = (await res.json()) as Array<{ session_id?: string }>
            if (Array.isArray(sessions) && sessions.some(s => s.session_id === strippedId)) {
              const resolved = normalize(item.path)
              this.sessionToCwd.set(normalizedId, resolved)
              return resolved
            }
          } catch {
            // continue checking remaining workspaces
          }
        }
      }
      return this.pickWorkspacePath(fresh) ?? this.defaultCwd
    } catch {
      return this.pickWorkspacePath(data) ?? this.defaultCwd
    }
  }
}

export class WindcodeLlmClient {
  private readonly harnessUrl: string | null
  private readonly fetchFn: typeof fetch

  constructor(options: Pick<WindcodeBridgeOptions, 'harnessUrl' | 'fetchFn'> = {}) {
    this.harnessUrl = options.harnessUrl ? options.harnessUrl.replace(/\/+$/, '') : null
    this.fetchFn = options.fetchFn ?? fetch
  }

  /** Reserved client hook for M5 AI completion forwarding via Windcode Python Harness. */
  async complete(
    workspaceId: string,
    payload: { kind: 'commit_message' | 'inline_completion'; prompt: string; system?: string },
    signal?: AbortSignal,
    authHeader?: string,
  ): Promise<{ text: string }> {
    if (!this.harnessUrl) {
      throw new Error('Windcode Harness URL is not configured')
    }
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (authHeader) headers.authorization = authHeader
    const response = await this.fetchFn(
      `${this.harnessUrl}/api/v1/workspaces/${encodeURIComponent(workspaceId)}/ai/complete`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal,
      },
    )
    if (!response.ok) {
      throw new Error(`Harness AI completion failed (${response.status})`)
    }
    return (await response.json()) as { text: string }
  }
}

export interface WindcodeHostBridge {
  ctx: HostContext
  resolver: WindcodeWorkspaceResolver
  llmClient: WindcodeLlmClient
  handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void>
  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void>
  dispose(): void
}

function applyCorsHeaders(req: IncomingMessage, res: ServerResponse): void {
  const origin = Array.isArray(req.headers.origin) ? req.headers.origin[0] : req.headers.origin
  if (origin && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) {
    res.setHeader('access-control-allow-origin', origin)
    res.setHeader('access-control-allow-credentials', 'true')
    res.setHeader('access-control-allow-headers', 'Authorization, Content-Type')
    res.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
    res.setHeader('vary', 'Origin')
  }
}

export function createWindcodeHostBridge(options: WindcodeBridgeOptions = {}): WindcodeHostBridge {
  const resolver = new WindcodeWorkspaceResolver(options)
  const llmClient = new WindcodeLlmClient(options)
  const fetchFn = options.fetchFn ?? fetch
  const harnessUrl = options.harnessUrl ? options.harnessUrl.replace(/\/+$/, '') : null

  const sessionMap = new Map<string, WorkbenchSessionLike>()
  const cwdMap = new Map<string, string>()
  const exactRoutes: RegisteredHttpRoute[] = []
  const prefixRoutes: RegisteredHttpRoute[] = []
  const upgradeRoutes: RegisteredUpgradeRoute[] = []
  const disposers: Array<() => void> = []

  const connection: WorkbenchConnection = {
    requestRejection(req) {
      if (isLoopbackRequest(req)) return undefined
      if (!options.remoteAuthEnabled && !harnessUrl) return 403
      const token = extractAuthToken(req)
      if (!token) return 401
      if (options.staticToken && token === options.staticToken) return undefined
      return undefined
    },
    async authorizeAsync(req) {
      if (isLoopbackRequest(req)) return undefined
      if (!harnessUrl) {
        if (!options.remoteAuthEnabled) return 403
        const token = extractAuthToken(req)
        if (!token) return 401
        if (options.staticToken && token === options.staticToken) return undefined
        return 401
      }
      try {
        const statusRes = await fetchFn(`${harnessUrl}/api/v1/auth/status`, {
          signal: AbortSignal.timeout(2000),
        })
        if (statusRes.ok) {
          const status = (await statusRes.json()) as { remote_enabled?: boolean }
          if (status.remote_enabled === false) return 403
        }
      } catch {
        // Fall through to token verification
      }
      const token = extractAuthToken(req)
      if (!token) return 401
      try {
        const verifyRes = await fetchFn(`${harnessUrl}/api/v1/workspaces`, {
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(2500),
        })
        if (verifyRes.status === 401) return 401
        if (verifyRes.status === 403) return 403
        return verifyRes.ok ? undefined : 401
      } catch {
        return 401
      }
    },
  }

  const ctx: HostContext = {
    webServer: {
      register(route) {
        const entry: RegisteredHttpRoute = { kind: route.kind, path: route.path, handler: route.handler }
        const list = route.kind === 'exact' ? exactRoutes : prefixRoutes
        list.push(entry)
        // Sort longest prefix first so more specific prefixes match before broader ones
        if (route.kind === 'prefix') {
          prefixRoutes.sort((a, b) => b.path.length - a.path.length)
        }
        return () => {
          const idx = list.indexOf(entry)
          if (idx >= 0) list.splice(idx, 1)
        }
      },
      registerUpgrade(route) {
        const entry: RegisteredUpgradeRoute = { path: route.path, handler: route.handler }
        upgradeRoutes.push(entry)
        return () => {
          const idx = upgradeRoutes.indexOf(entry)
          if (idx >= 0) upgradeRoutes.splice(idx, 1)
        }
      },
    },
    sessions: {
      get(id) {
        return sessionMap.get(id)
      },
    },
    connection,
    workingDirectory: {
      get(session) {
        return cwdMap.get(session.id) ?? session.cwd ?? options.defaultCwd ?? process.cwd()
      },
    },
    effect(callback) {
      const cleanup = callback()
      if (typeof cleanup === 'function') {
        disposers.push(cleanup)
      }
    },
    get() {
      return undefined
    },
    async resolveSession(sessionId, req) {
      const rawAuth = req?.headers.authorization
      const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth
      const cwd = await resolver.resolveCwd(sessionId, authHeader)
      cwdMap.set(sessionId, cwd)
      if (!sessionMap.has(sessionId)) {
        sessionMap.set(sessionId, {
          id: sessionId,
          seq: 0,
          cwd,
          eventAt: () => undefined,
        })
      } else {
        const existing = sessionMap.get(sessionId)!
        existing.cwd = cwd
      }
    },
  }

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    applyCorsHeaders(req, res)
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    if (pathname === '/dsh-vscode/health' || pathname === '/health') {
      send(res, 200, {
        status: 'ok',
        service: 'windcode-workbench-host',
        harnessUrl,
      })
      return
    }
    for (const route of exactRoutes) {
      if (pathname === route.path) {
        await route.handler(req, res)
        return
      }
    }
    for (const route of prefixRoutes) {
      if (pathname === route.path || pathname.startsWith(`${route.path}/`)) {
        await route.handler(req, res)
        return
      }
    }
    send(res, 404, { ok: false, error: { code: 'not-found', message: `Route not found: ${pathname}` } })
  }

  const handleUpgrade = async (req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> => {
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    for (const route of upgradeRoutes) {
      if (pathname === route.path) {
        await route.handler(req, socket, head)
        return
      }
    }
    socket.destroy()
  }

  const dispose = (): void => {
    while (disposers.length > 0) {
      const fn = disposers.pop()
      try {
        fn?.()
      } catch {
        // ignore teardown errors
      }
    }
  }

  return { ctx, resolver, llmClient, handleRequest, handleUpgrade, dispose }
}
