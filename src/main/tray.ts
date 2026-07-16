import { Tray, Menu, nativeImage, app } from 'electron'
import { join } from 'path'
import { IpcChannels, type TrayAction } from '@shared/clip'
import type { SkinInfo } from '@shared/skin'
import type { AppSettings } from '@shared/media'
import {
  PET_BASE_HEIGHT,
  PET_BASE_WIDTH,
  PET_MAX_SCALE,
  PET_MIN_SCALE
} from '@shared/media'
import { clampPetScale } from './windowSize'
import { listAllSkins } from './skinManager'

export interface TrayController {
  onAction: (action: TrayAction, payload?: string) => void
  getSettings: () => AppSettings
}

function createTrayIcon(): Electron.NativeImage {
  const candidates = [
    join(app.getAppPath(), 'resources/tray.png'),
    join(__dirname, '../../resources/tray.png'),
    join(process.cwd(), 'resources/tray.png')
  ]

  for (const pngPath of candidates) {
    try {
      const icon = nativeImage.createFromPath(pngPath)
      if (!icon.isEmpty()) {
        const sized = icon.resize({ width: 16, height: 16 })
        if (process.platform === 'darwin') sized.setTemplateImage(true)
        return sized
      }
    } catch {
      /* try next */
    }
  }

  const fallback = nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAUklEQVQ4T2NkYGD4z0BFwMhAE4BpGBgYGBkYGRj+MzAwMDIyMjL8Z2BgYGRkZGRg/M/AwMDIyMjA+J+BgYGRkZGRgfE/AwMDIyMjIwPjfwYGBgYGRkYGBgD+BwMNmF2zWwAAAABJRU5ErkJggg=='
  )
  if (process.platform === 'darwin') fallback.setTemplateImage(true)
  return fallback
}

function modeLabel(mode: AppSettings['followMode']): string {
  if (mode === 'strong') return '强跟拍（环回+门控）'
  if (mode === 'weak') return '弱跟拍（仅门控）'
  return '演示模式（假时钟）'
}

async function buildMenu(ctrl: TrayController): Promise<Menu> {
  const settings = ctrl.getSettings()
  const skins = await listAllSkins()
  const scalePct = Math.round(clampPetScale(settings.petScale) * 100)

  const skinItems: Electron.MenuItemConstructorOptions[] = skins.map((s: SkinInfo) => ({
    label: `${s.kind === 'user' ? '★ ' : ''}${s.name}`,
    click: () => ctrl.onAction('select-skin', s.id)
  }))

  return Menu.buildFromTemplate([
    { label: '显示桌宠', click: () => ctrl.onAction('show') },
    { label: '隐藏桌宠', click: () => ctrl.onAction('hide') },
    { type: 'separator' },
    {
      label: `大小：${scalePct}%（${Math.round(PET_BASE_WIDTH * settings.petScale)}×${Math.round(PET_BASE_HEIGHT * settings.petScale)}）`,
      submenu: [
        {
          label: '放大',
          enabled: settings.petScale < PET_MAX_SCALE,
          click: () => ctrl.onAction('zoom-in')
        },
        {
          label: '缩小',
          enabled: settings.petScale > PET_MIN_SCALE,
          click: () => ctrl.onAction('zoom-out')
        },
        {
          label: '重置大小',
          enabled: settings.petScale !== 1,
          click: () => ctrl.onAction('zoom-reset')
        }
      ]
    },
    { type: 'separator' },
    {
      label: `跟拍模式：${modeLabel(settings.followMode)}`,
      submenu: [
        {
          label: '强跟拍（推荐）',
          type: 'radio',
          checked: settings.followMode === 'strong',
          click: () => ctrl.onAction('toggle-follow-mode', 'strong')
        },
        {
          label: '弱跟拍',
          type: 'radio',
          checked: settings.followMode === 'weak',
          click: () => ctrl.onAction('toggle-follow-mode', 'weak')
        },
        {
          label: '演示模式',
          type: 'radio',
          checked: settings.followMode === 'demo',
          click: () => ctrl.onAction('toggle-follow-mode', 'demo')
        }
      ]
    },
    {
      label: settings.autoLaunch ? '✓ 开机自启' : '开机自启',
      type: 'checkbox',
      checked: settings.autoLaunch,
      click: () => ctrl.onAction('toggle-auto-launch')
    },
    {
      label: '隐私与设置…',
      click: () => ctrl.onAction('open-settings')
    },
    {
      label: '检查更新',
      click: () => ctrl.onAction('check-update')
    },
    {
      label: '切换演示编舞',
      click: () => ctrl.onAction('toggle-demo')
    },
    { type: 'separator' },
    {
      label: '换肤',
      submenu: [
        ...skinItems,
        { type: 'separator' },
        { label: '导入 VRM…', click: () => ctrl.onAction('import-skin') }
      ]
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        ctrl.onAction('quit')
        app.quit()
      }
    }
  ])
}

export function createTray(ctrl: TrayController): { tray: Tray; refresh: () => Promise<void> } {
  const tray = new Tray(createTrayIcon())
  tray.setToolTip('DancePet')

  const refresh = async (): Promise<void> => {
    tray.setContextMenu(await buildMenu(ctrl))
  }

  void refresh()
  tray.on('click', () => ctrl.onAction('show'))

  return { tray, refresh }
}
