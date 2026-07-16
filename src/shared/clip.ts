/** Clip tags used by the choreography engine to select pools. */
export type ClipTag = 'idle' | 'groove' | 'hype' | 'accent' | 'transition'

/** Style labels for future Mixamo library filtering. */
export type ClipStyle = 'hiphop' | 'house' | 'silly' | 'default'

/** Tempo band used to match song BPM → dance. */
export type TempoBand = 'slow' | 'mid' | 'up' | 'fast'

/**
 * Metadata for one dance clip (AnimationClip + annotation).
 * Runtime animation data lives elsewhere; this is the selection contract.
 */
export interface ClipMeta {
  id: string
  /** Path or key to the AnimationClip asset (FBX-retargeted / procedural). */
  assetKey: string
  tags: ClipTag[]
  styles?: ClipStyle[]
  energyMin: number
  energyMax: number
  /** Reference BPM the clip was authored / retargeted at. */
  refBPM: number
  /** Inclusive BPM range this dance fits best. */
  bpmMin?: number
  bpmMax?: number
  /** Coarse tempo class for UI / docs. */
  tempoBand?: TempoBand
  loop: boolean
  durationBeats: number
  /** Real AnimationClip length in seconds (full mocap dances). */
  durationSec?: number
  /** Preferred next clip ids when this clip exits (optional hints). */
  exitTo?: string[]
}

/** Live audio / beat features fed into the choreography engine. */
export interface BeatFeatures {
  bpm: number
  /** Phase in [0, 1) within the current beat. */
  phase: number
  /** Beat tracker confidence in [0, 1]. */
  confidence: number
  /** Normalized energy envelope in [0, 1]. */
  energy: number
  /** Musicality score; low values → light sway only (podcasts etc.). */
  musicality: number
  /** Predicted time (ms from now) until the next strong beat. */
  nextAccentMs: number
}

export type PetState = 'idle' | 'dance' | 'hidden' | 'paused'

export type ChoreoMode = 'strong' | 'weak' | 'demo'

export interface ChoreoConfig {
  mode: ChoreoMode
  /** Clamp for songBPM / clip.refBPM. */
  timeScaleMin: number
  timeScaleMax: number
  /** @deprecated Routine playback replaces bar-quantized random swaps. */
  barsPerSwap: number
  beatsPerBar: number
  /** ms of continuous dance conditions before idle → dancing (strong/weak). */
  enterDelayMs: number
  /** ms of continuous stop/low-musicality before dancing → idle (strong/weak). */
  exitDelayMs: number
  /** Shorter hysteresis for demo mode — still avoids twitchy on/off. */
  demoEnterDelayMs: number
  demoExitDelayMs: number
  /** Crossfade duration range between routine clips (seconds). */
  crossfadeMin: number
  crossfadeMax: number
  /** Seconds to lerp timeScale toward target BPM ratio. */
  timeScaleLerpSeconds: number
}

export const DEFAULT_CHOREO_CONFIG: ChoreoConfig = {
  mode: 'demo',
  timeScaleMin: 0.75,
  timeScaleMax: 1.33,
  barsPerSwap: 8,
  beatsPerBar: 4,
  enterDelayMs: 1000,
  exitDelayMs: 1000,
  demoEnterDelayMs: 1000,
  demoExitDelayMs: 1000,
  crossfadeMin: 0.4,
  crossfadeMax: 0.8,
  timeScaleLerpSeconds: 0.6
}

/** IPC channel names shared by main / preload / renderer. */
export const IpcChannels = {
  setIgnoreMouse: 'pet:set-ignore-mouse',
  setWindowVisible: 'pet:set-window-visible',
  getFullscreenState: 'pet:get-fullscreen-state',
  fullscreenChanged: 'pet:fullscreen-changed',
  trayAction: 'pet:tray-action',
  dragWindow: 'pet:drag-window',
  beginWindowDrag: 'pet:begin-window-drag',
  moveWindowDrag: 'pet:move-window-drag',
  endWindowDrag: 'pet:end-window-drag',
  quit: 'pet:quit',
  nowPlaying: 'pet:now-playing',
  listSkins: 'pet:list-skins',
  selectSkin: 'pet:select-skin',
  importSkin: 'pet:import-skin',
  skinChanged: 'pet:skin-changed',
  getSettings: 'pet:get-settings',
  setSettings: 'pet:set-settings',
  setPetScale: 'pet:set-pet-scale',
  settingsChanged: 'pet:settings-changed',
  loopbackReady: 'pet:loopback-ready',
  openSettings: 'pet:open-settings',
  checkUpdate: 'pet:check-update',
  updateStatus: 'pet:update-status'
} as const

export type TrayAction =
  | 'toggle-demo'
  | 'toggle-follow-mode'
  | 'toggle-auto-launch'
  | 'import-skin'
  | 'select-skin'
  | 'show'
  | 'hide'
  | 'open-settings'
  | 'check-update'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-reset'
  | 'quit'
