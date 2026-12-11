import { getWsBaseUrl, issueWsTicket } from './client'

export type WsConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'closed'

export interface SocketHandlers {
  onMessage: (data: Record<string, unknown>) => void
  onStateChange?: (state: WsConnectionState) => void
}

const HEARTBEAT_INTERVAL_MS = 30_000
const PONG_TIMEOUT_MS = 10_000
const MAX_BACKOFF_MS = 30_000

export class ResilientWebSocket {
  private ws: WebSocket | null = null
  private closedExplicitly = false
  private reconnectDelay = 1_000
  private reconnectTimer: number | null = null
  private heartbeatTimer: number | null = null
  private pongTimer: number | null = null
  private outboundQueue: Record<string, unknown>[] = []
  private readonly urlBuilder: () => Promise<string>
  private readonly handlers: SocketHandlers
  private readonly sendSyncOnConnect: boolean

  constructor(
    urlBuilder: () => Promise<string>,
    handlers: SocketHandlers,
    options?: { sendSyncOnConnect?: boolean },
  ) {
    this.urlBuilder = urlBuilder
    this.handlers = handlers
    this.sendSyncOnConnect = options?.sendSyncOnConnect ?? false
  }

  connect() {
    this.closedExplicitly = false
    void this.openSocket()
  }

  send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload))
      return
    }
    if (payload.type !== 'ping') {
      this.outboundQueue.push(payload)
    }
  }

  close() {
    this.closedExplicitly = true
    this.clearTimers()
    if (this.ws) {
      this.ws.close()
      this.ws = null
    }
    this.handlers.onStateChange?.('closed')
  }

  private async openSocket() {
    if (this.closedExplicitly) return
    this.handlers.onStateChange?.(this.reconnectDelay > 1_000 ? 'reconnecting' : 'connecting')
    let url: string
    try {
      url = await this.urlBuilder()
    } catch {
      this.scheduleReconnect()
      return
    }
    if (this.closedExplicitly) return

    const socket = new WebSocket(url)
    this.ws = socket

    socket.onopen = () => {
      this.reconnectDelay = 1_000
      this.handlers.onStateChange?.('connected')
      this.startHeartbeat()
      const queued = [...this.outboundQueue]
      this.outboundQueue = []
      for (const item of queued) {
        socket.send(JSON.stringify(item))
      }
      if (this.sendSyncOnConnect) {
        socket.send(JSON.stringify({ type: 'sync_state' }))
      }
    }

    socket.onmessage = event => {
      try {
        const parsed = JSON.parse(String(event.data)) as Record<string, unknown>
        if (parsed.type === 'pong') {
          if (this.pongTimer !== null) {
            window.clearTimeout(this.pongTimer)
            this.pongTimer = null
          }
          return
        }
        this.handlers.onMessage(parsed)
      } catch {
        // ignore malformed frames
      }
    }

    socket.onerror = () => {
      // onclose handles reconnect
    }

    socket.onclose = () => {
      this.clearTimers()
      this.ws = null
      if (!this.closedExplicitly) {
        this.scheduleReconnect()
      }
    }
  }

  private startHeartbeat() {
    this.clearTimers()
    this.heartbeatTimer = window.setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return
      this.ws.send(JSON.stringify({ type: 'ping' }))
      this.pongTimer = window.setTimeout(() => {
        this.ws?.close()
      }, PONG_TIMEOUT_MS)
    }, HEARTBEAT_INTERVAL_MS)
  }

  private scheduleReconnect() {
    if (this.closedExplicitly) return
    this.handlers.onStateChange?.('reconnecting')
    const delay = this.reconnectDelay
    this.reconnectDelay = Math.min(MAX_BACKOFF_MS, this.reconnectDelay * 2)
    this.reconnectTimer = window.setTimeout(() => {
      void this.openSocket()
    }, delay)
  }

  private clearTimers() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    if (this.pongTimer !== null) {
      window.clearTimeout(this.pongTimer)
      this.pongTimer = null
    }
  }
}

export function createSessionSocket(
  workspaceId: string,
  sessionId: string,
  getAfterSeq: () => number,
  handlers: SocketHandlers,
): ResilientWebSocket {
  return new ResilientWebSocket(
    async () => {
      const ticket = await issueWsTicket()
      const params = new URLSearchParams({
        workspace_id: workspaceId,
        after: String(getAfterSeq()),
      })
      if (ticket) params.set('ticket', ticket)
      return `${getWsBaseUrl()}/api/v1/ws/sessions/${encodeURIComponent(sessionId)}?${params.toString()}`
    },
    handlers,
    { sendSyncOnConnect: true },
  )
}

export function createWorkspaceSocket(
  workspaceId: string,
  getAfterSeq: () => number,
  handlers: SocketHandlers,
): ResilientWebSocket {
  return new ResilientWebSocket(
    async () => {
      const ticket = await issueWsTicket()
      const params = new URLSearchParams({ after: String(getAfterSeq()) })
      if (ticket) params.set('ticket', ticket)
      return `${getWsBaseUrl()}/api/v1/ws/workspace/${encodeURIComponent(workspaceId)}?${params.toString()}`
    },
    handlers,
  )
}
