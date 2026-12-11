import { afterEach, describe, expect, it, vi } from 'vitest'
import { extractWorkspaceId, TerminalWorkspaces } from './terminal'

class MockSocket {
  static instances: MockSocket[] = []
  static OPEN = 1
  static CONNECTING = 0
  static CLOSED = 3

  readyState = MockSocket.CONNECTING
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null

  constructor(readonly url: string) {
    MockSocket.instances.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    this.readyState = MockSocket.CLOSED
    this.onclose?.()
  }
}

describe('Windcode TerminalWorkspaces', () => {
  afterEach(() => {
    MockSocket.instances = []
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('extracts workspace id from workbench session keys', () => {
    expect(extractWorkspaceId('ws:w1')).toBe('w1')
    expect(extractWorkspaceId('w1:sess-42')).toBe('w1')
    expect(extractWorkspaceId('plain')).toBe('plain')
  })

  it('creates terminal, connects PTY WebSocket, forwards input/output, and renames', async () => {
    vi.stubGlobal('WebSocket', MockSocket)
    const manager = new TerminalWorkspaces()
    const ctrl = manager.get('w1:sess-1')

    const entry = await ctrl.create()
    expect(entry.id.startsWith('dvw-terminal:')).toBe(true)

    await vi.waitFor(() => {
      expect(MockSocket.instances).toHaveLength(1)
    })
    const socket = MockSocket.instances[0]!
    expect(socket.url).toContain('/api/v1/ws/terminal')
    expect(socket.url).toContain('workspace_id=w1')

    socket.readyState = MockSocket.OPEN
    socket.onopen?.()

    const view = ctrl.view(entry.id)
    expect(view.state.getSnapshot().writable).toBe(true)

    view.write('ls -la\n', true)
    expect(socket.sent.some(msg => msg.includes('"type":"input"') && msg.includes('ls -la'))).toBe(true)

    socket.onmessage?.({ data: JSON.stringify({ type: 'output', data: 'README.md\r\n' }) })
    expect(view.state.getSnapshot().render?.frame).toEqual({ type: 'chunk', data: 'README.md\r\n' })

    await ctrl.rename(entry.id, 'Build Shell')
    expect(ctrl.getSnapshot().terminals[0]?.title).toBe('Build Shell')

    ctrl.close(entry.id)
    expect(ctrl.getSnapshot().terminals).toHaveLength(0)
    manager.dispose()
  })
})
