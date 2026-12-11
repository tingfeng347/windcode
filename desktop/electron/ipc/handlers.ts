import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { IPC_CHANNELS } from './channels'
import type { SidecarManager } from '../services/sidecar'

export function registerIpcHandlers(
  sidecar: SidecarManager,
  getMainWindow: () => BrowserWindow | null,
): void {
  ipcMain.handle(IPC_CHANNELS.PICK_DIRECTORY, async () => {
    const win = getMainWindow()
    const options: Electron.OpenDialogOptions = {
      properties: ['openDirectory', 'createDirectory'],
      title: '选择工作区目录',
    }
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) {
      return null
    }
    return result.filePaths[0]
  })

  ipcMain.handle(IPC_CHANNELS.OPEN_EXTERNAL, async (_event, rawUrl: unknown) => {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
      throw new Error('Invalid external URL')
    }
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Blocked external URL scheme: ${parsed.protocol}`)
    }
    await shell.openExternal(parsed.toString())
  })

  ipcMain.handle(IPC_CHANNELS.GET_SERVER_INFO, async () => {
    const info = sidecar.getInfo()
    return {
      serverUrl: info.serverUrl,
      harnessUrl: info.harnessUrl,
      workbenchUrl: info.workbenchUrl,
      workspace: info.workspace,
      token: null,
    }
  })

  ipcMain.handle(IPC_CHANNELS.RESTART_SIDECAR, async () => {
    const info = await sidecar.restart()
    return {
      serverUrl: info.serverUrl,
      harnessUrl: info.harnessUrl,
      workbenchUrl: info.workbenchUrl,
      workspace: info.workspace,
      token: null,
    }
  })

  ipcMain.on(IPC_CHANNELS.WINDOW_MINIMIZE, () => {
    getMainWindow()?.minimize()
  })

  ipcMain.on(IPC_CHANNELS.WINDOW_MAXIMIZE, () => {
    const win = getMainWindow()
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })

  ipcMain.on(IPC_CHANNELS.WINDOW_CLOSE, () => {
    getMainWindow()?.close()
  })
}
