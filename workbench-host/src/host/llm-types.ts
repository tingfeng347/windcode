import type { IncomingMessage } from 'node:http'

export type LlmModelBadgeTone = 'accent' | 'neutral' | 'success' | 'warning'

export interface LlmModelBadge {
  text: string | { zh?: string; en?: string }
  tone: LlmModelBadgeTone
}

export interface LlmModelInfo {
  id: string
  name: string
  description?: string
  inputModalities?: string[]
  badge?: LlmModelBadge
  reasoning?: {
    efforts: Array<{ id: string }>
  }
}

export interface LlmProviderInfo {
  id: string
  name: string
}

export interface LlmCallConfig {
  provider: string
  model: string
  temperature?: number
  maxTokens?: number
  reasoningEffort?: string
}

export type ConfigureCall = (
  controls: Partial<LlmCallConfig>,
  model: LlmModelInfo,
) => Partial<LlmCallConfig>

export interface GenerateOptions {
  provider: string
  model: string
  system?: string
  messages: Array<{
    role: 'user' | 'assistant' | 'system'
    content: Array<{ type: 'text'; text: string }>
  }>
  temperature?: number
  maxTokens?: number
  reasoningEffort?: string
  signal?: AbortSignal
}

export interface PreparedLlmCall {
  config: LlmCallConfig
  stream(options: GenerateOptions): AsyncIterable<StreamChunk>
}

export type StreamChunk =
  | { type: 'text-delta'; text: string }
  | { type: 'finish'; reason: { kind: 'stop' | 'length' | 'error' | 'aborted'; failure: { message: string } } }

export interface LlmRuntime {
  listProviders(): LlmProviderInfo[]
  listModels(provider: string): Promise<LlmModelInfo[]>
  prepareCall?(config: LlmCallConfig, signal?: AbortSignal, configure?: ConfigureCall): Promise<PreparedLlmCall>
  stream(options: GenerateOptions): AsyncIterable<StreamChunk>
}

export type SessionEventRecord =
  | { seq: number; type: 'turn/start' }
  | { seq: number; type: 'turn/end' }
  | { seq: number; type: 'tool/call'; data: { name: string; callId: string; arguments: unknown } }
  | {
      seq: number
      type: 'tool/result'
      data: {
        message: { toolCallId: string; isError?: boolean }
        meta?: unknown
      }
    }

export interface WorkbenchSessionLike {
  id: string
  seq: number
  cwd?: string
  eventAt(seq: number): SessionEventRecord | undefined
  requestHeader?(): { config?: { provider?: string; model?: string } } | undefined
}

export type SessionResolveFn = (
  sessionId: string,
  req?: IncomingMessage,
) => Promise<void>
