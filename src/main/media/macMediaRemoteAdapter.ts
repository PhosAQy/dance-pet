import { execFile } from 'child_process'
import { existsSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'
import { promisify } from 'util'
import { app } from 'electron'
import type { NowPlayingState } from '@shared/media'

const execFileAsync = promisify(execFile)

export interface MediaRemoteAdapterPaths {
  script: string
  framework: string
  testClient: string
  origin: 'bundled' | 'homebrew' | 'env'
}

let cachedPaths: MediaRemoteAdapterPaths | null | undefined
let selfTestOk: boolean | null = null
let lastSelfTestAt = 0

const SELF_TEST_TTL_MS = 5 * 60 * 1000

function firstExisting(paths: string[]): string | null {
  for (const p of paths) {
    if (p && existsSync(p)) return p
  }
  return null
}

/** Resolve mediaremote-adapter.pl + framework + test client from bundled / Homebrew / env. */
export function resolveMediaRemoteAdapterPaths(): MediaRemoteAdapterPaths | null {
  if (cachedPaths !== undefined) return cachedPaths

  const envDir = process.env.PET_MEDIAREMOTE_DIR?.trim()
  if (envDir) {
    const script = join(envDir, 'mediaremote-adapter.pl')
    const framework = join(envDir, 'MediaRemoteAdapter.framework')
    const testClient = join(envDir, 'MediaRemoteAdapterTestClient')
    if (existsSync(script) && existsSync(framework) && existsSync(testClient)) {
      cachedPaths = { script, framework, testClient, origin: 'env' }
      return cachedPaths
    }
  }

  const brewPrefix = process.arch === 'arm64' ? '/opt/homebrew' : '/usr/local'
  const brewCandidates: MediaRemoteAdapterPaths[] = [
    {
      script: join(brewPrefix, 'lib/media-control/mediaremote-adapter.pl'),
      framework: join(brewPrefix, 'Frameworks/MediaRemoteAdapter.framework'),
      testClient: join(brewPrefix, 'lib/media-control/MediaRemoteAdapterTestClient'),
      origin: 'homebrew'
    },
    {
      script: join(brewPrefix, 'Cellar/media-control/0.7.6/lib/media-control/mediaremote-adapter.pl'),
      framework: join(brewPrefix, 'Cellar/media-control/0.7.6/Frameworks/MediaRemoteAdapter.framework'),
      testClient: join(brewPrefix, 'Cellar/media-control/0.7.6/lib/media-control/MediaRemoteAdapterTestClient'),
      origin: 'homebrew'
    }
  ]

  for (const c of brewCandidates) {
    if (existsSync(c.script) && existsSync(c.framework) && existsSync(c.testClient)) {
      cachedPaths = c
      return cachedPaths
    }
  }

  const bundledRoots = [
    join(__dirname, 'mediaremote'),
    join(app.getAppPath(), 'src/main/media/mediaremote'),
    join(app.getAppPath(), 'out/main/mediaremote')
  ]

  for (const root of bundledRoots) {
    const script = join(root, 'mediaremote-adapter.pl')
    const framework = join(root, 'MediaRemoteAdapter.framework')
    const testClient = join(root, 'MediaRemoteAdapterTestClient')
    if (existsSync(script) && existsSync(framework) && existsSync(testClient)) {
      cachedPaths = { script, framework, testClient, origin: 'bundled' }
      return cachedPaths
    }
  }

  cachedPaths = null
  return null
}

async function runAdapter(
  paths: MediaRemoteAdapterPaths,
  command: string,
  extraArgs: string[] = []
): Promise<{ stdout: string; code: number }> {
  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/perl',
      [paths.script, paths.framework, paths.testClient, command, ...extraArgs],
      { timeout: 4500, env: { ...process.env, HOME: homedir() } }
    )
    return { stdout: stdout.trim(), code: 0 }
  } catch (err: unknown) {
    const e = err as { stdout?: string; code?: number }
    return { stdout: (e.stdout ?? '').trim(), code: typeof e.code === 'number' ? e.code : 1 }
  }
}

/** Self-test adapter entitlement; cached for 5 minutes. */
export async function selfTestMediaRemoteAdapter(): Promise<boolean> {
  const now = Date.now()
  if (selfTestOk != null && now - lastSelfTestAt < SELF_TEST_TTL_MS) return selfTestOk

  const paths = resolveMediaRemoteAdapterPaths()
  if (!paths) {
    selfTestOk = false
    lastSelfTestAt = now
    return false
  }

  const { code } = await runAdapter(paths, 'test')
  selfTestOk = code === 0
  lastSelfTestAt = now
  if (!selfTestOk) {
    console.warn('[macMediaRemote] adapter self-test failed', { origin: paths.origin })
  } else {
    console.info('[macMediaRemote] adapter OK', { origin: paths.origin })
  }
  return selfTestOk
}

interface MediaRemotePayload {
  playing?: boolean | null
  title?: string | null
  artist?: string | null
  bundleIdentifier?: string | null
}

function bundleToSource(bundleId: string | null | undefined): string {
  if (!bundleId) return 'MediaRemote'
  const map: Record<string, string> = {
    'com.apple.Music': 'Music',
    'com.spotify.client': 'Spotify',
    'com.google.Chrome': 'Chrome',
    'com.apple.Safari': 'Safari',
    'com.colliderli.iina': 'IINA',
    'org.videolan.vlc': 'VLC',
    'com.tidal.desktop': 'Tidal'
  }
  return map[bundleId] ?? bundleId.split('.').pop() ?? 'MediaRemote'
}

/** One-shot MediaRemote get via perl adapter; null when unavailable or no media. */
export async function probeMediaRemoteGet(): Promise<NowPlayingState | null> {
  const paths = resolveMediaRemoteAdapterPaths()
  if (!paths) return null

  const ok = await selfTestMediaRemoteAdapter()
  if (!ok) return null

  const { stdout, code } = await runAdapter(paths, 'get', ['--no-artwork'])
  if (code !== 0 || !stdout || stdout === 'null') return null

  let payload: MediaRemotePayload
  try {
    payload = JSON.parse(stdout) as MediaRemotePayload
  } catch {
    return null
  }

  if (payload.title == null && payload.playing == null) return null

  return {
    isPlaying: payload.playing === true,
    title: payload.title ?? '',
    artist: payload.artist ?? '',
    source: bundleToSource(payload.bundleIdentifier),
    probe: 'mediaremote',
    updatedAt: Date.now()
  }
}

/** Optional: invoke `media-control get` when on PATH (dev convenience). */
export async function probeMediaControlCli(): Promise<NowPlayingState | null> {
  const bin = firstExisting(['/opt/homebrew/bin/media-control', '/usr/local/bin/media-control'])
  if (!bin) return null

  try {
    const { stdout } = await execFileAsync(bin, ['get', '--no-artwork'], { timeout: 3500 })
    const line = stdout.trim()
    if (!line || line === 'null') return null
    const payload = JSON.parse(line) as MediaRemotePayload
    if (payload.title == null && payload.playing == null) return null
    return {
      isPlaying: payload.playing === true,
      title: payload.title ?? '',
      artist: payload.artist ?? '',
      source: bundleToSource(payload.bundleIdentifier),
      probe: 'mediaremote',
      updatedAt: Date.now()
    }
  } catch {
    return null
  }
}
