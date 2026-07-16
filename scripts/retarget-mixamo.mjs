#!/usr/bin/env node
/**
 * Build-time Mixamo FBX → VRM AnimationClip retargeting.
 * Uses pixiv/three-vrm humanoidAnimation retarget logic.
 *
 * Usage:
 *   node scripts/download-mixamo-samples.mjs   # fetch FBX + reference VRM
 *   node scripts/retarget-mixamo.mjs           # retarget all mapped clips
 *   node scripts/retarget-mixamo.mjs --id groove_sway_01
 */
import { mkdir, writeFile, readFile, access } from 'fs/promises'
import { join, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'

// Minimal browser globals for three.js loaders in Node.
if (typeof globalThis.self === 'undefined') globalThis.self = globalThis
if (typeof globalThis.window === 'undefined') globalThis.window = globalThis
if (typeof globalThis.document === 'undefined') {
  globalThis.document = { createElement: () => ({ style: {} }) }
}
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm'
import { retargetMixamoAsset } from './lib/mixamoRetarget.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const MAP_PATH = join(__dirname, 'clip-source-map.json')
const SOURCE_DIR = join(ROOT, 'resources/clips/source/fbx')
const OUT_DIR = join(ROOT, 'resources/clips/retargeted')
const CLIP_LIBRARY_PATH = join(ROOT, 'src/renderer/src/runtime/clipLibrary.ts')

async function loadReferenceVrm(vrmPath) {
  const loader = new GLTFLoader()
  loader.register((parser) => new VRMLoaderPlugin(parser))
  const buffer = await readFile(vrmPath)
  const gltf = await loader.parseAsync(buffer.buffer, pathToFileURL(vrmPath).href)
  const vrm = gltf.userData.vrm
  if (!vrm) throw new Error(`Not a VRM: ${vrmPath}`)
  VRMUtils.removeUnnecessaryVertices(gltf.scene)
  VRMUtils.combineSkeletons(gltf.scene)
  return vrm
}

async function retargetLocalFbx(fbxPath, vrm) {
  const loader = new FBXLoader()
  const buffer = await readFile(fbxPath)
  const asset = loader.parse(buffer.buffer, pathToFileURL(fbxPath).href)
  return retargetMixamoAsset(asset, vrm)
}

async function patchClipLibrary(retargetedIds) {
  let src = await readFile(CLIP_LIBRARY_PATH, 'utf8')
  const block = `export const RETARGETED_CLIP_IDS: readonly string[] = [\n${retargetedIds.map((id) => `  '${id}'`).join(',\n')}\n]`
  src = src.replace(/export const RETARGETED_CLIP_IDS: readonly string\[\] = \[[\s\S]*?\]\n/, `${block}\n`)
  await writeFile(CLIP_LIBRARY_PATH, src)
}

async function main() {
  const args = process.argv.slice(2)
  const onlyId = args.includes('--id') ? args[args.indexOf('--id') + 1] : null

  const map = JSON.parse(await readFile(MAP_PATH, 'utf8'))
  const vrmPath = join(ROOT, map.referenceVrm.local)
  try {
    await access(vrmPath)
  } catch {
    console.error(`Missing ${map.referenceVrm.local}. Run: node scripts/download-mixamo-samples.mjs`)
    process.exit(1)
  }

  await mkdir(OUT_DIR, { recursive: true })
  console.log('Loading reference VRM…')
  const vrm = await loadReferenceVrm(vrmPath)

  const entries = onlyId ? map.sources.filter((s) => s.clipId === onlyId) : map.sources
  if (entries.length === 0) {
    console.error(onlyId ? `Unknown clip id: ${onlyId}` : 'No sources in map')
    process.exit(1)
  }

  const retargetedIds = []
  const manifestEntries = []

  for (const entry of entries) {
    const fbxPath = join(SOURCE_DIR, `${entry.clipId}__${entry.file}`)
    try {
      await access(fbxPath)
    } catch {
      console.warn(`  skip ${entry.clipId}: missing ${fbxPath}`)
      continue
    }

    try {
      const clip = await retargetLocalFbx(fbxPath, vrm)
      clip.name = entry.clipId
      const json = clip.toJSON()
      json.name = entry.clipId
      const outPath = join(OUT_DIR, `${entry.clipId}.json`)
      await writeFile(outPath, JSON.stringify(json))
      retargetedIds.push(entry.clipId)
      manifestEntries.push({
        id: entry.clipId,
        duration: clip.duration,
        tracks: clip.tracks.length,
        source: entry.source,
        license: entry.license,
        fbx: entry.file
      })
      console.log(`  ok ${entry.clipId} (${clip.duration.toFixed(2)}s, ${clip.tracks.length} tracks)`)
    } catch (err) {
      console.warn(`  fail ${entry.clipId}: ${err.message}`)
    }
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    referenceVrm: map.referenceVrm.local,
    count: retargetedIds.length,
    totalMapped: map.sources.length,
    clips: manifestEntries
  }
  await writeFile(join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2))
  await writeFile(join(ROOT, 'resources/clips/library.json'), JSON.stringify(manifest, null, 2))

  if (retargetedIds.length > 0) {
    await patchClipLibrary(retargetedIds)
    console.log(`\nPatched clipLibrary.ts — ${retargetedIds.length} retargeted assetKeys`)
  }

  console.log(`\nRetargeted ${retargetedIds.length}/${map.sources.length} → resources/clips/retargeted/`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
