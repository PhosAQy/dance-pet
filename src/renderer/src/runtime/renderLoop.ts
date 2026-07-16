export type RenderTier = 'active' | 'idle' | 'paused'

const FPS_ACTIVE = 30
const FPS_IDLE = 15

function frameIntervalMs(tier: RenderTier): number {
  if (tier === 'paused') return Infinity
  if (tier === 'idle') return 1000 / FPS_IDLE
  return 1000 / FPS_ACTIVE
}

/**
 * rAF loop with tiered frame caps.
 * - active: 30 fps (dance / visible)
 * - idle: 15 fps (idle sway)
 * - paused: no frames (hidden / fullscreen hide)
 */
export class RenderLoop {
  private tier: RenderTier = 'active'
  private running = false
  private raf = 0
  private lastTick = 0
  private onFrame: ((dtSeconds: number) => void) | null = null

  setTier(tier: RenderTier): void {
    this.tier = tier
    if (tier === 'paused') {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    } else if (this.running && this.onFrame && this.raf === 0) {
      this.lastTick = 0
      this.schedule()
    }
  }

  getTier(): RenderTier {
    return this.tier
  }

  start(onFrame: (dtSeconds: number) => void): void {
    this.onFrame = onFrame
    if (this.running) return
    this.running = true
    this.lastTick = 0
    if (this.tier !== 'paused') this.schedule()
  }

  stop(): void {
    this.running = false
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.onFrame = null
  }

  private schedule(): void {
    this.raf = requestAnimationFrame((now) => this.loop(now))
  }

  private loop(now: number): void {
    if (!this.running || !this.onFrame) return

    if (this.tier === 'paused') {
      this.raf = 0
      return
    }

    const interval = frameIntervalMs(this.tier)
    if (this.lastTick === 0) this.lastTick = now

    const elapsed = now - this.lastTick
    if (elapsed >= interval) {
      const steps = Math.max(1, Math.floor(elapsed / interval))
      const dt = Math.min(0.05, (elapsed / steps) / 1000)
      for (let i = 0; i < steps; i++) {
        this.onFrame(dt)
      }
      this.lastTick = now - (elapsed % interval)
    }

    this.schedule()
  }
}
