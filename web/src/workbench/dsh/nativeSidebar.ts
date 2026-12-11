export interface ISidebarRight {
  shown?: boolean
  toggle?(): void
  mounted?: {
    getSnapshot(): string | undefined
    subscribe(listener: () => void): () => void
  }
  isExpanded?(): boolean
  toggleExpanded?(): void
}

export function openNativeSidebarOnly(_sidebar: { shown?: boolean; toggle?(): void }): void {}

export function useNativeSidebar(_sidebar: ISidebarRight | undefined, _sessionId: string | undefined, _visible: boolean) {
  return {
    ready: false,
    shown: false,
    fullscreen: false,
    width: 0,
    toggle: () => {},
    present: () => {},
    dismiss: () => {},
  }
}

export function fitNativeSidebarLayout({ viewportWidth, dockWidth, sideWidth, chatWidth, minChatWidth, chatVisible, sideVisible, editorVisible }: {
  viewportWidth: number; dockWidth: number; sideWidth: number; chatWidth: number; minChatWidth: number
  chatVisible: boolean; sideVisible: boolean; editorVisible: boolean
}) {
  const available = Math.max(0, Math.floor(viewportWidth - dockWidth - 48))
  const minContentWidth = editorVisible ? Math.ceil(minChatWidth * 4 / 3) : minChatWidth
  const chatFits = available >= minContentWidth
  const contentReserve = chatVisible && chatFits
    ? minContentWidth
    : editorVisible ? sideVisible ? 100 : 0 : 0
  const sideLimit = Math.max(0, available - contentReserve)
  const fittedSideWidth = sideVisible ? Math.min(sideWidth, sideLimit) : 0
  const contentWidth = Math.max(0, available - fittedSideWidth)
  const chatLimit = editorVisible ? Math.floor(contentWidth * 3 / 4) : contentWidth
  const fittedChatWidth = !editorVisible && chatVisible ? chatLimit : Math.min(chatWidth, chatLimit)
  return { sideWidth: fittedSideWidth, chatWidth: fittedChatWidth, chatFits, sideLimit, chatLimit }
}
