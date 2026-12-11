import { useMemo } from 'react'
import { Code2, FileText, Layers, Minimize2, Sparkles } from 'lucide-react'
import { formatTokens } from '@/lib/format'
import type { ContextUsage, TranscriptItem } from '@/types'

interface ContextTabProps {
  contextUsage: ContextUsage | null
  items: TranscriptItem[]
  activeRunId: string | null
  onCompact: () => void
  onOpenFile?: (path: string) => void
}

const COMPACTION_STAGE_LABELS: Record<string, string> = {
  none: '未压缩（完整上下文）',
  micro: 'L2 微压缩（裁剪旧工具输出）',
  full: 'L3 全量摘要压缩',
}

export function ContextTab({
  contextUsage,
  items,
  activeRunId,
  onCompact,
  onOpenFile,
}: ContextTabProps) {
  const used = contextUsage?.used_tokens ?? 0
  const max = contextUsage?.max_tokens ?? 0
  const cached = contextUsage?.cached_tokens ?? 0
  const pct = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0
  const cachePct = used > 0 ? Math.min(100, Math.round((cached / used) * 100)) : 0
  const uncached = Math.max(0, used - cached)
  const cachedWidth = max > 0 ? Math.min(100, (cached / max) * 100) : 0
  const uncachedWidth = max > 0 ? Math.min(100 - cachedWidth, (uncached / max) * 100) : 0

  const artifactsAndFiles = useMemo(() => {
    const fileSet = new Set<string>()
    const artifacts: Array<{ label: string; ref: string }> = []
    for (const item of items) {
      if (item.type === 'turn_changes') {
        for (const f of item.files) fileSet.add(f)
      } else if (item.type === 'tool' && item.artifactRef) {
        artifacts.push({ label: item.name, ref: item.artifactRef })
      }
    }
    return {
      files: Array.from(fileSet),
      artifacts,
    }
  }, [items])

  const stageLabel =
    (contextUsage && COMPACTION_STAGE_LABELS[contextUsage.compaction_stage]) ||
    contextUsage?.compaction_stage ||
    '未采集'

  return (
    <section className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Token Distribution Card */}
        <div className="rounded-2xl border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-layer-1)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-medium text-[var(--dsw-alias-label-primary)]">
                上下文窗口占用
              </h3>
              <p className="mt-0.5 text-[12px] text-[var(--dsw-alias-label-tertiary)]">
                {stageLabel}
                {contextUsage ? ` · ${contextUsage.message_count} 条消息` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onCompact}
              disabled={!activeRunId}
              title={activeRunId ? '立即执行 /compact 上下文压缩' : '压缩上下文需要在任务运行期间触发'}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-module-platform)] px-3 text-[12px] font-medium text-[var(--dsw-alias-label-primary)] transition-colors hover:bg-[var(--dsw-alias-interactive-bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Minimize2 size={13} />
              <span>/compact 压缩</span>
            </button>
          </div>

          <div className="mt-4">
            <div className="mb-2 flex items-baseline justify-between text-[12.5px] tabular-nums">
              <span className="font-medium text-[var(--dsw-alias-label-primary)]">
                {contextUsage ? `${formatTokens(used)} / ${formatTokens(max)} tokens` : '暂无上下文遥测数据'}
              </span>
              <span className="font-mono text-[var(--dsw-alias-label-secondary)]">{pct}%</span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--dsw-alias-bg-module-platform)]">
              {cachedWidth > 0 && (
                <div
                  style={{ width: `${cachedWidth}%`, background: 'var(--dsw-alias-state-success-primary)' }}
                  title={`缓存命中: ${formatTokens(cached)}`}
                />
              )}
              {uncachedWidth > 0 && (
                <div
                  style={{ width: `${uncachedWidth}%`, background: 'var(--dsw-alias-chart-messages)' }}
                  title={`非缓存上下文: ${formatTokens(uncached)}`}
                />
              )}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl bg-[var(--dsw-alias-bg-module-platform)] px-3 py-2.5">
                <div className="text-[11px] text-[var(--dsw-alias-label-tertiary)]">缓存命中率</div>
                <div className="mt-0.5 text-[15px] font-semibold text-[var(--dsw-alias-state-success-primary)] tabular-nums">
                  {cachePct}%
                </div>
                <div className="text-[11px] text-[var(--dsw-alias-label-tertiary)] tabular-nums">
                  {formatTokens(cached)} cached
                </div>
              </div>
              <div className="rounded-xl bg-[var(--dsw-alias-bg-module-platform)] px-3 py-2.5">
                <div className="text-[11px] text-[var(--dsw-alias-label-tertiary)]">新增上下文</div>
                <div className="mt-0.5 text-[15px] font-semibold text-[var(--dsw-alias-label-primary)] tabular-nums">
                  {formatTokens(uncached)}
                </div>
                <div className="text-[11px] text-[var(--dsw-alias-label-tertiary)]">tokens</div>
              </div>
              <div className="rounded-xl bg-[var(--dsw-alias-bg-module-platform)] px-3 py-2.5">
                <div className="text-[11px] text-[var(--dsw-alias-label-tertiary)]">剩余可用容量</div>
                <div className="mt-0.5 text-[15px] font-semibold text-[var(--dsw-alias-label-primary)] tabular-nums">
                  {max > 0 ? formatTokens(Math.max(0, max - used)) : '—'}
                </div>
                <div className="text-[11px] text-[var(--dsw-alias-label-tertiary)]">tokens</div>
              </div>
            </div>
          </div>
        </div>

        {/* Touched files & Artifacts in current session */}
        <div className="rounded-2xl border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-layer-1)] p-5">
          <div className="flex items-center gap-2 text-[14px] font-medium text-[var(--dsw-alias-label-primary)]">
            <Layers size={15} className="text-[var(--dsw-alias-link)]" />
            <span>本会话产物与关联文件</span>
          </div>

          {artifactsAndFiles.files.length === 0 && artifactsAndFiles.artifacts.length === 0 ? (
            <p className="mt-3 text-[12.5px] text-[var(--dsw-alias-label-tertiary)]">
              当前会话尚未记录修改文件或输出产物。
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {artifactsAndFiles.files.map(filePath => (
                <button
                  key={filePath}
                  type="button"
                  onClick={() => onOpenFile?.(filePath)}
                  className="flex w-full items-center justify-between rounded-xl border border-[var(--dsw-alias-border-l1)] bg-[var(--dsw-alias-bg-base)] px-3 py-2 text-left text-[12.5px] transition-colors hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
                >
                  <span className="inline-flex min-w-0 items-center gap-2 font-mono text-[var(--dsw-alias-link)]">
                    <Code2 size={13} className="shrink-0" />
                    <span className="truncate">{filePath}</span>
                  </span>
                  <span className="shrink-0 text-[11px] text-[var(--dsw-alias-label-tertiary)]">
                    在工作台打开
                  </span>
                </button>
              ))}
              {artifactsAndFiles.artifacts.map((art, i) => (
                <div
                  key={`${art.ref}-${i}`}
                  className="flex items-center justify-between rounded-xl border border-[var(--dsw-alias-border-l1)] bg-[var(--dsw-alias-bg-base)] px-3 py-2 text-[12.5px]"
                >
                  <span className="inline-flex min-w-0 items-center gap-2 text-[var(--dsw-alias-label-primary)]">
                    <Sparkles size={13} className="shrink-0 text-[var(--dsw-alias-state-done-primary)]" />
                    <span className="truncate font-mono">{art.ref}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--dsw-alias-label-tertiary)]">
                    <FileText size={11} />
                    {art.label}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
