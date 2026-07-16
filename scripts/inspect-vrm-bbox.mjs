import * as fs from 'fs'
import * as path from 'path'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm'

globalThis.self = {
  URL: {
    createObjectURL: () => 'blob:mock',
    revokeObjectURL: () => {}
  }
}

async function inspect(rel) {
  const abs = path.resolve(rel)
  const buf = fs.readFileSync(abs)
  const loader = new GLTFLoader()
  loader.register((parser) => new VRMLoaderPlugin(parser))
  const gltf = await loader.parseAsync(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    ''
  )
  const vrm = gltf.userData.vrm
  if (!vrm) {
    console.log(rel, 'NOT VRM')
    return
  }
  if (vrm.meta?.metaVersion === '0') VRMUtils.rotateVRM0(vrm)
  const box = new THREE.Box3().setFromObject(vrm.scene)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  console.log(rel)
  console.log('  bbox size:', size.toArray().map((v) => v.toFixed(3)).join(', '))
  console.log('  bbox center:', center.toArray().map((v) => v.toFixed(3)).join(', '))
  console.log('  metaVersion:', vrm.meta?.metaVersion, 'title:', vrm.meta?.title)
}

for (const p of ['resources/models/default.vrm', 'resources/skins/cryptovoxels.vrm']) {
  await inspect(p)
}
