import type { ClipMeta, TempoBand } from '@shared/clip'

export interface DancePickContext {
  /** Detected song BPM (0 if unknown). */
  bpm: number
  /** Normalized energy 0–1. */
  energy: number
  /** Avoid immediately repeating this clip id. */
  excludeId?: string | null
}

const TEMPO_ORDER: TempoBand[] = ['slow', 'mid', 'up', 'fast']

/** Map song BPM → coarse tempo band. */
export function tempoBandFromBpm(bpm: number): TempoBand {
  if (bpm <= 0) return 'mid'
  if (bpm < 100) return 'slow'
  if (bpm < 118) return 'mid'
  if (bpm < 132) return 'up'
  return 'fast'
}

function bpmWindow(c: ClipMeta): { min: number; max: number; ref: number } {
  const ref = c.refBPM || 120
  return {
    min: c.bpmMin ?? ref - 12,
    max: c.bpmMax ?? ref + 12,
    ref
  }
}

/**
 * Score how well a dance matches the song.
 * Rhythm (BPM) dominates; energy is a secondary tie-breaker.
 */
export function scoreDanceForSong(clip: ClipMeta, ctx: DancePickContext): number {
  const { min, max, ref } = bpmWindow(clip)
  const bpm = ctx.bpm > 0 ? ctx.bpm : ref

  let bpmScore: number
  if (bpm >= min && bpm <= max) {
    const mid = (min + max) / 2
    const half = Math.max(1, (max - min) / 2)
    bpmScore = 1 - (Math.abs(bpm - mid) / half) * 0.25
  } else {
    const dist = bpm < min ? min - bpm : bpm - max
    // Soft falloff so near-miss tempos still keep a large candidate pool
    bpmScore = Math.max(0, 1 - dist / 80)
  }

  const e = Math.max(0, Math.min(1, ctx.energy))
  let energyScore: number
  if (e >= clip.energyMin && e <= clip.energyMax) {
    energyScore = 1
  } else {
    const dist = e < clip.energyMin ? clip.energyMin - e : e - clip.energyMax
    energyScore = Math.max(0, 1 - dist / 0.45)
  }

  const songBand = tempoBandFromBpm(bpm)
  const clipBand = clip.tempoBand ?? tempoBandFromBpm(ref)
  const bandBonus =
    clipBand === songBand
      ? 0.12
      : Math.abs(TEMPO_ORDER.indexOf(clipBand) - TEMPO_ORDER.indexOf(songBand)) === 1
        ? 0.04
        : 0

  return bpmScore * 0.65 + energyScore * 0.35 + bandBonus
}

/**
 * Pick a complete Mixamo dance: BPM-weighted, then random among good matches.
 */
export function pickFullDance(
  library: readonly ClipMeta[],
  energyOrCtx: number | DancePickContext,
  excludeId: string | null = null
): ClipMeta {
  const ctx: DancePickContext =
    typeof energyOrCtx === 'number'
      ? { bpm: 0, energy: energyOrCtx, excludeId }
      : { ...energyOrCtx, excludeId: energyOrCtx.excludeId ?? excludeId }

  const dances = listFullDances(library)
  const pool = dances.length > 0 ? dances : [...library]
  let candidates = pool
  if (ctx.excludeId && candidates.length > 1) {
    const without = candidates.filter((c) => c.id !== ctx.excludeId)
    if (without.length > 0) candidates = without
  }

  const scored = candidates
    .map((c) => ({ c, s: scoreDanceForSong(c, ctx) }))
    .sort((a, b) => b.s - a.s)

  const best = scored[0]!.s
  // Wide shortlist so every tempo keeps many dances in play.
  const shortlist = scored.filter((x) => x.s >= best * 0.45 || x.s >= 0.35)
  const weights = shortlist.map((x) => Math.max(0.05, x.s) ** 1.6)
  const sum = weights.reduce((a, b) => a + b, 0)
  let r = Math.random() * sum
  for (let i = 0; i < shortlist.length; i++) {
    r -= weights[i]!
    if (r <= 0) return shortlist[i]!.c
  }
  return shortlist[shortlist.length - 1]!.c
}

/**
 * After a full cycle: switch if BPM/energy mismatch, or randomly for variety (~40%).
 */
export function shouldSwitchDance(current: ClipMeta, ctx: DancePickContext): boolean {
  const { min, max } = bpmWindow(current)
  const bpm = ctx.bpm
  // Only force-switch when far outside the (already wide) BPM window
  if (bpm > 0 && (bpm < min - 20 || bpm > max + 20)) return true
  const e = ctx.energy
  if (e < current.energyMin - 0.35 || e > current.energyMax + 0.35) return true
  if (scoreDanceForSong(current, ctx) < 0.25) return true
  // Random variety after a full loop
  return Math.random() < 0.45
}

export function listFullDances(library: readonly ClipMeta[]): ClipMeta[] {
  return library.filter((c) => c.tags.includes('groove') || c.tags.includes('hype'))
}

export function listDancesByTempo(
  library: readonly ClipMeta[],
  band: TempoBand
): ClipMeta[] {
  return listFullDances(library).filter((c) => (c.tempoBand ?? 'mid') === band)
}
