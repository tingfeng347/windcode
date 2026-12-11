import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PermissionDialog } from './PermissionDialog'

describe('PermissionDialog', () => {
  it('renders DSH approval strip, command summary, and triggers decisions', () => {
    const onDecision = vi.fn()
    render(
      <PermissionDialog
        item={{
          id: 'approval-1',
          type: 'approval',
          requestId: 'req-42',
          summary: '执行工具: shell',
          risk: 'high',
          choices: ['allow_once', 'deny', 'cancel'],
          toolName: 'shell',
          argumentsSummary: 'curl -s "https://wttr.in/Tianjin?format=j1"',
          cwd: '.',
          sandboxBackend: 'seatbelt',
        }}
        onDecision={onDecision}
      />,
    )

    expect(screen.getByText('等待执行授权')).toBeInTheDocument()
    expect(screen.getByText('风险: high')).toBeInTheDocument()
    expect(screen.getByText('shell')).toBeInTheDocument()
    expect(screen.getByText('沙箱: seatbelt')).toBeInTheDocument()
    expect(screen.getByText('执行工具: shell')).toBeInTheDocument()
    expect(
      screen.getByText('curl -s "https://wttr.in/Tianjin?format=j1"'),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '仅本次允许' }))
    expect(onDecision).toHaveBeenCalledWith('allow_once')

    fireEvent.click(screen.getByRole('button', { name: '拒绝' }))
    expect(onDecision).toHaveBeenCalledWith('deny')
  })
})
