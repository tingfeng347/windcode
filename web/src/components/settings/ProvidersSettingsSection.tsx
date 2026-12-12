import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, Plus } from 'lucide-react'
import { api, jsonBody } from '@/api/client'
import type { ProviderItem, ProviderProtocol } from '@/types'
import { SettingsSegmentedControl } from './SettingsPrimitives'

interface ProvidersSettingsSectionProps {
  workspaceId: string | null
  providers: ProviderItem[]
  fallbackChain: string[]
  onRefresh: () => Promise<void>
  pushToast: (message: string, kind?: 'info' | 'success' | 'error') => void
}

interface ProviderPreset {
  id: string
  label: string
  alias: string
  protocol: ProviderProtocol
  model: string
  base_url: string
  api_key_env: string
}

const PROVIDER_PRESETS: ReadonlyArray<ProviderPreset> = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    alias: 'deepseek',
    protocol: 'openai_compatible',
    model: 'deepseek-chat',
    base_url: 'https://api.deepseek.com/v1',
    api_key_env: 'DEEPSEEK_API_KEY',
  },
  {
    id: 'claude',
    label: 'Anthropic Claude',
    alias: 'claude',
    protocol: 'anthropic_messages',
    model: 'claude-sonnet-4-20250514',
    base_url: 'https://api.anthropic.com',
    api_key_env: 'ANTHROPIC_API_KEY',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    alias: 'openai',
    protocol: 'openai_responses',
    model: 'gpt-5',
    base_url: 'https://api.openai.com/v1',
    api_key_env: 'OPENAI_API_KEY',
  },
  {
    id: 'google',
    label: 'Google Gemini',
    alias: 'google',
    protocol: 'openai_compatible',
    model: 'gemini-2.5-pro',
    base_url: 'https://generativelanguage.googleapis.com/v1beta/openai',
    api_key_env: 'GEMINI_API_KEY',
  },
  {
    id: 'moonshotai',
    label: 'Moonshot AI',
    alias: 'moonshotai',
    protocol: 'openai_compatible',
    model: 'kimi-k2-0905-preview',
    base_url: 'https://api.moonshot.ai/v1',
    api_key_env: 'MOONSHOT_API_KEY',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    alias: 'openrouter',
    protocol: 'openai_compatible',
    model: 'anthropic/claude-sonnet-4',
    base_url: 'https://openrouter.ai/api/v1',
    api_key_env: 'OPENROUTER_API_KEY',
  },
  {
    id: 'siliconflow',
    label: 'SiliconFlow',
    alias: 'siliconflow',
    protocol: 'openai_compatible',
    model: 'deepseek-ai/DeepSeek-V3',
    base_url: 'https://api.siliconflow.com/v1',
    api_key_env: 'SILICONFLOW_API_KEY',
  },
  {
    id: 'zhipuai',
    label: '智谱 AI',
    alias: 'zhipuai',
    protocol: 'openai_compatible',
    model: 'glm-4.5',
    base_url: 'https://open.bigmodel.cn/api/paas/v4',
    api_key_env: 'ZHIPU_API_KEY',
  },
  {
    id: 'alibaba',
    label: '阿里云百炼',
    alias: 'alibaba',
    protocol: 'openai_compatible',
    model: 'qwen3-coder-plus',
    base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    api_key_env: 'DASHSCOPE_API_KEY',
  },
  {
    id: 'groq',
    label: 'Groq',
    alias: 'groq',
    protocol: 'openai_compatible',
    model: 'llama-3.3-70b-versatile',
    base_url: 'https://api.groq.com/openai/v1',
    api_key_env: 'GROQ_API_KEY',
  },
  {
    id: 'mistral',
    label: 'Mistral',
    alias: 'mistral',
    protocol: 'openai_compatible',
    model: 'devstral-small-latest',
    base_url: 'https://api.mistral.ai/v1',
    api_key_env: 'MISTRAL_API_KEY',
  },
  {
    id: 'xai',
    label: 'xAI',
    alias: 'xai',
    protocol: 'openai_compatible',
    model: 'grok-code-fast-1',
    base_url: 'https://api.x.ai/v1',
    api_key_env: 'XAI_API_KEY',
  },
  {
    id: 'ollama',
    label: 'Ollama 本地',
    alias: 'ollama',
    protocol: 'openai_compatible',
    model: 'qwen2.5-coder:32b',
    base_url: 'http://127.0.0.1:11434/v1',
    api_key_env: 'OLLAMA_API_KEY',
  },
]

const PROTOCOL_LABELS: Record<ProviderProtocol, string> = {
  anthropic_messages: 'Anthropic Messages',
  openai_responses: 'OpenAI Responses',
  openai_compatible: 'OpenAI 兼容',
}

interface ProviderDraft {
  alias: string
  protocol: ProviderProtocol
  model: string
  baseUrl: string
  apiKeyEnv: string
  secret: string
  providerId: string | null
}

function emptyCatalogDraft(preset: ProviderPreset = PROVIDER_PRESETS[0]!): ProviderDraft {
  return {
    alias: preset.alias,
    protocol: preset.protocol,
    model: preset.model,
    baseUrl: preset.base_url,
    apiKeyEnv: preset.api_key_env,
    secret: '',
    providerId: preset.id,
  }
}

function emptyCustomDraft(): ProviderDraft {
  return {
    alias: '',
    protocol: 'openai_compatible',
    model: '',
    baseUrl: '',
    apiKeyEnv: '',
    secret: '',
    providerId: null,
  }
}

function draftFromItem(item: ProviderItem): ProviderDraft {
  return {
    alias: item.alias,
    protocol: item.provider.protocol,
    model: item.provider.model,
    baseUrl: item.provider.base_url ?? '',
    apiKeyEnv: item.provider.api_key_env ?? '',
    secret: '',
    providerId: item.provider.provider_id ?? null,
  }
}

function validateProviderDraft(draft: ProviderDraft, isEdit: boolean): string | null {
  if (!isEdit && !draft.alias.trim()) return '请填写提供商别名（如 deepseek、claude）'
  if (!draft.model.trim()) return '请填写默认模型 ID'
  if (draft.protocol === 'openai_compatible' && !draft.baseUrl.trim()) {
    return 'OpenAI 兼容协议需要填写 Base URL'
  }
  return null
}

function ApiKeyInput({
  value,
  placeholder,
  disabled,
  ariaLabel,
  onChange,
}: {
  value: string
  placeholder: string
  disabled?: boolean
  ariaLabel: string
  onChange: (value: string) => void
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="dsh-cfg-key-wrap">
      <input
        type={visible ? 'text' : 'password'}
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        disabled={disabled}
        onChange={e => onChange(e.target.value)}
        className="dsh-cfg-input dsh-cfg-input--mono"
      />
      <button
        type="button"
        aria-label={visible ? '隐藏密钥' : '显示密钥'}
        onClick={() => setVisible(v => !v)}
        disabled={disabled}
        className="dsh-cfg-key-toggle"
      >
        {visible ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
    </div>
  )
}

function formatHost(baseUrl?: string | null): string | null {
  if (!baseUrl) return null
  try {
    return new URL(baseUrl).host
  } catch {
    return baseUrl
  }
}

export function ProvidersSettingsSection({
  workspaceId,
  providers,
  fallbackChain,
  onRefresh,
  pushToast,
}: ProvidersSettingsSectionProps) {
  const [editingAlias, setEditingAlias] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState<ProviderDraft | null>(null)
  const [confirmDeleteAlias, setConfirmDeleteAlias] = useState<string | null>(null)

  const [addOpen, setAddOpen] = useState(false)
  const [dismissedSetup, setDismissedSetup] = useState(false)
  const [addMode, setAddMode] = useState<'catalog' | 'custom'>('catalog')
  const [selectedPresetId, setSelectedPresetId] = useState<string>(PROVIDER_PRESETS[0]!.id)
  const [catalogDraft, setCatalogDraft] = useState<ProviderDraft>(() => emptyCatalogDraft())
  const [customDraft, setCustomDraft] = useState<ProviderDraft>(() => emptyCustomDraft())

  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [probeFeedback, setProbeFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  const showAddCard = addOpen || (providers.length === 0 && !dismissedSetup && editingAlias === null)

  const runProbe = async (draft: ProviderDraft) => {
    if (!workspaceId) return
    const err = validateProviderDraft(draft, false)
    if (err) {
      setFormError(err)
      return
    }
    setBusy(true)
    setFormError(null)
    setProbeFeedback(null)
    try {
      const res = await api<{
        model_ids?: string[]
        status?: string
        message?: string
        health?: { status?: string; diagnostic?: string | null }
      }>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/providers/probe`,
        jsonBody('POST', {
          alias: draft.alias.trim(),
          protocol: draft.protocol,
          model: draft.model.trim(),
          provider_id: draft.providerId,
          base_url: draft.baseUrl.trim() || null,
          api_key_env: draft.apiKeyEnv.trim() || null,
          secret: draft.secret.trim() || null,
        }),
      )
      const status = res.health?.status ?? res.status ?? 'unknown'
      const diagnostic = res.health?.diagnostic ?? res.message
      const modelCount = res.model_ids?.length
      const summary = diagnostic
        ? diagnostic
        : modelCount !== undefined
          ? `连通成功，检测到 ${modelCount} 个模型`
          : '连通性检查完成'
      const ok = status === 'ready'
      setProbeFeedback({ ok, text: summary })
      pushToast(`${status}: ${summary}`, ok ? 'success' : 'error')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setProbeFeedback({ ok: false, text: msg })
      pushToast(msg, 'error')
    } finally {
      setBusy(false)
    }
  }

  const submitDraft = async (
    draft: ProviderDraft,
    { isEdit, targetAlias }: { isEdit: boolean; targetAlias?: string },
  ) => {
    if (!workspaceId) return
    const err = validateProviderDraft(draft, isEdit)
    if (err) {
      setFormError(err)
      return
    }
    const finalAlias = (isEdit && targetAlias ? targetAlias : draft.alias).trim()
    setBusy(true)
    setFormError(null)
    setProbeFeedback(null)
    try {
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/providers/${encodeURIComponent(finalAlias)}`,
        jsonBody('PUT', {
          alias: finalAlias,
          protocol: draft.protocol,
          model: draft.model.trim(),
          provider_id: draft.providerId,
          base_url: draft.baseUrl.trim() || null,
          api_key_env: draft.apiKeyEnv.trim() || null,
          secret: draft.secret.trim() || null,
          ...(isEdit ? { editing_alias: finalAlias } : {}),
        }),
      )
      await onRefresh()
      if (isEdit) {
        setEditingAlias(null)
        setEditDraft(null)
      } else {
        setAddOpen(false)
        setDismissedSetup(true)
        setCatalogDraft(emptyCatalogDraft(PROVIDER_PRESETS.find(p => p.id === selectedPresetId)))
        setCustomDraft(emptyCustomDraft())
      }
      pushToast(`已保存模型提供商 ${finalAlias}`, 'success')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setFormError(msg)
      pushToast(msg, 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleSetDefault = async (alias: string) => {
    if (!workspaceId) return
    setBusy(true)
    try {
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/providers/${encodeURIComponent(alias)}/default`,
        jsonBody('POST'),
      )
      await onRefresh()
    } catch (e) {
      pushToast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (alias: string) => {
    if (!workspaceId) return
    setBusy(true)
    try {
      await api(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/providers/${encodeURIComponent(alias)}`,
        jsonBody('DELETE'),
      )
      setConfirmDeleteAlias(null)
      if (editingAlias === alias) {
        setEditingAlias(null)
        setEditDraft(null)
      }
      await onRefresh()
      pushToast(`已移除 ${alias}`, 'info')
    } catch (e) {
      pushToast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const activeAddDraft = addMode === 'catalog' ? catalogDraft : customDraft

  const handlePresetChange = (presetId: string) => {
    setSelectedPresetId(presetId)
    const preset = PROVIDER_PRESETS.find(p => p.id === presetId) ?? PROVIDER_PRESETS[0]!
    setCatalogDraft(emptyCatalogDraft(preset))
    setFormError(null)
    setProbeFeedback(null)
  }

  return (
    <div className="dsh-cfg-section">
      <p className="dsh-cfg-intro">
        管理模型接入与 API 凭据。密钥保存在本机独立凭据存储中，不会写入项目配置或提交到仓库。
      </p>

      {fallbackChain.length > 0 && (
        <div className="dsh-cfg-banner">
          <span>故障转移链：</span>
          <span className="font-mono">{fallbackChain.join(' → ')}</span>
        </div>
      )}

      {providers.length > 0 && (
        <div className="dsh-cfg-group">
          <div className="dsh-cfg-group-head">
            <h3 className="dsh-cfg-group-title">已配置的模型提供商</h3>
            <span className="dsh-cfg-group-meta">{providers.length} 项</span>
          </div>
          <ul className="dsh-cfg-rows">
            {providers.map(p => {
              const isOpen = editingAlias === p.alias && editDraft !== null
              const status = p.status ?? p.health?.status ?? 'disconnected'
              const isReady = status === 'ready'
              const diagnostic = p.diagnostic ?? p.health?.diagnostic
              const host = formatHost(p.provider.base_url)
              const hasStoredKey =
                Boolean(p.credential_source) || Boolean(p.environment_set) || isReady

              return (
                <li
                  key={p.alias}
                  className={isOpen ? 'dsh-cfg-row-card--open' : 'dsh-cfg-row-card'}
                >
                  <div className="dsh-cfg-row-head">
                    <div className="dsh-cfg-row-main">
                      <div className="dsh-cfg-identity">
                        <span className="dsh-cfg-title">{p.alias}</span>
                        {p.is_default && (
                          <span className="dsh-cfg-tag dsh-cfg-tag--accent">默认</span>
                        )}
                        <span className="dsh-cfg-tag">
                          {PROTOCOL_LABELS[p.provider.protocol] ?? p.provider.protocol}
                        </span>
                        <span
                          className={`dsh-cfg-status-inline ${isReady ? '' : 'dsh-cfg-status-inline--err'}`}
                          title={diagnostic ?? status}
                        >
                          <span
                            className={`dsh-cfg-dot ${isReady ? 'dsh-cfg-dot--ok' : 'dsh-cfg-dot--err'}`}
                            aria-hidden="true"
                          />
                          <span>{status}</span>
                        </span>
                      </div>
                      <div className="dsh-cfg-meta font-mono">
                        {p.provider.model}
                        {host ? ` · ${host}` : ''}
                      </div>
                    </div>

                    <div className="dsh-cfg-actions">
                      {!p.is_default && !isOpen && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSetDefault(p.alias)}
                          className="dsh-cfg-btn-sm dsh-cfg-btn--outline"
                        >
                          设为默认
                        </button>
                      )}
                      {!isOpen && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setAddOpen(false)
                            setConfirmDeleteAlias(null)
                            setFormError(null)
                            setProbeFeedback(null)
                            setEditingAlias(p.alias)
                            setEditDraft(draftFromItem(p))
                          }}
                          className="dsh-cfg-btn-sm dsh-cfg-btn--outline"
                        >
                          编辑
                        </button>
                      )}
                      {confirmDeleteAlias === p.alias ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteAlias(null)}
                            className="dsh-cfg-btn-sm dsh-cfg-btn--outline"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDelete(p.alias)}
                            className="dsh-cfg-btn-sm dsh-cfg-btn--danger-solid"
                          >
                            确认移除
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`移除 Provider ${p.alias}`}
                          onClick={() => setConfirmDeleteAlias(p.alias)}
                          className="dsh-cfg-btn-sm dsh-cfg-btn--danger"
                        >
                          移除
                        </button>
                      )}
                    </div>
                  </div>

                  {diagnostic && !isReady && !isOpen && (
                    <p className="dsh-cfg-error">{diagnostic}</p>
                  )}

                  {isOpen && editDraft && (
                    <form
                      noValidate
                      className="dsh-cfg-editor"
                      onSubmit={(e: FormEvent) => {
                        e.preventDefault()
                        void submitDraft(editDraft, { isEdit: true, targetAlias: p.alias })
                      }}
                    >
                      <div className="dsh-cfg-field-pair">
                        <label className="dsh-cfg-field">
                          <span className="dsh-cfg-label">模型 ID</span>
                          <input
                            value={editDraft.model}
                            onChange={e => setEditDraft({ ...editDraft, model: e.target.value })}
                            placeholder="deepseek-chat"
                            className="dsh-cfg-input dsh-cfg-input--mono"
                          />
                        </label>
                        <div className="dsh-cfg-field">
                          <span className="dsh-cfg-label">API Key</span>
                          <ApiKeyInput
                            ariaLabel="API Key"
                            value={editDraft.secret}
                            placeholder={hasStoredKey ? '留空保持已有凭据' : 'sk-...'}
                            disabled={busy}
                            onChange={secret => setEditDraft({ ...editDraft, secret })}
                          />
                        </div>
                      </div>

                      <details className="dsh-cfg-fold">
                        <summary>高级设置</summary>
                        <div className="dsh-cfg-fold-body">
                          <div className="dsh-cfg-field-pair">
                            <label className="dsh-cfg-field">
                              <span className="dsh-cfg-label">协议</span>
                              <select
                                value={editDraft.protocol}
                                onChange={e =>
                                  setEditDraft({
                                    ...editDraft,
                                    protocol: e.target.value as ProviderProtocol,
                                  })
                                }
                                className="dsh-cfg-input"
                              >
                                <option value="openai_compatible">OpenAI 兼容</option>
                                <option value="anthropic_messages">Anthropic Messages</option>
                                <option value="openai_responses">OpenAI Responses</option>
                              </select>
                            </label>
                            <label className="dsh-cfg-field">
                              <span className="dsh-cfg-label">环境变量名（可选）</span>
                              <input
                                value={editDraft.apiKeyEnv}
                                onChange={e =>
                                  setEditDraft({ ...editDraft, apiKeyEnv: e.target.value })
                                }
                                placeholder="DEEPSEEK_API_KEY"
                                className="dsh-cfg-input dsh-cfg-input--mono"
                              />
                            </label>
                          </div>
                          <label className="dsh-cfg-field">
                            <span className="dsh-cfg-label">Base URL</span>
                            <input
                              value={editDraft.baseUrl}
                              onChange={e =>
                                setEditDraft({ ...editDraft, baseUrl: e.target.value })
                              }
                              placeholder="https://api.deepseek.com/v1"
                              className="dsh-cfg-input dsh-cfg-input--mono"
                            />
                          </label>
                        </div>
                      </details>

                      {(formError || probeFeedback) && (
                        <div>
                          {formError && (
                            <p className="dsh-cfg-error" role="alert">
                              {formError}
                            </p>
                          )}
                          {probeFeedback && (
                            <p className={probeFeedback.ok ? 'dsh-cfg-ok' : 'dsh-cfg-error'}>
                              {probeFeedback.text}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="dsh-cfg-footer">
                        <div className="dsh-cfg-footer-start">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runProbe(editDraft)}
                            className="dsh-cfg-btn dsh-cfg-btn--outline"
                          >
                            测试连通性
                          </button>
                        </div>
                        <div className="dsh-cfg-footer-end">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setEditingAlias(null)
                              setEditDraft(null)
                              setFormError(null)
                              setProbeFeedback(null)
                            }}
                            className="dsh-cfg-btn dsh-cfg-btn--outline"
                          >
                            取消
                          </button>
                          <button
                            type="submit"
                            disabled={busy}
                            className="dsh-cfg-btn dsh-cfg-btn--primary"
                          >
                            保存
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {showAddCard ? (
        <div className="dsh-cfg-add-card">
          <div className="dsh-cfg-editor-head">
            <SettingsSegmentedControl
              id="provider-add-mode"
              label="添加方式"
              value={addMode}
              disabled={busy}
              options={[
                { value: 'catalog', label: '预设目录' },
                { value: 'custom', label: '自定义接入' },
              ]}
              onChange={next => {
                setAddMode(next)
                setFormError(null)
                setProbeFeedback(null)
              }}
            />
          </div>
          <p className="dsh-cfg-hint">
            {addMode === 'catalog'
              ? '选择内置模型提供商并填入模型 ID 与 API Key 即可快速启用。'
              : '接入自建网关、代理或兼容 OpenAI / Anthropic / Responses 协议的自定义端点。'}
          </p>

          <form
            noValidate
            className="dsh-cfg-editor"
            onSubmit={(e: FormEvent) => {
              e.preventDefault()
              void submitDraft(activeAddDraft, { isEdit: false })
            }}
          >
            {addMode === 'catalog' ? (
              <>
                <label className="dsh-cfg-field">
                  <span className="dsh-cfg-label">提供商</span>
                  <select
                    aria-label="提供商"
                    value={selectedPresetId}
                    onChange={e => handlePresetChange(e.target.value)}
                    className="dsh-cfg-input"
                  >
                    {PROVIDER_PRESETS.map(preset => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="dsh-cfg-field-pair">
                  <label className="dsh-cfg-field">
                    <span className="dsh-cfg-label">模型 ID</span>
                    <input
                      value={catalogDraft.model}
                      onChange={e =>
                        setCatalogDraft({ ...catalogDraft, model: e.target.value })
                      }
                      placeholder="deepseek-chat"
                      className="dsh-cfg-input dsh-cfg-input--mono"
                    />
                  </label>
                  <div className="dsh-cfg-field">
                    <span className="dsh-cfg-label">API Key</span>
                    <ApiKeyInput
                      ariaLabel="API Key"
                      value={catalogDraft.secret}
                      placeholder="sk-..."
                      disabled={busy}
                      onChange={secret => setCatalogDraft({ ...catalogDraft, secret })}
                    />
                  </div>
                </div>

                <details className="dsh-cfg-fold">
                  <summary>高级设置</summary>
                  <div className="dsh-cfg-fold-body">
                    <div className="dsh-cfg-field-pair">
                      <label className="dsh-cfg-field">
                        <span className="dsh-cfg-label">配置别名</span>
                        <input
                          value={catalogDraft.alias}
                          onChange={e =>
                            setCatalogDraft({ ...catalogDraft, alias: e.target.value })
                          }
                          placeholder="deepseek"
                          className="dsh-cfg-input dsh-cfg-input--mono"
                        />
                      </label>
                      <label className="dsh-cfg-field">
                        <span className="dsh-cfg-label">环境变量名</span>
                        <input
                          value={catalogDraft.apiKeyEnv}
                          onChange={e =>
                            setCatalogDraft({ ...catalogDraft, apiKeyEnv: e.target.value })
                          }
                          placeholder="DEEPSEEK_API_KEY"
                          className="dsh-cfg-input dsh-cfg-input--mono"
                        />
                      </label>
                    </div>
                    <label className="dsh-cfg-field">
                      <span className="dsh-cfg-label">Base URL</span>
                      <input
                        value={catalogDraft.baseUrl}
                        onChange={e =>
                          setCatalogDraft({ ...catalogDraft, baseUrl: e.target.value })
                        }
                        placeholder="https://..."
                        className="dsh-cfg-input dsh-cfg-input--mono"
                      />
                    </label>
                  </div>
                </details>
              </>
            ) : (
              <>
                <div className="dsh-cfg-field-pair">
                  <label className="dsh-cfg-field">
                    <span className="dsh-cfg-label">配置别名</span>
                    <input
                      value={customDraft.alias}
                      onChange={e => setCustomDraft({ ...customDraft, alias: e.target.value })}
                      placeholder="acme-gateway"
                      className="dsh-cfg-input dsh-cfg-input--mono"
                    />
                  </label>
                  <label className="dsh-cfg-field">
                    <span className="dsh-cfg-label">协议</span>
                    <select
                      aria-label="协议"
                      value={customDraft.protocol}
                      onChange={e =>
                        setCustomDraft({
                          ...customDraft,
                          protocol: e.target.value as ProviderProtocol,
                        })
                      }
                      className="dsh-cfg-input"
                    >
                      <option value="openai_compatible">OpenAI 兼容</option>
                      <option value="anthropic_messages">Anthropic Messages</option>
                      <option value="openai_responses">OpenAI Responses</option>
                    </select>
                  </label>
                </div>

                <div className="dsh-cfg-field-pair">
                  <label className="dsh-cfg-field">
                    <span className="dsh-cfg-label">模型 ID</span>
                    <input
                      value={customDraft.model}
                      onChange={e => setCustomDraft({ ...customDraft, model: e.target.value })}
                      placeholder="your-model-id"
                      className="dsh-cfg-input dsh-cfg-input--mono"
                    />
                  </label>
                  <label className="dsh-cfg-field">
                    <span className="dsh-cfg-label">Base URL</span>
                    <input
                      value={customDraft.baseUrl}
                      onChange={e => setCustomDraft({ ...customDraft, baseUrl: e.target.value })}
                      placeholder="https://example.com/v1"
                      className="dsh-cfg-input dsh-cfg-input--mono"
                    />
                  </label>
                </div>

                <div className="dsh-cfg-field-pair">
                  <div className="dsh-cfg-field">
                    <span className="dsh-cfg-label">API Key</span>
                    <ApiKeyInput
                      ariaLabel="API Key"
                      value={customDraft.secret}
                      placeholder="sk-..."
                      disabled={busy}
                      onChange={secret => setCustomDraft({ ...customDraft, secret })}
                    />
                  </div>
                  <label className="dsh-cfg-field">
                    <span className="dsh-cfg-label">环境变量名（可选）</span>
                    <input
                      value={customDraft.apiKeyEnv}
                      onChange={e =>
                        setCustomDraft({ ...customDraft, apiKeyEnv: e.target.value })
                      }
                      placeholder="MODEL_API_KEY"
                      className="dsh-cfg-input dsh-cfg-input--mono"
                    />
                  </label>
                </div>
              </>
            )}

            {(formError || probeFeedback) && (
              <div>
                {formError && (
                  <p className="dsh-cfg-error" role="alert">
                    {formError}
                  </p>
                )}
                {probeFeedback && (
                  <p className={probeFeedback.ok ? 'dsh-cfg-ok' : 'dsh-cfg-error'}>
                    {probeFeedback.text}
                  </p>
                )}
              </div>
            )}

            <div className="dsh-cfg-footer">
              <div className="dsh-cfg-footer-start">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runProbe(activeAddDraft)}
                  className="dsh-cfg-btn dsh-cfg-btn--outline"
                >
                  测试连通性
                </button>
              </div>
              <div className="dsh-cfg-footer-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAddOpen(false)
                    setDismissedSetup(true)
                    setFormError(null)
                    setProbeFeedback(null)
                  }}
                  className="dsh-cfg-btn dsh-cfg-btn--outline"
                >
                  取消
                </button>
                <button type="submit" disabled={busy} className="dsh-cfg-btn dsh-cfg-btn--primary">
                  添加提供商
                </button>
              </div>
            </div>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setEditingAlias(null)
            setEditDraft(null)
            setFormError(null)
            setProbeFeedback(null)
            setAddOpen(true)
          }}
          className="dsh-cfg-add-trigger"
        >
          <Plus size={15} />
          <span>添加模型提供商</span>
        </button>
      )}
    </div>
  )
}
