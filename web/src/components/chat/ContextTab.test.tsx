import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useChatStore } from '@/stores/chatStore'
import type { ContextUsage } from '@/types'
import { ContextTab } from './ContextTab'

const usage: ContextUsage = {
  used_tokens: 12_000,
  max_tokens: 32_000,
  reserved_output_tokens: 4_000,
  prompt_tokens: 15_000,
  cached_tokens: 12_000,
  message_count: 10,
  compaction_stage: 'checkpoint',
  entries: [
    { category: 'system', label: '系统提示词', tokens: 2_200, count: 1 },
    { category: 'tool_results', label: 'shell', tokens: 7_441, count: 3 },
    ...Array.from({ length: 8 }, (_, i) => ({
      category: 'conversation' as const,
      label: `对话片段 ${i + 1}`,
      tokens: 256 - i,
      count: 1,
    })),
  ],
}

afterEach(() => {
  vi.unstubAllGlobals()
  useChatStore.setState({ bySession: {} })
})

describe('ContextTab', () => {
  it('shows the recent request budget, cache, and filterable token breakdown', () => {
    render(<ContextTab contextUsage={usage} items={[]} activeRunId={null} onCompact={vi.fn()} />)

    expect(screen.getByText('80.00%')).toBeInTheDocument()
    expect(screen.getByText('可用 16.0k')).toBeInTheDocument()
    expect(screen.getByText('预留输出 4.0k')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /已用上下文/ })).toBeInTheDocument()
    const list = within(screen.getByRole('list', { name: '上下文占用明细' }))
    expect(list.getAllByRole('listitem')).toHaveLength(8)
    expect(list.getAllByRole('listitem')[0]).toHaveTextContent('shell×37.4k')

    fireEvent.click(screen.getByRole('button', { name: '显示全部 10 项' }))
    expect(list.getAllByRole('listitem')).toHaveLength(10)
    fireEvent.click(screen.getByRole('button', { name: /工具结果/ }))
    expect(list.getAllByRole('listitem')).toHaveLength(1)
    expect(list.getByText('×3')).toBeInTheDocument()
  })

  it('restores a completed request from session history and clears it after rewind', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        records: [{ record_type: 'agent_event', payload: { kind: 'context_usage_updated', ...usage } }],
      })))
      .mockResolvedValueOnce(new Response('{"records":[]}'))
    vi.stubGlobal('fetch', fetch)
    const store = useChatStore.getState()

    await store.loadSession('workspace', 'session')
    expect(store.getSlice('session').contextUsage).toMatchObject(usage)
    await store.loadSession('workspace', 'session')
    expect(store.getSlice('session').contextUsage).toBeNull()
  })
})
