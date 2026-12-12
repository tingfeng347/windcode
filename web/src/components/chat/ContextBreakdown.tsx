import { useState } from 'react'
import { formatTokens } from '@/lib/format'
import type { ContextCategory, ContextEntry } from '@/types'
import './context-breakdown.css'

const CATEGORIES: Record<ContextCategory, string> = {
  system: '系统提示词',
  tools: '工具定义',
  skills: '技能',
  memory: '记忆',
  tool_results: '工具结果',
  conversation: '对话内容',
}
const CATEGORY_KEYS = Object.keys(CATEGORIES) as ContextCategory[]
const LIST_LIMIT = 8
const MAP_LIMIT = 12

type Tile = Pick<ContextEntry, 'category' | 'label' | 'tokens'>
type TileBox = Tile & { left: number; top: number; width: number; height: number }

function layoutTiles(tiles: Tile[], left = 0, top = 0, width = 100, height = 100): TileBox[] {
  if (tiles.length <= 1) {
    return tiles.map(tile => ({ ...tile, left, top, width, height }))
  }
  const total = tiles.reduce((sum, tile) => sum + tile.tokens, 0)
  let split = 1
  let first = tiles[0].tokens
  while (split < tiles.length - 1) {
    const next = first + tiles[split].tokens
    if (Math.abs(next - total / 2) >= Math.abs(first - total / 2)) break
    first = next
    split++
  }
  const ratio = first / total
  const start = tiles.slice(0, split)
  const end = tiles.slice(split)
  if (width * 2.5 >= height) {
    const cut = width * ratio
    return [
      ...layoutTiles(start, left, top, cut, height),
      ...layoutTiles(end, left + cut, top, width - cut, height),
    ]
  }
  const cut = height * ratio
  return [
    ...layoutTiles(start, left, top, width, cut),
    ...layoutTiles(end, left, top + cut, width, height - cut),
  ]
}

export function ContextBreakdown({ entries }: { entries: ContextEntry[] }) {
  const [filter, setFilter] = useState<ContextCategory | null>(null)
  const [expanded, setExpanded] = useState(false)
  const sorted = entries
    .filter(entry => entry.tokens > 0 && Object.hasOwn(CATEGORIES, entry.category))
    .sort((a, b) => b.tokens - a.tokens)
  const totals = new Map<ContextCategory, number>()
  for (const { category, tokens } of sorted) {
    totals.set(category, (totals.get(category) ?? 0) + tokens)
  }
  const available = CATEGORY_KEYS.filter(category => totals.has(category))
  const selected = filter && totals.has(filter) ? filter : null
  const visible = sorted.filter(entry => selected === null || entry.category === selected)
  const rendered = expanded ? visible : visible.slice(0, LIST_LIMIT)
  const largest = visible[0]?.tokens ?? 1

  const tiles: Tile[] = sorted.slice(0, MAP_LIMIT)
  const tailTotals = new Map<ContextCategory, number>()
  for (const { category, tokens } of sorted.slice(MAP_LIMIT)) {
    tailTotals.set(category, (tailTotals.get(category) ?? 0) + tokens)
  }
  for (const [category, tokens] of tailTotals) {
    tiles.push({ category, label: `其他${CATEGORIES[category]}`, tokens })
  }
  tiles.sort((a, b) => b.tokens - a.tokens)
  const boxes = layoutTiles(tiles)

  function selectCategory(category: ContextCategory | null) {
    setFilter(category)
    setExpanded(false)
  }

  return (
    <div className="context-breakdown mt-5 border-t border-[var(--dsw-alias-border-l1)] pt-4">
      <div className="mb-2.5 flex items-baseline justify-between gap-2">
        <h4 className="text-[13px] font-medium text-[var(--dsw-alias-label-primary)]">占用构成</h4>
        <span className="text-[11px] text-[var(--dsw-alias-label-tertiary)]">按请求内容估算</span>
      </div>
      <div className="context-map" role="img" aria-label="已用上下文按估算 token 数量分布">
        {boxes.map((box, index) => (
          <div
            key={index}
            data-category={box.category}
            data-muted={selected !== null && selected !== box.category}
            className="context-map-cell"
            style={{
              left: `${box.left}%`,
              top: `${box.top}%`,
              width: `${box.width}%`,
              height: `${box.height}%`,
            }}
            title={`${box.label} · ${box.tokens.toLocaleString()} tokens`}
          >
            <div className="context-map-tile">
              <div className="context-map-label">
                <div className="truncate font-medium">{box.label}</div>
                <div className="context-map-tokens truncate text-[11px] text-[var(--dsw-alias-label-secondary)] tabular-nums">
                  {formatTokens(box.tokens)} tokens
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="context-filters mt-3 flex flex-wrap gap-1.5" role="group" aria-label="按上下文类别筛选">
        <button type="button" aria-pressed={selected === null} onClick={() => selectCategory(null)}>
          全部
        </button>
        {available.map(category => (
          <button
            key={category}
            type="button"
            data-category={category}
            aria-pressed={selected === category}
            onClick={() => selectCategory(category)}
          >
            <span className="context-swatch" aria-hidden="true" />
            {CATEGORIES[category]}
            <span className="tabular-nums text-[var(--dsw-alias-label-tertiary)]">
              {formatTokens(totals.get(category) ?? 0)}
            </span>
          </button>
        ))}
      </div>

      <ul className="mt-3 divide-y divide-[var(--dsw-alias-border-l1)]" aria-label="上下文占用明细">
        {rendered.map(entry => (
          <li
            key={`${entry.category}:${entry.label}`}
            data-category={entry.category}
            className="grid grid-cols-[minmax(0,1fr)_minmax(34px,16%)_6.5ch] items-center gap-2 py-2 text-[12px]"
          >
            <span className="flex min-w-0 items-center gap-2 text-[var(--dsw-alias-label-primary)]">
              <span className="context-swatch" aria-hidden="true" />
              <span className="truncate" title={entry.label}>{entry.label}</span>
              {entry.category === 'tool_results' && entry.count > 1 && (
                <span className="shrink-0 text-[11px] tabular-nums text-[var(--dsw-alias-label-tertiary)]">
                  ×{entry.count}
                </span>
              )}
            </span>
            <span className="context-row-track" aria-hidden="true">
              <span style={{ width: `${(entry.tokens / largest) * 100}%` }} />
            </span>
            <span
              className="text-right tabular-nums text-[var(--dsw-alias-label-secondary)]"
              title={`${entry.tokens.toLocaleString()} tokens`}
            >
              {formatTokens(entry.tokens)}
            </span>
          </li>
        ))}
      </ul>
      {visible.length > LIST_LIMIT && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(value => !value)}
          className="mt-2 rounded-md px-2 py-1 text-[12px] text-[var(--dsw-alias-link)] hover:bg-[var(--dsw-alias-interactive-bg-hover)]"
        >
          {expanded ? '收起明细' : `显示全部 ${visible.length} 项`}
        </button>
      )}
    </div>
  )
}
