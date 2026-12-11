import path from 'node:path'
import { BrowserWindow, app, dialog } from 'electron'
import { registerIpcHandlers } from './ipc/handlers'
import { SidecarManager } from './services/sidecar'

const sidecar = new SidecarManager()
let mainWindow: BrowserWindow | null = null
let isQuitting = false

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const num = Number(raw)
  return Number.isFinite(num) && num > 0 ? Math.round(num) : fallback
}

async function createWindow(): Promise<void> {
  const workspace = process.env.WINDCODE_WORKSPACE || process.cwd()
  const width = parsePositiveInt(process.env.WINDCODE_WINDOW_WIDTH, 1280)
  const height = parsePositiveInt(process.env.WINDCODE_WINDOW_HEIGHT, 820)
  const devUrl = process.env.WINDCODE_DEV_URL?.trim()

  const info = await sidecar.start(workspace)

  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: 960,
    minHeight: 640,
    title: 'Windcode',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 14 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  const targetUrl = devUrl || info.serverUrl
  await mainWindow.loadURL(targetUrl)
}

app.whenReady().then(async () => {
  registerIpcHandlers(sidecar, () => mainWindow)
  try {
    await createWindow()
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    dialog.showErrorBox('Windcode Desktop 启动失败', message)
    await sidecar.stop()
    app.quit()
    return
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow()
    }
  })
})

app.on('before-quit', event => {
  if (isQuitting) return
  event.preventDefault()
  isQuitting = true
  void sidecar.stop().finally(() => {
    app.quit()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
