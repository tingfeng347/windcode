export type PermissionMode = 'plan' | 'default' | 'accept_edits' | 'full_access'
export type ProviderProtocol = 'anthropic_messages' | 'openai_compatible' | 'openai_responses'

export interface Workspace {
  id: string
  name: string
  path: string
}

export interface GitWorktreeInfo {
  path: string
  branch?: string
}

export interface GitInfo {
  is_git: boolean
  branch: string | null
  dirty_count: number
  branches: string[]
  worktrees: GitWorktreeInfo[]
}

export interface GitChangeItem {
  path: string
  status: string
  additions: number
  deletions: number
}

export interface GitDiffPayload {
  path: string
  binary: boolean
  old_text: string
  new_text: string
}

export interface FileTreeNode {
  name: string
  path: string
  kind: 'dir' | 'file'
  size: number | null
}

export interface FileContentPayload {
  path: string
  size: number
  truncated: boolean
  binary: boolean
  content: string
}

export interface ProviderConfig {
  protocol: ProviderProtocol
  model: string
  provider_id?: string | null
  api_key_env?: string | null
  credential_id?: string | null
  base_url?: string | null
}

export interface ProviderHealth {
  alias: string
  status: string
  message?: string
  detail?: string
  diagnostic?: string | null
}

export interface ProviderItem {
  alias: string
  provider: ProviderConfig
  status?: string
  is_default: boolean
  credential_source?: string | null
  environment_set?: boolean
  loaded_model_count?: number
  diagnostic?: string | null
  health?: ProviderHealth
}

export interface Bootstrap {
  version: string
  workspace: Workspace
  workspaces: Workspace[]
  permission_mode: PermissionMode
  providers: ProviderItem[]
  primary_provider: string | null
  fallback_chain: string[]
  model_ready: boolean
  mcp_status: {
    total?: number
    loaded?: number
    ready_servers?: string[]
    failed_servers?: string[] | Record<string, string>
    lazy?: number
  }
  skill_roots: string[]
}

export interface SlashCommand {
  name: string
  description: string
  target: string | null
}

export interface SessionMeta {
  session_id: string
  summary: string
  created_at: string
  updated_at: string
  status: string
  runtime_status?: string
  record_count?: number
}

export interface SessionRecord {
  record_id: string
  parent_id: string | null
  record_type: string
  created_at: string
  payload: Record<string, unknown>
}

export type ContextCategory = 'system' | 'tools' | 'skills' | 'memory' | 'tool_results' | 'conversation'

export interface ContextEntry {
  category: ContextCategory
  label: string
  tokens: number
  count: number
}

export interface ContextUsage {
  session_id?: string
  used_tokens: number
  max_tokens: number
  cached_tokens: number
  message_count: number
  compaction_stage: string
  reserved_output_tokens?: number
  prompt_tokens?: number | null
  entries?: ContextEntry[]
}

export interface QueuedPrompt {
  id: string
  prompt: string
  model?: string | null
  permission_mode?: string | null
}

export interface SubagentSnapshot {
  subagent_id: string
  task_name: string
  role: string
  kind: string
  status: string
  branch: string | null
  tool_calls: number
  usage: {
    input_tokens: number
    output_tokens: number
    cache_read_tokens: number
    cache_write_tokens: number
  }
  recent_activities: string[]
  error_message: string | null
}

export interface SessionStateSnapshot {
  session_id: string
  status: string
  run_id: string | null
  permission_mode: PermissionMode
  pending_approvals: Record<string, unknown>[]
  pending_questions: Record<string, unknown>[]
  pending_plans: Record<string, unknown>[]
  context_usage: ContextUsage | null
  active_subagents: SubagentSnapshot[]
  queued_prompts: QueuedPrompt[]
}

export interface ToolCallItem {
  id: string
  type: 'tool'
  callId: string
  name: string
  arguments: Record<string, unknown>
  status: 'running' | 'done' | 'error'
  progress?: string
  output?: string
  artifactRef?: string | null
  elapsedSeconds?: number
}

export type TranscriptItem =
  | { id: string; recordId?: string; type: 'user'; text: string; createdAt?: string }
  | { id: string; recordId?: string; type: 'assistant'; text: string; streaming?: boolean; createdAt?: string }
  | { id: string; type: 'reasoning'; text: string; streaming?: boolean }
  | ToolCallItem
  | {
      id: string
      type: 'approval'
      requestId: string
      summary: string
      risk: string
      choices: string[]
      toolName?: string
      argumentsSummary?: string
      cwd?: string
      sandboxBackend?: string
    }
  | {
      id: string
      type: 'question'
      requestId: string
      questions: Record<string, unknown>[]
    }
  | {
      id: string
      type: 'plan'
      requestId: string
      title: string
      planMarkdown: string
      recommendedMode: PermissionMode
    }
  | {
      id: string
      type: 'turn_changes'
      files: string[]
      verification: string[]
      status: string
    }
  | { id: string; type: 'notice'; tone: 'info' | 'error'; text: string }

export interface ExtensionRecord {
  capability_id: string
  public_name: string
  kind: string
  scope?: string
  source?: {
    scope?: string
    path?: string
    plugin_id?: string | null
  }
  enabled: boolean
  trusted: boolean
  shadowed?: boolean
  shadowed_by?: string | null
  description?: string
  source_id?: string
}

export interface MemoryRecord {
  memory_id: string
  kind: string
  scope: string
  status: string
  activation: string
  priority: number
  title: string
  summary: string
  body: string
  tags: string[]
  confidence: number
  updated_at: string
}

export interface TraceSummary {
  run_id: string
  session_id: string | null
  status: string
  models: string[]
  providers?: string[]
  event_count: number
  usage: {
    input_tokens: number
    output_tokens: number
    cache_read_tokens: number
    cache_write_tokens: number
  }
  started_at: string | null
  ended_at: string | null
  error_message: string | null
}

export interface RemoteTokenInfo {
  id: string
  name: string
  created_at: string
  last_used_at: string | null
}

export interface RemoteConfigState {
  enabled: boolean
  allowed_origins: string[]
  lan_url: string | null
  tokens: RemoteTokenInfo[]
}

export interface McpCatalogVar {
  name: string
  description: string
  required: boolean
}

export interface McpCatalogEntry {
  id: string
  name: string
  title: string
  description: string
  repository_url: string | null
  source: 'curated' | 'registry'
  category: string
  tags: string[]
  transport: 'stdio' | 'streamable_http'
  package_type: 'npm' | 'pypi' | 'oci' | 'remote'
  package_identifier: string | null
  command: string | null
  args: string[]
  url: string | null
  env_vars: McpCatalogVar[]
  headers: McpCatalogVar[]
  version: string | null
  needs_configuration: boolean
}

export interface McpCatalogResponse {
  items: McpCatalogEntry[]
  query: string
  source: 'all' | 'curated' | 'registry'
  registry_status: 'ok' | 'idle' | 'degraded'
  registry_error: string | null
}

export interface SkillCatalogEntry {
  id: string
  title: string
  description: string
  repo: string
  branch: string | null
  skill_path: string | null
  repository_url: string
  source: 'curated' | 'registry'
  category: string
  tags: string[]
  installs: number | null
}

export interface SkillCatalogResponse {
  items: SkillCatalogEntry[]
  query: string
  source: 'all' | 'curated' | 'registry'
  registry_status: 'ok' | 'idle' | 'degraded'
  registry_error: string | null
}
