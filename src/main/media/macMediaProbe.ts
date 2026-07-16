import { execFile } from 'child_process'
import { promisify } from 'util'
import type { NowPlayingState } from '@shared/media'
import {
  probeMediaControlCli,
  probeMediaRemoteGet,
  resolveMediaRemoteAdapterPaths,
  selfTestMediaRemoteAdapter
} from './macMediaRemoteAdapter'

const execFileAsync = promisify(execFile)

const SILENT: NowPlayingState = {
  isPlaying: false,
  title: '',
  artist: '',
  source: '',
  probe: 'none',
  updatedAt: 0
}

async function runAppleScript(script: string): Promise<string> {
  const { stdout } = await execFileAsync('osascript', ['-e', script], { timeout: 2500 })
  return stdout.trim()
}

type AppleScriptApp = {
  name: string
  script: string
}

/** AppleScript probes for common macOS media apps (fallback when MediaRemote unavailable). */
const APPLESCRIPT_APPS: AppleScriptApp[] = [
  {
    name: 'Music',
    script: `
      tell application "Music"
        if it is running then
          if player state is playing then
            return "playing|" & (name of current track) & "|" & (artist of current track)
          else if player state is paused then
            return "paused|" & (name of current track) & "|" & (artist of current track)
          end if
        end if
      end tell
    `
  },
  {
    name: 'Spotify',
    script: `
      tell application "Spotify"
        if it is running then
          set s to player state as string
          return s & "|" & (name of current track) & "|" & (artist of current track)
        end if
      end tell
    `
  },
  {
    name: 'VLC',
    script: `
      tell application "VLC"
        if it is running then
          set s to state as string
          if s is "playing" then
            return "playing|" & (name of current item) & "|VLC"
          else if s is "paused" then
            return "paused|" & (name of current item) & "|VLC"
          end if
        end if
      end tell
    `
  },
  {
    name: 'IINA',
    script: `
      tell application "IINA"
        if it is running then
          if playing is true then
            return "playing|" & (name of current file) & "|IINA"
          else if paused is true then
            return "paused|" & (name of current file) & "|IINA"
          end if
        end if
      end tell
    `
  },
  {
    name: 'Podcasts',
    script: `
      tell application "Podcasts"
        if it is running then
          if player state is playing then
            return "playing|" & (name of current track) & "|Podcasts"
          else if player state is paused then
            return "paused|" & (name of current track) & "|Podcasts"
          end if
        end if
      end tell
    `
  }
]

async function probeAppleScriptApp(app: AppleScriptApp): Promise<NowPlayingState | null> {
  try {
    const out = await runAppleScript(app.script)
    if (!out) return null
    const [state, title = '', artist = ''] = out.split('|')
    return {
      isPlaying: state === 'playing',
      title,
      artist,
      source: app.name,
      probe: 'applescript',
      updatedAt: Date.now()
    }
  } catch {
    return null
  }
}

async function probeAppleScriptChain(): Promise<NowPlayingState | null> {
  let paused: NowPlayingState | null = null
  for (const app of APPLESCRIPT_APPS) {
    const result = await probeAppleScriptApp(app)
    if (!result) continue
    if (result.isPlaying) return result
    if (!paused) paused = result
  }
  return paused
}

/** Exposed for diagnostics / README: which backend is active. */
export async function getMacMediaProbeStatus(): Promise<{
  adapter: 'mediaremote' | 'applescript-only'
  adapterOrigin: string | null
  selfTestOk: boolean
}> {
  const paths = resolveMediaRemoteAdapterPaths()
  const selfTestOk = paths ? await selfTestMediaRemoteAdapter() : false
  return {
    adapter: selfTestOk ? 'mediaremote' : 'applescript-only',
    adapterOrigin: paths?.origin ?? null,
    selfTestOk
  }
}

/**
 * macOS Now Playing probe chain:
 * MediaRemote adapter (Control Center / all players) → AppleScript (Music/Spotify/VLC/IINA/Podcasts).
 */
export async function probeMacNowPlaying(): Promise<NowPlayingState> {
  const mr = (await probeMediaRemoteGet()) ?? (await probeMediaControlCli())
  if (mr?.isPlaying) return mr
  if (mr && (mr.title || mr.source)) return mr

  const apple = await probeAppleScriptChain()
  if (apple?.isPlaying) return apple
  if (apple) return apple
  if (mr) return mr

  return { ...SILENT, updatedAt: Date.now() }
}
