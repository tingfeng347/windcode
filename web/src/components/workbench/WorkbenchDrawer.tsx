import { Fragment, useState } from 'react'
import {
  Activity,
  Bot,
  FileDiff,
  Folder,
  Maximize2,
  Minimize2,
  PanelRightClose,
  Terminal,
} from 'lucide-react'
import { getDesktopHost } from '@/lib/desktopHost'
import { useWorkbenchStore, type WorkbenchTabId } from '@/stores/workbenchStore'
import type { SubagentSnapshot } from '@/types'
import { AgentsTab } from './AgentsTab'
import { ChangesTab } from './ChangesTab'
import { FilesTab } from './FilesTab'
import { TerminalTab } from './TerminalTab'
import { TracesTab } from './TracesTab'
import './workbench-drawer.css'

interface WorkbenchDrawerProps {
  workspaceId: string
  workspacePath?: string
  runId: string | null
  subagents: SubagentSnapshot[]
  onMentionFile: (path: string) => void
}

const TABS: Array<{ id: WorkbenchTabId; label: string; Icon: typeof Folder }> = [
  { id: 'files', label: '文件', Icon: Folder },
  { id: 'changes', label: '变更', Icon: FileDiff },
  { id: 'terminal', label: '终端', Icon: Terminal },
  { id: 'agents', label: '子智能体', Icon: Bot },
  { id: 'traces', label: '追踪', Icon: Activity },
]

export function WorkbenchDrawer({
  workspaceId,
  workspacePath,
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

  const [resizing, setResizing] = useState(false)

  if (!open) return null

  const host = getDesktopHost()
  const isDarwin = host.isDesktop && host.platform === 'darwin'

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const initial = width
    setResizing(true)
    const onMove = (ev: MouseEvent) => setWidth(initial + (startX - ev.clientX))
    const onUp = () => {
      setResizing(false)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <aside
      style={fullscreen ? undefined : { width }}
      className={[
        'dsh-rpanel',
        fullscreen ? 'is-fullscreen' : '',
        isDarwin ? 'is-darwin' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-workbench
    >
      {!fullscreen && (
        <div
          onMouseDown={startResize}
          className={`dsh-rpanel-resize ${resizing ? 'is-dragging' : ''}`}
          role="separator"
          aria-orientation="vertical"
          aria-label="调整右侧栏宽度"
        />
      )}

      <div className="dsh-rpanel-strip electron-drag">
        <div
          role="tablist"
          aria-label="工作区面板"
          onWheel={e => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY
            }
          }}
          className="dsh-rpanel-tabs electron-no-drag"
        >
          {TABS.map(({ id, label, Icon }, index) => {
            const active = activeTab === id
            return (
              <Fragment key={id}>
                {index > 0 && <span className="dsh-rpanel-slot" aria-hidden="true" />}
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(id)}
                  className={`dsh-rpanel-tab ${active ? 'is-active' : ''}`}
                >
                  <Icon />
                  <span>{label}</span>
                  {id === 'agents' && subagents.length > 0 && (
                    <span className="dsh-rpanel-badge">{subagents.length}</span>
                  )}
                </button>
              </Fragment>
            )
          })}
        </div>

        <div className="dsh-rpanel-fill" />

        <div className="dsh-rpanel-chrome electron-no-drag">
          <button
            type="button"
            onClick={() => setFullscreen(!fullscreen)}
            title={fullscreen ? '退出全屏' : '全屏展开'}
            aria-label={fullscreen ? '退出全屏' : '全屏展开'}
            className="dsh-rpanel-icon-btn"
          >
            {fullscreen ? <Minimize2 /> : <Maximize2 />}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            title="收起右侧栏"
            aria-label="收起右侧栏"
            className="dsh-rpanel-icon-btn"
          >
            <PanelRightClose />
          </button>
        </div>
      </div>

      <div className="dsh-rpanel-body">
        {activeTab === 'files' && (
          <FilesTab
            workspaceId={workspaceId}
            workspacePath={workspacePath}
            onMentionFile={onMentionFile}
          />
        )}
        {activeTab === 'changes' && <ChangesTab workspaceId={workspaceId} />}
        {activeTab === 'terminal' && <TerminalTab workspaceId={workspaceId} />}
        {activeTab === 'agents' && (
          <AgentsTab workspaceId={workspaceId} runId={runId} subagents={subagents} />
        )}
        {activeTab === 'traces' && <TracesTab workspaceId={workspaceId} />}
      </div>
    </aside>
  )
}
