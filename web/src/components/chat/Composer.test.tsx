import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Composer } from './Composer'

describe('Composer popovers', () => {
  it('offers a connection retry action alongside workspace errors', () => {
    const onRetryConnection = vi.fn()
    render(
      <Composer
        workspaceId="w1"
        prompt=""
        onPromptChange={vi.fn()}
        commands={[]}
        skills={[]}
        model="claude"
        onModelChange={vi.fn()}
        providers={[]}
        permission="default"
        onPermissionChange={vi.fn()}
        modelReady={true}
        activeRunId={null}
        error="无法连接 Windcode 服务（GET /api/v1/bootstrap）"
        onRetryConnection={onRetryConnection}
        onSend={vi.fn()}
        onCancelRun={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '重试连接' }))
    expect(onRetryConnection).toHaveBeenCalledOnce()
  })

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

    fireEvent.click(screen.getByRole('button', { name: /deepseek-chat/ }))
    expect(screen.getByText('deepseek')).toBeInTheDocument()
    expect(screen.getAllByText('deepseek-chat').length).toBeGreaterThanOrEqual(2)

    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('renders DSH placeholder, + quick inserter, and real-time telemetry row', () => {
    const onPromptChange = vi.fn()
    render(
      <Composer
        workspaceId="w1"
        prompt=""
        onPromptChange={onPromptChange}
        commands={[]}
        skills={[]}
        model="claude"
        onModelChange={vi.fn()}
        providers={[]}
        permission="accept_edits"
        onPermissionChange={vi.fn()}
        modelReady={true}
        activeRunId={null}
        error=""
        turnsCount={3}
        stepsCount={7}
        contextUsage={{
          used_tokens: 12000,
          max_tokens: 100000,
          cached_tokens: 6000,
          message_count: 10,
          compaction_stage: 'none',
        }}
        latestTrace={{
          run_id: 'r1',
          session_id: 's1',
          status: 'completed',
          models: ['claude'],
          event_count: 10,
          usage: {
            input_tokens: 10000,
            output_tokens: 2000,
            cache_read_tokens: 6000,
            cache_write_tokens: 0,
          },
          started_at: '2026-12-07T10:00:00Z',
          ended_at: '2026-12-07T10:00:20Z',
          error_message: null,
        }}
        onSend={vi.fn()}
        onCancelRun={vi.fn()}
      />,
    )

    expect(
      screen.getByPlaceholderText('发消息或创建任务, / 调用指令, @ 文件或对话'),
    ).toBeInTheDocument()
    expect(screen.getByText('工作区内修改')).toBeInTheDocument()
    expect(screen.getByText('3 轮 7 步 · 100.0 tok/s')).toBeInTheDocument()
    expect(screen.getByText('12.0k tok · 缓存命中 50%')).toBeInTheDocument()
    expect(screen.getByText('上下文占比 12%')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('插入引用或指令'))
    fireEvent.click(screen.getByText('引用工作区文件'))
    expect(onPromptChange).toHaveBeenCalledWith('@')
  })

  it('completes partial slash command on Enter instead of sending incomplete text', () => {
    const onPromptChange = vi.fn()
    const onSend = vi.fn()
    render(
      <Composer
        workspaceId="w1"
        prompt="/n"
        onPromptChange={onPromptChange}
        commands={[{ name: 'new', description: '新建会话', target: null }]}
        skills={[]}
        model="claude"
        onModelChange={vi.fn()}
        providers={[]}
        permission="default"
        onPermissionChange={vi.fn()}
        modelReady={true}
        activeRunId={null}
        error=""
        onSend={onSend}
        onCancelRun={vi.fn()}
      />,
    )

    const textarea = screen.getByPlaceholderText('发消息或创建任务, / 调用指令, @ 文件或对话')
    fireEvent.keyDown(textarea, { key: 'Enter' })

    expect(onPromptChange).toHaveBeenCalledWith('/new ')
    expect(onSend).not.toHaveBeenCalled()
  })

  it('sends directly when Enter is pressed on exact matched slash command', () => {
    const onPromptChange = vi.fn()
    const onSend = vi.fn()
    render(
      <Composer
        workspaceId="w1"
        prompt="/new"
        onPromptChange={onPromptChange}
        commands={[{ name: 'new', description: '新建会话', target: null }]}
        skills={[]}
        model="claude"
        onModelChange={vi.fn()}
        providers={[]}
        permission="default"
        onPermissionChange={vi.fn()}
        modelReady={true}
        activeRunId={null}
        error=""
        onSend={onSend}
        onCancelRun={vi.fn()}
      />,
    )

    const textarea = screen.getByPlaceholderText('发消息或创建任务, / 调用指令, @ 文件或对话')
    fireEvent.keyDown(textarea, { key: 'Enter' })

    expect(onSend).toHaveBeenCalledWith('start')
    expect(onPromptChange).not.toHaveBeenCalled()
  })

  it('ignores Enter during IME composition and dismisses popover on Escape', () => {
    const onPromptChange = vi.fn()
    const onSend = vi.fn()
    render(
      <Composer
        workspaceId="w1"
        prompt="/n"
        onPromptChange={onPromptChange}
        commands={[{ name: 'new', description: '新建会话', target: null }]}
        skills={[]}
        model="claude"
        onModelChange={vi.fn()}
        providers={[]}
        permission="default"
        onPermissionChange={vi.fn()}
        modelReady={true}
        activeRunId={null}
        error=""
        onSend={onSend}
        onCancelRun={vi.fn()}
      />,
    )

    const textarea = screen.getByPlaceholderText('发消息或创建任务, / 调用指令, @ 文件或对话')
    fireEvent.keyDown(textarea, { key: 'Enter', isComposing: true, keyCode: 229 })
    expect(onPromptChange).not.toHaveBeenCalled()
    expect(onSend).not.toHaveBeenCalled()

    expect(screen.getByRole('listbox')).toBeInTheDocument()
    fireEvent.keyDown(textarea, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
})
