export interface ServerConnectionInfo {
  serverUrl: string
  harnessUrl?: string | null
  workbenchUrl?: string | null
  workspace?: string | null
  token?: string | null
}

export interface DesktopHost {
  readonly isDesktop: boolean
  readonly platform: 'darwin' | 'win32' | 'linux' | 'web'
  readonly supportsNativePreview: boolean
  pickDirectory(): Promise<string | null>
  openExternal(url: string): Promise<void>
  getServerInfo(): Promise<ServerConnectionInfo>
  restartSidecar?(): Promise<ServerConnectionInfo>
  windowMinimize?(): void
  windowMaximize?(): void
  windowClose?(): void
}

declare global {
  interface Window {
    desktopHost?: DesktopHost
  }
}
