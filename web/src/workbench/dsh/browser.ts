/** Lightweight browser opener backed by standard window.open. */
export class NativeBrowser {
  async open(_sessionId: string, request?: AbortSignal, url?: string): Promise<void> {
    if (request?.aborted) return
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  dispose(): void {}
}
