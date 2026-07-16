import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm'
import type { IAnimPlayer } from './IAnimPlayer'
import type { HitTestFn } from './types'
import { fitVrmSceneToView, flipVrmFacing, orientVrmScene, reframeVrmToView } from './vrmFit'
import { AudioGlow, type AudioGlowDrive } from './audioGlow'

/**
 * three-vrm AnimationMixer player.
 * Loads a VRM model and plays AnimationClips registered by id.
 * If load fails, caller should fall back to PlaceholderAnimPlayer.
 */
export class VrmAnimPlayer implements IAnimPlayer {
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private clock = new THREE.Clock()
  private vrm: VRM | null = null
  private mixer: THREE.AnimationMixer | null = null
  private actions = new Map<string, THREE.AnimationAction>()
  private clips = new Map<string, THREE.AnimationClip>()
  private currentClipId: string | null = null
  private currentAction: THREE.AnimationAction | null = null
  private timeScale = 1
  private paused = false
  private container: HTMLElement
  private pixelBuf = new Uint8Array(4)
  private lookTarget = new THREE.Object3D()
  private modelUrl: string | null = null
  private lookAtY = 1.0
  private audioGlow: AudioGlow | null = null

  constructor(container: HTMLElement) {
    this.container = container
    const w = container.clientWidth || 420
    const h = container.clientHeight || 560

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(w, h)
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(30, w / h, 0.01, 50)
    this.camera.position.set(0, 1.3, 2.8)
    this.camera.lookAt(0, 1.0, 0)

    const dir = new THREE.DirectionalLight(0xffffff, 1.2)
    dir.position.set(1, 1.5, 2)
    this.scene.add(dir)
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.5))
    this.scene.add(this.lookTarget)
  }

  async load(modelUrl?: string): Promise<void> {
    if (!modelUrl) throw new Error('VrmAnimPlayer requires modelUrl')

    const loader = new GLTFLoader()
    loader.register((parser) => new VRMLoaderPlugin(parser))

    const gltf = await loader.loadAsync(modelUrl)
    const vrm = gltf.userData.vrm as VRM | undefined
    if (!vrm) throw new Error('Loaded GLTF is not a VRM')

    const utils = VRMUtils as unknown as {
      removeUnnecessaryVertices?: (s: THREE.Object3D) => void
      combineSkeletons?: (s: THREE.Object3D) => void
      deepDispose: (s: THREE.Object3D) => void
    }
    utils.removeUnnecessaryVertices?.(gltf.scene)
    utils.combineSkeletons?.(gltf.scene)

    if (this.vrm) {
      this.mixer?.stopAllAction()
      this.actions.clear()
      this.audioGlow?.dispose()
      this.audioGlow = null
      this.scene.remove(this.vrm.scene)
      VRMUtils.deepDispose(this.vrm.scene)
    }

    this.vrm = vrm
    vrm.scene.position.set(0, 0, 0)
    vrm.scene.scale.set(1, 1, 1)
    orientVrmScene(vrm)
    this.lookAtY = fitVrmSceneToView(vrm, this.camera)

    this.scene.add(vrm.scene)
    this.modelUrl = modelUrl
    this.audioGlow = new AudioGlow(vrm.scene, this.camera)
    this.audioGlow.fitFromVrm(vrm)

    this.mixer = new THREE.AnimationMixer(vrm.scene)

    for (const [id, clip] of this.clips) {
      this.actions.set(id, this.mixer.clipAction(clip))
    }

    if (this.currentClipId) {
      const action = this.actions.get(this.currentClipId)
      if (action) {
        action.play()
        this.currentAction = action
      }
    }
  }

  /** Hot-swap VRM skin without losing registered clips. Throws if load fails (previous model kept). */
  async reloadModel(modelUrl: string): Promise<void> {
    await this.load(modelUrl)
  }

  getModelUrl(): string | null {
    return this.modelUrl
  }

  registerClip(id: string, clip: unknown): void {
    if (clip instanceof THREE.AnimationClip) {
      this.clips.set(id, clip)
      if (this.mixer) {
        this.actions.set(id, this.mixer.clipAction(clip))
      }
      return
    }
    // Legacy string assetKey — procedural pose handled in applyPose via id
    if (typeof clip === 'string') return
    console.warn('[VrmAnimPlayer] registerClip expects THREE.AnimationClip', id)
  }

  play(clipId: string, opts?: { fadeSeconds?: number; loop?: boolean; timeScale?: number }): void {
    const action = this.actions.get(clipId)
    if (!action || !this.mixer) {
      // No real AnimationClip yet — still track id for UI / engine.
      this.currentClipId = clipId
      return
    }
    const fade = opts?.fadeSeconds ?? 0.3
    if (opts?.loop === false) {
      action.setLoop(THREE.LoopOnce, 1)
      action.clampWhenFinished = true
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity)
    }
    action.timeScale = opts?.timeScale ?? this.timeScale
    action.reset().fadeIn(fade).play()
    if (this.currentAction && this.currentAction !== action) {
      this.currentAction.fadeOut(fade)
    }
    this.currentAction = action
    this.currentClipId = clipId
  }

  stop(): void {
    this.currentAction?.stop()
    this.currentAction = null
    this.currentClipId = null
  }

  update(dt: number, audio?: AudioGlowDrive): void {
    if (this.paused) return
    const delta = this.clock.getDelta()
    this.mixer?.update(delta)
    if (this.vrm) {
      this.lookTarget.position.set(0, this.lookAtY, 2)
      this.vrm.lookAt?.target?.position.copy(this.lookTarget.position)
      this.vrm.update(delta)
    }
    // Always drive glow (idle micro-pulse when audio missing).
    this.audioGlow?.update(delta, audio ?? { energy: 0.15, musicality: 0.2, flux: 0.05, phase: 0 })
    this.renderer.render(this.scene, this.camera)
  }

  getCurrentClipId(): string | null {
    return this.currentClipId
  }

  setTimeScale(scale: number): void {
    this.timeScale = scale
    if (this.currentAction) this.currentAction.timeScale = scale
  }

  setPaused(paused: boolean): void {
    this.paused = paused
    if (!paused) this.clock.getDelta()
  }

  resizeToContainer(): void {
    const w = this.container.clientWidth || 420
    const h = this.container.clientHeight || 560
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    if (this.vrm) {
      this.lookAtY = reframeVrmToView(this.vrm, this.camera)
      this.audioGlow?.fitFromVrm(this.vrm)
    } else {
      this.camera.updateProjectionMatrix()
    }
  }

  hitTest(clientX: number, clientY: number): boolean {
    const canvas = this.renderer.domElement
    const rect = canvas.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return false
    const pw = canvas.width
    const ph = canvas.height
    const px = Math.floor((x / rect.width) * pw)
    const py = Math.floor((1 - y / rect.height) * ph)
    const gl = this.renderer.getContext()
    gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pixelBuf)
    return this.pixelBuf[3]! > 10
  }

  getHitTest(): HitTestFn {
    return (cx, cy) => this.hitTest(cx, cy)
  }

  /** Turn the model 180° around Y (manual facing toggle). */
  flipFacing(): void {
    if (this.vrm) flipVrmFacing(this.vrm)
  }

  dispose(): void {
    this.mixer?.stopAllAction()
    this.audioGlow?.dispose()
    this.audioGlow = null
    if (this.vrm) {
      this.scene.remove(this.vrm.scene)
      VRMUtils.deepDispose(this.vrm.scene)
    }
    this.renderer.dispose()
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement)
    }
  }
}
