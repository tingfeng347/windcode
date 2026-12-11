import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TraceSummary, TranscriptItem } from '@/types'
import { TrajectoryView } from './TrajectoryView'

const SAMPLE_ITEMS: TranscriptItem[] = [
  {
    id: 'user-1',
    type: 'user',
    text: '现在的时间',
    createdAt: '2026-12-07T13:07:40Z',
  },
  {
    id: 'tool-1',
    type: 'tool',
    callId: 'call-1',
    name: 'shell',
    arguments: { command: 'date "+%Y-%m-%d %H:%M:%S %Z (%A)"' },
    status: 'done',
    output: '2026-12-07 21:07:41 CST (周一)',
    elapsedSeconds: 0.1,
  },
  {
    id: 'assistant-1',
    type: 'assistant',
    text: '当前时间：2026-12-07 21:07:41 CST（周一）',
    streaming: false,
    createdAt: '2026-12-07T13:07:42Z',
  },
]

const SAMPLE_TRACES: TraceSummary[] = [
  {
    run_id: 'run-1',
    session_id: 'sess-1',
    status: 'completed',
    models: ['deepseek-chat'],
    providers: ['deepseek'],
    event_count: 6,
    usage: {
      input_tokens: 1500,
      output_tokens: 120,
      cache_read_tokens: 600,
      cache_write_tokens: 0,
    },
    started_at: '2026-12-07T13:07:40Z',
    ended_at: '2026-12-07T13:07:42Z',
    error_message: null,
  },
]

describe('TrajectoryView', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ run_id: 'run-1', events: [] }))),
    )
  })

  it('renders DSH toolbar, 3-lane timeline, and turn-aware event ledger', () => {
    render(
      <TrajectoryView
        workspaceId="w1"
        sessionId="sess-1"
        items={SAMPLE_ITEMS}
        traces={SAMPLE_TRACES}
        subagents={[]}
        activeRunId={null}
      />,
    )

    const toolbar = screen.getByRole('toolbar', { name: '轨迹工具栏' })
    expect(within(toolbar).getByText('时长')).toBeInTheDocument()
    expect(within(toolbar).getByText('轮次')).toBeInTheDocument()
    expect(within(toolbar).getByText('调用')).toBeInTheDocument()
    expect(within(toolbar).getByText('子调用')).toBeInTheDocument()
    expect(within(toolbar).getByPlaceholderText('搜索')).toBeInTheDocument()

    const timeline = screen.getByRole('region', { name: '轨迹时间线' })
    expect(within(timeline).getByText('用户')).toBeInTheDocument()
    expect(within(timeline).getByText('助手')).toBeInTheDocument()
    expect(within(timeline).getByText('工具')).toBeInTheDocument()

    expect(screen.getByText('第 1 轮')).toBeInTheDocument()
    expect(screen.getByText('现在的时间')).toBeInTheDocument()
    expect(screen.getByText('（仅工具调用）')).toBeInTheDocument()
    expect(screen.getByText('shell')).toBeInTheDocument()
    expect(screen.getByText('2026-12-07 21:07:41 CST (周一)')).toBeInTheDocument()
  })

  it('opens Event Details inspector for tool rows and Request Summary dots', () => {
    render(
      <TrajectoryView
        workspaceId="w1"
        sessionId="sess-1"
        items={SAMPLE_ITEMS}
        traces={SAMPLE_TRACES}
        subagents={[]}
        activeRunId={null}
      />,
    )

    // Click tool row
    fireEvent.click(screen.getByText('shell').closest('tr')!)
    const inspector = screen.getByRole('complementary', { name: '事件详情' })
    expect(within(inspector).getByRole('tab', { name: '概述' })).toBeInTheDocument()
    expect(within(inspector).getByRole('tab', { name: '参数' })).toBeInTheDocument()
    expect(within(inspector).getByRole('tab', { name: '结果' })).toBeInTheDocument()
    expect(within(inspector).getByRole('tab', { name: '计时' })).toBeInTheDocument()
    expect(within(inspector).getByText('参数 JSON')).toBeInTheDocument()
    expect(within(inspector).getByText('输出结果')).toBeInTheDocument()

    // Click request #1 dot
    fireEvent.click(screen.getByRole('button', { name: '请求 #1' }))
    expect(within(inspector).getByText('请求 #1')).toBeInTheDocument()
    expect(within(inspector).getByText('deepseek-chat')).toBeInTheDocument()
    expect(within(inspector).getByText('本次请求 · 输入')).toBeInTheDocument()
    expect(within(inspector).getByText('本次请求 · 缓存读取')).toBeInTheDocument()
    expect(within(inspector).getByText('本次请求 · 输出')).toBeInTheDocument()
  })

  it('supports collapsing/expanding turns and calls, live search dimming, and duration toggle', () => {
    render(
      <TrajectoryView
        workspaceId="w1"
        sessionId="sess-1"
        items={SAMPLE_ITEMS}
        traces={SAMPLE_TRACES}
        subagents={[]}
        activeRunId={null}
      />,
    )

    // Toggle duration mode
    const durationBtn = screen.getByRole('button', { name: '使用实际时长' })
    expect(durationBtn).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(durationBtn)
    expect(screen.getByRole('button', { name: '使用等宽操作' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    // Collapse calls
    fireEvent.click(screen.getByRole('button', { name: '收起所有调用' }))
    expect(screen.getByText('1 个工具调用')).toBeInTheDocument()
    fireEvent.click(screen.getByText('1 个工具调用'))
    expect(screen.getByText('shell')).toBeInTheDocument()

    // Collapse turns
    fireEvent.click(screen.getByRole('button', { name: '收起所有轮次' }))
    expect(screen.getByText('3 个步骤')).toBeInTheDocument()
    fireEvent.click(screen.getByText('3 个步骤'))
    expect(screen.getByText('shell')).toBeInTheDocument()

    // Live search dims non-matching rows
    const searchInput = screen.getByLabelText('搜索轨迹')
    fireEvent.change(searchInput, { target: { value: 'date' } })
    const userRow = screen.getByText('现在的时间').closest('tr')
    const toolRow = screen.getByText('shell').closest('tr')
    expect(userRow).toHaveAttribute('data-dimmed', 'true')
    expect(toolRow).not.toHaveAttribute('data-dimmed')
  })
})
