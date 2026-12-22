---
name: threejs-model-viewer
description: Rules for the interactive Three.js 3D viewer (screen 03). Use when touching frontend/src/Viewer.tsx or frontend/src/lib/three.ts.
---

# Three.js model viewer

- Load models only with `STLLoader` (`.stl`) and `ThreeMFLoader` (`.3mf`) from `three/examples/jsm/loaders/`. Camera control only with `OrbitControls`.
- All parsing goes through `loadModel()` in `frontend/src/lib/three.ts` — the viewer and the thumbnail renderer share it.
- Auto-center: compute `new THREE.Box3().setFromObject(obj)`, translate so the center sits at `(0,0,0)`. Frame the camera from the box's bounding sphere radius and the camera FOV (`frameCamera()`), never with hardcoded distances.
- 3MF/STL are Z-up; rotate `-90°` on X so the plate is the XZ plane.
- Material: one matte `MeshStandardMaterial` (filament orange `#F97316`, `roughness ≈ 0.7`, `metalness 0`). Lighting: hemisphere + key/fill/rim directional lights (three-point).
- Toolbar actions map 1:1 to Figma: Centralizar Câmera (`frameCamera`), Wireframe (`material.wireframe`), Mostrar Grade (`GridHelper.visible`), Auto-Rotação (`controls.autoRotate`). The camera button (Change Thumbnail) has no Figma frame.
- Unmount must dispose everything: `controls.dispose()`, every geometry/material via `disposeObject()`, `renderer.dispose()`, cancel the RAF loop, disconnect `ResizeObserver`, remove the canvas.
