import { describe, expect, it, vi } from 'vitest'
import { ResilientWebSocket } from './websocket'

class MockSocket {
  static readonly OPEN = 1
  static instances: MockSocket[] = []
  readyState = MockSocket.OPEN
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null
  url: string

  constructor(url: string) {
    this.url = url
    MockSocket.instances.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    this.readyState = 3
    this.onclose?.()
  }
}

describe('ResilientWebSocket', () => {
  it('queues messages while disconnected and flushes + sends sync_state on open', async () => {
    MockSocket.instances = []
    vi.stubGlobal('WebSocket', MockSocket)
    const onMessage = vi.fn()
    const client = new ResilientWebSocket(
      async () => 'ws://127.0.0.1:8765/api/v1/ws/sessions/s1',
      { onMessage },
      { sendSyncOnConnect: true },
    )

    client.send({ type: 'user_message', prompt: 'hi' })
    client.connect()

    await vi.waitFor(() => expect(MockSocket.instances.length).toBe(1))
    const sock = MockSocket.instances[0]
    sock.onopen?.()

    expect(sock.sent.map(s => JSON.parse(s))).toEqual([
      { type: 'user_message', prompt: 'hi' },
      { type: 'sync_state' },
    ])
    client.close()
  })
})
