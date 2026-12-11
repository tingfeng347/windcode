import {
  Bot,
  Files,
  FolderOpen,
  GitBranch,
  Globe,
  MessageSquare,
  PanelLeft,
  Search,
  Settings,
  Terminal,
} from 'lucide-react'
import { WindcodeLogo } from '@/components/common/WindcodeLogo'
import { useIdeStore } from '@/stores/ideStore'
import { useUIStore } from '@/stores/uiStore'

export function VscodeActivityBar() {
  const activeView = useIdeStore(s => s.activeView)
  const primarySideVisible = useIdeStore(s => s.primarySideVisible)
  const bottomPanel = useIdeStore(s => s.bottomPanel)
  const chatVisible = useIdeStore(s => s.chatVisible)
  const activeEditorTabId = useIdeStore(s => s.activeEditorTabId)

  const selectView = useIdeStore(s => s.selectView)
  const toggleBottomPanel = useIdeStore(s => s.toggleBottomPanel)
  const openPreviewTab = useIdeStore(s => s.openPreviewTab)
  const toggleChat = useIdeStore(s => s.toggleChat)

  const setWorkspaceSwitcherOpen = useUIStore(s => s.setWorkspaceSwitcherOpen)
  const setLayoutMode = useUIStore(s => s.setLayoutMode)
  const openSettings = useUIStore(s => s.openSettings)
  const settingsOpen = useUIStore(s => s.settingsOpen)

  return (
    <nav
      aria-label="工作台活动栏"
      className="flex h-full w-12 shrink-0 flex-col items-center overflow-hidden rounded-l-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] py-1 select-none"
    >
      <div className="no-scrollbar flex w-full min-h-0 flex-1 flex-col items-center overflow-y-auto">
        <button
          type="button"
          className="dvw-act"
          title="打开工作区 / 切换会话"
          onClick={() => setWorkspaceSwitcherOpen(true)}
        >
          <FolderOpen size={19} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="dvw-act"
          data-active={primarySideVisible && activeView === 'explorer'}
          title="资源管理器 (Ctrl+Shift+E)"
          onClick={() => selectView('explorer')}
        >
          <Files size={19} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="dvw-act"
          data-active={primarySideVisible && activeView === 'search'}
          title="文件检索 (Ctrl+Shift+F)"
          onClick={() => selectView('search')}
        >
          <Search size={19} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="dvw-act"
          data-active={primarySideVisible && activeView === 'git'}
          title="源代码管理与 Diff (Ctrl+Shift+G)"
          onClick={() => selectView('git')}
        >
          <GitBranch size={19} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="dvw-act"
          data-active={primarySideVisible && activeView === 'agents'}
          title="Subagents 与运行追踪"
          onClick={() => selectView('agents')}
        >
          <Bot size={19} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="dvw-act"
          data-active={bottomPanel === 'terminal'}
          title="终端 (Ctrl+`)"
          onClick={() => toggleBottomPanel('terminal')}
        >
          <Terminal size={19} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="dvw-act"
          data-active={activeEditorTabId === 'preview:web'}
          title="内置 Web 预览"
          onClick={() => openPreviewTab()}
        >
          <Globe size={19} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="dvw-act"
          data-active={chatVisible}
          title="显示 / 隐藏 Windcode 对话栏"
          onClick={toggleChat}
        >
          <WindcodeLogo className="h-[19px] w-[19px] shrink-0" />
        </button>
      </div>

      <div className="flex w-full shrink-0 flex-col items-center pt-1">
        <button
          type="button"
          className="dvw-act"
          title="切换到 DSH 纯对话模式 (Cmd/Ctrl+Shift+V)"
          onClick={() => setLayoutMode('dsh')}
        >
          <MessageSquare size={18} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="dvw-act"
          data-active={settingsOpen}
          title="打开设置中心"
          onClick={() => openSettings('appearance')}
        >
          <Settings size={19} strokeWidth={1.75} />
        </button>
      </div>
    </nav>
  )
}
export { PanelLeft }
