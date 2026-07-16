import * as THREE from 'three'
import type { ClipTag } from '@shared/clip'

/** VRM / Mixamo-ish humanoid bone names for procedural keyframes. */
const BONES = {
  hips: 'hips',
  spine: 'spine',
  chest: 'chest',
  head: 'head',
  leftUpperArm: 'leftUpperArm',
  rightUpperArm: 'rightUpperArm',
  leftLowerArm: 'leftLowerArm',
  rightLowerArm: 'rightLowerArm',
  leftUpperLeg: 'leftUpperLeg',
  rightUpperLeg: 'rightUpperLeg'
} as const

type BoneName = (typeof BONES)[keyof typeof BONES]

interface PoseSample {
  t: number
  bone: BoneName
  pos?: THREE.Vector3
  quat?: THREE.Quaternion
}

type PoseFrame = Omit<PoseSample, 't'>

function quatTrack(bone: string, times: number[], values: number[]): THREE.QuaternionKeyframeTrack {
  return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, values)
}

function posTrack(bone: string, times: number[], values: number[]): THREE.VectorKeyframeTrack {
  return new THREE.VectorKeyframeTrack(`${bone}.position`, times, values)
}

function qFromEuler(x: number, y: number, z: number): THREE.Quaternion {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z))
}

function flattenQuats(samples: PoseSample[]): THREE.QuaternionKeyframeTrack[] {
  const byBone = new Map<string, PoseSample[]>()
  for (const s of samples) {
    const list = byBone.get(s.bone) ?? []
    list.push(s)
    byBone.set(s.bone, list)
  }
  const tracks: THREE.QuaternionKeyframeTrack[] = []
  for (const [bone, list] of byBone) {
    if (!list.some((s) => s.quat)) continue
    const times: number[] = []
    const values: number[] = []
    for (const s of list) {
      if (!s.quat) continue
      times.push(s.t)
      values.push(s.quat.x, s.quat.y, s.quat.z, s.quat.w)
    }
    tracks.push(quatTrack(bone, times, values))
  }
  return tracks
}

function flattenPos(samples: PoseSample[]): THREE.VectorKeyframeTrack[] {
  const byBone = new Map<string, PoseSample[]>()
  for (const s of samples) {
    const list = byBone.get(s.bone) ?? []
    list.push(s)
    byBone.set(s.bone, list)
  }
  const tracks: THREE.VectorKeyframeTrack[] = []
  for (const [bone, list] of byBone) {
    if (!list.some((s) => s.pos)) continue
    const times: number[] = []
    const values: number[] = []
    for (const s of list) {
      if (!s.pos) continue
      times.push(s.t)
      values.push(s.pos.x, s.pos.y, s.pos.z)
    }
    tracks.push(posTrack(bone, times, values))
  }
  return tracks
}

function sampleWave(duration: number, fn: (phase: number) => PoseFrame[]): PoseSample[] {
  const steps = 16
  const out: PoseSample[] = []
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * duration
    const phase = (i / steps) * Math.PI * 2
    out.push(...fn(phase).map((s) => ({ ...s, t })))
  }
  return out
}

function tagFromAssetKey(assetKey: string): ClipTag {
  if (assetKey.includes('idle')) return 'idle'
  if (assetKey.includes('groove')) return 'groove'
  if (assetKey.includes('hype')) return 'hype'
  if (assetKey.includes('accent')) return 'accent'
  if (assetKey.includes('transition')) return 'transition'
  return 'groove'
}

function buildSamples(assetKey: string, duration: number): PoseSample[] {
  const tag = tagFromAssetKey(assetKey)

  if (tag === 'idle') {
    return sampleWave(duration, (p) => [
      { bone: BONES.chest, quat: qFromEuler(Math.sin(p) * 0.04, 0, 0) },
      { bone: BONES.head, quat: qFromEuler(0, Math.sin(p * 0.5) * 0.08, 0) },
      { bone: BONES.hips, pos: new THREE.Vector3(0, Math.sin(p) * 0.01, 0) }
    ])
  }

  if (tag === 'groove') {
    return sampleWave(duration, (p) => [
      { bone: BONES.hips, quat: qFromEuler(0, Math.sin(p) * 0.2, 0) },
      { bone: BONES.leftUpperArm, quat: qFromEuler(0, 0, 0.5 + Math.sin(p) * 0.35) },
      { bone: BONES.rightUpperArm, quat: qFromEuler(0, 0, -0.5 - Math.sin(p + 0.4) * 0.35) },
      { bone: BONES.leftUpperLeg, quat: qFromEuler(Math.sin(p) * 0.15, 0, 0) },
      { bone: BONES.rightUpperLeg, quat: qFromEuler(Math.sin(p + Math.PI) * 0.15, 0, 0) }
    ])
  }

  if (tag === 'hype') {
    return sampleWave(duration, (p) => [
      { bone: BONES.hips, pos: new THREE.Vector3(0, Math.abs(Math.sin(p * 2)) * 0.06, 0) },
      { bone: BONES.hips, quat: qFromEuler(0, Math.sin(p * 1.5) * 0.35, 0) },
      { bone: BONES.leftUpperArm, quat: qFromEuler(Math.sin(p * 2) * 0.5, 0, 1.1) },
      { bone: BONES.rightUpperArm, quat: qFromEuler(Math.sin(p * 2 + 1) * 0.5, 0, -1.1) },
      { bone: BONES.head, quat: qFromEuler(0, 0, Math.sin(p * 2) * 0.12) }
    ])
  }

  if (tag === 'accent') {
    const steps = 8
    const out: PoseSample[] = []
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * duration
      const punch = Math.sin(Math.min((i / steps) * Math.PI, Math.PI))
      out.push(
        { t, bone: BONES.head, quat: qFromEuler(punch * 0.4, 0, 0) },
        { t, bone: BONES.chest, quat: qFromEuler(punch * 0.15, 0, 0) },
        { t, bone: BONES.leftUpperArm, quat: qFromEuler(-punch * 0.7, 0, 0.3) },
        { t, bone: BONES.rightUpperArm, quat: qFromEuler(-punch * 0.7, 0, -0.3) }
      )
    }
    return out
  }

  return sampleWave(duration, (p) => [
    { bone: BONES.hips, quat: qFromEuler(0, p * 0.25, 0) },
    { bone: BONES.spine, quat: qFromEuler(Math.sin(p) * 0.08, 0, 0) }
  ])
}

/**
 * Generate a placeholder THREE.AnimationClip for a clip assetKey.
 * Real Mixamo clips replace these at build time — see docs/mixamo-pipeline.md.
 */
export function createProceduralClip(
  id: string,
  assetKey: string,
  refBPM: number,
  beats: number
): THREE.AnimationClip {
  const duration = (beats / refBPM) * 60
  const samples = buildSamples(assetKey, duration)
  const tracks = [...flattenQuats(samples), ...flattenPos(samples)]
  return new THREE.AnimationClip(id, duration, tracks)
}
