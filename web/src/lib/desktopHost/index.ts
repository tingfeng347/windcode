import type { DesktopHost } from './types'

const webHost: DesktopHost = {
  isDesktop: false,
  platform: 'web',
  supportsNativePreview: false,
  async pickDirectory() {
    return null
  },
  async openExternal(url: string) {
    window.open(url, '_blank', 'noopener,noreferrer')
  },
  async getServerInfo() {
    return {
      serverUrl: window.location.origin,
      workspace: null,
      token: null,
    }
  },
}

export function getDesktopHost(): DesktopHost {
  if (typeof window !== 'undefined' && window.desktopHost) {
    return window.desktopHost
  }
  return webHost
}

export type { DesktopHost, ServerConnectionInfo } from './types'
