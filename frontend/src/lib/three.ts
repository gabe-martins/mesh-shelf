// Shared 3D code for the viewer and the thumbnail renderer.
// Rules: .claude/skills/threejs-model-viewer + client-thumbnail-renderer.
import * as THREE from 'three'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js'
import type { Format } from './api'

export type Loaded = {
  object: THREE.Group // centered at (0,0,0)
  material: THREE.MeshStandardMaterial
  size: THREE.Vector3 // in model units (mm), Y-up
  triangles: number
}

export function loadModel(buf: ArrayBuffer, format: Format): Loaded {
  const material = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.7, metalness: 0 })
  let inner: THREE.Object3D
  if (format === 'stl') {
    inner = new THREE.Mesh(new STLLoader().parse(buf), material)
  } else {
    inner = new ThreeMFLoader().parse(buf)
  }
  let triangles = 0
  inner.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    if (mesh.material !== material) [mesh.material].flat().forEach((m) => m.dispose())
    mesh.material = material
    const g = mesh.geometry
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3
  })
  if (triangles === 0) throw new Error('empty model')

  inner.rotation.x = -Math.PI / 2 // STL/3MF are Z-up, three.js is Y-up
  const object = new THREE.Group()
  object.add(inner)
  object.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(object)
  inner.position.sub(box.getCenter(new THREE.Vector3()))
  return { object, material, size: box.getSize(new THREE.Vector3()), triangles }
}

/** Point `camera` at `object` from `dir` so its bounding sphere fills the view. Returns the target. */
export function frameCamera(camera: THREE.PerspectiveCamera, object: THREE.Object3D, dir: THREE.Vector3) {
  const sphere = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere())
  const fov = THREE.MathUtils.degToRad(Math.min(camera.fov, camera.fov * camera.aspect))
  const dist = (sphere.radius / Math.sin(fov / 2)) * 1.05
  camera.position.copy(sphere.center).addScaledVector(dir.clone().normalize(), dist)
  camera.near = dist / 100
  camera.far = dist * 100
  camera.lookAt(sphere.center)
  camera.updateProjectionMatrix()
  return sphere.center
}

export function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x1a1d24, 1.2))
  const key = new THREE.DirectionalLight(0xffffff, 2.2)
  key.position.set(1, 1.6, 1.2)
  const fill = new THREE.DirectionalLight(0xffffff, 0.7)
  fill.position.set(-1.4, 0.6, 0.8)
  const rim = new THREE.DirectionalLight(0xffffff, 1.2)
  rim.position.set(0, 1, -1.6)
  scene.add(key, fill, rim)
}

export function disposeObject(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh
    m.geometry?.dispose()
    ;[m.material].flat().forEach((mat) => mat?.dispose())
  })
}

export const ISO_DIR = new THREE.Vector3(1, 1, 1)

/** Render `object` offscreen at a fixed isometric angle and export a 640x400 WebP. */
export async function renderThumbnail(object: THREE.Object3D): Promise<Blob> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  try {
    renderer.setSize(640, 400, false)
    const scene = new THREE.Scene()
    addLights(scene)
    scene.add(object)
    const camera = new THREE.PerspectiveCamera(30, 640 / 400)
    frameCamera(camera, object, ISO_DIR)
    renderer.render(scene, camera)
    scene.remove(object)
    const blob = await new Promise<Blob | null>((ok) => renderer.domElement.toBlob(ok, 'image/webp', 0.9))
    // Browsers without WebP encoding silently fall back to PNG; the API only accepts WebP.
    if (!blob || blob.type !== 'image/webp') throw new Error('Seu navegador não consegue gerar miniaturas WebP.')
    return blob
  } finally {
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
