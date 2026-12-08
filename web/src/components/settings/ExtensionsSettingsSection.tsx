import { useState, type FormEvent } from 'react'
import { Globe, Plus, Puzzle, Sparkles, Terminal, X } from 'lucide-react'
import { api, jsonBody } from '@/api/client'
import type { ExtensionRecord } from '@/types'
import { SettingsSegmentedControl, SettingsSwitch } from './SettingsPrimitives'

interface ExtensionsSettingsSectionProps {
  workspaceId: string
  mcpServers: Record<string, Record<string, unknown>>
  mcpStates: Record<string, string>
  extensions: ExtensionRecord[]
  onFetchMcp: (workspaceId: string) => Promise<void>
  onProbeMcp: (workspaceId: string, serverId: string) => Promise<string>
  onDeleteMcp: (workspaceId: string, serverId: string) => Promise<void>
  onToggleExtension: (workspaceId: string, capabilityId: string, enabled: boolean) => Promise<void>
  onTrustExtension: (workspaceId: string, capabilityId: string, trusted: boolean) => Promise<void>
  pushToast: (message: string, kind?: 'info' | 'success' | 'error') => void
}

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
  onProbeMcp,
  onDeleteMcp,
  onToggleExtension,
  onTrustExtension,
  pushToast,
}: ExtensionsSettingsSectionProps) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [addingNew, setAddingNew] = useState(false)
  const [draft, setDraft] = useState<McpDraft>(() => emptyMcpDraft())
  const [problems, setProblems] = useState<string[]>([])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [probeStateById, setProbeStateById] = useState<Record<string, string>>({})

  const serverEntries = Object.entries(mcpServers)
  const existingIds = serverEntries.map(([id]) => id)
  const isEditing = editingId !== null
  const showForm = addingNew || isEditing

  const openAddForm = () => {
    setEditingId(null)
    setAddingNew(true)
    setDraft(emptyMcpDraft())
    setProblems([])
    setConfirmDelete(false)
  }

  const openEditForm = (id: string, cfg: Record<string, unknown>) => {
    setAddingNew(false)
    setEditingId(id)
    setDraft(draftFromConfig(id, cfg))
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
      pushToast(err instanceof Error ? err.message : String(err), 'error')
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
      pushToast(err instanceof Error ? err.message : String(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const renderMcpForm = (formTitle: string, serverId: string | null) => (
    <form noValidate onSubmit={e => void handleSave(e)} className="dsh-cfg-editor">
      <div className="dsh-cfg-editor-head">
        <h4 className="dsh-cfg-editor-title">{formTitle}</h4>
      </div>

      <div className="dsh-cfg-field-pair">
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

      <details className="dsh-cfg-fold">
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
      {/* Part 1: MCP Servers */}
      <div className="dsh-cfg-group">
        <div className="dsh-cfg-group-head">
          <h3 className="dsh-cfg-group-title">MCP 服务器</h3>
          <span className="dsh-cfg-group-meta">
            关闭的服务器不会建立连接、参与工具检索或进入系统提示词
          </span>
        </div>

        {serverEntries.length === 0 && !addingNew && (
          <p className="dsh-cfg-empty">尚未配置 MCP 服务器，点击下方按钮接入本地或远程工具服务。</p>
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
          <h3 className="dsh-cfg-group-title">Skills 与插件</h3>
          <span className="dsh-cfg-group-meta">{extensions.length} 项</span>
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
                          onClick={() => void onTrustExtension(workspaceId, ext.capability_id, true)}
                          className="dsh-cfg-btn-sm dsh-cfg-btn--outline"
                        >
                          信任
                        </button>
                      )}
                      <SettingsSwitch
                        label={`启用 ${ext.public_name}`}
                        checked={ext.enabled}
                        onChange={val => void onToggleExtension(workspaceId, ext.capability_id, val)}
                      />
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
