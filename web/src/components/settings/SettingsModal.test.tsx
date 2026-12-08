import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUIStore } from '@/stores/uiStore'
import { useWorkbenchSettingsStore } from '@/stores/workbenchSettingsStore'
import { SettingsModal } from './SettingsModal'

describe('SettingsModal (DSH unified grouped-row shell)', () => {
  beforeEach(() => {
    localStorage.clear()
    useUIStore.setState({
      settingsOpen: true,
      settingsSection: 'general',
      themePreference: 'white',
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/providers')) {
          return new Response(
            JSON.stringify([
              {
                alias: 'deepseek',
                provider: {
                  protocol: 'openai_compatible',
                  model: 'deepseek-chat',
                  base_url: 'https://api.deepseek.com/v1',
                },
                status: 'ready',
                is_default: true,
              },
            ]),
          )
        }
        if (url.includes('/mcp')) {
          return new Response(JSON.stringify({ servers: {}, states: {} }))
        }
        if (url.includes('/extensions')) {
          return new Response(
            JSON.stringify([
              {
                capability_id: 'skill:demo',
                public_name: 'demo-skill',
                kind: 'skill',
                source: { scope: 'project', path: '.windcode/skills/demo-skill/SKILL.md' },
                enabled: true,
                trusted: true,
              },
            ]),
          )
        }
        if (url.includes('/memory')) {
          return new Response(JSON.stringify({ enabled: true, items: [] }))
        }
        if (url.includes('/remote/config')) {
          return new Response(
            JSON.stringify({ enabled: false, allowed_origins: [], lan_url: null, tokens: [] }),
          )
        }
        return new Response(JSON.stringify({}))
      }),
    )
  })

  it('renders all 6 DSH settings sections and switches theme including eyecare', async () => {
    render(<SettingsModal workspaceId="w1" onRefreshBootstrap={vi.fn(async () => {})} />)

    expect(screen.getByRole('button', { name: '通用与外观' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '模型与 Provider' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '工作台' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'MCP 与插件' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '长期记忆' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '远程与局域网' })).toBeInTheDocument()

    // Switch theme to eyecare via DSH selector
    fireEvent.click(screen.getByLabelText(/主题外观：/))
    fireEvent.click(screen.getByText('护眼（#f7ebc8）'))
    expect(document.body.getAttribute('data-dvw-palette')).toBe('eyecare')
    expect(document.body.hasAttribute('data-ds-dark-theme')).toBe(false)

    // Switch theme to dark
    fireEvent.click(screen.getByLabelText(/主题外观：/))
    fireEvent.click(screen.getByText('深色（墨夜）'))
    expect(document.body.hasAttribute('data-ds-dark-theme')).toBe(true)

    // Switch to Workbench settings and toggle minimap switch
    fireEvent.click(screen.getByRole('button', { name: '工作台' }))
    expect(screen.getByText('代码缩略图')).toBeInTheDocument()
    expect(screen.getByText('AI 改动审阅')).toBeInTheDocument()
    expect(screen.getByText('Git 对比样式')).toBeInTheDocument()
    const minimapSwitch = screen.getByRole('switch', { name: '代码缩略图' })
    expect(minimapSwitch).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(minimapSwitch)
    expect(useWorkbenchSettingsStore.getState().minimap).toBe(false)

    // Check Extensions section renders scope badge
    fireEvent.click(screen.getByRole('button', { name: 'MCP 与插件' }))
    await waitFor(() => {
      expect(screen.getByText('demo-skill')).toBeInTheDocument()
      expect(screen.getByText('项目')).toBeInTheDocument()
    })

    // Check Providers section renders flat status
    fireEvent.click(screen.getByRole('button', { name: '模型与 Provider' }))
    await waitFor(() => {
      expect(screen.getByText('deepseek')).toBeInTheDocument()
      expect(screen.getByText('ready')).toBeInTheDocument()
    })
  })

  it('supports DSH-style Provider inline editing and preset catalog with anthropic_messages', async () => {
    const fetchMock = vi.mocked(fetch)
    render(<SettingsModal workspaceId="w1" onRefreshBootstrap={vi.fn(async () => {})} />)

    fireEvent.click(screen.getByRole('button', { name: '模型与 Provider' }))
    await waitFor(() => {
      expect(screen.getByText('deepseek')).toBeInTheDocument()
    })

    // Open in-place edit card on existing provider
    fireEvent.click(screen.getByRole('button', { name: '编辑' }))
    expect(screen.getByText('高级设置')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '保存' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))

    // Open Add Provider card with SegmentedControl
    fireEvent.click(screen.getByRole('button', { name: '添加模型提供商' }))
    expect(screen.getByRole('tab', { name: '预设目录' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: '自定义接入' })).toBeInTheDocument()

    // Select Anthropic Claude preset and submit
    fireEvent.change(screen.getByLabelText('提供商'), { target: { value: 'claude' } })
    fireEvent.change(screen.getByLabelText('API Key'), { target: { value: 'sk-ant-test' } })
    fireEvent.click(screen.getByRole('button', { name: '添加提供商' }))

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url).includes('/providers/claude') && init?.method === 'PUT',
      )
      expect(putCall).toBeDefined()
      const body = JSON.parse(String(putCall?.[1]?.body))
      expect(body.protocol).toBe('anthropic_messages')
      expect(body.alias).toBe('claude')
    })
  })

  it('supports DSH-style MCP inline validation and Streamable HTTP creation', async () => {
    const fetchMock = vi.mocked(fetch)
    render(<SettingsModal workspaceId="w1" onRefreshBootstrap={vi.fn(async () => {})} />)

    fireEvent.click(screen.getByRole('button', { name: 'MCP 与插件' }))
    await waitFor(() => {
      expect(screen.getByText('demo-skill')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: '添加 MCP 服务器' }))
    // Submit empty form -> custom inline validation (no native popup)
    fireEvent.click(screen.getByRole('button', { name: '保存服务器' }))
    expect(screen.getByText('请填写服务器 ID（如 context7）')).toBeInTheDocument()

    // Switch transport to Streamable HTTP and save
    fireEvent.click(screen.getByRole('tab', { name: '远程服务 (Streamable HTTP)' }))
    fireEvent.change(screen.getByPlaceholderText('context7'), { target: { value: 'remote-docs' } })
    fireEvent.change(screen.getByPlaceholderText('https://mcp.example.com/mcp'), {
      target: { value: 'https://docs.example.com/mcp' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存服务器' }))

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url).includes('/mcp/remote-docs') && init?.method === 'PUT',
      )
      expect(putCall).toBeDefined()
      const body = JSON.parse(String(putCall?.[1]?.body))
      expect(body.transport).toBe('streamable_http')
      expect(body.url).toBe('https://docs.example.com/mcp')
    })
  })
})
