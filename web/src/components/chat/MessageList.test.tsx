import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { TranscriptItem } from '@/types'
import { MessageList } from './MessageList'

describe('MessageList', () => {
  it('renders flush-left WindcodeLogo avatar and aligns tool rows at peer level', () => {
    const items: TranscriptItem[] = [
      {
        id: 'user-1',
        type: 'user',
        text: '现在的时间',
      },
      {
        id: 'tool-1',
        type: 'tool',
        callId: 'call-1',
        name: 'shell',
        arguments: { command: 'date' },
        status: 'done',
        output: '2026-12-07',
        elapsedSeconds: 0.1,
      },
      {
        id: 'approval-1',
        type: 'approval',
        requestId: 'req-1',
        summary: '执行工具: shell',
        risk: 'high',
        choices: ['allow_once', 'deny'],
      },
      {
        id: 'assistant-1',
        type: 'assistant',
        text: '当前时间：2026-12-07',
        streaming: false,
      },
    ]

    const { container } = render(
      <MessageList
        hasWorkspace
        items={items}
        activeRunId={null}
        queuedPrompts={[]}
        hideApprovals
        onAddWorkspace={vi.fn(async () => undefined)}
        onSuggestion={vi.fn()}
        onApproval={vi.fn()}
        onQuestions={vi.fn()}
        onPlanDecision={vi.fn()}
        onRewind={vi.fn()}
      />,
    )

    const avatar = screen.getByRole('img', { name: 'Windcode' })
    expect(avatar.tagName.toLowerCase()).toBe('svg')
    expect(avatar).toHaveClass('h-5', 'w-5', 'shrink-0')
    expect(avatar.closest('article')).toBeInTheDocument()

    const toolButton = screen.getByRole('button', { name: /shell/ })
    expect(toolButton.closest('.pl-10')).toBeNull()
    expect(screen.queryByText('等待执行授权')).not.toBeInTheDocument()
    expect(container.querySelector('img[src*="windcode-neon-wind-core.svg"]')).toBeNull()
  })
})
