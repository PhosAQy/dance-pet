/** Now Playing state pushed from main → renderer. */
export interface NowPlayingState {
  isPlaying: boolean
  title: string
  artist: string
  /** Source app name, e.g. Music / Spotify / Chrome. */
  source: string
  /** How the state was obtained. */
  probe: 'smtc' | 'applescript' | 'mediaremote' | 'none'
  /** Monotonic timestamp (ms) when this sample was taken. */
  updatedAt: number
}

export type FollowMode = 'strong' | 'weak' | 'demo'

export const PET_BASE_WIDTH = 420
export const PET_BASE_HEIGHT = 560
export const PET_MIN_SCALE = 0.1
export const PET_MAX_SCALE = 1.8
export const PET_SCALE_STEP = 0.1

export interface AppSettings {
  followMode: FollowMode
  autoLaunch: boolean
  hideOnFullscreen: boolean
  /** Check for app updates on startup (packaged builds only). */
  autoUpdate: boolean
  /** Pet window scale relative to the 420×560 base size. */
  petScale: number
}

export const DEFAULT_SETTINGS: AppSettings = {
  followMode: 'strong',
  autoLaunch: false,
  hideOnFullscreen: true,
  autoUpdate: true,
  petScale: 1
}
