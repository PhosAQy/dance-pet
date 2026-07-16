import { app, BrowserWindow, screen, ipcMain } from 'electron'
import { join } from 'path'
import { is } from './env'
import { createTray } from './tray'
import { setupClickThrough } from './clickThrough'
import { createFullscreenWatcher } from './fullscreen'
import { createNowPlayingGate } from './media/nowPlayingGate'
import { setupLoopbackCapture } from './loopback'
import { setupSkinIpc, listAllSkins, importSkinFromDialog } from './skinManager'
import { setupCrashGuard } from './crashGuard'
import { initAutoLaunchFromSettings, loadSettings, saveSettings } from './settings'
import { openSettingsWindow } from './settingsWindow'
import { setupAutoUpdater, checkForUpdates } from './updater'
import { applyPetScale, nextPetScale, petDimensions, clampPetScale } from './windowSize'
import { IpcChannels, type TrayAction } from '@shared/clip'
import { PET_MAX_SCALE, PET_MIN_SCALE, PET_SCALE_STEP, PET_BASE_WIDTH, PET_BASE_HEIGHT } from '@shared/media'
import type { FollowMode } from '@shared/media'

let mainWindow: BrowserWindow | null = null
let fullscreenWatcher: ReturnType<typeof createFullscreenWatcher> | null = null
let trayRefresh: (() => Promise<void>) | null = null
let nowPlayingGate: ReturnType<typeof createNowPlayingGate> | null = null

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (!mainWindow.isVisible()) mainWindow.show()
      mainWindow.focus()
    }
  })

  function createPetWindow(): BrowserWindow {
    const display = screen.getPrimaryDisplay()
    const { width: sw, height: sh } = display.workAreaSize
    const scale = loadSettings().petScale
    const { width: winW, height: winH } = petDimensions(scale)

    const win = new BrowserWindow({
      width: winW,
      height: winH,
      minWidth: Math.round(PET_BASE_WIDTH * PET_MIN_SCALE),
      minHeight: Math.round(PET_BASE_HEIGHT * PET_MIN_SCALE),
      maxWidth: Math.round(PET_BASE_WIDTH * PET_MAX_SCALE),
      maxHeight: Math.round(PET_BASE_HEIGHT * PET_MAX_SCALE),
      x: Math.round(sw - winW - 24),
      y: Math.round(sh - winH - 24),
      show: false,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      hasShadow: false,
      resizable: false,
      skipTaskbar: true,
      focusable: true,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        backgroundThrottling: false
      }
    })

    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    }
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setIgnoreMouseEvents(true, { forward: true })

    win.on('ready-to-show', () => {
      win.showInactive()
    })

    if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
      win.loadURL(process.env['ELECTRON_RENDERER_URL'])
    } else {
      win.loadFile(join(__dirname, '../renderer/index.html'))
    }

    return win
  }

  function sendTray(action: TrayAction, payload?: string): void {
    mainWindow?.webContents.send(IpcChannels.trayAction, action, payload)
  }

  function handleTrayAction(action: TrayAction, payload?: string): void {
    if (!mainWindow) return
    switch (action) {
      case 'zoom-in': {
        const settings = loadSettings()
        const next = saveSettings({ petScale: nextPetScale(settings.petScale, PET_SCALE_STEP) })
        applyPetScale(mainWindow, next.petScale)
        void trayRefresh?.()
        break
      }
      case 'zoom-out': {
        const settings = loadSettings()
        const next = saveSettings({ petScale: nextPetScale(settings.petScale, -PET_SCALE_STEP) })
        applyPetScale(mainWindow, next.petScale)
        void trayRefresh?.()
        break
      }
      case 'zoom-reset': {
        const next = saveSettings({ petScale: 1 })
        applyPetScale(mainWindow, next.petScale)
        void trayRefresh?.()
        break
      }
      case 'show':
        mainWindow.show()
        sendTray('show')
        break
      case 'hide':
        mainWindow.hide()
        sendTray('hide')
        break
      case 'open-settings':
        openSettingsWindow()
        break
      case 'check-update':
        void checkForUpdates(() => mainWindow, true)
        break
      case 'toggle-demo':
      case 'toggle-follow-mode':
      case 'select-skin':
        sendTray(action, payload)
        break
      case 'toggle-auto-launch': {
        const next = saveSettings({ autoLaunch: !loadSettings().autoLaunch })
        mainWindow.webContents.send(IpcChannels.settingsChanged, next)
        void trayRefresh?.()
        break
      }
      case 'import-skin':
        break
      case 'quit':
        app.quit()
        break
    }
  }

  function setupSettingsIpc(): void {
    ipcMain.removeHandler(IpcChannels.getSettings)
    ipcMain.handle(IpcChannels.getSettings, () => loadSettings())

    ipcMain.removeHandler(IpcChannels.setSettings)
    ipcMain.handle(IpcChannels.setSettings, (_e, patch) => {
      const next = saveSettings(patch)
      mainWindow?.webContents.send(IpcChannels.settingsChanged, next)
      void trayRefresh?.()
      return next
    })

    ipcMain.removeHandler(IpcChannels.setPetScale)
    ipcMain.handle(IpcChannels.setPetScale, (_e, scale: number) => {
      const next = saveSettings({ petScale: clampPetScale(scale) })
      if (mainWindow && !mainWindow.isDestroyed()) {
        applyPetScale(mainWindow, next.petScale)
      }
      mainWindow?.webContents.send(IpcChannels.settingsChanged, next)
      void trayRefresh?.()
      return next
    })
  }

  function wireServices(): void {
    setupLoopbackCapture()
    setupSettingsIpc()
    setupSkinIpc(() => mainWindow)

    nowPlayingGate = createNowPlayingGate({
      onUpdate: (state) => {
        mainWindow?.webContents.send(IpcChannels.nowPlaying, state)
      }
    })
    nowPlayingGate.start()

    fullscreenWatcher = createFullscreenWatcher({
      onChange: (isFullscreen) => {
        if (!mainWindow) return
        const settings = loadSettings()
        if (!settings.hideOnFullscreen) return
        if (isFullscreen) {
          mainWindow.hide()
          mainWindow.webContents.send(IpcChannels.fullscreenChanged, true)
        } else {
          mainWindow.showInactive()
          mainWindow.webContents.send(IpcChannels.fullscreenChanged, false)
        }
      }
    })
    fullscreenWatcher.start()
  }

  app.whenReady().then(() => {
    initAutoLaunchFromSettings()
    mainWindow = createPetWindow()
    setupClickThrough(mainWindow)
    wireServices()

    const { refresh } = createTray({
      getSettings: loadSettings,
      onAction: (action, payload) => {
        if (action === 'toggle-follow-mode' && payload) {
          const next = saveSettings({ followMode: payload as FollowMode })
          mainWindow?.webContents.send(IpcChannels.settingsChanged, next)
          sendTray('toggle-follow-mode', payload)
          void trayRefresh?.()
          return
        }
        if (action === 'import-skin') {
          void importSkinFromDialog(() => mainWindow).then((skin) => {
            if (skin) void trayRefresh?.()
          })
          return
        }
        if (action === 'select-skin' && payload) {
          void listAllSkins().then((skins) => {
            const skin = skins.find((s) => s.id === payload)
            if (skin) mainWindow?.webContents.send(IpcChannels.skinChanged, skin)
            sendTray('select-skin', payload)
          })
          return
        }
        handleTrayAction(action, payload)
      }
    })
    trayRefresh = refresh

    setupCrashGuard(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.destroy()
      }
      mainWindow = createPetWindow()
      setupClickThrough(mainWindow)
      return mainWindow
    })

    setupAutoUpdater(() => mainWindow)

    ipcMain.removeHandler(IpcChannels.checkUpdate)
    ipcMain.handle(IpcChannels.checkUpdate, () => checkForUpdates(() => mainWindow, true))

    ipcMain.removeHandler(IpcChannels.openSettings)
    ipcMain.handle(IpcChannels.openSettings, () => {
      openSettingsWindow()
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createPetWindow()
        setupClickThrough(mainWindow)
      } else if (mainWindow) {
        mainWindow.show()
      }
    })
  })

  app.on('window-all-closed', () => {
    fullscreenWatcher?.stop()
    nowPlayingGate?.stop()
    if (process.platform !== 'darwin') app.quit()
  })
}
