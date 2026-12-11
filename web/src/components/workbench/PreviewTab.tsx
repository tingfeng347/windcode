import { useState, type FormEvent } from 'react'
import { ExternalLink, Monitor, RefreshCw, Smartphone, Tablet } from 'lucide-react'
import { getDesktopHost } from '@/lib/desktopHost'
import { useWorkbenchStore } from '@/stores/workbenchStore'

type ViewportMode = 'desktop' | 'tablet' | 'mobile'

const PRESET_URLS = ['http://127.0.0.1:5173', 'http://127.0.0.1:3000', 'http://127.0.0.1:8000']

export function PreviewTab() {
  const previewUrl = useWorkbenchStore(s => s.previewUrl)
  const setPreviewUrl = useWorkbenchStore(s => s.setPreviewUrl)
  const [inputUrl, setInputUrl] = useState(previewUrl)
  const [viewport, setViewport] = useState<ViewportMode>('desktop')
  const [reloadNonce, setReloadNonce] = useState(0)
  const host = getDesktopHost()

  const navigate = (url: string) => {
    const normalized = /^https?:\/\//i.test(url) ? url : `http://${url}`
    setInputUrl(normalized)
    setPreviewUrl(normalized)
    setReloadNonce(n => n + 1)
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (inputUrl.trim()) navigate(inputUrl.trim())
  }

  const widthStyle =
    viewport === 'mobile' ? '390px' : viewport === 'tablet' ? '768px' : '100%'

  return (
    <div className="flex h-full flex-col bg-[var(--surface-canvas)]">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--surface-sidebar)] px-2.5 py-2">
        <form onSubmit={handleSubmit} className="flex min-w-0 flex-1 items-center gap-1">
          <input
            value={inputUrl}
            onChange={e => setInputUrl(e.target.value)}
            placeholder="http://127.0.0.1:3000"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
          <button
            type="button"
            onClick={() => setReloadNonce(n => n + 1)}
            title="刷新"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          >
            <RefreshCw size={13} />
          </button>
          <button
            type="button"
            onClick={() => void host.openExternal(previewUrl)}
            title="在外部浏览器打开"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          >
            <ExternalLink size={13} />
          </button>
        </form>

        <div className="flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-0.5">
          <button
            type="button"
            onClick={() => setViewport('desktop')}
            title="桌面视口"
            className={`rounded p-1 ${viewport === 'desktop' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-tertiary)]'}`}
          >
            <Monitor size={12} />
          </button>
          <button
            type="button"
            onClick={() => setViewport('tablet')}
            title="平板视口"
            className={`rounded p-1 ${viewport === 'tablet' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-tertiary)]'}`}
          >
            <Tablet size={12} />
          </button>
          <button
            type="button"
            onClick={() => setViewport('mobile')}
            title="手机视口"
            className={`rounded p-1 ${viewport === 'mobile' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-tertiary)]'}`}
          >
            <Smartphone size={12} />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 border-b border-[var(--border-subtle)] px-3 py-1 text-[11px] text-[var(--text-tertiary)]">
        <span>常用:</span>
        {PRESET_URLS.map(u => (
          <button
            key={u}
            type="button"
            onClick={() => navigate(u)}
            className="rounded px-1.5 py-0.5 font-mono hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            {u.replace('http://127.0.0.1:', ':')}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 justify-center overflow-auto bg-[var(--surface-subtle)] p-2">
        <div
          style={{ width: widthStyle }}
          className="h-full max-w-full overflow-hidden rounded-xl border border-[var(--border-strong)] bg-white shadow-[var(--shadow-md)]"
        >
          {host.supportsNativePreview ? (
            // Electron native <webview> bypasses X-Frame-Options and preserves dev login state.
            <webview
              key={`${previewUrl}-${reloadNonce}`}
              src={previewUrl}
              className="h-full w-full"
            />
          ) : (
            <iframe
              key={`${previewUrl}-${reloadNonce}`}
              src={previewUrl}
              title="Windcode Preview"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              className="h-full w-full border-0"
            />
          )}
        </div>
      </div>
    </div>
  )
}
