import { app, BrowserWindow } from 'electron'

const MAX_RESTARTS = 3
let restartCount = 0
let restarting = false

export function setupCrashGuard(recreateWindow: () => BrowserWindow): void {
  app.on('render-process-gone', (_event, _wc, details) => {
    if (details.reason === 'clean-exit') return
    if (restartCount >= MAX_RESTARTS) {
      console.error('[crash-guard] max restarts reached', details)
      return
    }
    if (restarting) return
    restarting = true
    restartCount++
    console.warn('[crash-guard] renderer gone, restarting', details.reason, restartCount)
    setTimeout(() => {
      try {
        recreateWindow()
      } finally {
        restarting = false
      }
    }, 800)
  })

  process.on('uncaughtException', (err) => {
    console.error('[crash-guard] uncaughtException', err)
  })

  process.on('unhandledRejection', (err) => {
    console.error('[crash-guard] unhandledRejection', err)
  })
}
