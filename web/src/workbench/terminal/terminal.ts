import { getWsBaseUrl, issueWsTicket } from '@/api/client'

const STORAGE_PREFIX = 'dvw:native-terminal-tab:v1:'
const MAX_SCREEN_BUFFER = 65536

export interface TerminalEntry {
  id: string
  title: string
}

export interface TerminalWorkspaceSnapshot {
  terminals: readonly TerminalEntry[]
  loading: boolean
  error?: string
}

export interface CloseFailure {
  id: string
  title: string
  message: string
}

export type TerminalRenderFrame =
  | { type: 'snapshot'; screen: string; info: { cols: number; rows: number } }
  | { type: 'chunk'; data: string }

export interface TerminalViewState {
  phase: 'idle' | 'connecting' | 'connected' | 'disconnected' | 'failed'
  writable: boolean
  issue?: 'missingTerminal' | 'inputFull' | 'attachmentEnded' | 'invalidOutput' | 'terminalLimit'
  error?: string
  info?: {
    cols: number
    rows: number
    state: 'running' | 'exited'
    exitCode?: number | null
    control?: 'user' | 'agent'
    error?: string
    title?: string
  }
  environment?: { maxCols?: number; maxRows?: number }
  render?: { revision: number; frame: TerminalRenderFrame }
  title?: string
}

export interface StoreHandle<T> {
  getSnapshot(): T
  subscribe(listener: () => void): () => void
}

export function extractWorkspaceId(sessionId: string): string {
  const trimmed = sessionId.trim()
  if (trimmed.startsWith('ws:')) return trimmed.slice(3) || 'default'
  const idx = trimmed.indexOf(':')
  return idx > 0 ? trimmed.slice(0, idx) : (trimmed || 'default')
}

/** Single terminal view connected to Windcode's /api/v1/ws/terminal PTY gateway. */
export class TerminalView {
  private snapshot: TerminalViewState = {
    phase: 'idle',
    writable: false,
    title: '终端',
    environment: { maxCols: 500, maxRows: 200 },
  }
  private readonly listeners = new Set<() => void>()
  private ws: WebSocket | null = null
  private revision = 0
  private cols = 100
  private rows = 30
  private screenBuffer = ''
  private title = '终端'
  private disposed = false

  readonly state: StoreHandle<TerminalViewState> = {
    getSnapshot: () => this.snapshot,
    subscribe: listener => {
      this.listeners.add(listener)
      return () => { this.listeners.delete(listener) }
    },
  }

  constructor(
    private readonly sessionId: string,
    readonly id: string,
  ) {}

  mount(): () => void {
    if (this.disposed) return () => {}
    if (this.ws !== null && this.ws.readyState === WebSocket.OPEN && this.screenBuffer !== '') {
      this.revision += 1
      this.set({
        ...this.snapshot,
        render: {
          revision: this.revision,
          frame: { type: 'snapshot', screen: this.screenBuffer, info: { cols: this.cols, rows: this.rows } },
        },
      })
    } else if (this.ws === null || this.ws.readyState === WebSocket.CLOSED) {
      this.connect()
    }
    return () => {
      // Keep the PTY alive across bottom-panel collapses; explicit close() or dispose() shuts it down.
    }
  }

  async refresh(): Promise<void> {
    if (this.ws === null && !this.disposed && this.snapshot.phase === 'idle') {
      this.connect()
    }
  }

  connect(): void {
    if (this.disposed) return
    if (this.ws && (this.ws.readyState === WebSocket.CONNECTING || this.ws.readyState === WebSocket.OPEN)) {
      return
    }
    const workspaceId = extractWorkspaceId(this.sessionId)
    this.set({
      ...this.snapshot,
      phase: 'connecting',
      writable: false,
      error: undefined,
      issue: undefined,
    })

    let cancelled = false
    void (async () => {
      const ticket = await issueWsTicket().catch(() => null)
      if (cancelled || this.disposed) return
      const params = new URLSearchParams({
        workspace_id: workspaceId,
        cols: String(this.cols),
        rows: String(this.rows),
      })
      if (ticket) params.set('ticket', ticket)

      const socket = new WebSocket(`${getWsBaseUrl()}/api/v1/ws/terminal?${params.toString()}`)
      this.ws = socket

      socket.onopen = () => {
        if (this.ws !== socket || this.disposed) return
        this.set({
          ...this.snapshot,
          phase: 'connected',
          writable: true,
          error: undefined,
          issue: undefined,
          info: { cols: this.cols, rows: this.rows, state: 'running', control: 'user', title: this.title },
          title: this.title,
        })
        socket.send(JSON.stringify({ type: 'resize', cols: this.cols, rows: this.rows }))
      }

      socket.onmessage = event => {
        if (this.ws !== socket || this.disposed) return
        try {
          const payload = JSON.parse(String(event.data)) as { type?: string; data?: string; message?: string; code?: number | null }
          if (payload.type === 'output' && typeof payload.data === 'string') {
            this.screenBuffer = (this.screenBuffer + payload.data).slice(-MAX_SCREEN_BUFFER)
            this.revision += 1
            this.set({
              ...this.snapshot,
              phase: 'connected',
              writable: true,
              render: { revision: this.revision, frame: { type: 'chunk', data: payload.data } },
            })
          } else if (payload.type === 'error') {
            this.set({
              ...this.snapshot,
              phase: 'failed',
              writable: false,
              error: payload.message ?? '终端发生错误',
            })
          } else if (payload.type === 'exit') {
            this.set({
              ...this.snapshot,
              phase: 'disconnected',
              writable: false,
              info: { cols: this.cols, rows: this.rows, state: 'exited', exitCode: payload.code ?? null, title: this.title },
            })
          }
        } catch {
          this.set({ ...this.snapshot, issue: 'invalidOutput' })
        }
      }

      socket.onerror = () => {
        if (this.ws !== socket || this.disposed) return
        this.set({
          ...this.snapshot,
          phase: 'failed',
          writable: false,
          error: '无法连接 Windcode 终端网关',
        })
      }

      socket.onclose = () => {
        if (this.ws === socket) this.ws = null
        if (this.disposed) return
        this.set({
          ...this.snapshot,
          phase: this.snapshot.phase === 'failed' ? 'failed' : 'disconnected',
          writable: false,
        })
      }
    })()

    void cancelled
  }

  write(data: string, _typed?: boolean): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'input', data }))
    }
  }

  resize(cols: number, rows: number): void {
    const nextCols = Math.max(2, Math.min(500, Math.floor(cols)))
    const nextRows = Math.max(1, Math.min(200, Math.floor(rows)))
    if (nextCols === this.cols && nextRows === this.rows) return
    this.cols = nextCols
    this.rows = nextRows
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'resize', cols: nextCols, rows: nextRows }))
    }
  }

  acknowledge(_revision: number): void {
    // Windcode PTY gateway streams directly without backpressure ACKs.
  }

  async rename(title: string): Promise<void> {
    this.title = title
    this.set({
      ...this.snapshot,
      title,
      info: this.snapshot.info ? { ...this.snapshot.info, title } : undefined,
    })
  }

  dispose(): void {
    this.disposed = true
    if (this.ws) {
      try { this.ws.close() } catch { /* ignore */ }
      this.ws = null
    }
    this.listeners.clear()
  }

  private set(next: TerminalViewState): void {
    this.snapshot = next
    for (const listener of [...this.listeners]) listener()
  }
}

/** Workspace-scoped registry of live terminal views. */
export class TerminalWorkspaces {
  private readonly workspaces = new Map<string, TerminalWorkspaceController>()
  private saved: Record<string, string[]> = Object.create(null)
  private readonly closeFailureList: readonly CloseFailure[] = []
  private readonly closeFailureListeners = new Set<() => void>()

  readonly closeFailures: StoreHandle<readonly CloseFailure[]> = {
    getSnapshot: () => this.closeFailureList,
    subscribe: listener => {
      this.closeFailureListeners.add(listener)
      return () => { this.closeFailureListeners.delete(listener) }
    },
  }

  constructor() {
    try {
      this.saved = this.readSaved()
    } catch { /* Unavailable storage must not block terminal creation. */ }
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.onStorage)
    }
  }

  get(sessionId: string): TerminalWorkspaceController {
    let workspace = this.workspaces.get(sessionId)
    if (workspace === undefined) {
      workspace = new TerminalWorkspaceController(this, sessionId, this.saved[sessionId] ?? [])
      this.workspaces.set(sessionId, workspace)
    }
    return workspace
  }

  save(sessionId: string, ids: string[]): void {
    const previous = this.saved[sessionId] ?? []
    try {
      for (const id of ids) {
        if (!previous.includes(id)) localStorage.setItem(STORAGE_PREFIX + JSON.stringify([sessionId, id]), 'open')
      }
      for (const id of previous) {
        if (!ids.includes(id)) localStorage.removeItem(STORAGE_PREFIX + JSON.stringify([sessionId, id]))
      }
      this.sync(this.readSaved())
    } catch {
      this.saved[sessionId] = ids
    }
  }

  private readSaved(): Record<string, string[]> {
    const saved: Record<string, string[]> = Object.create(null)
    if (typeof localStorage === 'undefined') return saved
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index)
      if (!key?.startsWith(STORAGE_PREFIX)) continue
      try {
        const value: unknown = JSON.parse(key.slice(STORAGE_PREFIX.length))
        if (!Array.isArray(value) || value.length !== 2) continue
        const [sessionId, id] = value
        if (typeof sessionId !== 'string' || typeof id !== 'string' || !id.startsWith('dvw-terminal:')) continue
        ;(saved[sessionId] ??= []).push(id)
      } catch { /* Ignore malformed entries. */ }
    }
    return saved
  }

  private sync(saved: Record<string, string[]>): void {
    this.saved = saved
    for (const [sessionId, workspace] of this.workspaces) {
      workspace.reconcile(saved[sessionId] ?? [])
    }
  }

  private onStorage = (event: StorageEvent): void => {
    if (event.storageArea !== localStorage || (event.key !== null && !event.key.startsWith(STORAGE_PREFIX))) return
    this.sync(this.readSaved())
  }

  dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.onStorage)
    }
    for (const workspace of this.workspaces.values()) workspace.dispose()
    this.workspaces.clear()
  }
}

/** Controller bound to one workbench session's terminal tabs. */
export class TerminalWorkspaceController {
  readonly closeFailures: StoreHandle<readonly CloseFailure[]>
  private snapshot: TerminalWorkspaceSnapshot
  private readonly listeners = new Set<() => void>()
  private readonly views = new Map<string, { model: TerminalView; unsubscribe: () => void }>()

  constructor(private readonly owner: TerminalWorkspaces, readonly sessionId: string, ids: readonly string[]) {
    this.closeFailures = owner.closeFailures
    this.snapshot = { terminals: ids.map(id => ({ id, title: '终端' })), loading: false }
  }

  view(id: string): TerminalView {
    const existing = this.views.get(id)
    if (existing !== undefined) return existing.model
    const model = new TerminalView(this.sessionId, id)
    const unsubscribe = model.state.subscribe(() => this.updateTitles())
    this.views.set(id, { model, unsubscribe })
    this.updateTitles()
    return model
  }

  async refresh(): Promise<boolean> {
    this.set({ ...this.snapshot, loading: true, error: undefined })
    try {
      await Promise.all(this.snapshot.terminals.map(entry => this.view(entry.id).refresh()))
      this.set({ ...this.snapshot, loading: false })
      return true
    } catch (error) {
      this.fail(error)
      return false
    }
  }

  async create(): Promise<TerminalEntry> {
    const entry = { id: `dvw-terminal:${crypto.randomUUID()}`, title: '终端' }
    this.set({ terminals: [...this.snapshot.terminals, entry], loading: false })
    this.save()
    const model = this.view(entry.id)
    await model.refresh()
    return this.snapshot.terminals.find(row => row.id === entry.id) ?? entry
  }

  close(id: string): void {
    const entry = this.views.get(id)
    entry?.unsubscribe()
    entry?.model.dispose()
    this.views.delete(id)
    this.set({ ...this.snapshot, terminals: this.snapshot.terminals.filter(item => item.id !== id) })
    this.save()
  }

  async rename(id: string, title: string): Promise<void> {
    try {
      await this.view(id).rename(title)
    } catch (error) {
      this.fail(error)
    }
  }

  retryClose(_id: string): void {
    // Windcode PTY closes synchronously via WS close().
  }

  reconcile(ids: readonly string[]): void {
    const entries = new Map(this.snapshot.terminals.map(entry => [entry.id, entry]))
    for (const [id, view] of this.views) {
      if (!ids.includes(id)) {
        view.unsubscribe()
        view.model.dispose()
        this.views.delete(id)
      }
    }
    this.set({ ...this.snapshot, terminals: ids.map(id => entries.get(id) ?? { id, title: '终端' }) })
  }

  getSnapshot = (): TerminalWorkspaceSnapshot => this.snapshot
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  dispose(): void {
    for (const view of this.views.values()) {
      view.unsubscribe()
      view.model.dispose()
    }
    this.views.clear()
  }

  private save(): void {
    this.owner.save(this.sessionId, this.snapshot.terminals.map(entry => entry.id))
  }

  private updateTitles(): void {
    this.set({
      ...this.snapshot,
      terminals: this.snapshot.terminals.map(entry => ({
        ...entry,
        title: this.views.get(entry.id)?.model.state.getSnapshot().title ?? entry.title,
      })),
    })
  }

  private fail(error: unknown): void {
    this.set({ ...this.snapshot, loading: false, error: error instanceof Error ? error.message : String(error) })
  }

  private set(snapshot: TerminalWorkspaceSnapshot): void {
    this.snapshot = snapshot
    for (const listener of this.listeners) listener()
  }
}

export function terminalIssue(state: TerminalViewState): string | undefined {
  const messages = {
    missingTerminal: '此终端已不存在，请关闭后新建终端。',
    inputFull: '终端输入缓冲已满，请重新连接。',
    attachmentEnded: '终端连接已结束，请重新连接。',
    invalidOutput: '终端输出无法解析，请重新连接。',
    terminalLimit: '终端数量已达上限，请关闭不用的终端。',
  }
  return state.issue === undefined ? state.error ?? state.info?.error : messages[state.issue]
}
