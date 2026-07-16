import type { AudioGlowDrive } from './audioGlow'

/**
 * Animation player contract used by the choreography engine.
 * Implementations: VrmAnimPlayer (three-vrm) or PlaceholderAnimPlayer.
 */
export interface IAnimPlayer {
  /** Load character model (VRM path or built-in placeholder). */
  load(modelUrl?: string): Promise<void>
  /** Register a named clip (procedural or from AnimationClip). */
  registerClip(id: string, clip: unknown): void
  /** Crossfade to clip; fadeSeconds for blend. */
  play(clipId: string, opts?: { fadeSeconds?: number; loop?: boolean; timeScale?: number }): void
  /** Stop current actions. */
  stop(): void
  /** Advance simulation by dt seconds; optional audio drives foot glow. */
  update(dt: number, audio?: AudioGlowDrive): void
  /** Current playing clip id, if any. */
  getCurrentClipId(): string | null
  /** Set playback rate clamp applied on play. */
  setTimeScale(scale: number): void
  /** Pause / resume rendering loop side effects. */
  setPaused(paused: boolean): void
  /** Match renderer/camera to container after window resize. */
  resizeToContainer(): void
  /** Dispose GPU resources. */
  dispose(): void
}
