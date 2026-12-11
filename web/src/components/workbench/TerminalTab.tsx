import { useEffect, useRef, useState } from 'react'
import { Plus, RotateCw, Terminal as TerminalIcon, X } from 'lucide-react'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { getWsBaseUrl, issueWsTicket } from '@/api/client'
import { useUIStore } from '@/stores/uiStore'
import { getXtermTheme } from '@/theme/themes'

interface TermInstanceProps {
  workspaceId: string
  active: boolean
  nonce: number
}

function SingleTerminalPane({ workspaceId, active, nonce }: TermInstanceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const resolvedTheme = useUIStore(s => s.resolvedTheme)
  const [status, setStatus] = useState<'connecting' | 'ready' | 'closed'>('connecting')

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 12.5,
      lineHeight: 1.35,
      fontFamily: 'JetBrains Mono, SFMono-Regular, Menlo, monospace',
      theme: getXtermTheme(useUIStore.getState().resolvedTheme),
    })
    const fitAddon = new FitAddon()
    term.loadAddon(fitAddon)
    term.loadAddon(new WebLinksAddon())
    term.open(el)
    fitAddon.fit()
    termRef.current = term
    fitRef.current = fitAddon

    let ws: WebSocket | null = null
    let closed = false

    const connect = async () => {
      const ticket = await issueWsTicket()
      if (closed) return
      const params = new URLSearchParams({
        workspace_id: workspaceId,
        cols: String(term.cols || 80),
        rows: String(term.rows || 24),
      })
      if (ticket) params.set('ticket', ticket)
      ws = new WebSocket(`${getWsBaseUrl()}/api/v1/ws/terminal?${params.toString()}`)

      ws.onopen = () => {
        setStatus('ready')
        fitAddon.fit()
        ws?.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }))
      }
      ws.onmessage = event => {
        try {
          const msg = JSON.parse(String(event.data)) as { type?: string; data?: string; message?: string }
          if (msg.type === 'output' && msg.data) {
            term.write(msg.data)
          } else if (msg.type === 'error' && msg.message) {
            term.writeln(`\r\n\x1b[31m${msg.message}\x1b[0m`)
          } else if (msg.type === 'exit') {
            setStatus('closed')
            term.writeln('\r\n\x1b[90m[进程已退出]\x1b[0m')
          }
        } catch {
          // ignore
        }
      }
      ws.onclose = () => {
        setStatus('closed')
      }
    }

    void connect()

    const disposable = term.onData(data => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', data }))
      }
    })

    const observer = new ResizeObserver(() => {
      try {
        fitAddon.fit()
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }))
        }
      } catch {
        // ignore resize errors when hidden
      }
    })
    observer.observe(el)

    return () => {
      closed = true
      observer.disconnect()
      disposable.dispose()
      ws?.close()
      term.dispose()
      termRef.current = null
      fitRef.current = null
    }
  }, [workspaceId, nonce])

  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme = getXtermTheme(resolvedTheme)
    }
  }, [resolvedTheme])

  useEffect(() => {
    if (active && fitRef.current) {
      fitRef.current.fit()
    }
  }, [active])

  return (
    <div className={`relative h-full w-full p-2 ${active ? 'block' : 'hidden'}`}>
      {status === 'connecting' && (
        <div className="px-2 py-1 text-[11px] text-[var(--text-tertiary)]">正在启动终端...</div>
      )}
      <div ref={containerRef} className="h-full w-full" />
    </div>
  )
}

export function TerminalTab({ workspaceId }: { workspaceId: string }) {
  const [tabs, setTabs] = useState<Array<{ id: string; label: string; nonce: number }>>([
    { id: 't1', label: '终端 1', nonce: 1 },
  ])
  const [activeId, setActiveId] = useState('t1')

  const addTab = () => {
    const id = `t-${Date.now()}`
    setTabs(prev => [...prev, { id, label: `终端 ${prev.length + 1}`, nonce: 1 }])
    setActiveId(id)
  }

  const closeTab = (id: string) => {
    setTabs(prev => {
      if (prev.length <= 1) return prev
      const next = prev.filter(t => t.id !== id)
      if (activeId === id && next[0]) setActiveId(next[0].id)
      return next
    })
  }

  const restartActive = () => {
    setTabs(prev =>
      prev.map(t => (t.id === activeId ? { ...t, nonce: t.nonce + 1 } : t)),
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--dsw-alias-bg-base)]">
      <div className="dsh-rpanel-subheader justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto scrollbar-none">
          {tabs.map(t => (
            <div
              key={t.id}
              onClick={() => setActiveId(t.id)}
              className={`flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--dsw-radius-sm)] px-2.5 text-[12.5px] transition-colors ${
                t.id === activeId
                  ? 'bg-[var(--dsw-alias-markdown-tag)] font-medium text-[var(--dsw-alias-label-primary)]'
                  : 'text-[var(--dsw-alias-label-secondary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]'
              }`}
            >
              <TerminalIcon size={13} />
              <span>{t.label}</span>
              {tabs.length > 1 && (
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation()
                    closeTab(t.id)
                  }}
                  className="rounded p-0.5 text-[var(--dsw-alias-label-tertiary)] hover:bg-[var(--dsw-alias-interactive-bg-hover)] hover:text-[var(--dsw-alias-label-primary)]"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={addTab}
            title="新建终端"
            aria-label="新建终端"
            className="dsh-rpanel-tool"
          >
            <Plus />
          </button>
        </div>

        <button
          type="button"
          onClick={restartActive}
          title="重启当前终端"
          aria-label="重启当前终端"
          className="dsh-rpanel-tool"
        >
          <RotateCw />
        </button>
      </div>

      <div className="min-h-0 flex-1">
        {tabs.map(t => (
          <SingleTerminalPane
            key={t.id}
            workspaceId={workspaceId}
            active={t.id === activeId}
            nonce={t.nonce}
          />
        ))}
      </div>
    </div>
  )
}
