import type { BeatFeatures } from '@shared/clip'
import type { FollowMode, NowPlayingState } from '@shared/media'
import { isMusicalEnough } from '@shared/choreo'
import type { ChoreoEngine } from './ChoreoEngine'
import { FakeClockDriver } from './FakeClockDriver'
import { AudioFeaturePipeline } from '../audio/AudioFeaturePipeline'
import { RenderLoop, type RenderTier } from './renderLoop'
import { normalizeFlux } from './audioGlow'

export interface FeatureDriverOptions {
  mode: FollowMode
  /** Grace period after pause before stopping loopback capture (ms). */
  stopDelayMs?: number
}

export interface GateStatus {
  mode: FollowMode
  nowPlaying: boolean
  audioBypass: boolean
  effective: boolean
  musicality: number
  energy: number
  choreoState: string
  probe: string
  loopback: boolean
}

const ZERO_FEATURES: BeatFeatures = {
  bpm: 120,
  phase: 0,
  confidence: 0,
  energy: 0,
  musicality: 0,
  nextAccentMs: 0
}

/**
 * Unified driver: Now Playing gate + optional loopback features → ChoreoEngine.
 * Demo mode uses FakeClockDriver; strong/weak use media gate + audio bypass.
 * Idle↔dance transitions are deferred to ChoreoEngine hysteresis (≥5s / 2s demo).
 */
export class FeatureDriver {
  private engine: ChoreoEngine
  private opts: FeatureDriverOptions
  private fake: FakeClockDriver | null = null
  private audio = new AudioFeaturePipeline()
  private renderLoop = new RenderLoop()
  private running = false
  private nowPlaying: NowPlayingState = {
    isPlaying: false,
    title: '',
    artist: '',
    source: '',
    probe: 'none',
    updatedAt: 0
  }
  private stopTimer: number | null = null
  private loopbackActive = false
  private loopbackAttempted = false
  private weakPulseT = 0
  private renderTier: RenderTier = 'idle'
  private lastFeatures: BeatFeatures = { ...ZERO_FEATURES }
  private lastFlux = 0
  private lastGate: GateStatus = {
    mode: 'strong',
    nowPlaying: false,
    audioBypass: false,
    effective: false,
    musicality: 0,
    energy: 0,
    choreoState: 'idle',
    probe: 'none',
    loopback: false
  }

  constructor(engine: ChoreoEngine, opts: FeatureDriverOptions) {
    this.engine = engine
    this.opts = opts
    this.lastGate.mode = opts.mode
    if (opts.mode === 'demo') {
      this.fake = new FakeClockDriver(engine)
      this.fake.active = true
    }
  }

  setMode(mode: FollowMode): void {
    this.opts.mode = mode
    this.lastGate.mode = mode
    if (mode === 'demo') {
      if (!this.fake) {
        this.fake = new FakeClockDriver(this.engine)
      }
      this.fake.active = true
      this.engine.setDemoWantsDance(true)
      this.fake.start()
      void this.stopLoopback()
    } else {
      this.fake?.stop()
      this.fake = null
      this.engine.stopDemoLoop()
      this.engine.setDemoWantsDance(false)
      if (mode === 'strong') void this.ensureLoopback()
    }
    this.syncRenderTier()
  }

  /** Demo / tray: synthetic playback wants dance (FakeClockDriver.active). */
  setDemoActive(active: boolean): void {
    this.engine.setDemoWantsDance(active)
    if (this.opts.mode === 'demo' && this.fake) {
      this.fake.active = active
      if (active) this.fake.start()
      else this.fake.stop()
    }
    this.syncRenderTier()
  }

  /** External visibility / fullscreen hide — pauses rAF entirely. */
  setRenderTier(tier: RenderTier): void {
    this.renderTier = tier
    this.renderLoop.setTier(tier)
    if (tier === 'paused') {
      this.engine.setState('hidden')
    }
  }

  onNowPlaying(state: NowPlayingState): void {
    this.nowPlaying = state
    if (this.opts.mode === 'demo') return

    if (state.isPlaying) {
      if (this.stopTimer != null) {
        clearTimeout(this.stopTimer)
        this.stopTimer = null
      }
      if (this.opts.mode === 'strong') void this.ensureLoopback()
    } else {
      if (this.stopTimer == null) {
        this.stopTimer = window.setTimeout(() => void this.stopLoopback(), this.opts.stopDelayMs ?? 3000)
      }
    }
    this.syncRenderTier()
  }

  start(): void {
    if (this.running) return
    this.running = true
    if (this.opts.mode === 'demo' && this.fake) {
      this.fake.active = true
      this.engine.setDemoWantsDance(true)
      this.fake.start()
    } else if (this.opts.mode === 'strong') {
      void this.ensureLoopback()
    }
    this.syncRenderTier()
    this.renderLoop.start((dt) => this.frame(dt))
  }

  stop(): void {
    this.running = false
    this.renderLoop.stop()
    this.fake?.stop()
    void this.stopLoopback()
    if (this.stopTimer != null) clearTimeout(this.stopTimer)
  }

  getGateStatus(): GateStatus {
    return { ...this.lastGate }
  }

  getStatusLine(): string {
    const g = this.lastGate
    if (g.mode === 'demo') {
      const play = g.effective ? '▶' : '⏸'
      return `demo ${play} gate:demo mus:${g.musicality.toFixed(2)} en:${g.energy.toFixed(2)} | ${g.choreoState}`
    }
    const play = g.nowPlaying ? '▶' : '⏸'
    const gate = g.audioBypass ? 'bypass' : g.nowPlaying ? 'np' : 'off'
    const lb = g.loopback ? 'lb' : g.mode === 'weak' ? 'weak' : 'no-lb'
    return `${g.mode} ${play} gate:${gate} mus:${g.musicality.toFixed(2)} en:${g.energy.toFixed(2)} | ${g.choreoState} | ${lb} ${g.probe}`
  }

  private frame(dt: number): void {
    if (this.opts.mode === 'demo') {
      if (!this.fake?.isRunning()) {
        const features = this.sampleFeatures(dt)
        const gate = this.resolveGate(features)
        this.lastFeatures = features
        this.lastFlux = this.resolveFlux(features)
        this.publishGate(features, gate)
        this.engine.tick(features, dt, { isPlaying: gate.effective }, this.lastFlux)
      } else {
        const features = {
          bpm: 120,
          phase: 0,
          confidence: 0.85,
          energy: 0.55,
          musicality: 0.9,
          nextAccentMs: 0
        }
        this.publishGate(features, {
          nowPlaying: true,
          audioBypass: false,
          effective: this.fake.active
        })
      }
      this.syncRenderTier()
      return
    }

    const features = this.sampleFeatures(dt)
    const gate = this.resolveGate(features)
    this.lastFeatures = features
    this.lastFlux = this.resolveFlux(features)
    this.publishGate(features, gate)
    this.engine.tick(features, dt, { isPlaying: gate.effective }, this.lastFlux)
    this.syncRenderTier()
  }

  private publishGate(
    features: BeatFeatures,
    gate: { nowPlaying: boolean; audioBypass: boolean; effective: boolean }
  ): void {
    this.lastGate = {
      mode: this.opts.mode,
      nowPlaying: gate.nowPlaying,
      audioBypass: gate.audioBypass,
      effective: gate.effective,
      musicality: features.musicality,
      energy: features.energy,
      choreoState: this.engine.getState(),
      probe: this.nowPlaying.probe,
      loopback: this.loopbackActive
    }
  }

  private resolveGate(features: BeatFeatures): {
    nowPlaying: boolean
    audioBypass: boolean
    effective: boolean
  } {
    const np = this.nowPlaying.isPlaying

    if (this.opts.mode === 'demo') {
      const effective = this.fake?.active ?? this.engine.getDemoWantsDance()
      return { nowPlaying: effective, audioBypass: false, effective }
    }

    if (this.opts.mode === 'weak') {
      return { nowPlaying: np, audioBypass: false, effective: np }
    }

    // Strong: Now Playing preferred; fall back to loopback musicality when probe misses.
    const audioMusical = this.loopbackActive && isMusicalEnough(features)
    const audioBypass = !np && audioMusical
    return { nowPlaying: np, audioBypass, effective: np || audioMusical }
  }

  private syncRenderTier(): void {
    if (this.renderTier === 'paused') {
      this.renderLoop.setTier('paused')
      return
    }

    const state = this.engine.getState()
    const tier: RenderTier =
      state === 'dance' || this.opts.mode === 'demo' ? 'active' : 'idle'
    this.renderLoop.setTier(tier)
  }

  private async ensureLoopback(): Promise<void> {
    if (this.loopbackActive || this.loopbackAttempted) return
    this.loopbackAttempted = true
    const ok = await this.audio.start()
    this.loopbackActive = ok
    if (!ok) {
      // Allow retry after user grants permission or media resumes.
      window.setTimeout(() => {
        this.loopbackAttempted = false
      }, 15000)
    }
  }

  private async stopLoopback(): Promise<void> {
    this.audio.stop()
    this.loopbackActive = false
    this.loopbackAttempted = false
    this.syncRenderTier()
  }

  private resolveFlux(features: BeatFeatures): number {
    if (this.opts.mode === 'demo') {
      return normalizeFlux(0.25 + features.energy * 0.55)
    }
    if (this.loopbackActive) {
      return this.audio.getFlux()
    }
    if (!this.nowPlaying.isPlaying) {
      return 0
    }
    return normalizeFlux(0.2 + features.energy * 0.45)
  }

  private sampleFeatures(_dt: number): BeatFeatures {
    if (this.opts.mode === 'demo') {
      return {
        bpm: 120,
        phase: 0,
        confidence: 0.85,
        energy: 0.55,
        musicality: 0.9,
        nextAccentMs: 0
      }
    }

    if (this.loopbackActive) {
      return this.audio.sample()
    }

    if (!this.nowPlaying.isPlaying) {
      return { ...ZERO_FEATURES }
    }

    this.weakPulseT += 0.016
    const beatPeriod = 0.5
    const phase = (this.weakPulseT % beatPeriod) / beatPeriod
    return {
      bpm: 120,
      phase,
      confidence: 0.55,
      energy: 0.45 + 0.15 * Math.sin(this.weakPulseT * 2),
      musicality: 0.75,
      nextAccentMs: 0
    }
  }
}
