import { existsSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'

const workspace = process.cwd()
const harnessPort = Number(process.env.WINDCODE_HARNESS_PORT || '8765')
const workbenchPort = Number(process.env.WINDCODE_WORKBENCH_PORT || '8766')
const harnessUrl = `http://127.0.0.1:${harnessPort}`
const workbenchUrl = `http://127.0.0.1:${workbenchPort}`

const workbenchDist = path.join(workspace, 'workbench-host', 'dist', 'server.mjs')
if (!existsSync(workbenchDist)) {
  const buildRes = spawnSync('pnpm', ['--dir', 'workbench-host', 'build'], {
    cwd: workspace,
    stdio: 'inherit',
  })
  if (buildRes.status !== 0) {
    process.exit(buildRes.status ?? 1)
  }
}

const api = spawn('uv', ['run', 'windcode', 'web', workspace, '--port', String(harnessPort), '--no-open'], {
  cwd: workspace,
  stdio: 'inherit',
})
let workbenchHost
let frontend

let stopping = false
function stop(exitCode = 0) {
  if (stopping) return
  stopping = true
  api.kill('SIGTERM')
  workbenchHost?.kill('SIGTERM')
  frontend?.kill('SIGTERM')
  process.exit(exitCode)
}

async function waitForEndpoint(url, label, child) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) stop(child.exitCode || 1)
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {
      // The server is still starting.
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  console.error(`${label} did not start at ${url}`)
  stop(1)
}

process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
api.on('exit', code => stop(code ?? 1))

await waitForEndpoint(`${harnessUrl}/health`, 'Windcode Python Harness', api)

workbenchHost = spawn(
  process.execPath,
  [
    workbenchDist,
    '--host',
    '127.0.0.1',
    '--port',
    String(workbenchPort),
    '--harness-url',
    harnessUrl,
    '--workspace',
    workspace,
  ],
  { cwd: workspace, stdio: 'inherit' },
)
workbenchHost.on('exit', code => stop(code ?? 1))

await waitForEndpoint(`${workbenchUrl}/dsh-vscode/health`, 'Windcode Workbench Host', workbenchHost)

frontend = spawn('pnpm', ['--dir', 'web', 'dev'], {
  cwd: workspace,
  stdio: 'inherit',
  env: {
    ...process.env,
    WINDCODE_HARNESS_URL: harnessUrl,
    WINDCODE_WORKBENCH_URL: workbenchUrl,
  },
})
frontend.on('exit', code => stop(code ?? 1))
