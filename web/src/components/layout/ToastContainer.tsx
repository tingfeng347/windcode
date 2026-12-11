import { X } from 'lucide-react'
import { useUIStore } from '@/stores/uiStore'

export function ToastContainer() {
  const toasts = useUIStore(s => s.toasts)
  const dismiss = useUIStore(s => s.dismissToast)

  if (toasts.length === 0) return null

  return (
    <div
      className="pointer-events-none fixed right-4 bottom-4 flex flex-col gap-2"
      style={{ zIndex: 'var(--z-toast)' }}
    >
      {toasts.map(toast => {
        const toneClass =
          toast.tone === 'error'
            ? 'border-[var(--status-red)] text-[var(--status-red)]'
            : toast.tone === 'success'
              ? 'border-[var(--status-green)] text-[var(--status-green)]'
              : 'border-[var(--border-strong)] text-[var(--text-primary)]'
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center gap-2.5 rounded-xl border bg-[var(--surface-elevated)] px-3.5 py-2.5 text-xs shadow-[var(--shadow-md)] ${toneClass}`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="rounded p-0.5 text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X size={13} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
