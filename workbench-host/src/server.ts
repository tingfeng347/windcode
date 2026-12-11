import { createServer, type Server } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createWindcodeHostBridge, type WindcodeBridgeOptions, type WindcodeHostBridge } from './bridge.ts'
import { apply } from './plugin.ts'

export interface StartWorkbenchHostOptions extends WindcodeBridgeOptions {
  host?: string
  port?: number
}

export interface StartedWorkbenchHost {
  server: Server
  host: string
  port: number
  url: string
  bridge: WindcodeHostBridge
  close(): Promise<void>
}

export async function startWorkbenchHostServer(
  options: StartWorkbenchHostOptions = {},
): Promise<StartedWorkbenchHost> {
  const host = options.host ?? '127.0.0.1'
  const port = options.port ?? 8766
  const bridge = createWindcodeHostBridge(options)
  apply(bridge.ctx)

  const server = createServer((req, res) => {
    void bridge.handleRequest(req, res).catch(error => {
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, error: { code: 'internal', message: String(error) } }))
      }
    })
  })

  server.on('upgrade', (req, socket, head) => {
    void bridge.handleUpgrade(req, socket, head).catch(() => {
      socket.destroy()
    })
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      server.removeListener('error', reject)
      resolve()
    })
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to determine workbench host listening port')
  }
  const actualPort = address.port
  const url = `http://${host}:${actualPort}`

  const close = async () => {
    bridge.dispose()
    await new Promise<void>(resolve => {
      server.closeAllConnections?.()
      server.close(() => resolve())
    })
  }

  return { server, host, port: actualPort, url, bridge, close }
}

function parseCliArgs(argv: string[]): StartWorkbenchHostOptions {
  const opts: StartWorkbenchHostOptions = {
    host: process.env.WINDCODE_WORKBENCH_HOST || '127.0.0.1',
    port: Number(process.env.WINDCODE_WORKBENCH_PORT || '8766'),
    harnessUrl: process.env.WINDCODE_HARNESS_URL,
    defaultCwd: process.env.WINDCODE_WORKSPACE || process.cwd(),
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const next = argv[i + 1]
    if (arg === '--host' && next) {
      opts.host = next
      i += 1
    } else if (arg === '--port' && next) {
      opts.port = Number(next)
      i += 1
    } else if (arg === '--harness-url' && next) {
      opts.harnessUrl = next
      i += 1
    } else if (arg === '--workspace' && next) {
      opts.defaultCwd = path.resolve(next)
      i += 1
    }
  }
  return opts
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isEntrypoint) {
  const opts = parseCliArgs(process.argv.slice(2))
  const started = await startWorkbenchHostServer(opts)
  console.log(`Windcode Workbench Host listening on ${started.url}`)
  const shutdown = () => {
    void started.close().finally(() => process.exit(0))
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
