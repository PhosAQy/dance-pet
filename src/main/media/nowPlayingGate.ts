import type { NowPlayingState } from '@shared/media'
import { probeMacNowPlaying } from './macMediaProbe'
import { probeWinNowPlaying } from './winMediaProbe'

export interface NowPlayingGateOptions {
  intervalMs?: number
  onUpdate: (state: NowPlayingState) => void
}

/**
 * Polls OS media session and pushes state to renderer.
 * Only enables strong loopback analysis when isPlaying === true.
 */
export function createNowPlayingGate(opts: NowPlayingGateOptions): {
  start: () => void
  stop: () => void
  getState: () => NowPlayingState
} {
  const intervalMs = opts.intervalMs ?? 2000
  let timer: NodeJS.Timeout | null = null
  let last: NowPlayingState = {
    isPlaying: false,
    title: '',
    artist: '',
    source: '',
    probe: 'none',
    updatedAt: 0
  }

  async function tick(): Promise<void> {
    let next: NowPlayingState
    if (process.platform === 'darwin') {
      next = await probeMacNowPlaying()
    } else if (process.platform === 'win32') {
      next = await probeWinNowPlaying()
    } else {
      next = { ...last, isPlaying: false, updatedAt: Date.now() }
    }

    if (process.platform === 'darwin' && next.probe === 'none' && last.probe !== 'none') {
      console.warn('[nowPlayingGate] mac probe returned none; prior probe was', last.probe)
    }

    const changed =
      next.isPlaying !== last.isPlaying ||
      next.title !== last.title ||
      next.source !== last.source

    last = next
    if (changed || Date.now() - last.updatedAt < intervalMs + 100) {
      opts.onUpdate(next)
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
    getState: () => last
  }
}
