import {
  Activity,
  Bot,
  FileDiff,
  FolderTree,
  Globe,
  Maximize2,
  Minimize2,
  Terminal,
  X,
} from 'lucide-react'
import { useWorkbenchStore, type WorkbenchTabId } from '@/stores/workbenchStore'
import type { SubagentSnapshot } from '@/types'
import { AgentsTab } from './AgentsTab'
import { ChangesTab } from './ChangesTab'
import { FilesTab } from './FilesTab'
import { PreviewTab } from './PreviewTab'
import { TerminalTab } from './TerminalTab'
import { TracesTab } from './TracesTab'

interface WorkbenchDrawerProps {
  workspaceId: string
  runId: string | null
  subagents: SubagentSnapshot[]
  onMentionFile: (path: string) => void
}

const TABS: Array<{ id: WorkbenchTabId; label: string; Icon: typeof FileDiff }> = [
  { id: 'changes', label: 'Changes', Icon: FileDiff },
  { id: 'files', label: 'Files', Icon: FolderTree },
  { id: 'terminal', label: 'Terminal', Icon: Terminal },
  { id: 'preview', label: 'Preview', Icon: Globe },
  { id: 'agents', label: 'Agents', Icon: Bot },
  { id: 'traces', label: 'Traces', Icon: Activity },
]

export function WorkbenchDrawer({
  workspaceId,
  runId,
  subagents,
  onMentionFile,
}: WorkbenchDrawerProps) {
  const open = useWorkbenchStore(s => s.open)
  const fullscreen = useWorkbenchStore(s => s.fullscreen)
  const width = useWorkbenchStore(s => s.width)
  const activeTab = useWorkbenchStore(s => s.activeTab)
  const setOpen = useWorkbenchStore(s => s.setOpen)
  const setFullscreen = useWorkbenchStore(s => s.setFullscreen)
  const setWidth = useWorkbenchStore(s => s.setWidth)
  const setActiveTab = useWorkbenchStore(s => s.setActiveTab)

  if (!open) return null

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const initial = width
    const onMove = (ev: MouseEvent) => setWidth(initial + (startX - ev.clientX))
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <aside
      style={fullscreen ? undefined : { width }}
      className={
        fullscreen
          ? 'fixed inset-0 flex flex-col bg-[var(--surface-canvas)]'
          : 'relative flex h-full shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--surface-canvas)]'
      }
      data-workbench
    >
      {!fullscreen && (
        <div
          onMouseDown={startResize}
          className="absolute top-0 bottom-0 left-0 w-1 cursor-col-resize transition-colors hover:bg-[var(--accent)]/40"
        />
      )}

      <div className="flex h-11 shrink-0 items-center justify-between gap-1 border-b border-[var(--border-subtle)] bg-[var(--surface-sidebar)] px-2">
        <div
          onWheel={e => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY
            }
          }}
          className="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto"
        >
          {TABS.map(({ id, label, Icon }) => {
            const active = activeTab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-[11.5px] transition-colors ${
                  active
                    ? 'bg-[var(--surface-elevated)] font-medium text-[var(--text-primary)] shadow-[var(--shadow-sm)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon size={12} className={active ? 'text-[var(--accent)]' : ''} />
                <span>{label}</span>
                {id === 'agents' && subagents.length > 0 && (
                  <span className="rounded-full bg-[var(--accent-soft)] px-1 text-[10px] text-[var(--accent)]">
                    {subagents.length}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => setFullscreen(!fullscreen)}
            title={fullscreen ? '退出全屏' : '全屏工作台'}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          >
            {fullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            title="关闭工作台"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        {activeTab === 'changes' && <ChangesTab workspaceId={workspaceId} />}
        {activeTab === 'files' && (
          <FilesTab workspaceId={workspaceId} onMentionFile={onMentionFile} />
        )}
        {activeTab === 'terminal' && <TerminalTab workspaceId={workspaceId} />}
        {activeTab === 'preview' && <PreviewTab />}
        {activeTab === 'agents' && (
          <AgentsTab workspaceId={workspaceId} runId={runId} subagents={subagents} />
        )}
        {activeTab === 'traces' && <TracesTab workspaceId={workspaceId} />}
      </div>
    </aside>
  )
}
