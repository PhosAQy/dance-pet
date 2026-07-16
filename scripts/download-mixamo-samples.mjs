#!/usr/bin/env node
/**
 * Download public Mixamo FBX samples + reference VRM for the retarget pipeline.
 * Sources documented in scripts/clip-source-map.json.
 */
import { mkdir, writeFile, readFile, access } from 'fs/promises'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const MAP_PATH = join(__dirname, 'clip-source-map.json')
const SOURCE_DIR = join(ROOT, 'resources/clips/source/fbx')
const MODELS_DIR = join(ROOT, 'resources/models')

async function download(url, dest) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  const buf = Buffer.from(await res.arrayBuffer())
  await writeFile(dest, buf)
  return buf.length
}

async function ensureFile(path, url, label) {
  try {
    await access(path)
    console.log(`  skip (exists): ${label}`)
    return false
  } catch {
    const bytes = await download(url, path)
    console.log(`  ok ${label} (${(bytes / 1024).toFixed(0)} KB)`)
    return true
  }
}

async function main() {
  const map = JSON.parse(await readFile(MAP_PATH, 'utf8'))
  await mkdir(SOURCE_DIR, { recursive: true })
  await mkdir(MODELS_DIR, { recursive: true })

  console.log('Reference VRM')
  const vrmDest = join(ROOT, map.referenceVrm.local)
  await ensureFile(vrmDest, map.referenceVrm.url, map.referenceVrm.local)

  console.log('\nMixamo FBX sources')
  let downloaded = 0
  const seen = new Set()
  for (const entry of map.sources) {
    const localName = `${entry.clipId}__${entry.file}`
    const dest = join(SOURCE_DIR, localName)
    if (seen.has(entry.url)) {
      // Re-use same FBX for multiple clip ids when URL duplicated
      const first = map.sources.find((s) => s.url === entry.url)
      const firstDest = join(SOURCE_DIR, `${first.clipId}__${first.file}`)
      try {
        await access(firstDest)
        const data = await readFile(firstDest)
        await writeFile(dest, data)
        console.log(`  copy ${localName} from ${first.clipId}`)
        continue
      } catch {
        /* fall through to download */
      }
    }
    seen.add(entry.url)
    if (await ensureFile(dest, entry.url, localName)) downloaded++
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    referenceVrm: map.referenceVrm.local,
    fbxCount: map.sources.length,
    entries: map.sources.map((s) => ({
      clipId: s.clipId,
      fbx: `source/fbx/${s.clipId}__${s.file}`,
      source: s.source,
      license: s.license
    }))
  }
  await writeFile(join(ROOT, 'resources/clips/source-manifest.json'), JSON.stringify(manifest, null, 2))
  console.log(`\nDone. Downloaded ${downloaded} new files → resources/clips/source/fbx/`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
