const TOKEN_KEY = 'windcode.remote.token'
const BASE_URL_KEY = 'windcode.server.baseUrl'

let runtimeBaseUrl = ''

export class AuthRequiredError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'AuthRequiredError'
    this.status = status
  }
}

export function setServerBaseUrl(url: string) {
  runtimeBaseUrl = url.replace(/\/+$/, '')
  try {
    if (runtimeBaseUrl) localStorage.setItem(BASE_URL_KEY, runtimeBaseUrl)
  } catch {
    // ignore storage errors
  }
}

export function getServerBaseUrl(): string {
  if (runtimeBaseUrl) return runtimeBaseUrl
  if (typeof window === 'undefined') return ''
  if (window.location.port === '5173') return ''
  return ''
}

export function getWsBaseUrl(): string {
  const httpBase = getServerBaseUrl()
  if (httpBase) {
    return httpBase.replace(/^http/i, 'ws')
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = window.location.port === '5173' ? '127.0.0.1:8765' : window.location.host
  return `${protocol}//${host}`
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setAuthToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // ignore storage errors
  }
}

let onAuthRequiredHandler: ((err: AuthRequiredError) => void) | null = null

export function setAuthRequiredHandler(handler: ((err: AuthRequiredError) => void) | null) {
  onAuthRequiredHandler = handler
}

const RETRY_DELAYS_MS = [150, 400, 1_000, 2_000, 4_000, 8_000]
const TRANSIENT_HTTP_STATUSES = new Set([502, 503, 504])

function isIdempotentMethod(method: string | undefined): boolean {
  const normalized = (method ?? 'GET').toUpperCase()
  return normalized === 'GET' || normalized === 'HEAD'
}

function waitForRetry(delay: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }, delay)
    if (signal?.aborted) abort()
    else signal?.addEventListener('abort', abort, { once: true })
  })
}

function extractErrorMessage(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  try {
    const parsed = JSON.parse(trimmed) as { detail?: unknown }
    if (typeof parsed?.detail === 'string' && parsed.detail) {
      return parsed.detail
    }
  } catch {
    // Plain text response body
  }
  return trimmed
}

function networkError(method: string, path: string): Error {
  const endpoint = path.split('?', 1)[0]
  return new Error(`无法连接 Windcode 服务（${method} ${endpoint}），请检查服务连接后重试`)
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken()
  const headers = new Headers(init?.headers)
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  const canRetry = isIdempotentMethod(init?.method)
  const url = `${getServerBaseUrl()}${path}`
  for (let attempt = 0; ; attempt += 1) {
    const retryDelay = RETRY_DELAYS_MS[attempt]
    try {
      const response = await fetch(url, { ...init, headers })
      if (response.status === 401 || response.status === 403) {
        const text = (await response.text()) || response.statusText
        const err = new AuthRequiredError(response.status, text)
        onAuthRequiredHandler?.(err)
        throw err
      }
      if (canRetry && TRANSIENT_HTTP_STATUSES.has(response.status)) {
        if (retryDelay !== undefined) {
          await waitForRetry(retryDelay, init?.signal ?? undefined)
          continue
        }
        throw networkError((init?.method ?? 'GET').toUpperCase(), path)
      }
      if (!response.ok) {
        const text = await response.text()
        throw new Error(extractErrorMessage(text) || response.statusText)
      }
      return (await response.json()) as T
    } catch (err) {
      const transient = err instanceof TypeError && !init?.signal?.aborted
      if (!transient) throw err
      if (canRetry && retryDelay !== undefined) {
        await waitForRetry(retryDelay, init?.signal ?? undefined)
        continue
      }
      throw networkError((init?.method ?? 'GET').toUpperCase(), path)
    }
  }
}

export function jsonBody(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }
}

export async function issueWsTicket(): Promise<string | null> {
  if (!getAuthToken()) return null
  try {
    const res = await api<{ ticket: string }>('/api/v1/auth/ws-ticket', jsonBody('POST'))
    return res.ticket
  } catch {
    return null
  }
}
