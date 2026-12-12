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

const RETRY_DELAYS_MS = [150, 400]

function isIdempotentMethod(method: string | undefined): boolean {
  const normalized = (method ?? 'GET').toUpperCase()
  return normalized === 'GET' || normalized === 'HEAD'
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

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken()
  const headers = new Headers(init?.headers)
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  const url = `${getServerBaseUrl()}${path}`
  const canRetry = isIdempotentMethod(init?.method)
  let response: Response | undefined
  for (let attempt = 0; ; attempt += 1) {
    try {
      response = await fetch(url, { ...init, headers })
      break
    } catch (err) {
      const transient = err instanceof TypeError && !init?.signal?.aborted
      if (!canRetry || !transient || attempt >= RETRY_DELAYS_MS.length) {
        throw err
      }
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS_MS[attempt]))
    }
  }
  if (response.status === 401 || response.status === 403) {
    const text = (await response.text()) || response.statusText
    const err = new AuthRequiredError(response.status, text)
    onAuthRequiredHandler?.(err)
    throw err
  }
  if (!response.ok) {
    const text = await response.text()
    throw new Error(extractErrorMessage(text) || response.statusText)
  }
  return (await response.json()) as T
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
