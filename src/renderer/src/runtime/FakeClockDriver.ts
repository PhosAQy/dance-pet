import type { BeatFeatures } from '@shared/clip'
import type { ChoreoEngine } from './ChoreoEngine'
import { normalizeFlux } from './audioGlow'

/**
 * Fake clock that synthesizes BeatFeatures so idle→dance can be demoed
 * without audio / Now Playing. Respects ChoreoEngine hysteresis via TickGate.
 */
export class FakeClockDriver {
  private engine: ChoreoEngine
  private raf = 0
  private last = 0
  private running = false
  private t0 = 0
  /** Synthetic BPM for demo. */
  bpm = 120
  energy = 0.55
  musicality = 0.9
  /** When false, features look like silence → engine stays idle (after exit hysteresis). */
  active = true

  constructor(engine: ChoreoEngine) {
    this.engine = engine
  }

  isRunning(): boolean {
    return this.running
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.last = performance.now()
    this.t0 = this.last
    const loop = (now: number): void => {
      if (!this.running) return
      const dt = Math.min(0.05, (now - this.last) / 1000)
      this.last = now
      this.engine.tick(this.sample(now), dt, { isPlaying: this.active }, this.sampleFlux(now))
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }

  stop(): void {
    this.running = false
    cancelAnimationFrame(this.raf)
  }

  private sample(now: number): BeatFeatures {
    if (!this.active) {
      return {
        bpm: this.bpm,
        phase: 0,
        confidence: 0,
        energy: 0,
        musicality: 0,
        nextAccentMs: 0
      }
    }
    const elapsed = (now - this.t0) / 1000
    const beatPeriod = 60 / this.bpm
    const phase = (elapsed % beatPeriod) / beatPeriod
    const pulse = 0.45 + 0.2 * Math.sin(elapsed * 0.7)
    return {
      bpm: this.bpm,
      phase,
      confidence: 0.85,
      energy: this.energy * pulse,
      musicality: this.musicality,
      nextAccentMs: 0
    }
  }

  private sampleFlux(now: number): number {
    if (!this.active) return 0
    const elapsed = (now - this.t0) / 1000
    return normalizeFlux(0.2 + this.energy * (0.35 + 0.25 * Math.sin(elapsed * 5.5)))
  }
}
