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
// One row of a multi-file upload. Without `prep` the file could not be read and is left out.
type Item = { key: number; file: File; name: string; prep?: Prepared; error?: string }

const stem = (file: File) => file.name.replace(/\.(stl|3mf)$/i, '')

async function prepare(file: File): Promise<Prepared> {
  const format = file.name.split('.').pop()?.toLowerCase()
  if (format !== 'stl' && format !== '3mf') throw new Error('Unsupported format. Please upload an .STL or .3MF file.')
  try {
    const m = loadModel(await file.arrayBuffer(), format)
    const thumb = await renderThumbnail(m.object).finally(() => disposeObject(m.object))
    // Viewer space is Y-up; report the original X × Y × Z of the print.
    const dims = [m.size.x, m.size.z, m.size.y].map((v) => Math.round(v)).join('×') + ' mm'
    return { file, format, thumb, thumbUrl: URL.createObjectURL(thumb), dims, triangles: m.triangles }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Your browser')) throw e
    throw new Error('Could not read the 3D file. Make sure it is not corrupted.')
  }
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
  const [items, setItems] = useState<Item[]>([]) // two or more files
  const [progress, setProgress] = useState<{ verb: 'Reading' | 'Saving'; at: number; of: number } | null>(null)
  const [folder, setFolder] = useState(defaultFolder)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const open = useRef(true)
  const urls = useRef<string[]>([])
  const savedAny = useRef(false)

  const batch = items.length > 0 || !!progress
  const ready = items.filter((i) => i.prep)
  // Reading many files can take a while and has nothing to lose, so it can be cancelled; saving cannot.
  const locked = busy && progress?.verb !== 'Reading'
  // After a partial save the gallery has to refresh even if the rest is given up.
  const close = () => (savedAny.current ? onSaved() : onClose())

  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
      urls.current.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !locked && close()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [locked, onClose, onSaved])

  async function pick(files: File[]) {
    if (!files.length) return
    setError('')
    setBusy(true)
    if (files.length === 1) {
      try {
        const p = await prepare(files[0])
        urls.current.push(p.thumbUrl)
        setPrep(p)
        setName(stem(files[0]))
      } catch (e) {
        setError((e as Error).message)
      }
    } else {
      // One at a time: each file is parsed and rendered in memory.
      for (const [i, file] of files.entries()) {
        setProgress({ verb: 'Reading', at: i + 1, of: files.length })
        await new Promise((r) => setTimeout(r)) // lets the progress show and Cancel respond
        if (!open.current) return
        const item: Item = { key: i, file, name: stem(file) }
        try {
          item.prep = await prepare(file)
          urls.current.push(item.prep.thumbUrl)
        } catch (e) {
          item.error = (e as Error).message
        }
        setItems((list) => [...list, item])
      }
      setProgress(null)
    }
    setBusy(false)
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

  // Saved files leave the list; the ones that fail stay with the reason, ready to try again.
  async function saveAll() {
    setBusy(true)
    setItems((list) => list.map((x) => (x.prep ? { ...x, error: undefined } : x)))
    let failed = 0
    for (const [i, item] of ready.entries()) {
      setProgress({ verb: 'Saving', at: i + 1, of: ready.length })
      try {
        await createModel(item.file, item.prep!.thumb, item.name.trim(), folder)
        savedAny.current = true
        setItems((list) => list.filter((x) => x.key !== item.key))
      } catch (e) {
        failed++
        setItems((list) => list.map((x) => (x.key === item.key ? { ...x, error: (e as Error).message } : x)))
      }
    }
    if (!failed) return onSaved()
    setProgress(null)
    setBusy(false)
  }

  const folderField = (
    <label className="flex flex-col gap-2">
      <span className="text-xs font-medium text-muted">Folder (optional)</span>
      <select
        value={folder}
        onChange={(e) => setFolder(e.target.value)}
        disabled={locked}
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
  )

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
              {batch ? 'Confirm new models' : prep ? 'Confirm new model' : 'Add models'}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {batch
                ? 'Review the names before saving.'
                : prep
                  ? 'Review the name and thumbnail before saving.'
                  : 'The files are stored locally on your server.'}
            </p>
          </div>
          <button className={`${btn.base} ${btn.ghost} size-8 px-0`} onClick={close} disabled={locked} aria-label="Close">
            <Icon name="close" className="size-[18px]" />
          </button>
        </div>

        <div className="flex flex-col gap-5 overflow-y-auto p-6">
          {batch ? (
            <>
              {folderField}
              <ul aria-label="Files to add" className="flex flex-col gap-2">
                {items.map((item) => (
                  <BatchRow
                    key={item.key}
                    item={item}
                    disabled={locked}
                    onName={(name) => setItems((list) => list.map((x) => (x.key === item.key ? { ...x, name } : x)))}
                    onRemove={() => setItems((list) => list.filter((x) => x.key !== item.key))}
                  />
                ))}
              </ul>
            </>
          ) : !prep ? (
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
                pick([...e.dataTransfer.files])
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
                {busy ? 'Generating thumbnail…' : 'Drag your .STL or .3MF files here'}
              </span>
              <span className="text-sm text-accent underline">or click to browse</span>
              <span className="flex items-center gap-2">
                <Badge format="stl" />
                <Badge format="3mf" />
                {/* shortcut: mirrors the default MAX_UPLOAD_MB; expose it from the API if it starts being changed */}
                <span className="font-mono text-xs text-muted">· up to 200 MB each</span>
              </span>
              <input
                ref={input}
                type="file"
                multiple
                accept={acceptExt('.stl,.3mf')}
                className="hidden"
                onChange={(e) => {
                  pick([...(e.target.files ?? [])])
                  e.target.value = '' // lets the same files be picked again
                }}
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

              {folderField}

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

        <div className="flex items-center justify-end gap-3 border-t border-line bg-surface px-6 py-4">
          {progress && (
            <p role="status" className="mr-auto text-xs text-muted">
              {progress.verb} {progress.at} of {progress.of}…
            </p>
          )}
          <button className={`${btn.base} ${btn.secondary}`} onClick={close} disabled={locked}>
            Cancel
          </button>
          {batch ? (
            <button className={`${btn.base} ${btn.primary}`} onClick={saveAll} disabled={busy || !ready.length}>
              <Icon name="check" />
              Save {ready.length} {ready.length === 1 ? 'Model' : 'Models'}
            </button>
          ) : (
            <button className={`${btn.base} ${btn.primary}`} onClick={save} disabled={!prep || busy || !name.trim()}>
              <Icon name="check" />
              {busy && prep ? 'Saving…' : 'Save to Library'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function BatchRow({
  item,
  disabled,
  onName,
  onRemove,
}: {
  item: Item
  disabled: boolean
  onName: (name: string) => void
  onRemove: () => void
}) {
  const { file, prep, error } = item
  return (
    <li className="flex items-center gap-3 rounded-lg border border-line bg-bg p-2">
      <span className="flex h-12 w-[76px] shrink-0 items-center justify-center overflow-hidden rounded-md bg-thumb">
        {prep ? (
          <img src={prep.thumbUrl} alt="" className="size-full object-contain" />
        ) : (
          <Icon name="alert-triangle" className="size-5 text-red-400" />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {prep ? (
          <input
            value={item.name}
            onChange={(e) => onName(e.target.value)}
            placeholder={stem(file)}
            maxLength={200}
            disabled={disabled}
            aria-label={`Name for ${file.name}`}
            className="h-7 min-w-0 rounded-md border border-line bg-surface px-2 text-sm outline-none focus:border-accent"
          />
        ) : (
          <span className="truncate text-sm">{file.name}</span>
        )}
        {error ? (
          <span role="alert" className="text-xs text-red-400">
            {error}
          </span>
        ) : (
          prep && (
            <span className="font-mono text-[11px] text-muted">
              {prep.format.toUpperCase()} · {formatSize(file.size)} · {prep.dims}
            </span>
          )
        )}
      </span>
      <button
        type="button"
        className={`${btn.base} ${btn.ghost} size-9 px-0`}
        onClick={onRemove}
        disabled={disabled}
        aria-label={`Remove ${file.name}`}
      >
        <Icon name="close" className="size-4" />
      </button>
    </li>
  )
}
