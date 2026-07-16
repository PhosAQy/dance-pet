#!/usr/bin/env node
/**
 * 下载可再分发的默认 VRM 与随包皮肤到 resources/。
 * 来源与许可见 resources/models/LICENSE、resources/skins/LICENSE。
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const ASSETS = [
  {
    url: 'https://raw.githubusercontent.com/vrm-c/vrm-specification/master/samples/VRM1_Constraint_Twist_Sample/vrm/VRM1_Constraint_Twist_Sample.vrm',
    dest: join(root, 'resources/models/default.vrm')
  },
  {
    url: 'https://raw.githubusercontent.com/madjin/vrm-samples/master/cryptovoxels.vrm',
    dest: join(root, 'resources/skins/cryptovoxels.vrm')
  }
]

async function download(url, dest) {
  await mkdir(dirname(dest), { recursive: true })
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  const buf = Buffer.from(await res.arrayBuffer())
  await writeFile(dest, buf)
  console.log(`✓ ${dest} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`)
}

for (const { url, dest } of ASSETS) {
  await download(url, dest)
}

console.log('Done. See resources/models/LICENSE and resources/skins/LICENSE.')
