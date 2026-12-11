import { useLayoutEffect } from 'react'
import type { WorkbenchColorScheme } from '../workbench/service.ts'

export const CONVERSATION_OPEN_ICON = 'dsh-vscode-workbench.open-conversation'
export const CONVERSATION_CLOSE_ICON = 'dsh-vscode-workbench.close-conversation'
export const NATIVE_SIDEBAR_OPEN_ICON = 'dsh-vscode-workbench.open-native-sidebar'
export const CONVERSATION_VIEW_SETTINGS_EVENT = 'dvw-conversation-view-settings'
export const CONVERSATION_VIEW_SETTINGS_ICON = 'dsh-vscode-workbench.conversation-view-settings'
export const CONVERSATION_MENU_CHANGED_EVENT = 'dvw-conversation-menu-changed'

export interface DshConversationMenuAction {
  readonly id: string
  readonly label: string
  readonly icon?: { readonly key: string; readonly src?: string }
  readonly disabled?: boolean
  readonly children?: readonly DshConversationMenuAction[]
}

export interface DshConversationMenuResolution {
  readonly source: {
    getSnapshot(): readonly DshConversationMenuAction[]
    subscribe(listener: () => void): () => void
  }
  readonly ready: Promise<void>
  select(id: string): void
  dispose(): void
}

export interface DshConversationMenus {
  resolve?(target: { kind: 'sessionHeader'; value: { sessionId: string } }): DshConversationMenuResolution
  register(contribution: {
    id: string
    target: 'sessionHeader'
    order: number
    resolve(target: { readonly sessionId: string }): readonly {
      id: string
      label: string
      icon?: { key: string }
      separatorBefore: boolean
      run(): void
    }[]
  }): () => void
}

export function DshConversationOpenIcon() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 2.5h7.5v11H6M6 5.5h7.5M2 8h7M6.5 5.5 9 8l-2.5 2.5"/>
  </svg>
}

export function DshConversationCloseIcon() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" aria-hidden="true">
    <path d="m4 4 8 8M12 4l-8 8"/>
  </svg>
}

export function DshNativeSidebarOpenIcon() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="2.5" width="12" height="11" rx="1.2"/>
    <path d="M9.5 2.5v11M5 6l2 2-2 2"/>
  </svg>
}

export function DshConversationViewsIcon() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" aria-hidden="true">
    <path d="M2 3h2M2 8h2M2 13h2M7 3h7M7 8h7M7 13h7"/>
  </svg>
}

export function DshConversationMenu(_props: {
  menus?: DshConversationMenus
  sessionId: string
  editor: boolean
  onOpen(): void
  onReturn(): void
  onClose(): void
  onOpenSidebar?(): void
}) {
  return null
}

/** Synchronize workbench conversation visibility markers with the embedded Windcode pane. */
export function DshConversationPanel({ visible, width, statusHeight, editor = false, onRootChange }: {
  visible: boolean
  width: number
  statusHeight: number
  floating?: boolean
  editor?: boolean
  onRootChange?(root: HTMLElement | null): void
}) {
  useLayoutEffect(() => {
    if (!visible) return
    const target = document.querySelector<HTMLElement>(editor ? '[data-dvw-conversation-editor]' : '.dvw-chat-body')
    target?.setAttribute('data-dvw-conversation-panel', editor ? 'editor' : '')
    target?.style.setProperty('--dvw-chat-width', `${width}px`)
    target?.style.setProperty('--dvw-status-height', `${statusHeight}px`)
    document.body.setAttribute('data-dvw-conversation-active', '')
    onRootChange?.(target)
    return () => {
      target?.removeAttribute('data-dvw-conversation-panel')
      target?.style.removeProperty('--dvw-chat-width')
      target?.style.removeProperty('--dvw-status-height')
      document.body.removeAttribute('data-dvw-conversation-active')
      onRootChange?.(null)
    }
  }, [visible, width, statusHeight, editor, onRootChange])
  return null
}

export function DshConversationTheme({ visible, colorScheme, followDsh }: { visible: boolean; colorScheme: WorkbenchColorScheme; followDsh: boolean }) {
  useLayoutEffect(() => {
    if (!visible) return
    const body = document.body
    if (followDsh) {
      body.removeAttribute('data-dvw-palette')
      return
    }
    body.setAttribute('data-dvw-palette', colorScheme)
    return () => body.removeAttribute('data-dvw-palette')
  }, [visible, colorScheme, followDsh])
  return null
}

export interface DshReviewFileSummary {
  path: string
  count: number
}

export function DshReviewActions(_props: {
  conversationRoot?: HTMLElement | null
  visible: boolean
  files: DshReviewFileSummary[]
  count: number
  disabled?: boolean
  onOpen(path: string): void
  onAcceptAll(): void
  onRejectAll(): void
}) {
  return null
}
