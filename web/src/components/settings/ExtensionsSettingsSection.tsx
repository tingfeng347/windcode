import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ExternalLink, Globe, Plus, Puzzle, Search, Sparkles, Terminal, X } from 'lucide-react'
import { api, jsonBody } from '@/api/client'
import type {
  ExtensionRecord,
  McpCatalogEntry,
  McpCatalogResponse,
  SkillCatalogEntry,
  SkillCatalogResponse,
} from '@/types'
import { SettingsSegmentedControl, SettingsSwitch } from './SettingsPrimitives'

interface ExtensionsSettingsSectionProps {
  workspaceId: string
  mcpServers: Record<string, Record<string, unknown>>
  mcpStates: Record<string, string>
  extensions: ExtensionRecord[]
  onFetchMcp: (workspaceId: string) => Promise<void>
  onFetchExtensions: (workspaceId: string) => Promise<void>
  onProbeMcp: (workspaceId: string, serverId: string) => Promise<string>
  onDeleteMcp: (workspaceId: string, serverId: string) => Promise<void>
  onToggleExtension: (workspaceId: string, capabilityId: string, enabled: boolean) => Promise<void>
  onTrustExtension: (workspaceId: string, capabilityId: string, trusted: boolean) => Promise<void>
  pushToast: (message: string, kind?: 'info' | 'success' | 'error') => void
}

type ExtensionsSubTab = 'installed' | 'mcp_catalog' | 'skill_catalog'
type CatalogSourceFilter = 'all' | 'curated' | 'registry'
type SkillInstallScope = 'project' | 'user'
type TransportKind = 'stdio' | 'streamable_http'

interface SecretKvRow {
  key: string
  refType: 'env' | 'credential'
  value: string
}

interface McpDraft {
  id: string
  transport: TransportKind
  enable: boolean
  required: boolean
  command: string
  args: string[]
  cwd: string
  env: SecretKvRow[]
  url: string
  headers: SecretKvRow[]
}

const ENV_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/

function parseSecretMap(raw: unknown): SecretKvRow[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
  const rows: SecretKvRow[] = []
  for (const [key, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') continue
    const rec = entry as Record<string, unknown>
    if (typeof rec.env === 'string') {
      rows.push({ key, refType: 'env', value: rec.env })
    } else if (typeof rec.credential === 'string') {
      rows.push({ key, refType: 'credential', value: rec.credential })
    }
  }
  return rows
}

function buildSecretMap(rows: SecretKvRow[]): Record<string, Record<string, string>> {
  const result: Record<string, Record<string, string>> = {}
  for (const row of rows) {
    const k = row.key.trim()
    const v = row.value.trim()
    if (!k || !v) continue
    result[k] = row.refType === 'credential' ? { credential: v } : { env: v }
  }
  return result
}

function emptyMcpDraft(): McpDraft {
  return {
    id: '',
    transport: 'stdio',
    enable: true,
    required: false,
    command: '',
    args: [],
    cwd: '',
    env: [],
    url: '',
    headers: [],
  }
}

function draftFromConfig(id: string, cfg: Record<string, unknown>): McpDraft {
  const transport: TransportKind = cfg.transport === 'streamable_http' ? 'streamable_http' : 'stdio'
  const enable = typeof cfg.enable === 'boolean' ? cfg.enable : cfg.enabled !== false
  const required = cfg.required === true
  const rawArgs = Array.isArray(cfg.args)
    ? cfg.args.filter((v): v is string => typeof v === 'string')
    : []
  return {
    id,
    transport,
    enable,
    required,
    command: typeof cfg.command === 'string' ? cfg.command : '',
    args: rawArgs,
    cwd: typeof cfg.cwd === 'string' ? cfg.cwd : '',
    env: parseSecretMap(cfg.env),
    url: typeof cfg.url === 'string' ? cfg.url : '',
    headers: parseSecretMap(cfg.headers),
  }
}

function draftFromCatalogEntry(entry: McpCatalogEntry): McpDraft {
  return {
    id: entry.id,
    transport: entry.transport,
    enable: true,
    required: false,
    command: entry.command ?? '',
    args: [...entry.args],
    cwd: '',
    env: entry.env_vars.map(v => ({
      key: v.name,
      refType: 'env',
      value: v.name,
    })),
    url: entry.url ?? '',
    headers: entry.headers.map(h => ({
      key: h.name,
      refType: 'env',
      value: h.name,
    })),
  }
}

function isHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function validateMcpDraft(draft: McpDraft, existingIds: string[], isEdit: boolean): string[] {
  const problems: string[] = []
  const id = draft.id.trim()
  if (!isEdit) {
    if (!id) problems.push('请填写服务器 ID（如 context7）')
    else if (/\s/.test(id)) problems.push('服务器 ID 不能包含空格')
    else if (existingIds.includes(id)) problems.push(`服务器 ID "${id}" 已存在`)
  }
  if (draft.transport === 'stdio') {
    if (!draft.command.trim()) problems.push('请填写启动命令（如 npx、uvx）')
    for (const row of draft.env) {
      if ((row.key.trim() || row.value.trim()) && !row.key.trim()) {
        problems.push('环境变量行缺少键名')
        break
      }
      if (row.refType === 'env' && row.key.trim() && !ENV_NAME_RE.test(row.value.trim())) {
        problems.push(`环境变量 "${row.key.trim()}" 引用的变量名须为合法标识符（如 API_KEY）`)
        break
      }
    }
  } else {
    if (!draft.url.trim()) problems.push('请填写远程服务地址（URL）')
    else if (!isHttpUrl(draft.url.trim())) {
      problems.push('远程服务地址必须以 http:// 或 https:// 开头')
    }
    for (const row of draft.headers) {
      if ((row.key.trim() || row.value.trim()) && !row.key.trim()) {
        problems.push('请求头行缺少 Header 名称')
        break
      }
      if (row.refType === 'env' && row.key.trim() && !ENV_NAME_RE.test(row.value.trim())) {
        problems.push(`请求头 "${row.key.trim()}" 引用的环境变量名须为合法标识符`)
        break
      }
    }
  }
  return problems
}

function buildMcpPayload(draft: McpDraft, overrideEnable?: boolean): Record<string, unknown> {
  const enable = overrideEnable ?? draft.enable
  if (draft.transport === 'stdio') {
    return {
      transport: 'stdio',
      enable,
      required: draft.required,
      command: draft.command.trim(),
      args: draft.args.map(a => a.trim()).filter(Boolean),
      cwd: draft.cwd.trim() || null,
      env: buildSecretMap(draft.env),
    }
  }
  return {
    transport: 'streamable_http',
    enable,
    required: draft.required,
    url: draft.url.trim(),
    headers: buildSecretMap(draft.headers),
  }
}

function formatServerSummary(cfg: Record<string, unknown>): string {
  if (cfg.transport === 'streamable_http') {
    return typeof cfg.url === 'string' ? cfg.url : ''
  }
  const cmd = typeof cfg.command === 'string' ? cfg.command : ''
  const args = Array.isArray(cfg.args)
    ? cfg.args.filter((v): v is string => typeof v === 'string').join(' ')
    : ''
  return args ? `${cmd} ${args}` : cmd
}

function formatCatalogCommand(entry: McpCatalogEntry): string {
  if (entry.transport === 'streamable_http') {
    return entry.url ?? ''
  }
  return [entry.command ?? '', ...entry.args].filter(Boolean).join(' ')
}

function formatPackageTypeTag(entry: McpCatalogEntry): string {
  if (entry.package_type === 'oci') return 'docker'
  if (entry.package_type === 'remote') return 'HTTP'
  return entry.package_type
}

function formatInstallCount(count: number): string {
  if (count >= 10000) return `${Math.round(count / 1000)}k 安装`
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k 安装`
  return `${count} 安装`
}

function mcpStateTone(enabled: boolean, state?: string): 'ok' | 'err' | 'muted' {
  if (!enabled || state === 'disabled' || state === 'off') return 'muted'
  const lower = (state ?? '').toLowerCase()
  if (lower.includes('fail') || lower.includes('err') || lower.includes('disconnect')) {
    return 'err'
  }
  if (lower === 'ready' || lower === 'connected' || lower === 'ok' || lower === 'configured') {
    return 'ok'
  }
  return 'muted'
}

function shortenPath(raw?: string): string {
  if (!raw) return ''
  const marker = '/.windcode/'
  const idx = raw.indexOf(marker)
  if (idx >= 0) return raw.slice(idx + 1)
  return raw
}

function formatKindLabel(kind: string): string {
  if (kind === 'skill') return 'Skill'
  if (kind === 'plugin') return '插件'
  return kind
}

function formatScopeLabel(scope: string): string {
  if (scope === 'project') return '项目'
  if (scope === 'user') return '用户'
  return scope
}

function formatCatalogError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  if (raw.includes('API route not found')) {
    return '当前后端服务尚未加载最新的开源目录接口，请重启 pnpm desktop:dev 或 windcode web 后重试。'
  }
  return raw
}

function SecretKvList({
  title,
  addLabel,
  keyPlaceholder,
  rows,
  disabled,
  onChange,
}: {
  title: string
  addLabel: string
  keyPlaceholder: string
  rows: SecretKvRow[]
  disabled?: boolean
  onChange: (next: SecretKvRow[]) => void
}) {
  return (
    <div className="dsh-cfg-field">
      <span className="dsh-cfg-label">{title}</span>
      {rows.map((row, index) => (
        <div key={index} className="dsh-cfg-kv-row">
          <input
            value={row.key}
            disabled={disabled}
            placeholder={keyPlaceholder}
            aria-label={`${title} 键 ${index + 1}`}
            onChange={e =>
              onChange(rows.map((r, i) => (i === index ? { ...r, key: e.target.value } : r)))
            }
            className="dsh-cfg-input dsh-cfg-input--mono"
          />
          <input
            value={row.value}
            disabled={disabled || row.refType === 'credential'}
            placeholder={row.refType === 'credential' ? '凭据引用' : '环境变量名 (如 API_KEY)'}
            aria-label={`${title} 变量 ${index + 1}`}
            onChange={e =>
              onChange(rows.map((r, i) => (i === index ? { ...r, value: e.target.value } : r)))
            }
            className="dsh-cfg-input dsh-cfg-input--mono"
          />
          <button
            type="button"
            disabled={disabled}
            aria-label={`删除 ${title} ${index + 1}`}
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
            className="dsh-cfg-icon-btn"
          >
            <X size={13} />
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange([...rows, { key: '', refType: 'env', value: '' }])}
        className="dsh-cfg-sub-add"
      >
        <Plus size={13} />
        <span>{addLabel}</span>
      </button>
    </div>
  )
}

export function ExtensionsSettingsSection({
  workspaceId,
  mcpServers,
  mcpStates,
  extensions,
  onFetchMcp,
  onFetchExtensions,
  onProbeMcp,
  onDeleteMcp,
  onToggleExtension,
  onTrustExtension,
  pushToast,
}: ExtensionsSettingsSectionProps) {
  const [subTab, setSubTab] = useState<ExtensionsSubTab>('installed')

  // Configured MCP form state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [addingNew, setAddingNew] = useState(false)
  const [draft, setDraft] = useState<McpDraft>(() => emptyMcpDraft())
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [problems, setProblems] = useState<string[]>([])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [probeStateById, setProbeStateById] = useState<Record<string, string>>({})

  // Open-source MCP catalog state
  const [mcpQuery, setMcpQuery] = useState('')
  const [mcpSource, setMcpSource] = useState<CatalogSourceFilter>('all')
  const [mcpCatalogItems, setMcpCatalogItems] = useState<McpCatalogEntry[]>([])
  const [mcpLoading, setMcpLoading] = useState(false)
  const [mcpError, setMcpError] = useState<string | null>(null)
  const [mcpRegistryStatus, setMcpRegistryStatus] = useState<'ok' | 'idle' | 'degraded'>('idle')
  const [installingMcpId, setInstallingMcpId] = useState<string | null>(null)
  const mcpSeqRef = useRef(0)

  // Open-source Skill catalog state
  const [skillQuery, setSkillQuery] = useState('')
  const [skillSource, setSkillSource] = useState<CatalogSourceFilter>('all')
  const [skillInstallScope, setSkillInstallScope] = useState<SkillInstallScope>('project')
  const [skillCatalogItems, setSkillCatalogItems] = useState<SkillCatalogEntry[]>([])
  const [skillLoading, setSkillLoading] = useState(false)
  const [skillError, setSkillError] = useState<string | null>(null)
  const [skillRegistryStatus, setSkillRegistryStatus] = useState<'ok' | 'idle' | 'degraded'>('idle')
  const [installingSkillKey, setInstallingSkillKey] = useState<string | null>(null)
  const skillSeqRef = useRef(0)

  const serverEntries = Object.entries(mcpServers)
  const existingIds = serverEntries.map(([id]) => id)
  const isEditing = editingId !== null
  const showForm = addingNew || isEditing
  const installedSkillNames = new Set(
    extensions.filter(ext => ext.kind === 'skill').map(ext => ext.public_name),
  )

  const loadMcpCatalog = useCallback(async (query: string, source: CatalogSourceFilter) => {
    const seq = ++mcpSeqRef.current
    setMcpLoading(true)
    setMcpError(null)
    try {
      const params = new URLSearchParams({
        q: query.trim(),
        source,
        limit: '24',
      })
      const res = await api<McpCatalogResponse>(`/api/v1/mcp/catalog?${params.toString()}`)
      if (seq !== mcpSeqRef.current) return
      setMcpCatalogItems(Array.isArray(res.items) ? res.items : [])
      setMcpRegistryStatus(res.registry_status ?? 'idle')
    } catch (err) {
      if (seq !== mcpSeqRef.current) return
      setMcpError(formatCatalogError(err))
    } finally {
      if (seq === mcpSeqRef.current) {
        setMcpLoading(false)
      }
    }
  }, [])

  const loadSkillCatalog = useCallback(async (query: string, source: CatalogSourceFilter) => {
    const seq = ++skillSeqRef.current
    setSkillLoading(true)
    setSkillError(null)
    try {
      const params = new URLSearchParams({
        q: query.trim(),
        source,
        limit: '24',
      })
      const res = await api<SkillCatalogResponse>(`/api/v1/skills/catalog?${params.toString()}`)
      if (seq !== skillSeqRef.current) return
      setSkillCatalogItems(Array.isArray(res.items) ? res.items : [])
      setSkillRegistryStatus(res.registry_status ?? 'idle')
    } catch (err) {
      if (seq !== skillSeqRef.current) return
      setSkillError(formatCatalogError(err))
    } finally {
      if (seq === skillSeqRef.current) {
        setSkillLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    if (subTab !== 'mcp_catalog') return
    const timer = window.setTimeout(() => {
      void loadMcpCatalog(mcpQuery, mcpSource)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [subTab, mcpQuery, mcpSource, loadMcpCatalog])

  useEffect(() => {
    if (subTab !== 'skill_catalog') return
    const timer = window.setTimeout(() => {
      void loadSkillCatalog(skillQuery, skillSource)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [subTab, skillQuery, skillSource, loadSkillCatalog])

  const openAddForm = () => {
    setEditingId(null)
    setAddingNew(true)
    setDraft(emptyMcpDraft())
    setAdvancedOpen(false)
    setProblems([])
    setConfirmDelete(false)
  }

  const openEditForm = (id: string, cfg: Record<string, unknown>) => {
    const nextDraft = draftFromConfig(id, cfg)
    setSubTab('installed')
    setAddingNew(false)
    setEditingId(id)
    setDraft(nextDraft)
    setAdvancedOpen(nextDraft.env.length > 0 || nextDraft.headers.length > 0 || nextDraft.cwd !== '')
    setProblems([])
    setConfirmDelete(false)
  }

  const openPrefilledFromCatalog = (entry: McpCatalogEntry) => {
    const nextDraft = draftFromCatalogEntry(entry)
    setSubTab('installed')
    setEditingId(null)
    setAddingNew(true)
    setDraft(nextDraft)
    setAdvancedOpen(nextDraft.env.length > 0 || nextDraft.headers.length > 0)
    setProblems([])
    setConfirmDelete(false)
  }

  const closeForm = () => {
    setAddingNew(false)
    setEditingId(null)
    setProblems([])
    setConfirmDelete(false)
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    const errs = validateMcpDraft(draft, existingIds, isEditing)
    if (errs.length > 0) {
      setProblems(errs)
      return
    }
    const targetId = (isEditing && editingId ? editingId : draft.id).trim()
    setBusy(true)
    setProblems([])
    try {
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/mcp/${encodeURIComponent(targetId)}`,
        jsonBody('PUT', buildMcpPayload(draft)),
      )
      await onFetchMcp(workspaceId)
      closeForm()
      pushToast(`已保存 MCP 服务器 ${targetId}`, 'success')
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setProblems([msg])
      pushToast(msg, 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleInstallMcpEntry = async (entry: McpCatalogEntry) => {
    const nextDraft = draftFromCatalogEntry(entry)
    setInstallingMcpId(entry.id)
    try {
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/mcp/${encodeURIComponent(entry.id)}`,
        jsonBody('PUT', buildMcpPayload(nextDraft, true)),
      )
      await onFetchMcp(workspaceId)
      pushToast(`已安装 MCP 服务器 ${entry.title}`, 'success')
    } catch (err) {
      pushToast(formatCatalogError(err), 'error')
    } finally {
      setInstallingMcpId(null)
    }
  }

  const handleInstallSkillEntry = async (entry: SkillCatalogEntry) => {
    const key = `${entry.repo}:${entry.id}`
    setInstallingSkillKey(key)
    try {
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/skills/install`,
        jsonBody('POST', {
          repo: entry.repo,
          skill_id: entry.id,
          skill_path: entry.skill_path,
          branch: entry.branch,
          scope: skillInstallScope,
          description: entry.description,
        }),
      )
      await onFetchExtensions(workspaceId)
      pushToast(`已安装 Skill ${entry.title}`, 'success')
    } catch (err) {
      pushToast(formatCatalogError(err), 'error')
    } finally {
      setInstallingSkillKey(null)
    }
  }

  const handleToggleServer = async (id: string, cfg: Record<string, unknown>, nextEnable: boolean) => {
    const serverDraft = draftFromConfig(id, cfg)
    setBusy(true)
    try {
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/mcp/${encodeURIComponent(id)}`,
        jsonBody('PUT', buildMcpPayload(serverDraft, nextEnable)),
      )
      await onFetchMcp(workspaceId)
      if (editingId === id) {
        setDraft(prev => ({ ...prev, enable: nextEnable }))
      }
    } catch (err) {
      pushToast(formatCatalogError(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleProbe = async (id: string) => {
    setBusy(true)
    try {
      const state = await onProbeMcp(workspaceId, id)
      setProbeStateById(prev => ({ ...prev, [id]: state }))
      pushToast(`MCP ${id}: ${state}`, 'info')
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setProbeStateById(prev => ({ ...prev, [id]: msg }))
      pushToast(msg, 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (id: string) => {
    setBusy(true)
    try {
      await onDeleteMcp(workspaceId, id)
      closeForm()
      pushToast(`已删除 MCP 服务器 ${id}`, 'info')
    } catch (err) {
      pushToast(formatCatalogError(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const mcpStatusNote = mcpLoading
    ? '正在检索开源仓库...'
    : mcpRegistryStatus === 'ok'
      ? '已连接官方 MCP Registry'
      : mcpRegistryStatus === 'degraded'
        ? '官方注册表暂时不可用，当前显示精选目录'
        : '输入关键词可同步检索官方 MCP Registry'

  const skillStatusNote = skillLoading
    ? '正在检索开源 Skills...'
    : skillRegistryStatus === 'ok'
      ? '已连接 skills.sh 社区索引'
      : skillRegistryStatus === 'degraded'
        ? '社区索引暂时不可用，当前显示精选目录'
        : '输入关键词可同步检索 skills.sh 社区仓库'

  const renderMcpForm = (formTitle: string, serverId: string | null) => (
    <form noValidate onSubmit={e => void handleSave(e)} className="dsh-cfg-editor">
      <div className="dsh-cfg-editor-head">
        <h4 className="dsh-cfg-editor-title">{formTitle}</h4>
      </div>

      <label className="dsh-cfg-field">
        <span className="dsh-cfg-label">服务器 ID</span>
        <input
          value={draft.id}
          disabled={busy || serverId !== null}
          onChange={e => setDraft({ ...draft, id: e.target.value })}
          placeholder="context7"
          className="dsh-cfg-input dsh-cfg-input--mono"
        />
      </label>
      <div className="dsh-cfg-field">
        <span className="dsh-cfg-label">传输方式</span>
        <SettingsSegmentedControl
          id={`mcp-transport-${serverId ?? 'new'}`}
          label="传输方式"
          value={draft.transport}
          disabled={busy}
          options={[
            { value: 'stdio', label: '本地命令 (STDIO)' },
            { value: 'streamable_http', label: '远程服务 (Streamable HTTP)' },
          ]}
          onChange={next => {
            setDraft({ ...draft, transport: next })
            setProblems([])
          }}
        />
      </div>

      {draft.transport === 'stdio' ? (
        <>
          <label className="dsh-cfg-field">
            <span className="dsh-cfg-label">启动命令</span>
            <input
              value={draft.command}
              disabled={busy}
              onChange={e => setDraft({ ...draft, command: e.target.value })}
              placeholder="npx"
              className="dsh-cfg-input dsh-cfg-input--mono"
            />
          </label>

          <div className="dsh-cfg-field">
            <span className="dsh-cfg-label">命令参数</span>
            {draft.args.map((arg, index) => (
              <div key={index} className="dsh-cfg-arg-row">
                <input
                  value={arg}
                  disabled={busy}
                  placeholder={`参数 ${index + 1}`}
                  aria-label={`命令参数 ${index + 1}`}
                  onChange={e =>
                    setDraft({
                      ...draft,
                      args: draft.args.map((a, i) => (i === index ? e.target.value : a)),
                    })
                  }
                  className="dsh-cfg-input dsh-cfg-input--mono"
                />
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`删除参数 ${index + 1}`}
                  onClick={() =>
                    setDraft({ ...draft, args: draft.args.filter((_, i) => i !== index) })
                  }
                  className="dsh-cfg-icon-btn"
                >
                  <X size={13} />
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={busy}
              onClick={() => setDraft({ ...draft, args: [...draft.args, ''] })}
              className="dsh-cfg-sub-add"
            >
              <Plus size={13} />
              <span>添加参数</span>
            </button>
          </div>
        </>
      ) : (
        <label className="dsh-cfg-field">
          <span className="dsh-cfg-label">服务地址 (URL)</span>
          <input
            value={draft.url}
            disabled={busy}
            onChange={e => setDraft({ ...draft, url: e.target.value })}
            placeholder="https://mcp.example.com/mcp"
            className="dsh-cfg-input dsh-cfg-input--mono"
          />
        </label>
      )}

      <details
        className="dsh-cfg-fold"
        open={advancedOpen}
        onToggle={e => setAdvancedOpen((e.currentTarget as HTMLDetailsElement).open)}
      >
        <summary>高级选项</summary>
        <div className="dsh-cfg-fold-body">
          {draft.transport === 'stdio' ? (
            <>
              <label className="dsh-cfg-field">
                <span className="dsh-cfg-label">工作目录（可选）</span>
                <input
                  value={draft.cwd}
                  disabled={busy}
                  onChange={e => setDraft({ ...draft, cwd: e.target.value })}
                  placeholder="/path/to/workdir"
                  className="dsh-cfg-input dsh-cfg-input--mono"
                />
              </label>
              <SecretKvList
                title="环境变量引用"
                addLabel="添加环境变量"
                keyPlaceholder="变量名 (如 GITHUB_TOKEN)"
                rows={draft.env}
                disabled={busy}
                onChange={env => setDraft({ ...draft, env })}
              />
            </>
          ) : (
            <SecretKvList
              title="请求头引用"
              addLabel="添加请求头"
              keyPlaceholder="Header (如 Authorization)"
              rows={draft.headers}
              disabled={busy}
              onChange={headers => setDraft({ ...draft, headers })}
            />
          )}

          <div className="dsh-cfg-inline-row">
            <div className="dsh-cfg-row-main">
              <span className="dsh-cfg-label">启动时必须连接 (required)</span>
              <span className="dsh-cfg-hint">
                开启后，已启用的服务器会在会话启动阶段主动建连，否则按需连接。
              </span>
            </div>
            <SettingsSwitch
              label="启动时必须连接"
              checked={draft.required}
              onChange={required => setDraft({ ...draft, required })}
            />
          </div>
        </div>
      </details>

      {problems.length > 0 && (
        <div role="alert" className="space-y-1">
          {problems.map(prob => (
            <p key={prob} className="dsh-cfg-error">
              {prob}
            </p>
          ))}
        </div>
      )}

      <div className="dsh-cfg-footer">
        <div className="dsh-cfg-footer-start">
          {serverId !== null &&
            (confirmDelete ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDelete(serverId)}
                  className="dsh-cfg-btn dsh-cfg-btn--danger-solid"
                >
                  确认删除
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                  className="dsh-cfg-btn dsh-cfg-btn--outline"
                >
                  放弃
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                aria-label={`删除 MCP ${serverId}`}
                onClick={() => setConfirmDelete(true)}
                className="dsh-cfg-btn dsh-cfg-btn--danger"
              >
                删除
              </button>
            ))}
        </div>
        <div className="dsh-cfg-footer-end">
          {serverId !== null && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleProbe(serverId)}
              className="dsh-cfg-btn dsh-cfg-btn--outline"
            >
              探测连接
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={closeForm}
            className="dsh-cfg-btn dsh-cfg-btn--outline"
          >
            取消
          </button>
          <button type="submit" disabled={busy} className="dsh-cfg-btn dsh-cfg-btn--primary">
            保存服务器
          </button>
        </div>
      </div>
    </form>
  )

  return (
    <div className="dsh-cfg-section">
      <SettingsSegmentedControl
        id="extensions-subtab"
        label="MCP、Skill 与插件视图"
        value={subTab}
        options={[
          { value: 'installed', label: '已配置' },
          { value: 'mcp_catalog', label: '开源 MCP' },
          { value: 'skill_catalog', label: '开源 Skills' },
        ]}
        onChange={setSubTab}
      />

      {subTab === 'installed' && (
        <>
          {/* Part 1: MCP Servers */}
          <div className="dsh-cfg-group">
            <div className="dsh-cfg-group-head">
              <div>
                <h3 className="dsh-cfg-group-title">MCP 服务器</h3>
                <span className="dsh-cfg-group-meta">
                  关闭的服务器不会建立连接、参与工具检索或进入系统提示词
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('mcp_catalog')}
                className="dsh-cfg-btn-sm dsh-cfg-btn--outline"
              >
                浏览开源仓库
              </button>
            </div>

            {serverEntries.length === 0 && !addingNew && (
              <p className="dsh-cfg-empty">
                尚未配置 MCP 服务器，可点击下方按钮手动配置或从「开源 MCP」搜索安装。
              </p>
            )}

            {serverEntries.length > 0 && (
              <ul className="dsh-cfg-rows">
                {serverEntries.map(([id, cfg]) => {
                  const isOpen = editingId === id
                  const enabled = typeof cfg.enable === 'boolean' ? cfg.enable : cfg.enabled !== false
                  const required = cfg.required === true
                  const isHttp = cfg.transport === 'streamable_http'
                  const stateText = mcpStates[id] ?? (enabled ? 'configured' : 'disabled')
                  const tone = mcpStateTone(enabled, stateText)
                  const summary = formatServerSummary(cfg)
                  const lastProbe = probeStateById[id]

                  return (
                    <li
                      key={id}
                      className={isOpen ? 'dsh-cfg-row-card--open' : 'dsh-cfg-row-card'}
                    >
                      <div className="dsh-cfg-server-head">
                        <span className="dsh-cfg-icon-tile" aria-hidden="true">
                          {isHttp ? <Globe size={18} /> : <Terminal size={18} />}
                        </span>
                        <div className="dsh-cfg-row-main">
                          <div className="dsh-cfg-identity">
                            <span className="dsh-cfg-title font-mono">{id}</span>
                            <span className="dsh-cfg-tag">{isHttp ? 'HTTP' : 'STDIO'}</span>
                            {required && <span className="dsh-cfg-tag">必需</span>}
                            <span
                              className={`dsh-cfg-status-inline ${
                                tone === 'err'
                                  ? 'dsh-cfg-status-inline--err'
                                  : tone === 'muted'
                                    ? 'dsh-cfg-status-inline--muted'
                                    : ''
                              }`}
                            >
                              <span
                                className={`dsh-cfg-dot ${
                                  tone === 'ok'
                                    ? 'dsh-cfg-dot--ok'
                                    : tone === 'err'
                                      ? 'dsh-cfg-dot--err'
                                      : 'dsh-cfg-dot--muted'
                                }`}
                                aria-hidden="true"
                              />
                              <span>{enabled ? stateText : '已停用'}</span>
                            </span>
                          </div>
                          {summary && (
                            <div className="dsh-cfg-meta font-mono" title={summary}>
                              {summary}
                            </div>
                          )}
                          {lastProbe && !isOpen && (
                            <div className="dsh-cfg-meta">探测结果：{lastProbe}</div>
                          )}
                        </div>

                        <div className="dsh-cfg-actions">
                          {!isOpen && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleProbe(id)}
                                className="dsh-cfg-btn-sm dsh-cfg-btn--outline"
                              >
                                探测
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openEditForm(id, cfg)}
                                className="dsh-cfg-btn-sm dsh-cfg-btn--outline"
                              >
                                编辑
                              </button>
                            </>
                          )}
                          <SettingsSwitch
                            label={`启用 MCP ${id}`}
                            checked={enabled}
                            onChange={val => void handleToggleServer(id, cfg, val)}
                          />
                        </div>
                      </div>

                      {isOpen && renderMcpForm(`编辑 ${id}`, id)}
                    </li>
                  )
                })}
              </ul>
            )}

            {addingNew ? (
              <div className="dsh-cfg-add-card">{renderMcpForm('添加 MCP 服务器', null)}</div>
            ) : (
              !showForm && (
                <button type="button" onClick={openAddForm} className="dsh-cfg-add-trigger">
                  <Plus size={15} />
                  <span>添加 MCP 服务器</span>
                </button>
              )
            )}
          </div>

          {/* Part 2: Skills & Plugins */}
          <div className="dsh-cfg-group">
            <div className="dsh-cfg-group-head">
              <div>
                <h3 className="dsh-cfg-group-title">Skills 与插件</h3>
                <span className="dsh-cfg-group-meta">已发现 {extensions.length} 项扩展</span>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('skill_catalog')}
                className="dsh-cfg-btn-sm dsh-cfg-btn--outline"
              >
                浏览开源 Skills
              </button>
            </div>

            {extensions.length === 0 ? (
              <p className="dsh-cfg-empty">未发现已安装的 Skills 或插件</p>
            ) : (
              <ul className="dsh-cfg-rows">
                {extensions.map(ext => {
                  const extScope = ext.source?.scope ?? ext.scope ?? ''
                  const fullPath = ext.source?.path ?? ''
                  const subtitle = ext.description || shortenPath(fullPath)
                  return (
                    <li key={ext.capability_id} className="dsh-cfg-row-card">
                      <div className="dsh-cfg-server-head">
                        <span className="dsh-cfg-icon-tile" aria-hidden="true">
                          {ext.kind === 'skill' ? <Sparkles size={17} /> : <Puzzle size={17} />}
                        </span>
                        <div className="dsh-cfg-row-main">
                          <div className="dsh-cfg-identity">
                            <span className="dsh-cfg-title">{ext.public_name}</span>
                            <span className="dsh-cfg-tag">{formatKindLabel(ext.kind)}</span>
                            {extScope && (
                              <span className="dsh-cfg-tag">{formatScopeLabel(extScope)}</span>
                            )}
                            {!ext.trusted && (
                              <span className="dsh-cfg-tag dsh-cfg-tag--warn">未信任</span>
                            )}
                          </div>
                          {subtitle && (
                            <div className="dsh-cfg-meta" title={fullPath || subtitle}>
                              {subtitle}
                            </div>
                          )}
                        </div>

                        <div className="dsh-cfg-actions">
                          {!ext.trusted && (
                            <button
                              type="button"
                              onClick={() =>
                                void onTrustExtension(workspaceId, ext.capability_id, true)
                              }
                              className="dsh-cfg-btn-sm dsh-cfg-btn--outline"
                            >
                              信任
                            </button>
                          )}
                          <SettingsSwitch
                            label={`启用 ${ext.public_name}`}
                            checked={ext.enabled}
                            onChange={val =>
                              void onToggleExtension(workspaceId, ext.capability_id, val)
                            }
                          />
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </>
      )}

      {subTab === 'mcp_catalog' && (
        <div className="dsh-cfg-group">
          <div className="dsh-cfg-search-bar">
            <Search size={15} className="dsh-cfg-search-icon" aria-hidden="true" />
            <input
              type="search"
              aria-label="搜索开源 MCP 仓库"
              value={mcpQuery}
              onChange={e => setMcpQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void loadMcpCatalog(mcpQuery, mcpSource)
                }
              }}
              placeholder="搜索开源 MCP 仓库（如 context7、playwright、github、postgres…）"
              className="dsh-cfg-search-input"
            />
            {mcpQuery && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setMcpQuery('')}
                className="dsh-cfg-search-clear"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="dsh-cfg-filter-row">
            <div className="dsh-cfg-pills" role="group" aria-label="来源筛选">
              {(
                [
                  ['all', '全部'],
                  ['curated', '精选推荐'],
                  ['registry', 'MCP 官方注册表'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={mcpSource === key}
                  onClick={() => setMcpSource(key)}
                  className={`dsh-cfg-pill ${mcpSource === key ? 'dsh-cfg-pill--active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="dsh-cfg-group-meta">{mcpStatusNote}</span>
          </div>

          {mcpError && (
            <div className="dsh-cfg-banner" role="alert">
              <span className="dsh-cfg-error">{mcpError}</span>
              <button
                type="button"
                onClick={() => void loadMcpCatalog(mcpQuery, mcpSource)}
                className="dsh-cfg-btn-sm dsh-cfg-btn--outline ml-auto"
              >
                重试
              </button>
            </div>
          )}

          {!mcpLoading && mcpCatalogItems.length === 0 ? (
            <p className="dsh-cfg-empty">
              未找到匹配的开源 MCP 服务器，可尝试其他关键词或切回手动添加。
            </p>
          ) : (
            <ul className="dsh-cfg-rows" aria-busy={mcpLoading}>
              {mcpCatalogItems.map(entry => {
                const existingCfg = mcpServers[entry.id]
                const installed = existingCfg !== undefined
                const preview = formatCatalogCommand(entry)
                const installing = installingMcpId === entry.id

                return (
                  <li key={`${entry.source}:${entry.name}`} className="dsh-cfg-row-card">
                    <div className="dsh-cfg-server-head">
                      <span className="dsh-cfg-icon-tile" aria-hidden="true">
                        {entry.transport === 'streamable_http' ? (
                          <Globe size={18} />
                        ) : (
                          <Terminal size={18} />
                        )}
                      </span>
                      <div className="dsh-cfg-row-main">
                        <div className="dsh-cfg-identity">
                          <span className="dsh-cfg-title">{entry.title}</span>
                          <span
                            className={`dsh-cfg-tag ${
                              entry.source === 'curated' ? 'dsh-cfg-tag--accent' : ''
                            }`}
                          >
                            {entry.source === 'curated' ? '官方精选' : 'MCP Registry'}
                          </span>
                          <span className="dsh-cfg-tag">{formatPackageTypeTag(entry)}</span>
                          {entry.needs_configuration && !installed && (
                            <span className="dsh-cfg-tag dsh-cfg-tag--warn">需配置</span>
                          )}
                        </div>
                        {entry.description && (
                          <div className="dsh-cfg-desc">{entry.description}</div>
                        )}
                        {preview && (
                          <div className="dsh-cfg-meta font-mono" title={preview}>
                            {preview}
                          </div>
                        )}
                        {entry.repository_url && (
                          <a
                            href={entry.repository_url}
                            target="_blank"
                            rel="noreferrer"
                            className="dsh-cfg-repo-link"
                          >
                            <span>{entry.repository_url.replace(/^https?:\/\//, '')}</span>
                            <ExternalLink size={11} />
                          </a>
                        )}
                      </div>

                      <div className="dsh-cfg-actions">
                        {installed ? (
                          <>
                            <span className="dsh-cfg-tag dsh-cfg-tag--accent">已安装</span>
                            <button
                              type="button"
                              onClick={() => openEditForm(entry.id, existingCfg)}
                              className="dsh-cfg-btn-sm dsh-cfg-btn--outline"
                            >
                              编辑
                            </button>
                          </>
                        ) : entry.needs_configuration ? (
                          <button
                            type="button"
                            disabled={installing}
                            onClick={() => openPrefilledFromCatalog(entry)}
                            className="dsh-cfg-btn-sm dsh-cfg-btn--outline"
                          >
                            配置并安装
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={installing}
                              onClick={() => openPrefilledFromCatalog(entry)}
                              className="dsh-cfg-btn-sm dsh-cfg-btn--outline"
                            >
                              自定义
                            </button>
                            <button
                              type="button"
                              disabled={installing}
                              onClick={() => void handleInstallMcpEntry(entry)}
                              className="dsh-cfg-btn-sm dsh-cfg-btn--primary"
                            >
                              {installing ? '安装中...' : '安装'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {subTab === 'skill_catalog' && (
        <div className="dsh-cfg-group">
          <div className="dsh-cfg-search-bar">
            <Search size={15} className="dsh-cfg-search-icon" aria-hidden="true" />
            <input
              type="search"
              aria-label="搜索开源 Skills"
              value={skillQuery}
              onChange={e => setSkillQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void loadSkillCatalog(skillQuery, skillSource)
                }
              }}
              placeholder="搜索开源 Skills（如 frontend、react、pdf、testing…）"
              className="dsh-cfg-search-input"
            />
            {skillQuery && (
              <button
                type="button"
                aria-label="清空 Skill 搜索"
                onClick={() => setSkillQuery('')}
                className="dsh-cfg-search-clear"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="dsh-cfg-filter-row">
            <div className="dsh-cfg-pills" role="group" aria-label="Skill 来源筛选">
              {(
                [
                  ['all', '全部'],
                  ['curated', '精选推荐'],
                  ['registry', 'skills.sh 社区'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={skillSource === key}
                  onClick={() => setSkillSource(key)}
                  className={`dsh-cfg-pill ${skillSource === key ? 'dsh-cfg-pill--active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="dsh-cfg-pills" role="group" aria-label="Skill 安装范围">
              <button
                type="button"
                aria-pressed={skillInstallScope === 'project'}
                onClick={() => setSkillInstallScope('project')}
                className={`dsh-cfg-pill ${skillInstallScope === 'project' ? 'dsh-cfg-pill--active' : ''}`}
              >
                安装到当前项目
              </button>
              <button
                type="button"
                aria-pressed={skillInstallScope === 'user'}
                onClick={() => setSkillInstallScope('user')}
                className={`dsh-cfg-pill ${skillInstallScope === 'user' ? 'dsh-cfg-pill--active' : ''}`}
              >
                安装到全局用户
              </button>
            </div>
          </div>

          <div className="dsh-cfg-group-head">
            <span className="dsh-cfg-group-meta">
              一键下载 GitHub 仓库的 SKILL.md 并安装至{' '}
              {skillInstallScope === 'project' ? '.windcode/skills/' : '~/.windcode/skills/'}
            </span>
            <span className="dsh-cfg-group-meta">{skillStatusNote}</span>
          </div>

          {skillError && (
            <div className="dsh-cfg-banner" role="alert">
              <span className="dsh-cfg-error">{skillError}</span>
              <button
                type="button"
                onClick={() => void loadSkillCatalog(skillQuery, skillSource)}
                className="dsh-cfg-btn-sm dsh-cfg-btn--outline ml-auto"
              >
                重试
              </button>
            </div>
          )}

          {!skillLoading && skillCatalogItems.length === 0 ? (
            <p className="dsh-cfg-empty">未找到匹配的开源 Skill，可尝试更换关键词。</p>
          ) : (
            <ul className="dsh-cfg-rows" aria-busy={skillLoading}>
              {skillCatalogItems.map(entry => {
                const installed = installedSkillNames.has(entry.id)
                const itemKey = `${entry.repo}:${entry.id}`
                const installing = installingSkillKey === itemKey

                return (
                  <li key={itemKey} className="dsh-cfg-row-card">
                    <div className="dsh-cfg-server-head">
                      <span className="dsh-cfg-icon-tile" aria-hidden="true">
                        <Sparkles size={17} />
                      </span>
                      <div className="dsh-cfg-row-main">
                        <div className="dsh-cfg-identity">
                          <span className="dsh-cfg-title">{entry.title}</span>
                          <span
                            className={`dsh-cfg-tag ${
                              entry.source === 'curated' ? 'dsh-cfg-tag--accent' : ''
                            }`}
                          >
                            {entry.source === 'curated' ? '官方精选' : 'skills.sh'}
                          </span>
                          {entry.installs !== null && (
                            <span className="dsh-cfg-tag">
                              {formatInstallCount(entry.installs)}
                            </span>
                          )}
                        </div>
                        {entry.description && (
                          <div className="dsh-cfg-desc">{entry.description}</div>
                        )}
                        <a
                          href={entry.repository_url}
                          target="_blank"
                          rel="noreferrer"
                          className="dsh-cfg-repo-link font-mono"
                        >
                          <span>{entry.repo}</span>
                          <ExternalLink size={11} />
                        </a>
                      </div>

                      <div className="dsh-cfg-actions">
                        {installed ? (
                          <span className="dsh-cfg-tag dsh-cfg-tag--accent">已安装</span>
                        ) : (
                          <button
                            type="button"
                            disabled={installing || installingSkillKey !== null}
                            onClick={() => void handleInstallSkillEntry(entry)}
                            className="dsh-cfg-btn-sm dsh-cfg-btn--primary"
                          >
                            {installing ? '安装中...' : '安装'}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
