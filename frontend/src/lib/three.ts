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

const THUMB_W = 640
const THUMB_H = 400

/** Export as WebP. Browsers that cannot encode it (Safari) fall back to PNG, which the API also accepts. */
async function toImage(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/webp', 0.9))
  if (!blob) throw new Error('Your browser could not generate the thumbnail.')
  return blob
}

/** Render `object` offscreen from `dir`, framed to fill a 640x400 image. The object goes back to its scene. */
export async function renderThumbnail(object: THREE.Object3D, dir = ISO_DIR): Promise<Blob> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  try {
    renderer.setSize(THUMB_W, THUMB_H, false)
    const scene = new THREE.Scene()
    addLights(scene)
    const parent = object.parent
    scene.add(object)
    try {
      const camera = new THREE.PerspectiveCamera(30, THUMB_W / THUMB_H)
      frameCamera(camera, object, dir)
      renderer.render(scene, camera)
    } finally {
      if (parent) parent.add(object)
      else scene.remove(object)
    }
    return await toImage(renderer.domElement)
  } finally {
    renderer.dispose()
    renderer.forceContextLoss()
  }
}

/** Turn a photo into a 640x400 thumbnail: the center is kept and the sides that do not fit are cut. */
export async function photoThumbnail(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => {
      throw new Error('Could not open this image. Try a JPG or PNG.')
    })
    const canvas = document.createElement('canvas')
    canvas.width = THUMB_W
    canvas.height = THUMB_H
    const scale = Math.max(THUMB_W / img.naturalWidth, THUMB_H / img.naturalHeight)
    const w = img.naturalWidth * scale
    const h = img.naturalHeight * scale
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, (THUMB_W - w) / 2, (THUMB_H - h) / 2, w, h)
    return await toImage(canvas)
  } finally {
    URL.revokeObjectURL(url)
  }
}
