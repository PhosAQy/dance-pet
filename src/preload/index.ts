import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannels, type TrayAction } from '../shared/clip'
import type { NowPlayingState, AppSettings, FollowMode } from '../shared/media'
import type { SkinInfo } from '../shared/skin'

const api = {
  setIgnoreMouse: (ignore: boolean): Promise<void> =>
    ipcRenderer.invoke(IpcChannels.setIgnoreMouse, ignore),

  beginWindowDrag: (screenX: number, screenY: number): Promise<void> =>
    ipcRenderer.invoke(IpcChannels.beginWindowDrag, screenX, screenY),

  moveWindowDrag: (screenX: number, screenY: number): Promise<void> =>
    ipcRenderer.invoke(IpcChannels.moveWindowDrag, screenX, screenY),

  endWindowDrag: (): Promise<void> => ipcRenderer.invoke(IpcChannels.endWindowDrag),

  setWindowVisible: (visible: boolean): Promise<void> =>
    ipcRenderer.invoke(IpcChannels.setWindowVisible, visible),

  quit: (): Promise<void> => ipcRenderer.invoke(IpcChannels.quit),

  listSkins: (): Promise<SkinInfo[]> => ipcRenderer.invoke(IpcChannels.listSkins),

  selectSkin: (skinId: string): Promise<SkinInfo | null> =>
    ipcRenderer.invoke(IpcChannels.selectSkin, skinId),

  importSkin: (): Promise<SkinInfo | null> => ipcRenderer.invoke(IpcChannels.importSkin),

  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke(IpcChannels.getSettings),

  setSettings: (patch: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke(IpcChannels.setSettings, patch),

  setPetScale: (scale: number): Promise<AppSettings> =>
    ipcRenderer.invoke(IpcChannels.setPetScale, scale),

  onTrayAction: (handler: (action: TrayAction, payload?: string) => void): (() => void) => {
    const listener = (_: Electron.IpcRendererEvent, action: TrayAction, payload?: string): void => {
      handler(action, payload)
    }
    ipcRenderer.on(IpcChannels.trayAction, listener)
    return () => ipcRenderer.removeListener(IpcChannels.trayAction, listener)
  },

  onFullscreenChanged: (handler: (isFullscreen: boolean) => void): (() => void) => {
    const listener = (_: Electron.IpcRendererEvent, isFullscreen: boolean): void => {
      handler(isFullscreen)
    }
    ipcRenderer.on(IpcChannels.fullscreenChanged, listener)
    return () => ipcRenderer.removeListener(IpcChannels.fullscreenChanged, listener)
  },

  onNowPlaying: (handler: (state: NowPlayingState) => void): (() => void) => {
    const listener = (_: Electron.IpcRendererEvent, state: NowPlayingState): void => {
      handler(state)
    }
    ipcRenderer.on(IpcChannels.nowPlaying, listener)
    return () => ipcRenderer.removeListener(IpcChannels.nowPlaying, listener)
  },

  onSkinChanged: (handler: (skin: SkinInfo) => void): (() => void) => {
    const listener = (_: Electron.IpcRendererEvent, skin: SkinInfo): void => {
      handler(skin)
    }
    ipcRenderer.on(IpcChannels.skinChanged, listener)
    return () => ipcRenderer.removeListener(IpcChannels.skinChanged, listener)
  },

  onSettingsChanged: (handler: (settings: AppSettings) => void): (() => void) => {
    const listener = (_: Electron.IpcRendererEvent, settings: AppSettings): void => {
      handler(settings)
    }
    ipcRenderer.on(IpcChannels.settingsChanged, listener)
    return () => ipcRenderer.removeListener(IpcChannels.settingsChanged, listener)
  },

  checkUpdate: (): Promise<void> => ipcRenderer.invoke(IpcChannels.checkUpdate),

  openSettings: (): Promise<void> => ipcRenderer.invoke(IpcChannels.openSettings),

  onUpdateStatus: (
    handler: (payload: { phase: string; error: string }) => void
  ): (() => void) => {
    const listener = (
      _: Electron.IpcRendererEvent,
      payload: { phase: string; error: string }
    ): void => {
      handler(payload)
    }
    ipcRenderer.on(IpcChannels.updateStatus, listener)
    return () => ipcRenderer.removeListener(IpcChannels.updateStatus, listener)
  }
}

export type PetApi = typeof api

contextBridge.exposeInMainWorld('pet', api)

export type { FollowMode, NowPlayingState, AppSettings }
