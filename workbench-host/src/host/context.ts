import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import type { SessionResolveFn, WorkbenchSessionLike } from './llm-types.ts'

export type Session = WorkbenchSessionLike

export interface WorkbenchWebServer {
  register(route: {
    kind: 'exact' | 'prefix'
    path: string
    auth?: 'required'
    handler(req: IncomingMessage, res: ServerResponse): void | Promise<void>
  }): () => void
  registerUpgrade(route: {
    path: string
    auth?: 'required'
    handler(req: IncomingMessage, socket: Duplex, head: Buffer): void | Promise<void>
  }): () => void
}

export interface WorkbenchSessions {
  get(id: string): WorkbenchSessionLike | undefined
}

export interface WorkbenchConnection {
  requestRejection?(req: IncomingMessage): 401 | 403 | undefined
  authorizeAsync?(req: IncomingMessage): Promise<401 | 403 | undefined>
}

export interface DirectoryPickerLike {
  capability(): { kind: string; pick?(signal: AbortSignal): Promise<string | null> }
}

export interface WorkspaceRegistryLike {
  create(path: string, title?: string): Promise<{ id: string; path: string; title: string }>
}

export type HostContext = {
  webServer: WorkbenchWebServer
  sessions: WorkbenchSessions
  connection: WorkbenchConnection
  workingDirectory: { get(session: WorkbenchSessionLike): string }
  effect(callback: () => void | (() => void), label?: string): void
  get(service: string): unknown
  inject?: (
    deps: string[],
    callback: (child: unknown) => void | (() => void),
  ) => { dispose?: () => void | Promise<void> }
  resolveSession?: SessionResolveFn
}
