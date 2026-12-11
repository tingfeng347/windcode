import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Composer } from './Composer'

describe('Composer popovers', () => {
  it('shows slash command suggestions when typing /', () => {
    const onPromptChange = vi.fn()
    render(
      <Composer
        workspaceId="w1"
        prompt="/he"
        onPromptChange={onPromptChange}
        commands={[{ name: 'help', description: 'Show help', target: null }]}
        skills={[]}
        model="claude"
        onModelChange={vi.fn()}
        providers={[]}
        permission="default"
        onPermissionChange={vi.fn()}
        modelReady={true}
        activeRunId={null}
        error=""
        onSend={vi.fn()}
        onCancelRun={vi.fn()}
      />,
    )

    expect(screen.getByText('/help')).toBeInTheDocument()
    fireEvent.click(screen.getByText('/help'))
    expect(onPromptChange).toHaveBeenCalledWith('/help ')
  })

  it('shows Steer/Queue controls when a run is active', () => {
    render(
      <Composer
        workspaceId="w1"
        prompt="adjust"
        onPromptChange={vi.fn()}
        commands={[]}
        skills={[]}
        model="claude"
        onModelChange={vi.fn()}
        providers={[]}
        permission="default"
        onPermissionChange={vi.fn()}
        modelReady={true}
        activeRunId="run-1"
        error=""
        onSend={vi.fn()}
        onCancelRun={vi.fn()}
      />,
    )

    expect(screen.getByText('Steer')).toBeInTheDocument()
    expect(screen.getByText('排队')).toBeInTheDocument()
    expect(screen.getByLabelText('停止')).toBeInTheDocument()
  })

  it('renders backend ProviderHealth items without requiring nested health object', () => {
    render(
      <Composer
        workspaceId="w1"
        prompt=""
        onPromptChange={vi.fn()}
        commands={[]}
        skills={[]}
        model="deepseek"
        onModelChange={vi.fn()}
        providers={[
          {
            alias: 'deepseek',
            provider: {
              protocol: 'openai_compatible',
              model: 'deepseek-chat',
              base_url: 'https://api.deepseek.com/v1',
              api_key_env: 'DEEPSEEK_API_KEY',
            },
            status: 'ready',
            is_default: true,
          },
        ]}
        permission="default"
        onPermissionChange={vi.fn()}
        modelReady={true}
        activeRunId={null}
        error=""
        onSend={vi.fn()}
        onCancelRun={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('deepseek · deepseek-chat'))
    expect(screen.getByText('deepseek-chat')).toBeInTheDocument()
  })
})
