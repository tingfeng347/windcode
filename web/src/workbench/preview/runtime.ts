import { workbenchAssetUrl } from '../transport/api.ts'

export interface PreviewRuntimeModule {
  pdf: {
    GlobalWorkerOptions: { workerSrc: string }
    getDocument(src: string): { promise: Promise<unknown>; destroy(): Promise<void> }
  }
  renderAsync(
    data: Blob,
    bodyContainer: HTMLElement,
    styleContainer?: HTMLElement,
    options?: { inWrapper?: boolean; ignoreWidth?: boolean; ignoreHeight?: boolean },
  ): Promise<void>
}

let loading: Promise<PreviewRuntimeModule> | undefined
let attempt = 0

/** Keep the heavy document engines lazy and allow a failed download to retry. */
export function loadPreviewRuntime(): Promise<PreviewRuntimeModule> {
  const url = workbenchAssetUrl(`/dsh-vscode/preview.js?v=${attempt}`)
  return (loading ??= (import(/* @vite-ignore */ url) as Promise<PreviewRuntimeModule>).catch(error => {
    loading = undefined
    attempt++
    throw error
  }))
}
