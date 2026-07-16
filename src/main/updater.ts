import { app, BrowserWindow, dialog } from 'electron'
import { autoUpdater, type UpdateInfo } from 'electron-updater'
import { loadSettings } from './settings'
import { IpcChannels } from '@shared/clip'

export type UpdatePhase = 'idle' | 'checking' | 'available' | 'not-available' | 'error'

let phase: UpdatePhase = 'idle'
let lastError = ''

function isUpdaterEnabled(): boolean {
  if (!app.isPackaged) return false
  if (process.env.PET_DISABLE_UPDATER === '1') return false
  return loadSettings().autoUpdate
}

function pushStatus(win: BrowserWindow | null): void {
  win?.webContents.send(IpcChannels.updateStatus, { phase, error: lastError })
}

function showMessageBox(
  win: BrowserWindow | null,
  options: Electron.MessageBoxOptions
): Promise<Electron.MessageBoxReturnValue> {
  if (win) return dialog.showMessageBox(win, options)
  return dialog.showMessageBox(options)
}

export function setupAutoUpdater(getMainWindow: () => BrowserWindow | null): void {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowDowngrade = false

  autoUpdater.on('checking-for-update', () => {
    phase = 'checking'
    pushStatus(getMainWindow())
  })

  autoUpdater.on('update-available', (info: UpdateInfo) => {
    phase = 'available'
    pushStatus(getMainWindow())
    const win = getMainWindow()
    if (!win) return
    void dialog
      .showMessageBox(win, {
        type: 'info',
        title: '发现新版本',
        message: `DancePet ${info.version} 可用`,
        detail: '是否现在下载并在退出后安装？',
        buttons: ['下载', '稍后'],
        defaultId: 0,
        cancelId: 1
      })
      .then(({ response }) => {
        if (response === 0) void autoUpdater.downloadUpdate()
      })
  })

  autoUpdater.on('update-not-available', () => {
    phase = 'not-available'
    pushStatus(getMainWindow())
  })

  autoUpdater.on('error', (err) => {
    phase = 'error'
    lastError = String(err)
    console.warn('[updater]', lastError)
    pushStatus(getMainWindow())
  })

  autoUpdater.on('update-downloaded', () => {
    const win = getMainWindow()
    void showMessageBox(win, {
        type: 'info',
        title: '更新已就绪',
        message: '新版本已下载，退出应用后将自动安装。',
        buttons: ['好的']
      })
      .then(() => {
        autoUpdater.quitAndInstall(false, true)
      })
  })

  if (isUpdaterEnabled()) {
    setTimeout(() => void checkForUpdates(getMainWindow, false), 8000)
  }
}

export async function checkForUpdates(
  getMainWindow: () => BrowserWindow | null,
  interactive: boolean
): Promise<void> {
  if (!isUpdaterEnabled()) {
    if (interactive) {
      const win = getMainWindow()
      await showMessageBox(win, {
        type: 'info',
        title: '自动更新',
        message: '自动更新已关闭或未在打包环境中运行。',
        detail:
          '打包后设置 autoUpdate=true 并配置 electron-builder publish URL；开发环境可用 PET_DISABLE_UPDATER=1 禁用。'
      })
    }
    return
  }

  try {
    await autoUpdater.checkForUpdates()
    if (interactive && phase === 'not-available') {
      const win = getMainWindow()
      await showMessageBox(win, {
        type: 'info',
        title: '已是最新版本',
        message: `当前版本 ${app.getVersion()}`
      })
    }
  } catch (err) {
    lastError = String(err)
    phase = 'error'
    pushStatus(getMainWindow())
    if (interactive) {
      const win = getMainWindow()
      await showMessageBox(win, {
        type: 'warning',
        title: '检查更新失败',
        message: lastError
      })
    }
  }
}
