import type { BeatFeatures } from '@shared/clip'
import { BeatTracker, type WorkletFeatureFrame } from './BeatTracker'

/**
 * Captures loopback/system audio via getDisplayMedia.
 * Spectral flux + musicity run in AudioWorklet; main thread only consumes features.
 */
export class AudioFeaturePipeline {
  private ctx: AudioContext | null = null
  private worklet: AudioWorkletNode | null = null
  private stream: MediaStream | null = null
  private tracker = new BeatTracker()
  private running = false
  private latest: WorkletFeatureFrame | null = null

  async start(): Promise<boolean> {
    if (this.running) return true
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: 1, height: 1 },
        audio: true
      })
      for (const t of stream.getVideoTracks()) {
        t.stop()
        stream.removeTrack(t)
      }
      if (stream.getAudioTracks().length === 0) {
        stream.getTracks().forEach((t) => t.stop())
        return false
      }

      this.stream = stream
      this.ctx = new AudioContext()
      await this.ctx.audioWorklet.addModule(
        new URL('./feature-processor.worklet.ts', import.meta.url)
      )

      this.worklet = new AudioWorkletNode(this.ctx, 'pet-feature-processor')
      this.worklet.port.onmessage = (ev: MessageEvent<WorkletFeatureFrame & { type: string }>) => {
        if (ev.data?.type === 'features') {
          this.latest = ev.data
          this.tracker.ingest(ev.data)
        }
      }

      const src = this.ctx.createMediaStreamSource(stream)
      src.connect(this.worklet)

      this.running = true
      return true
    } catch (err) {
      console.warn('[AudioFeaturePipeline] loopback/worklet failed', err)
      return false
    }
  }

  stop(): void {
    this.running = false
    this.worklet?.port.close()
    this.worklet?.disconnect()
    this.worklet = null
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    void this.ctx?.close()
    this.ctx = null
    this.latest = null
    this.tracker.reset()
  }

  isRunning(): boolean {
    return this.running
  }

  /** Call ~30Hz from render loop; returns latest beat features from worklet pipeline. */
  sample(): BeatFeatures {
    if (!this.running) {
      return {
        bpm: 120,
        phase: 0,
        confidence: 0,
        energy: 0,
        musicality: 0,
        nextAccentMs: 0
      }
    }

    const now = performance.now()
    const energy = this.latest?.energy ?? 0
    return this.tracker.toFeatures(energy, now)
  }

  /** Normalized spectral flux in ~[0, 1] for visual glow. */
  getFlux(): number {
    const raw = this.latest?.flux ?? 0
    return Math.min(1, Math.max(0, raw * 2.2))
  }
}
