import * as THREE from 'three'
import type { IAnimPlayer } from './IAnimPlayer'
import type { HitTestFn } from './types'
import { AudioGlow, type AudioGlowDrive } from './audioGlow'

/**
 * Procedural minimal humanoid (no VRM file required).
 * Provides idle / groove / hype / accent bone-like transforms via JS tweening.
 * Swap to VrmAnimPlayer when resources/models/default.vrm is present.
 */
export class PlaceholderAnimPlayer implements IAnimPlayer {
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private root: THREE.Group
  private body: THREE.Mesh
  private head: THREE.Mesh
  private leftArm: THREE.Mesh
  private rightArm: THREE.Mesh
  private leftLeg: THREE.Mesh
  private rightLeg: THREE.Mesh
  private currentClipId: string | null = null
  private timeScale = 1
  private paused = false
  private t = 0
  private clipPhase = 0
  private container: HTMLElement
  private pixelBuf = new Uint8Array(4)
  private audioGlow: AudioGlow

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
    container.appendChild(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(30, w / h, 0.1, 20)
    this.camera.position.set(0, 1.2, 3.2)
    this.camera.lookAt(0, 0.9, 0)

    const light = new THREE.DirectionalLight(0xffffff, 1.1)
    light.position.set(1, 2, 2)
    this.scene.add(light)
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.45))

    this.root = new THREE.Group()
    this.scene.add(this.root)

    const skin = new THREE.MeshStandardMaterial({
      color: 0x6ec8e8,
      roughness: 0.45,
      metalness: 0.05
    })
    const dark = new THREE.MeshStandardMaterial({
      color: 0x3a6a80,
      roughness: 0.5,
      metalness: 0.05
    })

    this.body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.55, 6, 12), skin)
    this.body.position.y = 0.85
    this.root.add(this.body)

    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), skin)
    this.head.position.y = 1.35
    this.root.add(this.head)

    // Simple face dots
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a2a33 })
    const le = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), eyeMat)
    le.position.set(-0.07, 1.38, 0.17)
    const re = le.clone()
    re.position.x = 0.07
    this.root.add(le, re)

    this.leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.35, 4, 8), dark)
    this.leftArm.position.set(-0.32, 0.95, 0)
    this.root.add(this.leftArm)

    this.rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.35, 4, 8), dark)
    this.rightArm.position.set(0.32, 0.95, 0)
    this.root.add(this.rightArm)

    this.leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.4, 4, 8), dark)
    this.leftLeg.position.set(-0.12, 0.35, 0)
    this.root.add(this.leftLeg)

    this.rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.4, 4, 8), dark)
    this.rightLeg.position.set(0.12, 0.35, 0)
    this.root.add(this.rightLeg)

    this.audioGlow = new AudioGlow(this.root, this.camera)
    this.audioGlow.fitFromObject(this.root)
  }

  async load(_modelUrl?: string): Promise<void> {
    // Procedural — nothing to fetch.
  }

  registerClip(_id: string, _clip: unknown): void {
    // Procedural clips keyed by id string in play().
  }

  play(clipId: string, opts?: { fadeSeconds?: number; loop?: boolean; timeScale?: number }): void {
    this.currentClipId = clipId
    if (opts?.timeScale != null) this.timeScale = opts.timeScale
    this.clipPhase = 0
  }

  stop(): void {
    this.currentClipId = null
  }

  update(dt: number, audio?: AudioGlowDrive): void {
    if (this.paused) return
    this.t += dt * this.timeScale
    this.clipPhase += dt * this.timeScale
    this.applyPose(this.currentClipId ?? 'idle_breathe', this.t)
    this.audioGlow.update(dt, audio ?? { energy: 0.15, musicality: 0.2, flux: 0.05, phase: 0 })
    this.renderer.render(this.scene, this.camera)
  }

  getCurrentClipId(): string | null {
    return this.currentClipId
  }

  setTimeScale(scale: number): void {
    this.timeScale = scale
  }

  setPaused(paused: boolean): void {
    this.paused = paused
  }

  resizeToContainer(): void {
    const w = this.container.clientWidth || 420
    const h = this.container.clientHeight || 560
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.audioGlow.fitFromObject(this.root)
  }

  /** Alpha hit-test at client coordinates relative to the canvas. */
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

  dispose(): void {
    this.audioGlow.dispose()
    this.renderer.dispose()
    this.container.removeChild(this.renderer.domElement)
  }

  private applyPose(clipId: string, t: number): void {
    // Reset
    this.root.rotation.set(0, 0, 0)
    this.root.position.y = 0
    this.leftArm.rotation.set(0, 0, 0.25)
    this.rightArm.rotation.set(0, 0, -0.25)
    this.leftLeg.rotation.set(0, 0, 0)
    this.rightLeg.rotation.set(0, 0, 0)
    this.head.rotation.set(0, 0, 0)
    this.body.rotation.set(0, 0, 0)
    this.body.scale.set(1, 1, 1)

    const tag = clipId.startsWith('idle')
      ? 'idle'
      : clipId.startsWith('groove')
        ? 'groove'
        : clipId.startsWith('hype')
          ? 'hype'
          : clipId.startsWith('accent')
            ? 'accent'
            : clipId.startsWith('transition')
              ? 'transition'
              : clipId.includes('idle')
                ? 'idle'
                : clipId.includes('groove')
                  ? 'groove'
                  : clipId.includes('hype')
                    ? 'hype'
                    : clipId.includes('accent')
                      ? 'accent'
                      : 'idle'

    if (tag === 'idle') {
      const breathe = Math.sin(t * 1.6) * 0.03
      this.body.scale.set(1 + breathe * 0.3, 1 + breathe, 1 + breathe * 0.3)
      this.head.position.y = 1.35 + breathe * 0.5
      this.root.rotation.y = Math.sin(t * 0.4) * 0.08
    } else if (tag === 'groove') {
      this.body.scale.set(1, 1, 1)
      this.root.position.y = Math.abs(Math.sin(t * 4)) * 0.04
      this.root.rotation.y = Math.sin(t * 2) * 0.25
      this.leftArm.rotation.z = 0.4 + Math.sin(t * 4) * 0.4
      this.rightArm.rotation.z = -0.4 - Math.sin(t * 4 + 0.5) * 0.4
      this.leftLeg.rotation.x = Math.sin(t * 4) * 0.2
      this.rightLeg.rotation.x = Math.sin(t * 4 + Math.PI) * 0.2
    } else if (tag === 'hype') {
      this.body.scale.set(1, 1, 1)
      this.root.position.y = Math.abs(Math.sin(t * 8)) * 0.12
      this.root.rotation.y = Math.sin(t * 6) * 0.5
      this.leftArm.rotation.z = 1.2 + Math.sin(t * 8) * 0.5
      this.rightArm.rotation.z = -1.2 - Math.sin(t * 8) * 0.5
      this.leftArm.rotation.x = Math.sin(t * 8) * 0.6
      this.rightArm.rotation.x = Math.sin(t * 8 + 1) * 0.6
      this.head.rotation.z = Math.sin(t * 8) * 0.15
    } else if (tag === 'accent') {
      this.body.scale.set(1, 1, 1)
      const punch = Math.sin(Math.min(this.clipPhase * 12, Math.PI))
      this.head.rotation.x = punch * 0.35
      this.root.position.y = punch * 0.08
      this.leftArm.rotation.x = -punch * 0.8
      this.rightArm.rotation.x = -punch * 0.8
    } else if (tag === 'transition') {
      this.root.rotation.y = t * 0.4
      this.body.rotation.x = Math.sin(t * 3) * 0.06
    }
  }
}
