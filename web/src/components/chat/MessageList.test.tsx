import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { TranscriptItem } from '@/types'
import { MessageList } from './MessageList'

describe('MessageList', () => {
  it('renders inline WindcodeLogo avatar without outer box and aligns tool cards with pl-10', () => {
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
    expect(avatar).toHaveClass('h-7', 'w-7', 'shrink-0')
    expect(avatar.closest('article')).toBeInTheDocument()

    const toolButton = screen.getByRole('button', { name: /shell/ })
    const alignedWrapper = toolButton.closest('.pl-10')
    expect(alignedWrapper).toBeInTheDocument()
    expect(container.querySelector('img[src*="windcode-neon-wind-core.svg"]')).toBeNull()
  })
})
