import * as THREE from 'three'
import type { PerspectiveCamera } from 'three'
import { VRMUtils, type VRM } from '@pixiv/three-vrm'

const TARGET_HEIGHT = 1.6
/** Extra padding so hair / raised arms stay inside the viewport during dance. */
const FIT_MARGIN = 0.32
/** Additional reach factor for arm swings beyond static bounding box. */
const DANCE_REACH_SCALE = 1.28
/** Slightly shrink normalized height so dance extremes stay in frame. */
const FIT_HEIGHT_SCALE = 0.88

/**
 * Orient VRM so the character faces the camera (+Z).
 * VRM 0.x faces +Z natively → rotateVRM0 converts to -Z forward.
 * VRM 1.0 already faces -Z; no extra yaw needed.
 */
export function orientVrmScene(vrm: VRM, yawExtra = 0): void {
  vrm.scene.rotation.set(0, 0, 0)
  if (vrm.meta?.metaVersion === '0') {
    VRMUtils.rotateVRM0(vrm)
  }
  if (yawExtra !== 0) {
    vrm.scene.rotation.y += yawExtra
  }
}

/** Flip character 180° (manual turn-around). */
export function flipVrmFacing(vrm: VRM): void {
  vrm.scene.rotation.y += Math.PI
}

/**
 * Position the camera so a bounding box fits fully inside the viewport.
 * Returns the Y coordinate used for VRM lookAt.
 */
export function frameVrmBoundingBox(
  box: THREE.Box3,
  camera: PerspectiveCamera,
  margin = FIT_MARGIN
): number {
  const size = box.getSize(new THREE.Vector3())
  if (size.y <= 1e-4 || !Number.isFinite(size.y)) {
    console.warn('[vrmFit] model bounding box is degenerate', size)
    return 1.0
  }

  const lookY = box.min.y + size.y * 0.45
  const camYOffset = size.y * 0.22

  const extentUp = box.max.y - lookY + camYOffset
  const extentDown = lookY - box.min.y
  const verticalHalf = Math.max(extentUp, extentDown) * (1 + margin) * DANCE_REACH_SCALE

  const fovRad = (camera.fov * Math.PI) / 180
  const aspect = camera.aspect
  const hFov = 2 * Math.atan(Math.tan(fovRad / 2) * aspect)

  const widthHalf = (Math.max(size.x, size.z) / 2) * (1 + margin) * DANCE_REACH_SCALE

  const distForHeight = verticalHalf / Math.tan(fovRad / 2)
  const distForWidth = widthHalf / Math.tan(hFov / 2)
  const distance = Math.max(distForHeight, distForWidth, 0.8)

  camera.position.set(0, lookY + camYOffset, distance)
  camera.lookAt(0, lookY, 0)
  camera.updateProjectionMatrix()
  return lookY
}

/** Re-frame an already-normalized VRM after viewport resize or aspect change. */
export function reframeVrmToView(vrm: VRM, camera: PerspectiveCamera): number {
  vrm.scene.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(vrm.scene)
  return frameVrmBoundingBox(box, camera)
}

/**
 * Normalize arbitrary VRM scale/pivot so the character fits the pet viewport.
 * Centers horizontally, places feet near y=0, and reframes the camera.
 */
export function fitVrmSceneToView(vrm: VRM, camera: PerspectiveCamera): number {
  vrm.scene.updateMatrixWorld(true)

  const box = new THREE.Box3().setFromObject(vrm.scene)
  const size = box.getSize(new THREE.Vector3())
  if (size.y <= 1e-4 || !Number.isFinite(size.y)) {
    console.warn('[vrmFit] model bounding box is degenerate', size)
    return 1.0
  }

  const scale = (TARGET_HEIGHT / size.y) * FIT_HEIGHT_SCALE
  if (Math.abs(scale - 1) > 0.02) {
    vrm.scene.scale.multiplyScalar(scale)
    vrm.scene.updateMatrixWorld(true)
  }

  const fitted = new THREE.Box3().setFromObject(vrm.scene)
  const center = fitted.getCenter(new THREE.Vector3())
  vrm.scene.position.x -= center.x
  vrm.scene.position.z -= center.z
  vrm.scene.position.y -= fitted.min.y
  vrm.scene.updateMatrixWorld(true)

  const finalBox = new THREE.Box3().setFromObject(vrm.scene)
  return frameVrmBoundingBox(finalBox, camera)
}
