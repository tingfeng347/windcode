import { useMemo } from 'react'
import { Code2, FileText, Layers, Minimize2, Sparkles } from 'lucide-react'
import { ContextBreakdown } from './ContextBreakdown'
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
  none: '本次未压缩',
  micro: '已裁剪旧工具输出',
  full: '已进行摘要压缩',
  checkpoint: '已进行摘要压缩',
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
  const reserve = Math.min(Math.max(0, max - used), contextUsage?.reserved_output_tokens ?? 0)
  const remaining = Math.max(0, max - used - reserve)
  const pct = max > 0 ? Math.min(100, used / max * 100) : 0
  const cache = contextUsage?.cached_tokens ?? 0
  const promptTokens = contextUsage?.prompt_tokens ?? 0
  const cachePct = promptTokens > 0 ? Math.min(100, cache / promptTokens * 100) : null
  const entries = contextUsage?.entries ?? []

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
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="context-summary rounded-2xl border border-[var(--dsw-alias-border-l2)] bg-[var(--dsw-alias-bg-layer-1)] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-medium text-[var(--dsw-alias-label-primary)]">
                上下文窗口占用
              </h3>
              <p className="mt-0.5 text-[12px] text-[var(--dsw-alias-label-tertiary)]">
                {contextUsage ? `最近模型请求 · ${contextUsage.message_count} 条消息 · ${stageLabel}` : '等待首次模型请求'}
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

          {contextUsage ? (
            <>
              <div className="context-metrics mt-4">
                <div className="min-w-0">
                  <div className="text-[12px] text-[var(--dsw-alias-label-secondary)]">已用上下文</div>
                  <div className="flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
                    <strong
                      className="text-[26px] leading-tight font-semibold text-[var(--dsw-alias-label-primary)]"
                      title={`${used.toLocaleString()} tokens（估算）`}
                    >
                      {formatTokens(used)}
                    </strong>
                    <span className="text-[12px] text-[var(--dsw-alias-label-secondary)]">
                      {max > 0 ? `/ ${formatTokens(max)} tokens` : 'tokens'} · 估算
                    </span>
                  </div>
                  {max > 0 && (
                    <>
                      <div
                        className="mt-2 flex h-2 overflow-hidden rounded-full bg-[var(--dsw-alias-bg-module-platform)]"
                        role="meter"
                        aria-label="上下文窗口已用"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(pct)}
                      >
                        <span className="bg-[var(--dsw-alias-chart-messages)]" style={{ width: `${pct}%` }} />
                        <span className="context-budget-reserve" style={{ width: `${reserve / max * 100}%` }} />
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-x-2 text-[11px] tabular-nums text-[var(--dsw-alias-label-tertiary)]">
                        <span>已用 {Math.round(pct)}%</span>
                        <span>可用 {formatTokens(remaining)}</span>
                        {reserve > 0 && <span>预留输出 {formatTokens(reserve)}</span>}
                      </div>
                    </>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[12px] text-[var(--dsw-alias-label-secondary)]">提示词缓存</div>
                  {cachePct !== null ? (
                    <>
                      <div className="text-[26px] leading-tight font-semibold tabular-nums text-[var(--dsw-alias-state-success-primary)]">
                        {cachePct.toFixed(2)}%
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--dsw-alias-bg-module-platform)]" aria-hidden="true">
                        <div className="h-full rounded-full bg-[var(--dsw-alias-state-success-primary)]" style={{ width: `${cachePct}%` }} />
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-x-2 text-[11px] tabular-nums text-[var(--dsw-alias-label-tertiary)]">
                        <span>命中 {formatTokens(cache)}</span>
                        <span>未命中 {formatTokens(Math.max(0, promptTokens - cache))}</span>
                      </div>
                    </>
                  ) : (
                    <p className="mt-1 text-[12px] text-[var(--dsw-alias-label-tertiary)]">
                      {activeRunId ? '等待服务商回报缓存用量' : '暂无服务商缓存数据'}
                    </p>
                  )}
                </div>
              </div>
              {entries.length > 0 ? <ContextBreakdown key={contextUsage.session_id} entries={entries} /> : (
                <p className="mt-4 border-t border-[var(--dsw-alias-border-l1)] pt-3 text-[12px] text-[var(--dsw-alias-label-tertiary)]">
                  此请求暂无分类明细，发送下一条消息后可查看。
                </p>
              )}
            </>
          ) : (
            <p className="mt-4 border-t border-[var(--dsw-alias-border-l1)] pt-3 text-[12.5px] text-[var(--dsw-alias-label-tertiary)]">
              模型请求发出后，这里会显示上下文占用和分类明细。
            </p>
          )}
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
