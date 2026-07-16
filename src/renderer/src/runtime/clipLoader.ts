import * as THREE from 'three'
import type { ClipMeta } from '@shared/clip'
import { RETARGETED_CLIP_IDS } from './clipLibrary'
import { createProceduralClip } from './proceduralClips'

/** Vite bundles retargeted AnimationClip JSON at build time. */
const retargetedModules = import.meta.glob('../../../../resources/clips/retargeted/*.json', {
  eager: true,
  import: 'default'
}) as Record<string, object>

let parsedCache: Map<string, THREE.AnimationClip> | null = null

function getRetargetedClips(): Map<string, THREE.AnimationClip> {
  if (parsedCache) return parsedCache
  parsedCache = new Map()
  for (const [path, data] of Object.entries(retargetedModules)) {
    const file = path.split('/').pop() ?? ''
    if (file === 'manifest.json') continue
    const id = file.replace(/\.json$/, '')
    try {
      const clip = THREE.AnimationClip.parse(data as THREE.AnimationClipJSON)
      clip.name = id
      parsedCache.set(id, clip)
    } catch (err) {
      console.warn('[clipLoader] failed to parse', id, err)
    }
  }
  return parsedCache
}

export function hasRetargetedClip(id: string): boolean {
  return getRetargetedClips().has(id) || RETARGETED_CLIP_IDS.includes(id)
}

export function getRetargetedClipStats(): { bundled: number; declared: number } {
  return { bundled: getRetargetedClips().size, declared: RETARGETED_CLIP_IDS.length }
}

/**
 * Load a dance clip: retargeted Mixamo JSON when present, else procedural fallback.
 */
export function loadClipForMeta(meta: ClipMeta): THREE.AnimationClip {
  const retargeted = getRetargetedClips().get(meta.id)
  if (retargeted) return retargeted.clone()

  if (meta.assetKey.startsWith('retargeted:')) {
    console.warn(`[clipLoader] missing retargeted asset for ${meta.id}, using procedural fallback`)
  }

  return createProceduralClip(meta.id, meta.assetKey, meta.refBPM, meta.durationBeats)
}

/** Register all library clips on an animation player. */
export function registerClipLibrary(
  player: { registerClip(id: string, clip: unknown): void },
  library: ClipMeta[]
): { retargeted: number; procedural: number } {
  let retargeted = 0
  let procedural = 0
  for (const meta of library) {
    const clip = loadClipForMeta(meta)
    player.registerClip(meta.id, clip)
    if (hasRetargetedClip(meta.id) && getRetargetedClips().has(meta.id)) retargeted++
    else procedural++
  }
  return { retargeted, procedural }
}
