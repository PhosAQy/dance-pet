#!/usr/bin/env node
/**
 * Download complete Mixamo dance performances (not gesture fragments).
 * Source map: scripts/dance-source-map.json
 */
import { mkdir, writeFile, readFile, access } from 'fs/promises'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const MAP_PATH = join(__dirname, 'dance-source-map.json')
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
  await ensureFile(join(ROOT, map.referenceVrm.local), map.referenceVrm.url, map.referenceVrm.local)

  console.log('\nFull Mixamo dance sources (FBX / GLB)')
  let n = 0
  for (const entry of map.sources) {
    const localName = `${entry.clipId}__${entry.file}`
    if (await ensureFile(join(SOURCE_DIR, localName), entry.url, localName)) n++
  }

  console.log(`\nDone. downloaded=${n}, total=${map.sources.length}`)
  console.log('Next: npm run dances:retarget')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
