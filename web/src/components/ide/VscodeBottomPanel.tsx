import { X } from 'lucide-react'
import { AgentsTab } from '@/components/workbench/AgentsTab'
import { TerminalTab } from '@/components/workbench/TerminalTab'
import { TracesTab } from '@/components/workbench/TracesTab'
import { useIdeStore } from '@/stores/ideStore'
import type { SubagentSnapshot } from '@/types'

interface VscodeBottomPanelProps {
  workspaceId: string
  runId: string | null
  subagents: SubagentSnapshot[]
}

export function VscodeBottomPanel({
  workspaceId,
  runId,
  subagents,
}: VscodeBottomPanelProps) {
  const bottomPanel = useIdeStore(s => s.bottomPanel)
  const bottomHeight = useIdeStore(s => s.bottomHeight)
  const toggleBottomPanel = useIdeStore(s => s.toggleBottomPanel)
  const setBottomHeight = useIdeStore(s => s.setBottomHeight)

  if (!bottomPanel) return null

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startY = e.clientY
    const initial = bottomHeight
    const onMove = (ev: MouseEvent) => {
      const next = initial + (startY - ev.clientY)
      if (next < 85) {
        toggleBottomPanel(bottomPanel)
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        return
      }
      setBottomHeight(next)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <section
      style={{ height: bottomHeight }}
      className="relative flex shrink-0 flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)]"
    >
      <div
        onMouseDown={startResize}
        className="h-1 shrink-0 cursor-ns-resize transition-colors hover:bg-[var(--accent)]/60"
      />

      <div className="flex h-[34px] shrink-0 items-center gap-4 border-b border-[var(--border-subtle)] px-3 text-xs">
        <button
          type="button"
          onClick={() => bottomPanel !== 'terminal' && toggleBottomPanel('terminal')}
          className={`h-[34px] border-b-2 px-1 transition-colors ${
            bottomPanel === 'terminal'
              ? 'border-[var(--accent)] font-medium text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          终端
        </button>
        <button
          type="button"
          onClick={() => bottomPanel !== 'traces' && toggleBottomPanel('traces')}
          className={`h-[34px] border-b-2 px-1 transition-colors ${
            bottomPanel === 'traces'
              ? 'border-[var(--accent)] font-medium text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          运行轨迹
        </button>
        <button
          type="button"
          onClick={() => bottomPanel !== 'agents' && toggleBottomPanel('agents')}
          className={`inline-flex h-[34px] items-center gap-1 border-b-2 px-1 transition-colors ${
            bottomPanel === 'agents'
              ? 'border-[var(--accent)] font-medium text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <span>Subagents</span>
          {subagents.length > 0 && (
            <span className="rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--accent)]">
              {subagents.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => toggleBottomPanel(bottomPanel)}
          title="关闭底部面板"
          className="ml-auto rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          <X size={13} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {bottomPanel === 'terminal' && <TerminalTab workspaceId={workspaceId} />}
        {bottomPanel === 'traces' && <TracesTab workspaceId={workspaceId} />}
        {bottomPanel === 'agents' && (
          <AgentsTab workspaceId={workspaceId} runId={runId} subagents={subagents} />
        )}
      </div>
    </section>
  )
}
