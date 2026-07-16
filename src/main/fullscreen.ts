import { execFile } from 'child_process'
import { promisify } from 'util'
import { existsSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'
import { is } from './env'

const execFileAsync = promisify(execFile)

export interface FullscreenWatcherOptions {
  onChange: (isFullscreen: boolean) => void
  intervalMs?: number
}

function winScriptPath(): string {
  const candidates = [
    join(app.getAppPath(), 'build/scripts/detect-win-fullscreen.ps1'),
    join(__dirname, '../../build/scripts/detect-win-fullscreen.ps1'),
    join(process.cwd(), 'build/scripts/detect-win-fullscreen.ps1')
  ]
  return candidates.find((p) => existsSync(p)) ?? candidates[0]!
}

async function detectMacFullscreen(): Promise<boolean> {
  if (process.env.PET_FORCE_FULLSCREEN === '1') return true
  try {
    const script = `
      on run
        tell application "System Events"
          set frontProc to first application process whose frontmost is true
          set procName to name of frontProc
          if procName is "Electron" or procName is "DancePet" then return false
          try
            if (count of windows of frontProc) is 0 then return false
            tell front window of frontProc
              set {winX, winY} to position
              set {winW, winH} to size
            end tell
          on error
            return false
          end try
        end tell
        tell application "Finder"
          set deskBounds to bounds of window of desktop
          set screenW to (item 3 of deskBounds) - (item 1 of deskBounds)
          set screenH to (item 4 of deskBounds) - (item 2 of deskBounds)
        end tell
        set menuBarH to 24
        set tolW to 12
        set tolH to 48
        set coversW to (winW >= screenW - tolW)
        set coversH to (winH >= screenH - menuBarH - tolH)
        set aligned to (winX <= 4 and winY <= menuBarH + 4)
        return (coversW and coversH and aligned)
      end run
    `
    const { stdout } = await execFileAsync('osascript', ['-e', script], { timeout: 2500 })
    return stdout.trim() === 'true'
  } catch {
    return false
  }
}

async function detectWinFullscreen(): Promise<boolean> {
  if (process.env.PET_FORCE_FULLSCREEN === '1') return true
  const script = winScriptPath()
  if (!existsSync(script)) return false
  try {
    const { stdout, stderr } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script],
      { timeout: 3000, windowsHide: true }
    )
    void stdout
    void stderr
    return true
  } catch (err: unknown) {
    const code = typeof err === 'object' && err && 'code' in err ? Number((err as { code: unknown }).code) : -1
    if (code === 1) return false
    return false
  }
}

/**
 * Fullscreen foreground detection.
 * macOS: AppleScript compares front window to desktop bounds.
 * Windows: user32 GetWindowRect via PowerShell helper script.
 */
export function createFullscreenWatcher(opts: FullscreenWatcherOptions): {
  start: () => void
  stop: () => void
  isFullscreen: () => boolean
} {
  const intervalMs = opts.intervalMs ?? 1500
  let timer: NodeJS.Timeout | null = null
  let last = false

  async function tick(): Promise<void> {
    let now = false
    if (is.mac) now = await detectMacFullscreen()
    else if (is.win) now = await detectWinFullscreen()
    if (now !== last) {
      last = now
      opts.onChange(now)
    }
  }

  return {
    start() {
      if (timer) return
      void tick()
      timer = setInterval(() => void tick(), intervalMs)
    },
    stop() {
      if (timer) {
        clearInterval(timer)
        timer = null
      }
    },
    isFullscreen: () => last
  }
}
