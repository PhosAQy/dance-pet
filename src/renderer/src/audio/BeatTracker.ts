import type { BeatFeatures } from '@shared/clip'

export interface WorkletFeatureFrame {
  flux: number
  energy: number
  flatness: number
  fluxVariance: number
  onset: boolean
  timestamp: number
}

/**
 * Beat tracker with interval smoothing + comb-filter BPM estimation on flux history.
 */
export class BeatTracker {
  private lastOnset = 0
  private intervals: number[] = []
  private fluxRing: number[] = []
  private fluxTimestamps: number[] = []
  bpm = 120
  phase = 0
  confidence = 0
  private beatStart = 0
  private musicality = 0.5

  private static readonly RING_MAX = 96
  private static readonly MIN_BPM = 60
  private static readonly MAX_BPM = 200

  ingest(frame: WorkletFeatureFrame): void {
    this.musicality = Math.min(
      1,
      frame.fluxVariance * 0.02 + (1 - frame.flatness) * 0.5 + frame.energy * 0.3
    )

    this.fluxRing.push(frame.flux)
    this.fluxTimestamps.push(frame.timestamp * 1000)
    if (this.fluxRing.length > BeatTracker.RING_MAX) {
      this.fluxRing.shift()
      this.fluxTimestamps.shift()
    }

    if (frame.onset) {
      this.noteOnset(frame.timestamp * 1000)
    }

    const comb = this.estimateBpmComb()
    if (comb.confidence > this.confidence * 0.85) {
      this.bpm = this.bpm * 0.65 + comb.bpm * 0.35
      this.confidence = Math.max(this.confidence * 0.98, comb.confidence)
    }
  }

  noteOnset(nowMs: number): void {
    if (this.lastOnset > 0) {
      const dt = nowMs - this.lastOnset
      if (dt > 250 && dt < 2000) {
        this.intervals.push(dt)
        if (this.intervals.length > 12) this.intervals.shift()
        const avg = this.intervals.reduce((a, b) => a + b, 0) / this.intervals.length
        const est = 60000 / avg
        if (est >= BeatTracker.MIN_BPM && est <= BeatTracker.MAX_BPM) {
          this.bpm = this.bpm * 0.7 + est * 0.3
          this.confidence = Math.min(1, Math.max(this.confidence, this.intervals.length / 8))
        }
      }
    }
    this.lastOnset = nowMs
    this.beatStart = nowMs
  }

  /** Comb filter over flux ring: score periodicity at candidate BPMs. */
  private estimateBpmComb(): { bpm: number; confidence: number } {
    if (this.fluxRing.length < 32) return { bpm: this.bpm, confidence: 0 }

    const n = this.fluxRing.length
    const t0 = this.fluxTimestamps[0]!
    const tLast = this.fluxTimestamps[n - 1]!
    const spanMs = tLast - t0
    if (spanMs < 1500) return { bpm: this.bpm, confidence: 0 }

    let bestBpm = this.bpm
    let bestScore = 0

    for (let bpm = BeatTracker.MIN_BPM; bpm <= BeatTracker.MAX_BPM; bpm += 2) {
      const periodMs = 60000 / bpm
      let score = 0
      for (let i = 0; i < n; i++) {
        const t = this.fluxTimestamps[i]! - t0
        const phase = (t % periodMs) / periodMs
        const weight = Math.cos(phase * 2 * Math.PI) * 0.5 + 0.5
        score += this.fluxRing[i]! * weight
      }
      score /= n
      if (score > bestScore) {
        bestScore = score
        bestBpm = bpm
      }
    }

    const meanFlux = this.fluxRing.reduce((a, b) => a + b, 0) / n
    const confidence = meanFlux > 0 ? Math.min(1, (bestScore / meanFlux - 0.5) * 0.4) : 0
    return { bpm: bestBpm, confidence: Math.max(0, confidence) }
  }

  tick(nowMs: number): void {
    const period = 60000 / this.bpm
    const elapsed = nowMs - this.beatStart
    this.phase = (elapsed % period) / period
  }

  nextAccentMs(nowMs: number): number {
    const period = 60000 / this.bpm
    const elapsed = nowMs - this.beatStart
    const inBeat = elapsed % period
    return period - inBeat
  }

  toFeatures(energy: number, nowMs: number): BeatFeatures {
    this.tick(nowMs)
    return {
      bpm: this.bpm,
      phase: this.phase,
      confidence: this.confidence,
      energy,
      musicality: this.musicality,
      nextAccentMs: this.nextAccentMs(nowMs)
    }
  }

  reset(): void {
    this.lastOnset = 0
    this.intervals = []
    this.fluxRing = []
    this.fluxTimestamps = []
    this.bpm = 120
    this.phase = 0
    this.confidence = 0
    this.beatStart = 0
    this.musicality = 0.5
  }
}
