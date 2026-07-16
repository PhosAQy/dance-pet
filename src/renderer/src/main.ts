import { PlaceholderAnimPlayer } from './runtime/PlaceholderAnimPlayer'
import { VrmAnimPlayer } from './runtime/VrmAnimPlayer'
import { ChoreoEngine } from './runtime/ChoreoEngine'
import { FeatureDriver } from './runtime/FeatureDriver'
import { CLIP_LIBRARY } from './runtime/clipLibrary'
import { registerClipLibrary } from './runtime/clipLoader'
import { setupPixelHitThrough } from './shell/pixelHit'
import { setupControlPanel } from './shell/controlPanel'
import type { IAnimPlayer } from './runtime/IAnimPlayer'
import type { HitTestFn } from './runtime/types'
import type { FollowMode } from '@shared/media'
import type { SkinInfo } from '@shared/skin'

const statusEl = document.getElementById('status')!
const app = document.getElementById('app')!

function setStatus(text: string): void {
  statusEl.textContent = text
}

function attachClipLibrary(player: IAnimPlayer): void {
  const stats = registerClipLibrary(player, CLIP_LIBRARY)
  console.info(`[clips] retargeted=${stats.retargeted} procedural=${stats.procedural}`)
}

function uniqueUrls(urls: Array<string | undefined>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const url of urls) {
    if (!url || seen.has(url)) continue
    seen.add(url)
    out.push(url)
  }
  return out
}

async function createPlayer(
  container: HTMLElement,
  modelUrls: string[]
): Promise<{
  player: IAnimPlayer
  hitTest: HitTestFn
  label: string
  isVrm: boolean
  modelUrl?: string
  loadError?: string
}> {
  for (const modelUrl of modelUrls) {
    const vrmPlayer = new VrmAnimPlayer(container)
    try {
      await vrmPlayer.load(modelUrl)
      attachClipLibrary(vrmPlayer)
      return {
        player: vrmPlayer,
        hitTest: vrmPlayer.getHitTest(),
        label: `VRM:${modelUrl}`,
        isVrm: true,
        modelUrl
      }
    } catch (err) {
      console.warn(`[skin] VRM load failed for ${modelUrl}`, err)
      vrmPlayer.dispose()
    }
  }

  const placeholder = new PlaceholderAnimPlayer(container)
  await placeholder.load()
  attachClipLibrary(placeholder)
  const err =
    modelUrls.length > 0
      ? `无法加载 ${modelUrls.join(' / ')}`
      : '未找到可用 VRM'
  return {
    player: placeholder,
    hitTest: placeholder.getHitTest(),
    label: 'placeholder-humanoid',
    isVrm: false,
    loadError: err
  }
}

async function resolveInitialSkin(): Promise<{ url?: string; fallbackUrl?: string }> {
  const skins = await window.pet?.listSkins()
  const first = skins?.[0]
  const fallback = skins?.find((s) => s.id === 'bundled:default')
  return { url: first?.url, fallbackUrl: fallback?.url }
}

async function tryReloadVrm(
  player: VrmAnimPlayer,
  urls: string[],
  skinName: string
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  let lastError = '未知错误'
  for (const url of urls) {
    const label = url.includes('default') ? '默认模型' : skinName
    setStatus(`换肤中: ${label}…`)
    try {
      await player.reloadModel(url)
      if (url !== urls[0]) {
        setStatus(`换肤失败 (${skinName})，已回退: ${label}`)
      }
      return { ok: true, url }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
      console.warn(`[skin] reload failed for ${url}`, err)
    }
  }
  return { ok: false, error: lastError }
}

async function boot(): Promise<void> {
  setStatus('loading…')

  const settings = (await window.pet?.getSettings()) ?? {
    followMode: 'strong' as FollowMode,
    autoLaunch: false,
    hideOnFullscreen: true,
    autoUpdate: true,
    petScale: 1
  }
  const initial = await resolveInitialSkin()
  const initialUrls = uniqueUrls([initial.url, initial.fallbackUrl])

  let { player, hitTest, label, isVrm, modelUrl } = await createPlayer(app, initialUrls)
  if (!isVrm) {
    setStatus(`占位模式 | ${initialUrls.join(' → ') || '无模型'}`)
  }

  const engine = new ChoreoEngine(player, {
    mode: settings.followMode === 'demo' ? 'demo' : settings.followMode
  })
  engine.loadLibrary(CLIP_LIBRARY)
  engine.setState('idle')

  const driver = new FeatureDriver(engine, { mode: settings.followMode })
  driver.start()

  let demoDance = settings.followMode === 'demo'
  let statusVisible = true
  let panelOpen = false
  let statusTimer: ReturnType<typeof setInterval> | null = null

  let teardownPixelHit: (() => void) | null = null
  let controlPanel: ReturnType<typeof setupControlPanel> | null = null

  const bindPixelHit = (fn: HitTestFn): void => {
    teardownPixelHit?.()
    teardownPixelHit = setupPixelHitThrough(fn, { isPanelOpen: () => panelOpen })
  }

  const refreshStatus = (): void => {
    setStatus(`${label} | ${driver.getStatusLine()}`)
  }
  refreshStatus()
  statusTimer = setInterval(refreshStatus, 500)

  if (demoDance) {
    driver.setDemoActive(true)
  }

  bindPixelHit(hitTest)

  const applyFollowMode = (mode: FollowMode): void => {
    settings.followMode = mode
    engine.setChoreoMode(mode === 'demo' ? 'demo' : mode)
    driver.setMode(mode)
    if (mode === 'demo') {
      demoDance = true
      driver.setDemoActive(true)
    } else {
      engine.stopDemoLoop()
      demoDance = false
      driver.setDemoActive(false)
    }
    refreshStatus()
  }

  const initialSkins = (await window.pet?.listSkins()) ?? []
  controlPanel = setupControlPanel({
    initialScale: settings.petScale,
    initialMode: settings.followMode,
    initialSkins: initialSkins,
    initialSkinId: initialSkins[0]?.id,
    initialStatusVisible: statusVisible,
    onScaleChange: () => {
      /* live resize via setPetScale IPC */
    },
    onModeChange: (mode) => {
      applyFollowMode(mode)
      void window.pet?.setSettings({ followMode: mode })
    },
    onSkinChange: (skinId) => {
      void window.pet?.selectSkin(skinId)
    },
    onFlip: () => {
      if (player instanceof VrmAnimPlayer) player.flipFacing()
    },
    onStatusToggle: (visible) => {
      statusVisible = visible
      statusEl.hidden = !visible
    },
    onOpenChange: (open) => {
      panelOpen = open
      if (!open) {
        void window.pet?.setIgnoreMouse(true)
      }
    }
  })

  const onWindowResize = (): void => {
    player.resizeToContainer()
  }
  window.addEventListener('resize', onWindowResize)

  window.pet?.onNowPlaying((state) => {
    driver.onNowPlaying(state)
    refreshStatus()
  })

  window.pet?.onSettingsChanged((s) => {
    settings.followMode = s.followMode
    settings.petScale = s.petScale
    controlPanel?.setScale(s.petScale)
    controlPanel?.setMode(s.followMode)
    applyFollowMode(s.followMode)
  })

  window.pet?.onSkinChanged(async (skin: SkinInfo) => {
    const skinsList = (await window.pet?.listSkins()) ?? []
    controlPanel?.refreshSkins(skinsList, skin.id)
    const defaultSkin = skinsList.find((s) => s.id === 'bundled:default')
    const candidateUrls = uniqueUrls([skin.url, defaultSkin?.url])

    if (player instanceof VrmAnimPlayer) {
      const result = await tryReloadVrm(player, candidateUrls, skin.name)
      if (result.ok) {
        label = `VRM:${result.url}`
        modelUrl = result.url
        engine.setState(engine.getState() === 'dance' ? 'dance' : 'idle')
        player.resizeToContainer()
        refreshStatus()
        return
      }
      setStatus(`换肤失败: ${skin.name}（${result.error}），保持当前模型`)
      refreshStatus()
      return
    }

    setStatus(`换肤中: ${skin.name}…`)
    const old = player
    const next = await createPlayer(app, candidateUrls)
    if (next.isVrm) {
      player = next.player
      hitTest = next.hitTest
      label = next.label
      isVrm = next.isVrm
      modelUrl = next.modelUrl
      engine.setPlayer(player)
      engine.setState(engine.getState() === 'dance' ? 'dance' : 'idle')
      old.dispose()
      bindPixelHit(hitTest)
      player.resizeToContainer()
      if (next.modelUrl !== skin.url) {
        setStatus(`换肤失败 (${skin.name})，已回退默认模型`)
      }
      refreshStatus()
      return
    }

    setStatus(`换肤失败: ${skin.name}（${next.loadError ?? '加载失败'}），保持占位模型`)
    old.dispose()
    player = next.player
    hitTest = next.hitTest
    label = next.label
    isVrm = false
    engine.setPlayer(player)
    bindPixelHit(hitTest)
    player.resizeToContainer()
    refreshStatus()
    void modelUrl
  })

  window.pet?.onTrayAction((action, payload) => {
    if (action === 'toggle-demo') {
      demoDance = !demoDance
      if (demoDance) {
        applyFollowMode('demo')
        controlPanel?.setMode('demo')
        driver.setRenderTier('active')
      } else {
        driver.setDemoActive(false)
        engine.stopDemoLoop()
        driver.setRenderTier('idle')
      }
      refreshStatus()
    }
    if (action === 'toggle-follow-mode' && payload) {
      applyFollowMode(payload as FollowMode)
      controlPanel?.setMode(payload as FollowMode)
    }
    if (action === 'hide') {
      driver.setRenderTier('paused')
      player.setPaused(true)
    }
    if (action === 'show') {
      player.setPaused(false)
      engine.setState('idle')
      if (demoDance) driver.setDemoActive(true)
      driver.setRenderTier(demoDance ? 'active' : 'idle')
      refreshStatus()
    }
    if (action === 'select-skin' && payload) {
      void window.pet?.selectSkin(payload)
    }
    if (action === 'import-skin') {
      void window.pet?.importSkin()
    }
  })

  window.pet?.onFullscreenChanged((fs) => {
    if (fs) {
      driver.setRenderTier('paused')
      player.setPaused(true)
      setStatus(`${label} | hidden (fullscreen)`)
    } else {
      player.setPaused(false)
      engine.setState('idle')
      if (demoDance) driver.setDemoActive(true)
      driver.setRenderTier(demoDance ? 'active' : 'idle')
      refreshStatus()
    }
  })
}

boot().catch((err) => {
  console.error(err)
  setStatus(`error: ${String(err)}`)
})
