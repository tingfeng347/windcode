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
        if (url.includes('/skills/catalog')) {
          const allSkills = [
            {
              id: 'frontend-design',
              title: 'Frontend Design',
              description: 'Anthropic 官方前端视觉与交互设计 Skill',
              repo: 'anthropics/skills',
              branch: 'main',
              skill_path: 'skills/frontend-design/SKILL.md',
              repository_url: 'https://github.com/anthropics/skills',
              source: 'curated',
              category: 'frontend',
              tags: ['ui', 'frontend'],
              installs: null,
            },
            {
              id: 'react-best-practices',
              title: 'React Best Practices',
              description: 'Vercel 官方 React 性能优化清单',
              repo: 'vercel-labs/agent-skills',
              branch: 'main',
              skill_path: 'skills/react-best-practices/SKILL.md',
              repository_url: 'https://github.com/vercel-labs/agent-skills',
              source: 'curated',
              category: 'frontend',
              tags: ['react'],
              installs: 969254,
            },
          ]
          const qMatch = /[?&]q=([^&]+)/.exec(url)
          const q = qMatch ? decodeURIComponent(qMatch[1]!).toLowerCase() : ''
          const items = q
            ? allSkills.filter(
                item =>
                  item.id.includes(q) ||
                  item.title.toLowerCase().includes(q) ||
                  item.description.toLowerCase().includes(q),
              )
            : allSkills
          return new Response(
            JSON.stringify({
              items,
              query: q,
              source: 'all',
              registry_status: 'ok',
              registry_error: null,
            }),
          )
        }
        if (url.includes('/skills/install')) {
          return new Response(
            JSON.stringify({
              ok: true,
              name: 'frontend-design',
              scope: 'project',
              path: '.windcode/skills/frontend-design/SKILL.md',
            }),
          )
        }
        if (url.includes('/mcp/catalog')) {
          const allItems = [
            {
              id: 'context7',
              name: 'io.github.upstash/context7',
              title: 'Context7',
              description: '实时拉取最新开源库官方文档与示例',
              repository_url: 'https://github.com/upstash/context7',
              source: 'curated',
              category: 'docs',
              tags: ['docs'],
              transport: 'stdio',
              package_type: 'npm',
              package_identifier: '@upstash/context7-mcp',
              command: 'npx',
              args: ['-y', '@upstash/context7-mcp'],
              url: null,
              env_vars: [],
              headers: [],
              version: 'latest',
              needs_configuration: false,
            },
            {
              id: 'github',
              name: 'com.github/github-mcp-server',
              title: 'GitHub',
              description: '官方 GitHub MCP 服务',
              repository_url: 'https://github.com/github/github-mcp-server',
              source: 'curated',
              category: 'git',
              tags: ['github'],
              transport: 'stdio',
              package_type: 'npm',
              package_identifier: '@modelcontextprotocol/server-github',
              command: 'npx',
              args: ['-y', '@modelcontextprotocol/server-github'],
              url: null,
              env_vars: [
                {
                  name: 'GITHUB_PERSONAL_ACCESS_TOKEN',
                  description: 'GitHub PAT',
                  required: true,
                },
              ],
              headers: [],
              version: 'latest',
              needs_configuration: true,
            },
          ]
          const qMatch = /[?&]q=([^&]+)/.exec(url)
          const q = qMatch ? decodeURIComponent(qMatch[1]!).toLowerCase() : ''
          const items = q
            ? allItems.filter(
                item =>
                  item.id.includes(q) ||
                  item.title.toLowerCase().includes(q) ||
                  item.description.toLowerCase().includes(q),
              )
            : allItems
          return new Response(
            JSON.stringify({
              items,
              query: q,
              source: 'all',
              registry_status: 'ok',
              registry_error: null,
            }),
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
    expect(screen.getByRole('button', { name: 'MCP、Skill 与插件' })).toBeInTheDocument()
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
    fireEvent.click(screen.getByRole('button', { name: 'MCP、Skill 与插件' }))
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

    fireEvent.click(screen.getByRole('button', { name: 'MCP、Skill 与插件' }))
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

  it('searches open-source MCP catalog, one-click installs, and prefills configurable server', async () => {
    const fetchMock = vi.mocked(fetch)
    render(<SettingsModal workspaceId="w1" onRefreshBootstrap={vi.fn(async () => {})} />)

    fireEvent.click(screen.getByRole('button', { name: 'MCP、Skill 与插件' }))
    await waitFor(() => {
      expect(screen.getByText('demo-skill')).toBeInTheDocument()
    })

    // Switch to open-source catalog tab
    fireEvent.click(screen.getByRole('tab', { name: '开源 MCP' }))

    await waitFor(() => {
      expect(screen.getByText('Context7')).toBeInTheDocument()
      expect(screen.getByText('GitHub')).toBeInTheDocument()
    })

    // One-click install Context7
    fireEvent.click(screen.getByRole('button', { name: '安装' }))
    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url).includes('/mcp/context7') && init?.method === 'PUT',
      )
      expect(putCall).toBeDefined()
      const body = JSON.parse(String(putCall?.[1]?.body))
      expect(body.transport).toBe('stdio')
      expect(body.command).toBe('npx')
      expect(body.args).toEqual(['-y', '@upstash/context7-mcp'])
    })

    // Search for github and click 配置并安装
    const searchInput = screen.getByLabelText('搜索开源 MCP 仓库')
    fireEvent.change(searchInput, { target: { value: 'github' } })
    fireEvent.keyDown(searchInput, { key: 'Enter' })

    await waitFor(() => {
      expect(screen.queryByText('Context7')).not.toBeInTheDocument()
      expect(screen.getByText('GitHub')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: '配置并安装' }))

    // Switches back to configured tab with prefilled form and env var
    await waitFor(() => {
      expect(screen.getByDisplayValue('github')).toBeInTheDocument()
      expect(screen.getAllByDisplayValue('GITHUB_PERSONAL_ACCESS_TOKEN')).toHaveLength(2)
    })
  })

  it('searches open-source Skills catalog and one-click installs', async () => {
    const fetchMock = vi.mocked(fetch)
    render(<SettingsModal workspaceId="w1" onRefreshBootstrap={vi.fn(async () => {})} />)

    fireEvent.click(screen.getByRole('button', { name: 'MCP、Skill 与插件' }))
    await waitFor(() => {
      expect(screen.getByText('demo-skill')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('tab', { name: '开源 Skills' }))

    await waitFor(() => {
      expect(screen.getByText('Frontend Design')).toBeInTheDocument()
      expect(screen.getByText('React Best Practices')).toBeInTheDocument()
    })

    const searchInput = screen.getByLabelText('搜索开源 Skills')
    fireEvent.change(searchInput, { target: { value: 'frontend' } })
    fireEvent.keyDown(searchInput, { key: 'Enter' })

    await waitFor(() => {
      expect(screen.queryByText('React Best Practices')).not.toBeInTheDocument()
      expect(screen.getByText('Frontend Design')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: '安装' }))

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url).includes('/skills/install') && init?.method === 'POST',
      )
      expect(postCall).toBeDefined()
      const body = JSON.parse(String(postCall?.[1]?.body))
      expect(body.repo).toBe('anthropics/skills')
      expect(body.skill_id).toBe('frontend-design')
      expect(body.scope).toBe('project')
    })
  })

  it('shows actionable restart guidance and retry button on 404 API route not found', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/mcp/catalog')) {
          return new Response(JSON.stringify({ detail: 'API route not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        if (url.includes('/mcp')) {
          return new Response(JSON.stringify({ servers: {}, states: {} }))
        }
        if (url.includes('/extensions')) {
          return new Response(JSON.stringify([]))
        }
        return new Response(JSON.stringify({}))
      }),
    )

    render(<SettingsModal workspaceId="w1" onRefreshBootstrap={vi.fn(async () => {})} />)
    fireEvent.click(screen.getByRole('button', { name: 'MCP、Skill 与插件' }))
    fireEvent.click(screen.getByRole('tab', { name: '开源 MCP' }))

    await waitFor(() => {
      expect(
        screen.getByText(
          '当前后端服务尚未加载最新的开源目录接口，请重启 pnpm desktop:dev 或 windcode web 后重试。',
        ),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument()
    })
  })
})
