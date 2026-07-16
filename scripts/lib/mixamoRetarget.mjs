/**
 * Retarget a loaded Mixamo FBX asset to VRM normalized humanoid tracks.
 * Ported from @pixiv/three-vrm humanoidAnimation example (MIT).
 */
import * as THREE from 'three'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { mixamoVRMRigMap } from './mixamoVRMRigMap.mjs'

/**
 * @param {string} fbxPath Absolute or file:// path to Mixamo FBX (Without Skin).
 * @param {import('@pixiv/three-vrm').VRM} vrm Reference VRM for bone names / scale.
 * @returns {Promise<THREE.AnimationClip>}
 */
export async function retargetMixamoFbx(fbxPath, vrm) {
  const loader = new FBXLoader()
  const asset = await loader.loadAsync(fbxPath)
  return retargetMixamoAsset(asset, vrm)
}

/**
 * @param {THREE.Group} asset Loaded FBX root from FBXLoader.
 * @param {import('@pixiv/three-vrm').VRM} vrm
 * @returns {THREE.AnimationClip}
 */
export function retargetMixamoAsset(asset, vrm) {
  const clip =
    THREE.AnimationClip.findByName(asset.animations, 'mixamo.com') ?? asset.animations?.[0]
  if (!clip) {
    throw new Error('No AnimationClip in Mixamo asset (expected mixamo.com)')
  }

  const tracks = []
  const restRotationInverse = new THREE.Quaternion()
  const parentRestWorldRotation = new THREE.Quaternion()
  const _quatA = new THREE.Quaternion()

  const hipsNode = asset.getObjectByName('mixamorigHips')
  if (!hipsNode) throw new Error('mixamorigHips not found in FBX')
  const motionHipsHeight = hipsNode.position.y
  const vrmHipsHeight = vrm.humanoid.normalizedRestPose.hips.position[1]
  const hipsPositionScale = vrmHipsHeight / motionHipsHeight

  for (const track of clip.tracks) {
    const trackSplitted = track.name.split('.')
    const mixamoRigName = trackSplitted[0]
    const vrmBoneName = mixamoVRMRigMap[mixamoRigName]
    const vrmNodeName = vrm.humanoid?.getNormalizedBoneNode(vrmBoneName)?.name
    const mixamoRigNode = asset.getObjectByName(mixamoRigName)

    if (vrmNodeName == null || mixamoRigNode == null) continue

    const propertyName = trackSplitted[1]
    mixamoRigNode.getWorldQuaternion(restRotationInverse).invert()
    mixamoRigNode.parent?.getWorldQuaternion(parentRestWorldRotation)

    if (track instanceof THREE.QuaternionKeyframeTrack) {
      for (let i = 0; i < track.values.length; i += 4) {
        const flatQuaternion = track.values.slice(i, i + 4)
        _quatA.fromArray(flatQuaternion)
        _quatA.premultiply(parentRestWorldRotation).multiply(restRotationInverse)
        _quatA.toArray(flatQuaternion)
        flatQuaternion.forEach((v, index) => {
          track.values[index + i] = v
        })
      }
      tracks.push(
        new THREE.QuaternionKeyframeTrack(
          `${vrmNodeName}.${propertyName}`,
          track.times,
          track.values.map((v, i) => (vrm.meta?.metaVersion === '0' && i % 2 === 0 ? -v : v))
        )
      )
    } else if (track instanceof THREE.VectorKeyframeTrack) {
      const value = track.values.map(
        (v, i) => (vrm.meta?.metaVersion === '0' && i % 3 !== 1 ? -v : v) * hipsPositionScale
      )
      tracks.push(new THREE.VectorKeyframeTrack(`${vrmNodeName}.${propertyName}`, track.times, value))
    }
  }

  return new THREE.AnimationClip('vrmAnimation', clip.duration, tracks)
}
