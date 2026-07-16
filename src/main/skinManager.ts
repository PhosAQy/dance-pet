import { app, dialog, ipcMain, BrowserWindow } from 'electron'
import { readdir, copyFile, mkdir } from 'fs/promises'
import { join, basename, extname, relative } from 'path'
import { existsSync } from 'fs'
import { IpcChannels } from '@shared/clip'
import type { SkinInfo } from '@shared/skin'

function resourcesRoot(): string {
  const candidates = [
    join(app.getAppPath(), 'resources'),
    join(process.cwd(), 'resources'),
    join(__dirname, '../../resources')
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return candidates[0]!
}

function bundledSkinsDir(): string {
  return join(resourcesRoot(), 'skins')
}

function userSkinsDir(): string {
  return join(app.getPath('userData'), 'skins')
}

function defaultModelPath(): string | null {
  const p = join(resourcesRoot(), 'models/default.vrm')
  return existsSync(p) ? p : null
}

/** Dev: Vite serves resources/ as publicDir; prod: file:// for unpacked asar resources. */
function skinLoadUrl(absPath: string): string {
  const root = resourcesRoot()
  if (!app.isPackaged && absPath.startsWith(root)) {
    const rel = relative(root, absPath).replace(/\\/g, '/')
    return `/${rel}`
  }
  return `file://${absPath}`
}

async function listVrmInDir(dir: string, kind: SkinInfo['kind']): Promise<SkinInfo[]> {
  if (!existsSync(dir)) return []
  const files = await readdir(dir)
  return files
    .filter((f) => extname(f).toLowerCase() === '.vrm')
    .map((f) => {
      const full = join(dir, f)
      return {
        id: `${kind}:${basename(f, '.vrm')}`,
        name: basename(f, '.vrm'),
        url: skinLoadUrl(full),
        kind
      }
    })
}

export async function listAllSkins(): Promise<SkinInfo[]> {
  await mkdir(userSkinsDir(), { recursive: true })
  const bundled = await listVrmInDir(bundledSkinsDir(), 'bundled')
  const user = await listVrmInDir(userSkinsDir(), 'user')

  const defaultPath = defaultModelPath()
  const defaultSkin: SkinInfo[] = defaultPath
    ? [
        {
          id: 'bundled:default',
          name: '默认模型',
          url: skinLoadUrl(defaultPath),
          kind: 'bundled'
        }
      ]
    : []

  return [...defaultSkin, ...bundled, ...user]
}

export async function getDefaultSkin(): Promise<SkinInfo | null> {
  const skins = await listAllSkins()
  return skins.find((s) => s.id === 'bundled:default') ?? skins[0] ?? null
}

export async function importSkinFromDialog(
  getWindow: () => BrowserWindow | null
): Promise<SkinInfo | null> {
  const result = await dialog.showOpenDialog({
    title: '导入 VRM 皮肤',
    filters: [{ name: 'VRM Model', extensions: ['vrm'] }],
    properties: ['openFile']
  })
  if (result.canceled || !result.filePaths[0]) return null

  await mkdir(userSkinsDir(), { recursive: true })
  const src = result.filePaths[0]
  const dest = join(userSkinsDir(), basename(src))
  await copyFile(src, dest)

  const skin: SkinInfo = {
    id: `user:${basename(src, '.vrm')}`,
    name: basename(src, '.vrm'),
    url: skinLoadUrl(dest),
    kind: 'user'
  }
  getWindow()?.webContents.send(IpcChannels.skinChanged, skin)
  return skin
}

export function setupSkinIpc(getWindow: () => BrowserWindow | null): void {
  ipcMain.removeHandler(IpcChannels.listSkins)
  ipcMain.handle(IpcChannels.listSkins, async () => listAllSkins())

  ipcMain.removeHandler(IpcChannels.selectSkin)
  ipcMain.handle(IpcChannels.selectSkin, async (_e, skinId: string) => {
    const skins = await listAllSkins()
    const skin = skins.find((s) => s.id === skinId)
    if (!skin) return null
    getWindow()?.webContents.send(IpcChannels.skinChanged, skin)
    return skin
  })

  ipcMain.removeHandler(IpcChannels.importSkin)
  ipcMain.handle(IpcChannels.importSkin, async () => importSkinFromDialog(getWindow))
}
