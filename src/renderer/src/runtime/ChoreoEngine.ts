import type {
  BeatFeatures,
  ChoreoConfig,
  ClipMeta,
  PetState
} from '@shared/clip'
import { DEFAULT_CHOREO_CONFIG } from '@shared/clip'
import { wantsDanceForMode } from '@shared/choreo'
import type { IAnimPlayer } from './IAnimPlayer'
import type { AudioGlowDrive } from './audioGlow'
import { pickFullDance, shouldSwitchDance } from './dances'

/**
 * Choreography engine — play complete Mixamo dance mocap performances.
 *
 * Principles:
 * 1. Continuity > beat-snapping.
 * 2. Hysteresis ~1s for idle↔dancing.
 * 3. One whole dance clip at a time (loop the performance), never stitch gesture fragments.
 * 4. After each full cycle: switch on BPM mismatch, or randomly for variety.
 */

export interface TickGate {
  isPlaying: boolean
}

type Activity = 'idle' | 'dancing'

export class ChoreoEngine {
  private clips = new Map<string, ClipMeta>()
  private player: IAnimPlayer
  private config: ChoreoConfig
  private override: PetState | null = null
  private activity: Activity = 'idle'

  private enterAccumMs = 0
  private exitAccumMs = 0
  private demoWantsDance = false
  private demoTimer: number | null = null

  private currentDanceId: string | null = null
  private danceElapsedSec = 0
  private cyclesCompleted = 0
  private lastEnergy = 0.5

  private currentTimeScale = 1
  private targetTimeScale = 1

  constructor(player: IAnimPlayer, config: Partial<ChoreoConfig> = {}) {
    this.player = player
    this.config = { ...DEFAULT_CHOREO_CONFIG, ...config }
  }

  loadLibrary(metas: ClipMeta[]): void {
    this.clips.clear()
    for (const m of metas) this.clips.set(m.id, m)
  }

  setPlayer(player: IAnimPlayer): void {
    this.player = player
  }

  setChoreoMode(mode: ChoreoConfig['mode']): void {
    this.config.mode = mode
  }

  getConfig(): ChoreoConfig {
    return this.config
  }

  getState(): PetState {
    if (this.override === 'hidden' || this.override === 'paused') return this.override
    return this.activity === 'dancing' ? 'dance' : 'idle'
  }

  getCurrentDanceId(): string | null {
    return this.currentDanceId
  }

  setState(state: PetState): void {
    if (state === 'hidden' || state === 'paused') {
      this.override = state
      if (state === 'paused') this.player.setPaused(true)
      return
    }
    this.override = null
    this.player.setPaused(false)
    if (state === 'idle') {
      this.activity = 'idle'
      this.resetDance()
      this.playIdleClip()
    } else if (state === 'dance') {
      this.activity = 'dancing'
      this.startFullDance(this.lastEnergy, this.lastBpm)
    }
  }

  setDemoWantsDance(wants: boolean): void {
    this.demoWantsDance = wants
  }

  getDemoWantsDance(): boolean {
    return this.demoWantsDance
  }

  render(dtSeconds: number, audio?: AudioGlowDrive): void {
    if (this.override === 'hidden' || this.override === 'paused') return
    this.player.update(dtSeconds, audio)
  }

  tick(
    features: BeatFeatures,
    dtSeconds: number,
    gate: TickGate = { isPlaying: true },
    flux = 0
  ): void {
    if (this.override === 'hidden' || this.override === 'paused') return

    const dtMs = dtSeconds * 1000
    this.lastEnergy = features.energy
    if (features.bpm > 0) this.lastBpm = features.bpm

    const wantsDance = wantsDanceForMode(
      this.config.mode,
      gate.isPlaying,
      features,
      this.demoWantsDance
    )
    this.updateHysteresis(wantsDance, dtMs)

    if (this.activity === 'dancing') {
      this.advanceFullDance(features, dtSeconds)
    }

    this.player.update(dtSeconds, {
      energy: features.energy,
      musicality: features.musicality,
      flux,
      phase: features.phase
    })
  }

  startDemoLoop(periodMs = 16000): void {
    this.stopDemoLoop()
    this.demoWantsDance = true
    this.demoTimer = window.setInterval(() => {
      this.demoWantsDance = !this.demoWantsDance
    }, periodMs)
  }

  stopDemoLoop(): void {
    if (this.demoTimer != null) {
      clearInterval(this.demoTimer)
      this.demoTimer = null
    }
    this.demoWantsDance = false
  }

  dispose(): void {
    this.stopDemoLoop()
  }

  private updateHysteresis(wants: boolean, dtMs: number): void {
    const enterDelay =
      this.config.mode === 'demo' ? this.config.demoEnterDelayMs : this.config.enterDelayMs
    const exitDelay =
      this.config.mode === 'demo' ? this.config.demoExitDelayMs : this.config.exitDelayMs

    if (wants) {
      this.enterAccumMs += dtMs
      this.exitAccumMs = 0
      if (this.activity === 'idle' && this.enterAccumMs >= enterDelay) {
        this.transitionToDancing()
      }
    } else {
      this.exitAccumMs += dtMs
      this.enterAccumMs = 0
      if (this.activity === 'dancing' && this.exitAccumMs >= exitDelay) {
        this.transitionToIdle()
      }
    }
  }

  private lastBpm = 120

  private transitionToDancing(): void {
    this.activity = 'dancing'
    this.enterAccumMs = 0
    this.startFullDance(this.lastEnergy, this.lastBpm)
  }

  private transitionToIdle(): void {
    this.activity = 'idle'
    this.exitAccumMs = 0
    this.resetDance()
    this.playIdleClip()
  }

  private startFullDance(energy: number, bpm = 0): void {
    const library = [...this.clips.values()]
    const dance = pickFullDance(
      library,
      { bpm, energy, excludeId: this.currentDanceId },
      this.currentDanceId
    )
    this.currentDanceId = dance.id
    this.danceElapsedSec = 0
    this.cyclesCompleted = 0
    const scale = this.clampTimeScale(bpm, dance)
    this.targetTimeScale = scale
    this.currentTimeScale = scale
    this.player.play(dance.id, {
      fadeSeconds: this.config.crossfadeMin,
      loop: true,
      timeScale: scale
    })
    this.player.setTimeScale(scale)
  }

  private resetDance(): void {
    this.currentDanceId = null
    this.danceElapsedSec = 0
    this.cyclesCompleted = 0
    this.currentTimeScale = 1
    this.targetTimeScale = 1
  }

  private advanceFullDance(features: BeatFeatures, dtSeconds: number): void {
    if (!this.currentDanceId) {
      this.startFullDance(features.energy, features.bpm)
      return
    }

    const meta = this.clips.get(this.currentDanceId)
    const scale = this.clampTimeScale(features.bpm, meta)
    this.targetTimeScale = scale
    this.smoothTimeScale(dtSeconds)

    this.danceElapsedSec += dtSeconds * this.currentTimeScale
    const duration = this.danceDurationSec(meta)
    if (this.danceElapsedSec < duration) return

    // Completed one full performance cycle.
    this.cyclesCompleted += 1
    this.danceElapsedSec = this.danceElapsedSec % duration

    // Switch only after a full cycle when BPM/energy no longer fit this dance.
    if (
      meta &&
      shouldSwitchDance(meta, { bpm: features.bpm, energy: features.energy })
    ) {
      this.startFullDance(features.energy, features.bpm)
    }
  }

  private danceDurationSec(meta: ClipMeta | undefined): number {
    if (meta?.durationSec && meta.durationSec > 0) return meta.durationSec
    if (meta) return Math.max(4, (meta.durationBeats / meta.refBPM) * 60)
    return 12
  }

  private smoothTimeScale(dtSeconds: number): void {
    const tau = Math.max(0.05, this.config.timeScaleLerpSeconds)
    const alpha = 1 - Math.exp(-dtSeconds / tau)
    this.currentTimeScale += (this.targetTimeScale - this.currentTimeScale) * alpha
    this.player.setTimeScale(this.currentTimeScale)
  }

  private clampTimeScale(songBpm: number, meta?: ClipMeta): number {
    const ref = meta?.refBPM ?? 120
    const raw = songBpm > 0 ? songBpm / ref : 1
    return Math.min(this.config.timeScaleMax, Math.max(this.config.timeScaleMin, raw))
  }

  private playIdleClip(): void {
    const pool = [...this.clips.values()].filter((c) => c.tags.includes('idle'))
    const clip =
      pool.length > 0
        ? pool[Math.floor(Math.random() * pool.length)]!
        : [...this.clips.values()][0]
    if (!clip) return
    this.player.play(clip.id, {
      fadeSeconds: this.config.crossfadeMin,
      loop: true,
      timeScale: 1
    })
    this.currentTimeScale = 1
    this.targetTimeScale = 1
    this.player.setTimeScale(1)
  }
}
