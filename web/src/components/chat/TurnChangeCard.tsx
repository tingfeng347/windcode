import { CheckCircle2, FileDiff, ShieldCheck } from 'lucide-react'
import { useWorkbenchStore } from '@/stores/workbenchStore'

interface TurnChangeCardProps {
  files: string[]
  verification: string[]
  status: string
}

export function TurnChangeCard({ files, verification, status }: TurnChangeCardProps) {
  const openDiffFile = useWorkbenchStore(s => s.openDiffFile)
  const setActiveTab = useWorkbenchStore(s => s.setActiveTab)

  return (
    <div className="my-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3 shadow-[var(--shadow-sm)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
          <FileDiff size={14} className="text-[var(--accent)]" />
          <span>
            {files.length > 0 ? `本轮涉及 ${files.length} 个文件变更` : '本轮执行汇总'}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              status === 'completed'
                ? 'bg-[var(--status-green-soft)] text-[var(--status-green)]'
                : 'bg-[var(--status-amber-soft)] text-[var(--status-amber)]'
            }`}
          >
            {status === 'completed' ? '已验证' : status === 'unverified' ? '待验证' : status}
          </span>
        </div>
        {files.length > 0 && (
          <button
            type="button"
            onClick={() => setActiveTab('changes')}
            className="text-xs font-medium text-[var(--accent)] hover:underline"
          >
            在工作台审阅 Diff
          </button>
        )}
      </div>

      {files.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {files.map(file => (
            <button
              key={file}
              type="button"
              onClick={() => openDiffFile(file)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2 py-1 font-mono text-[11px] text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
            >
              <span>{file}</span>
            </button>
          ))}
        </div>
      )}

      {verification.length > 0 && (
        <div className="mt-2 space-y-1 border-t border-[var(--border-subtle)] pt-2">
          {verification.map(item => (
            <div
              key={item}
              className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-secondary)]"
            >
              {item.includes('exit 0') ? (
                <CheckCircle2 size={12} className="text-[var(--status-green)]" />
              ) : (
                <ShieldCheck size={12} className="text-[var(--status-amber)]" />
              )}
              <span>{item}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
