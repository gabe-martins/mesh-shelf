// Figma "02A - Dropzone" and "02B - Preview & Confirmar".
import { useEffect, useRef, useState } from 'react'
import { createModel, formatSize, type Folder, type Format } from './lib/api'
import { disposeObject, loadModel, renderThumbnail } from './lib/three'
import { Badge, Icon, acceptExt, btn } from './ui'

type Prepared = {
  file: File
  format: Format
  thumb: Blob
  thumbUrl: string
  dims: string
  triangles: number
}

export default function UploadModal({
  folders,
  defaultFolder,
  onClose,
  onSaved,
}: {
  folders: Folder[]
  defaultFolder: string
  onClose: () => void
  onSaved: () => void
}) {
  const [prep, setPrep] = useState<Prepared | null>(null)
  const [name, setName] = useState('')
  const [folder, setFolder] = useState(defaultFolder)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => () => void (prep && URL.revokeObjectURL(prep.thumbUrl)), [prep])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function pick(file?: File) {
    if (!file) return
    setError('')
    const format = file.name.split('.').pop()?.toLowerCase()
    if (format !== 'stl' && format !== '3mf') return setError('Unsupported format. Please upload an .STL or .3MF file.')
    setBusy(true)
    try {
      const m = loadModel(await file.arrayBuffer(), format)
      const thumb = await renderThumbnail(m.object).finally(() => disposeObject(m.object))
      // Viewer space is Y-up; report the original X × Y × Z of the print.
      const dims = [m.size.x, m.size.z, m.size.y].map((v) => Math.round(v)).join('×') + ' mm'
      setPrep({ file, format, thumb, thumbUrl: URL.createObjectURL(thumb), dims, triangles: m.triangles })
      setName(file.name.replace(/\.(stl|3mf)$/i, ''))
    } catch (e) {
      setError(
        e instanceof Error && e.message.startsWith('Your browser')
          ? e.message
          : 'Could not read the 3D file. Make sure it is not corrupted.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (!prep) return
    setBusy(true)
    setError('')
    try {
      await createModel(prep.file, prep.thumb, name.trim(), folder)
      onSaved()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-scrim p-4 backdrop-blur-[6px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-title"
        className="flex max-h-full w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-line bg-elevated shadow-[0_24px_64px_color-mix(in_srgb,var(--color-shadow)_55%,transparent)]"
      >
        <div className="flex items-start justify-between border-b border-line py-5 pr-4 pl-6">
          <div>
            <h2 id="upload-title" className="text-lg leading-6 font-semibold">
              {prep ? 'Confirm new model' : 'Add model'}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {prep ? 'Review the name and thumbnail before saving.' : 'The file is stored locally on your server.'}
            </p>
          </div>
          <button className={`${btn.base} ${btn.ghost} size-8 px-0`} onClick={onClose} disabled={busy} aria-label="Close">
            <Icon name="close" className="size-[18px]" />
          </button>
        </div>

        <div className="flex flex-col gap-5 overflow-y-auto p-6">
          {!prep ? (
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                pick(e.dataTransfer.files[0])
              }}
              disabled={busy}
              className={`flex h-[272px] flex-col items-center justify-center gap-3 rounded-xl border-[1.5px] border-dashed bg-bg transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
                dragging ? 'border-accent bg-accent/5' : 'border-accent/55'
              }`}
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-accent/12 text-accent">
                <Icon name="upload" className="size-[26px]" />
              </span>
              <span className="text-sm font-medium">
                {busy ? 'Generating thumbnail…' : 'Drag your .STL or .3MF file here'}
              </span>
              <span className="text-sm text-accent underline">or click to browse</span>
              <span className="flex items-center gap-2">
                <Badge format="stl" />
                <Badge format="3mf" />
                {/* shortcut: mirrors the default MAX_UPLOAD_MB; expose it from the API if it starts being changed */}
                <span className="font-mono text-xs text-muted">· up to 200 MB</span>
              </span>
              <input
                ref={input}
                type="file"
                accept={acceptExt('.stl,.3mf')}
                className="hidden"
                onChange={(e) => pick(e.target.files?.[0])}
              />
            </button>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-bg px-3 py-2.5">
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon name="file" className="size-[18px] text-muted" />
                  <span className="truncate font-mono text-xs">{prep.file.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-xs text-emerald-400">
                  <Icon name="check" className="size-3.5" />
                  Valid file
                </span>
              </div>

              <div className="relative aspect-[16/10] overflow-hidden rounded-xl border border-line bg-thumb">
                <img src={prep.thumbUrl} alt={`Thumbnail of ${name}`} className="size-full object-contain" />
                <span className="absolute top-3 right-3">
                  <Badge format={prep.format} />
                </span>
                <span className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-md border border-line bg-bg/85 py-1 pr-2.5 pl-2 text-xs text-muted">
                  <Icon name="camera" className="size-3.5" />
                  Isometric thumbnail generated in the browser
                </span>
              </div>

              <label className="flex flex-col gap-2">
                <span className="text-xs font-medium text-muted">Model name</span>
                <span className="flex h-10 items-center gap-2 rounded-lg border border-line bg-bg px-3 focus-within:border-accent focus-within:shadow-[0_0_0_3px_rgba(249,115,22,0.18)]">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={200}
                    autoFocus
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                  />
                  <Icon name="pencil" className="size-4 text-muted" />
                </span>
              </label>

              <label className="flex flex-col gap-2">
                <span className="text-xs font-medium text-muted">Folder (optional)</span>
                <select
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                  className="h-10 rounded-lg border border-line bg-bg px-3 text-sm outline-none focus:border-accent focus:shadow-[0_0_0_3px_rgba(249,115,22,0.18)]"
                >
                  <option value="">No folder</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>

              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ['Format', <Badge format={prep.format} />],
                    ['Size', formatSize(prep.file.size)],
                    ['Dimensions', prep.dims],
                    ['Triangles', prep.triangles.toLocaleString('en-US')],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="flex flex-col gap-1.5 rounded-lg border border-line bg-bg px-3 py-2.5">
                    <dt className="text-xs text-muted">{label}</dt>
                    <dd className="font-mono text-xs">{value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-line bg-surface px-6 py-4">
          <button className={`${btn.base} ${btn.secondary}`} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className={`${btn.base} ${btn.primary}`} onClick={save} disabled={!prep || busy || !name.trim()}>
            <Icon name="check" />
            {busy && prep ? 'Saving…' : 'Save to Library'}
          </button>
        </div>
      </div>
    </div>
  )
}
