import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ToolCallItem } from '@/types'
import { ActivityGroup } from './ActivityGroup'

function makeTool(overrides: Partial<ToolCallItem> = {}): ToolCallItem {
  return {
    id: 'tool-1',
    type: 'tool',
    callId: 'call-1',
    name: 'shell',
    arguments: { command: 'date "+%Y-%m-%d %H:%M:%S %Z (%A)"' },
    status: 'done',
    output: '2026-12-07 21:07:41 CST (周一)',
    elapsedSeconds: 0.1,
    ...overrides,
  }
}

describe('ActivityGroup', () => {
  it('renders a lightweight DSH disclosure row and toggles IN/OUT card for a single tool', () => {
    render(<ActivityGroup tools={[makeTool()]} />)

    expect(screen.getAllByText('shell')).toHaveLength(1)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.getByText('0.1s')).toBeInTheDocument()
    expect(screen.queryByText('输入')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByText('输入')).toBeInTheDocument()
    expect(screen.getByText('输出')).toBeInTheDocument()
    expect(screen.getByText('2026-12-07 21:07:41 CST (周一)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button'))
    expect(screen.queryByText('输入')).not.toBeInTheDocument()
  })

  it('renders group summary and expands child rows with DSH IN/OUT cards when multiple tools exist', () => {
    const tools = [
      makeTool({ id: 'tool-1', callId: 'call-1', name: 'read_file', arguments: { path: 'a.ts' } }),
      makeTool({
        id: 'tool-2',
        callId: 'call-2',
        name: 'shell',
        arguments: { command: 'pnpm test' },
        output: 'all tests passed',
      }),
    ]
    render(<ActivityGroup tools={tools} />)

    expect(screen.getByText('2 项工具活动')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /2 项工具活动/ }))

    const shellRow = screen.getByRole('button', { name: /shell pnpm test/ })
    expect(shellRow).toBeInTheDocument()
    fireEvent.click(shellRow)

    expect(screen.getByText('输入')).toBeInTheDocument()
    expect(screen.getByText('输出')).toBeInTheDocument()
    expect(screen.getByText('all tests passed')).toBeInTheDocument()
  })
})
