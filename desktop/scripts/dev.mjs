import { spawn, spawnSync } from 'node:child_process'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const desktopDir = path.resolve(__dirname, '..')
const repoRoot = path.resolve(desktopDir, '..')

const pnpmCmd = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
const wbBuildRes = spawnSync(pnpmCmd, ['--dir', path.join(repoRoot, 'workbench-host'), 'build'], {
  cwd: repoRoot,
  stdio: 'inherit',
})
if (wbBuildRes.status !== 0) {
  process.exit(wbBuildRes.status ?? 1)
}

const buildRes = spawnSync('node', [path.join(__dirname, 'build.mjs')], {
  cwd: desktopDir,
  stdio: 'inherit',
})
if (buildRes.status !== 0) {
  process.exit(buildRes.status ?? 1)
}

const devUrl = 'http://127.0.0.1:5173'
const viteProc = spawn(pnpmCmd, ['--dir', path.join(repoRoot, 'web'), 'dev', '--port', '5173', '--strictPort'], {
  cwd: repoRoot,
  stdio: 'inherit',
  env: process.env,
})

function probeOnce(url) {
  return new Promise(resolve => {
    const req = http.get(url, { timeout: 1000 }, res => {
      res.resume()
      resolve(res.statusCode !== undefined && res.statusCode < 500)
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => {
      req.destroy()
      resolve(false)
    })
  })
}

async function waitForVite(timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (viteProc.exitCode !== null) {
      throw new Error(`Vite dev server exited prematurely (code=${viteProc.exitCode})`)
    }
    if (await probeOnce(devUrl)) return
    await new Promise(r => setTimeout(r, 150))
  }
  throw new Error('Timed out waiting for Vite dev server on http://127.0.0.1:5173')
}

function cleanupVite() {
  if (viteProc.exitCode === null && !viteProc.killed) {
    viteProc.kill('SIGTERM')
  }
}

process.on('SIGINT', cleanupVite)
process.on('SIGTERM', cleanupVite)

try {
  await waitForVite()
  const electronBin = path.join(
    desktopDir,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'electron.cmd' : 'electron',
  )
  const electronProc = spawn(electronBin, ['.'], {
    cwd: desktopDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      WINDCODE_DEV_URL: devUrl,
      WINDCODE_WORKSPACE: process.env.WINDCODE_WORKSPACE || repoRoot,
    },
  })
  electronProc.on('exit', code => {
    cleanupVite()
    process.exit(code ?? 0)
  })
} catch (err) {
  cleanupVite()
  console.error(err)
  process.exit(1)
}
