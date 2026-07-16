import * as THREE from 'three'
import type { VRM } from '@pixiv/three-vrm'

/** Audio-driven inputs for the stage visualizer. */
export interface AudioGlowDrive {
  energy: number
  musicality: number
  flux: number
  phase: number
  /** Optional real spectrum bands 0–1; if absent, synthesized from energy/flux. */
  bands?: number[]
}

const BAR_COUNT = 20
const MAX_BAR_HEIGHT = 0.95
const MIN_BAR_HEIGHT = 0.04

function smoothToward(current: number, target: number, dt: number, tau: number): number {
  const alpha = 1 - Math.exp(-dt / Math.max(0.001, tau))
  return current + (target - current) * alpha
}

function createBarMaterial(color: THREE.Color): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color.clone().multiplyScalar(0.55),
    emissiveIntensity: 0.85,
    transparent: true,
    opacity: 0.88,
    roughness: 0.35,
    metalness: 0.15,
    depthWrite: false
  })
}

/**
 * Stage equalizer at the character's feet — vertical bars + soft floor pad.
 * Creates a small "live stage" silhouette behind the pet.
 */
export class AudioGlow {
  private group = new THREE.Group()
  private barsGroup = new THREE.Group()
  private floor: THREE.Mesh
  private bars: THREE.Mesh[] = []
  private barMats: THREE.MeshStandardMaterial[] = []
  private heights: number[] = []
  private attachParent: THREE.Object3D
  private time = 0
  private baseWidth = 1.1
  private camera: THREE.Camera | null = null
  private masterGain = 0.35

  constructor(parent: THREE.Object3D, camera?: THREE.Camera) {
    this.attachParent = parent
    this.camera = camera ?? null
    this.attachParent.add(this.group)

    // Soft stage floor pad
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x1a1814,
      emissive: 0x3a3224,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.55,
      roughness: 0.9,
      metalness: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide
    })
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(1, 48), floorMat)
    this.floor.rotation.x = -Math.PI / 2
    this.floor.position.y = 0.01
    this.floor.renderOrder = 8
    this.group.add(this.floor)

    // Equalizer bars in a gentle arc behind the character
    const geo = new THREE.BoxGeometry(1, 1, 1)
    geo.translate(0, 0.5, 0) // pivot at bottom
    for (let i = 0; i < BAR_COUNT; i++) {
      const t = i / Math.max(1, BAR_COUNT - 1)
      // Warm amber → soft teal (stage lights, avoid purple)
      const color = new THREE.Color().setHSL(0.08 + t * 0.28, 0.55, 0.55)
      const mat = createBarMaterial(color)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.castShadow = false
      mesh.receiveShadow = false
      mesh.renderOrder = 9
      this.bars.push(mesh)
      this.barMats.push(mat)
      this.heights.push(MIN_BAR_HEIGHT)
      this.barsGroup.add(mesh)
    }
    this.group.add(this.barsGroup)
    this.layoutBars()
    this.group.position.set(0, 0.02, 0)
  }

  setCamera(camera: THREE.Camera): void {
    this.camera = camera
  }

  attachTo(parent: THREE.Object3D): void {
    this.attachParent.remove(this.group)
    this.attachParent = parent
    parent.add(this.group)
  }

  private layoutBars(): void {
    const halfSpan = this.baseWidth * 0.55
    const depth = this.baseWidth * 0.28
    const barW = (this.baseWidth / BAR_COUNT) * 0.55
    const barD = barW * 0.85

    for (let i = 0; i < BAR_COUNT; i++) {
      const t = i / Math.max(1, BAR_COUNT - 1)
      const x = (t - 0.5) * 2 * halfSpan
      // Arc behind character (negative Z = behind when facing camera +Z)
      const z = -depth - Math.cos((t - 0.5) * Math.PI) * depth * 0.35
      const mesh = this.bars[i]!
      mesh.position.set(x, 0, z)
      mesh.scale.set(barW, this.heights[i]!, barD)
    }
    this.floor.scale.set(this.baseWidth * 0.72, 1, this.baseWidth * 0.55)
  }

  fitFromObject(root: THREE.Object3D): void {
    this.group.visible = false
    root.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(root)
    this.group.visible = true

    const size = box.getSize(new THREE.Vector3())
    this.baseWidth = Math.max(0.85, Math.max(size.x, size.z) * 1.35)
    this.group.position.set(0, 0.02, 0)
    this.layoutBars()
  }

  fitFromVrm(vrm: VRM): void {
    this.fitFromObject(vrm.scene)

    const humanoid = vrm.humanoid
    if (!humanoid) return
    const left =
      humanoid.getNormalizedBoneNode('leftFoot') ??
      humanoid.getNormalizedBoneNode('leftLowerLeg')
    const right =
      humanoid.getNormalizedBoneNode('rightFoot') ??
      humanoid.getNormalizedBoneNode('rightLowerLeg')
    if (!left && !right) return

    const tmp = new THREE.Vector3()
    const mid = new THREE.Vector3()
    let n = 0
    if (left) {
      left.getWorldPosition(tmp)
      mid.add(tmp)
      n++
    }
    if (right) {
      right.getWorldPosition(tmp)
      mid.add(tmp)
      n++
    }
    if (n === 0) return
    mid.multiplyScalar(1 / n)
    this.attachParent.worldToLocal(mid)
    this.group.position.set(mid.x, Math.max(0.01, mid.y), mid.z)
  }

  /** Build fake EQ bands from scalar features when real FFT bands unavailable. */
  private synthesizeBands(drive: AudioGlowDrive): number[] {
    if (drive.bands && drive.bands.length >= BAR_COUNT) {
      return drive.bands.slice(0, BAR_COUNT)
    }

    const en = Math.max(0, Math.min(1, drive.energy))
    const flux = Math.min(1, drive.flux * 2.0)
    const mus = Math.max(0, Math.min(1, drive.musicality))
    const beat = 0.5 + 0.5 * Math.sin(drive.phase * Math.PI * 2)
    const out: number[] = []

    for (let i = 0; i < BAR_COUNT; i++) {
      const t = i / (BAR_COUNT - 1)
      // Bass left/center-ish, highs toward edges of arc feel more active with flux
      const bass = en * (1.0 - t * 0.55)
      const mid = (en * 0.45 + mus * 0.4 + flux * 0.35) * (0.55 + Math.sin(t * Math.PI) * 0.45)
      const treble = flux * (0.25 + t * 0.85)
      const wobble =
        Math.sin(this.time * (6.5 + t * 4) + i * 0.9) * 0.08 +
        Math.sin(drive.phase * Math.PI * 2 + i * 0.65) * beat * en * 0.22
      const level = Math.max(0, Math.min(1, bass * 0.45 + mid * 0.35 + treble * 0.35 + wobble))
      out.push(level)
    }
    return out
  }

  update(dt: number, drive: AudioGlowDrive): void {
    this.time += dt

    const en = Math.max(0, Math.min(1, drive.energy))
    const flux = Math.min(1, drive.flux * 2.0)
    const mus = Math.max(0, Math.min(1, drive.musicality))
    const targetGain = 0.22 + en * 0.7 + mus * 0.15 + flux * 0.25
    this.masterGain = smoothToward(this.masterGain, targetGain, dt, 0.14)

    const bands = this.synthesizeBands(drive)
    const barW = (this.baseWidth / BAR_COUNT) * 0.55
    const barD = barW * 0.85

    for (let i = 0; i < BAR_COUNT; i++) {
      const targetH = MIN_BAR_HEIGHT + bands[i]! * this.masterGain * (MAX_BAR_HEIGHT - MIN_BAR_HEIGHT)
      this.heights[i] = smoothToward(this.heights[i]!, targetH, dt, 0.07)
      const mesh = this.bars[i]!
      mesh.scale.set(barW, this.heights[i]!, barD)

      const mat = this.barMats[i]!
      const glow = 0.4 + bands[i]! * this.masterGain * 1.2
      mat.emissiveIntensity = glow
      mat.opacity = 0.45 + bands[i]! * this.masterGain * 0.5
    }

    // Floor breathes with overall energy
    const floorMat = this.floor.material as THREE.MeshStandardMaterial
    floorMat.emissiveIntensity = 0.2 + this.masterGain * 0.55
    floorMat.opacity = 0.4 + this.masterGain * 0.25
  }

  dispose(): void {
    this.attachParent.remove(this.group)
    this.floor.geometry.dispose()
    ;(this.floor.material as THREE.Material).dispose()
    // Shared geometry across bars — dispose once
    const geo = this.bars[0]?.geometry
    geo?.dispose()
    for (const mat of this.barMats) mat.dispose()
    this.bars = []
    this.barMats = []
  }
}

/** Normalize raw worklet flux to ~[0, 1]. */
export function normalizeFlux(raw: number): number {
  return Math.min(1, Math.max(0, raw * 2.2))
}
