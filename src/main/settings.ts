import { app } from 'electron'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { join } from 'path'
import type { AppSettings } from '@shared/media'
import { DEFAULT_SETTINGS } from '@shared/media'

function settingsPath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

export function loadSettings(): AppSettings {
  try {
    const p = settingsPath()
    if (!existsSync(p)) return { ...DEFAULT_SETTINGS }
    const raw = readFileSync(p, 'utf8')
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  const dir = app.getPath('userData')
  mkdirSync(dir, { recursive: true })
  const next = { ...loadSettings(), ...patch }
  writeFileSync(settingsPath(), JSON.stringify(next, null, 2), 'utf8')
  applyAutoLaunch(next.autoLaunch)
  return next
}

export function applyAutoLaunch(enabled: boolean): void {
  if (process.platform === 'darwin' || process.platform === 'win32') {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      openAsHidden: true,
      args: enabled ? ['--autostart'] : []
    })
  }
}

export function initAutoLaunchFromSettings(): void {
  applyAutoLaunch(loadSettings().autoLaunch)
}
