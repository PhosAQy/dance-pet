/** Shared choreography thresholds (A3 / A14 acceptance). */
export const CHOREO_THRESHOLDS = {
  /** Below this musicality score → idle sway only (podcasts etc.). */
  musicalityMin: 0.35,
  /** Minimum normalized energy to enter dance pools. */
  energyMin: 0.15,
  /** Beat tracker confidence required for accent scheduling. */
  accentConfidenceMin: 0.5,
  /** ms window before predicted accent to trigger accent clip. */
  accentLeadMs: 120
} as const

/** True when loopback features look like music (not silence / speech-only). */
export function isMusicalEnough(features: {
  musicality: number
  energy: number
}): boolean {
  return (
    features.musicality >= CHOREO_THRESHOLDS.musicalityMin &&
    features.energy > CHOREO_THRESHOLDS.energyMin
  )
}

/**
 * Whether choreography should try to enter dance this frame (before hysteresis).
 * `gatePlaying` is the effective gate: Now Playing OR audio-energy bypass.
 */
export function wantsDanceForMode(
  mode: 'strong' | 'weak' | 'demo',
  gatePlaying: boolean,
  features: { musicality: number; energy: number },
  demoWants: boolean
): boolean {
  if (mode === 'demo') return demoWants
  if (!gatePlaying) return false
  if (mode === 'weak') return true
  return isMusicalEnough(features)
}

/** Hysteresis defaults — short enter/exit lag (see docs/choreography.md). */
export const CHOREO_HYSTERESIS = {
  enterDelayMs: 1000,
  exitDelayMs: 1000,
  demoEnterDelayMs: 1000,
  demoExitDelayMs: 1000
} as const
