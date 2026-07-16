import { BrowserWindow, ipcMain, app, screen } from 'electron'
import { IpcChannels } from '@shared/clip'

let dragOffset: { x: number; y: number } | null = null

/**
 * Pixel-level click-through:
 * Renderer reports whether the cursor is over opaque pet pixels;
 * main toggles setIgnoreMouseEvents accordingly.
 */
export function setupClickThrough(win: BrowserWindow): void {
  win.setIgnoreMouseEvents(true, { forward: true })

  ipcMain.removeHandler(IpcChannels.setIgnoreMouse)
  ipcMain.handle(IpcChannels.setIgnoreMouse, (_event, ignore: boolean) => {
    if (win.isDestroyed()) return
    if (ignore) {
      win.setIgnoreMouseEvents(true, { forward: true })
    } else {
      win.setIgnoreMouseEvents(false)
    }
  })

  ipcMain.removeHandler(IpcChannels.dragWindow)
  ipcMain.handle(IpcChannels.dragWindow, () => {
    if (!win.isDestroyed()) win.setIgnoreMouseEvents(false)
  })

  ipcMain.removeHandler(IpcChannels.beginWindowDrag)
  ipcMain.handle(IpcChannels.beginWindowDrag, (_event, screenX: number, screenY: number) => {
    if (win.isDestroyed()) return
    win.setIgnoreMouseEvents(false)
    const [wx, wy] = win.getPosition()
    dragOffset = { x: screenX - wx, y: screenY - wy }
  })

  ipcMain.removeHandler(IpcChannels.moveWindowDrag)
  ipcMain.handle(IpcChannels.moveWindowDrag, (_event, screenX: number, screenY: number) => {
    if (win.isDestroyed() || !dragOffset) return
    const { width, height } = win.getBounds()
    const display = screen.getDisplayNearestPoint({ x: screenX, y: screenY })
    const area = display.workArea
    let x = screenX - dragOffset.x
    let y = screenY - dragOffset.y
    x = Math.min(Math.max(x, area.x), area.x + area.width - width)
    y = Math.min(Math.max(y, area.y), area.y + area.height - height)
    win.setPosition(x, y)
  })

  ipcMain.removeHandler(IpcChannels.endWindowDrag)
  ipcMain.handle(IpcChannels.endWindowDrag, () => {
    dragOffset = null
  })

  ipcMain.removeHandler(IpcChannels.setWindowVisible)
  ipcMain.handle(IpcChannels.setWindowVisible, (_event, visible: boolean) => {
    if (win.isDestroyed()) return
    if (visible) win.showInactive()
    else win.hide()
  })

  ipcMain.removeHandler(IpcChannels.quit)
  ipcMain.handle(IpcChannels.quit, () => {
    app.quit()
  })
}
