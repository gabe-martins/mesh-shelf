// Figma "03 - Visualizador 3D Interativo". Rules: .claude/skills/threejs-model-viewer.
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { fileUrl, formatSize, getModel, listGcodes, listPrinters, renameModel, thumbUrl, type Gcode, type Model, type Printer } from './lib/api'
import DeleteModal from './DeleteModal'
import GcodeGallery from './GcodeGallery'
import CostsPanel from './CostsPanel'
import ThumbnailModal from './ThumbnailModal'
import PrintSettingsPanel, { PrinterOptions } from './PrintSettings'
import { checkFit } from './lib/fit'
import { addLights, disposeObject, frameCamera, loadModel, renderThumbnail } from './lib/three'
import { Badge, Icon, ThemeToggle, btn, type IconName } from './ui'

type Scene3D = {
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  object: THREE.Object3D
  material: THREE.MeshStandardMaterial
  grid: THREE.GridHelper
}

const VIEW_DIR = new THREE.Vector3(1, 0.8, 1.2)

const paintGrid = (grid: THREE.GridHelper) =>
  (grid.material as THREE.LineBasicMaterial).color.set(
    getComputedStyle(document.documentElement).getPropertyValue('--color-grid').trim(),
  )

export default function Viewer({ id }: { id: string }) {
  const mount = useRef<HTMLDivElement>(null)
  const three = useRef<Scene3D | null>(null)
  const [model, setModel] = useState<Model | null>(null)
  const [title, setTitle] = useState('')
  const [info, setInfo] = useState<{ dims: string; size: number[]; triangles: number } | null>(null)
  const [error, setError] = useState('')
  const [wireframe, setWireframe] = useState(false)
  const [showGrid, setShowGrid] = useState(true)
  const [autoRotate, setAutoRotate] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editingThumb, setEditingThumb] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showCosts, setShowCosts] = useState(false)
  const [view, setView] = useState<'3d' | 'gcode'>('3d')
  const [gcodes, setGcodes] = useState<Gcode[] | null>(null)

  const loadGcodes = () =>
    listGcodes(id)
      .then(setGcodes)
      .catch((e: Error) => setError(e.message))
  useEffect(() => void loadGcodes(), [id])

  useEffect(() => {
    getModel(id)
      .then((m) => {
        setModel(m)
        setTitle(m.name)
      })
      .catch((e: Error) => setError(e.message))
  }, [id])

  const format = model?.format
  useEffect(() => {
    const el = mount.current
    if (!format || !el) return
    let raf = 0
    let disposed = false
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    addLights(scene)
    const camera = new THREE.PerspectiveCamera(35, 1)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    const resize = new ResizeObserver(() => {
      renderer.setSize(el.clientWidth, el.clientHeight)
      camera.aspect = el.clientWidth / el.clientHeight
      camera.updateProjectionMatrix()
    })
    resize.observe(el)
    const loop = () => {
      controls.update()
      renderer.render(scene, camera)
      raf = requestAnimationFrame(loop)
    }
    loop()

    fetch(fileUrl(id))
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.arrayBuffer()
      })
      .then((buf) => {
        if (disposed) return
        const m = loadModel(buf, format)
        const span = Math.max(m.size.x, m.size.z) * 3
        const grid = new THREE.GridHelper(span, 24)
        ;(grid.material as THREE.LineBasicMaterial).vertexColors = false // one color, taken from the theme
        paintGrid(grid)
        grid.position.y = -m.size.y / 2
        scene.add(m.object, grid)
        controls.target.copy(frameCamera(camera, m.object, VIEW_DIR))
        three.current = { camera, controls, object: m.object, material: m.material, grid }
        const size = [m.size.x, m.size.z, m.size.y] // viewer space is Y-up; this is the print's X, Y, Z
        setInfo({ dims: size.map((v) => Math.round(v)).join('×') + ' mm', size, triangles: m.triangles })
      })
      .catch(() => !disposed && setError('Could not load the 3D model.'))

    return () => {
      disposed = true
      three.current = null
      cancelAnimationFrame(raf)
      resize.disconnect()
      controls.dispose()
      disposeObject(scene)
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [id, format])

  useEffect(() => {
    const t = three.current
    if (!t) return
    t.material.wireframe = wireframe
    t.grid.visible = showGrid
    t.controls.autoRotate = autoRotate
  }, [wireframe, showGrid, autoRotate, info])

  function center() {
    const t = three.current
    if (t) t.controls.target.copy(frameCamera(t.camera, t.object, VIEW_DIR))
  }

  // The angle on screen, with the part framed like every other thumbnail.
  function renderView() {
    const t = three.current
    if (!t) return Promise.reject(new Error('Could not load the 3D model.'))
    return renderThumbnail(t.object, t.camera.position.clone().sub(t.controls.target))
  }

  async function commitTitle() {
    const name = title.trim()
    if (!model || name === model.name) return setTitle(model?.name ?? '')
    if (!name) return setTitle(model.name)
    try {
      const m = await renameModel(model.id, name)
      setModel(m)
      setTitle(m.name)
    } catch (e) {
      setError((e as Error).message)
      setTitle(model.name)
    }
  }

  const tools: [IconName, string, boolean | null, () => void][] = [
    ['center-camera', 'Center Camera', null, center],
    ['wireframe', 'Wireframe', wireframe, () => setWireframe(!wireframe)],
    ['grid', 'Show Grid', showGrid, () => setShowGrid(!showGrid)],
    ['auto-rotate', 'Auto-Rotate', autoRotate, () => setAutoRotate(!autoRotate)],
    ['camera', 'Change Thumbnail', null, () => setEditingThumb(true)],
  ]
  const glass = 'border border-line bg-elevated/78 backdrop-blur-[16px] shadow-[0_8px_24px_color-mix(in_srgb,var(--color-shadow)_35%,transparent)]'

  return (
    <div className="fixed inset-0 bg-canvas bg-[radial-gradient(ellipse_at_center,var(--color-glow)_0%,var(--color-canvas)_70%)]">
      <div ref={mount} className="absolute inset-0" />

      {!info && (
        <p className="absolute inset-0 flex items-center justify-center text-sm text-muted" role="status">
          {error || 'Loading model…'}
        </p>
      )}

      {info && <FitCheck size={info.size} dims={info.dims} />}

      {view === 'gcode' && model && (
        <GcodeGallery
          modelId={id}
          thumb={thumbUrl(model)}
          items={gcodes}
          onChange={loadGcodes}
          onShow3D={() => setView('3d')}
        />
      )}

      <header className={`absolute top-3 right-3 left-3 z-[2] flex items-center justify-between gap-3 rounded-xl p-2 lg:top-5 lg:right-6 lg:left-6 ${glass}`}>
        <div className="flex min-w-0 items-center gap-3">
          <a href="#/" className={`${btn.base} ${btn.ghost} ${btn.sm}`} aria-label="Back to gallery">
            <Icon name="arrow-left" />
            <span className="hidden md:inline">Back to gallery</span>
          </a>
          <span className="hidden h-6 w-px bg-line md:block" />
          <label className="flex min-w-0 items-center gap-2 rounded-md border border-dashed border-line px-2 py-1.5 focus-within:border-accent">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
                if (e.key === 'Escape') setTitle(model?.name ?? '')
              }}
              maxLength={200}
              aria-label="Model name"
              size={Math.max(8, Math.min(title.length, 40))}
              className="min-w-0 bg-transparent text-sm font-medium outline-none"
            />
            <Icon name="pencil" className="size-4 text-muted" />
          </label>
          {model && (
            <span className="hidden items-center gap-3 font-mono text-xs text-muted sm:flex">
              <Badge format={model.format} />
              {formatSize(model.size_bytes)}
              {info && <span className="hidden lg:inline">· {info.dims}</span>}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            className={`${btn.base} ${view === 'gcode' ? 'bg-elevated text-fg' : btn.ghost} ${btn.sm} max-sm:size-9 max-sm:px-0`}
            onClick={() => setView(view === 'gcode' ? '3d' : 'gcode')}
            disabled={!model}
            aria-label="G-code files"
            aria-pressed={view === 'gcode'}
          >
            <Icon name="layers" className="size-[18px]" />
            <span className="hidden sm:inline">G-code</span>
            {!!gcodes?.length && <span className="hidden font-mono text-xs text-muted sm:inline">{gcodes.length}</span>}
          </button>
          <button
            className={`${btn.base} ${showCosts ? 'bg-elevated text-fg' : btn.ghost} ${btn.sm} max-sm:size-9 max-sm:px-0`}
            onClick={() => {
              setShowCosts(!showCosts)
              setShowSettings(false)
            }}
            disabled={!model}
            aria-label="Costs & Price"
            aria-expanded={showCosts}
          >
            <Icon name="calculator" className="size-[18px]" />
            <span className="hidden sm:inline">Costs</span>
          </button>
          <button
            className={`${btn.base} ${showSettings ? 'bg-elevated text-fg' : btn.ghost} ${btn.sm} max-sm:size-9 max-sm:px-0`}
            onClick={() => {
              setShowSettings(!showSettings)
              setShowCosts(false)
            }}
            disabled={!model}
            aria-label="Print Settings"
            aria-expanded={showSettings}
          >
            <Icon name="sliders" className="size-[18px]" />
            <span className="hidden sm:inline">Print Settings</span>
          </button>
          <button
            className={`${btn.base} ${btn.sm} size-9 px-0 text-muted hover:bg-danger/12 hover:text-danger`}
            onClick={() => setDeleting(true)}
            disabled={!model}
            aria-label="Delete model"
            title="Delete model"
          >
            <Icon name="trash" className="size-[18px]" />
          </button>
          <ThemeToggle className="size-9 max-sm:hidden" onToggle={() => three.current && paintGrid(three.current.grid)} />
          <a href={fileUrl(id)} download className={`${btn.base} ${btn.soft} ${btn.sm}`} aria-label="Download Original File">
            <Icon name="download" className="size-[18px]" />
            <span className="hidden sm:inline">Download Original File</span>
          </a>
        </div>
      </header>

      {info && error && (
        <p role="alert" className="absolute top-32 left-1/2 -translate-x-1/2 text-sm text-red-400">
          {error}
        </p>
      )}

      <div
        className={`absolute bottom-7 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-[14px] p-2 ${glass} bg-elevated/55 backdrop-blur-[20px]`}
        role="toolbar"
        aria-label="Viewer controls"
      >
        {tools.map(([icon, label, active, onClick], i) => (
          <span key={label} className="group relative flex items-center gap-1">
            {i === 2 && <span className="mx-1 h-6 w-px bg-line" />}
            <button
              onClick={onClick}
              aria-label={label}
              aria-pressed={active ?? undefined}
              disabled={!info}
              className={`flex size-10 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 ${
                active ? 'bg-accent/16 text-accent' : 'text-fg hover:bg-fg/6'
              }`}
            >
              <Icon name={icon} />
            </button>
            <span className="pointer-events-none absolute bottom-full left-1/2 mb-2.5 hidden -translate-x-1/2 rounded-md border border-line bg-elevated px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shadow-[0_4px_12px_color-mix(in_srgb,var(--color-shadow)_40%,transparent)] group-hover:block group-has-focus-visible:block">
              {label}
            </span>
          </span>
        ))}
      </div>

      <p className="absolute bottom-7 left-6 hidden rounded-lg border border-line bg-bg/70 px-3 py-2 text-xs text-muted lg:block">
        Drag to rotate • Scroll to zoom • Right-click to pan
      </p>
      {info && (
        <p className="absolute right-6 bottom-7 hidden rounded-lg border border-line bg-bg/70 px-3 py-2 font-mono text-xs text-muted lg:block">
          {info.triangles.toLocaleString('en-US')} tri
        </p>
      )}

      {showSettings && model && <PrintSettingsPanel modelId={model.id} onClose={() => setShowSettings(false)} />}
      {showCosts && model && <CostsPanel modelId={model.id} gcodes={gcodes ?? []} onClose={() => setShowCosts(false)} />}
      {editingThumb && model && (
        <ThumbnailModal
          model={model}
          renderView={renderView}
          onClose={() => setEditingThumb(false)}
          onSaved={(m) => {
            setModel(m)
            setEditingThumb(false)
          }}
        />
      )}
      {deleting && model && <DeleteModal model={model} onClose={() => setDeleting(false)} />}
    </div>
  )
}

const FIT = {
  fits: { icon: 'check', tone: 'text-emerald-400 light:text-emerald-700', text: 'Fits' },
  reorient: { icon: 'auto-rotate', tone: 'text-accent', text: 'Fits on another side:' },
  'too-big': { icon: 'alert-triangle', tone: 'text-red-400', text: 'Too big for' },
} as const

// Pill under the header; the native select on top of it picks the printer, remembered in this browser.
function FitCheck({ size, dims }: { size: number[]; dims: string }) {
  const [printers, setPrinters] = useState<Printer[]>([])
  const [name, setName] = useState(() => localStorage.getItem('printer') ?? '')
  // Optional extra: if the list fails to load, the pill just does not show.
  useEffect(() => void listPrinters().then(setPrinters, () => {}), [])

  const label = (p: Printer) => `${p.brand} ${p.model}`
  const volume = (p: Printer) => [p.build_volume_x, p.build_volume_y, p.build_volume_z]
  const options = printers.filter((p) => volume(p).every(Boolean))
  if (!options.length) return null
  const printer = options.find((p) => label(p) === name)
  const fit = printer && FIT[checkFit(size, volume(printer) as number[])]

  return (
    <div className="absolute top-[76px] left-3 flex h-9 max-w-[calc(100%-24px)] items-center gap-2 rounded-lg border border-line bg-bg/70 px-3 text-xs text-muted has-focus-visible:outline-2 has-focus-visible:outline-accent lg:top-[92px] lg:left-6">
      <Icon name={fit?.icon ?? 'wireframe'} className={`size-4 ${fit?.tone ?? ''}`} />
      <span className="shrink-0 font-mono lg:hidden">{dims}</span>
      <span role="status" className={`truncate font-medium ${fit?.tone ?? ''}`}>
        {fit ? `${fit.text} ${name}` : 'Does it fit my printer?'}
      </span>
      <Icon name="chevron-down" className="size-3.5" />
      <select
        value={printer ? name : ''}
        onChange={(e) => {
          localStorage.setItem('printer', e.target.value)
          setName(e.target.value)
        }}
        aria-label="Check the size against a printer"
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        <option value="">No printer</option>
        <PrinterOptions printers={options} value={label} />
      </select>
    </div>
  )
}
