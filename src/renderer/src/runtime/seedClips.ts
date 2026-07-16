import type { ClipMeta } from '@shared/clip'

/** Seed clip library for M0 — procedural animations keyed by assetKey. */
export const SEED_CLIPS: ClipMeta[] = [
  {
    id: 'idle_breathe',
    assetKey: 'proc:idle',
    tags: ['idle'],
    styles: ['default'],
    energyMin: 0,
    energyMax: 0.2,
    refBPM: 120,
    loop: true,
    durationBeats: 8
  },
  {
    id: 'groove_sway',
    assetKey: 'proc:groove',
    tags: ['groove'],
    styles: ['default'],
    energyMin: 0.2,
    energyMax: 0.65,
    refBPM: 120,
    loop: true,
    durationBeats: 16,
    exitTo: ['hype_bounce']
  },
  {
    id: 'hype_bounce',
    assetKey: 'proc:hype',
    tags: ['hype'],
    styles: ['silly'],
    energyMin: 0.55,
    energyMax: 1,
    refBPM: 128,
    loop: true,
    durationBeats: 16
  },
  {
    id: 'accent_nod',
    assetKey: 'proc:accent',
    tags: ['accent'],
    styles: ['default'],
    energyMin: 0.3,
    energyMax: 1,
    refBPM: 120,
    loop: false,
    durationBeats: 1,
    exitTo: ['groove_sway', 'hype_bounce']
  }
]
