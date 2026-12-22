// Figma "08 - G-code Gallery".
import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  deleteGcode,
  formatDate,
  formatSize,
  gcodeFileUrl,
  listPrinters,
  uploadGcode,
  type Gcode,
  type GcodeInput,
  type Printer,
} from './lib/api'
import { Field, PrinterOptions, box } from './PrintSettings'
import { Icon, acceptExt, btn } from './ui'

// printed_at is a calendar date; parse it as local time so it doesn't shift a day.
const day = (d: string) => formatDate(`${d}T00:00`)

export default function GcodeGallery({
  modelId,
  thumb,
  items,
  onChange,
  onShow3D,
}: {
  modelId: string
  thumb: string
  items: Gcode[] | null
  onChange: () => void
  onShow3D: () => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  function pick(f?: File) {
    if (!f) return
    setError('')
    if (!/\.gcode$/i.test(f.name)) return setError('Unsupported format. Please upload a .gcode file.')
    setFile(f)
  }

  async function remove(g: Gcode) {
    if (!confirm(`Delete “${g.label}”? The G-code file will be removed. This can’t be undone.`)) return
    setError('')
    try {
      await deleteGcode(g.id)
      onChange()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const tab = 'flex h-8 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors'
  return (
    <>
      <section
        aria-label="G-code files"
        className="absolute inset-0 z-[1] overflow-y-auto bg-bg px-3 pt-[84px] pb-10 lg:px-10 lg:pt-[100px]"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl leading-6 font-semibold">G-code files</h1>
            <p className="mt-1 text-sm text-muted">
              Sliced files for this model, ready to send to the printer. Each one keeps the profile it was sliced with.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 lg:gap-6">
            <div role="tablist" aria-label="View" className="flex gap-1 rounded-xl border border-line bg-surface p-1">
              <button role="tab" aria-selected="false" onClick={onShow3D} className={`${tab} text-muted hover:text-fg`}>
                <Icon name="wireframe" className="size-4" />
                3D View
              </button>
              <button role="tab" aria-selected="true" className={`${tab} bg-elevated text-fg light:bg-bg`}>
                <Icon name="layers" className="size-4 text-accent" />
                G-code
                <span className="rounded-md bg-accent/16 px-1.5 font-mono text-[11px] leading-4 text-accent">
                  {items?.length ?? 0}
                </span>
              </button>
            </div>
            <button className={`${btn.base} ${btn.primary}`} onClick={() => input.current?.click()}>
              <Icon name="upload" />
              Upload G-code
            </button>
          </div>
        </div>
        <input
          ref={input}
          type="file"
          accept={acceptExt('.gcode')}
          hidden
          onChange={(e) => {
            pick(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-400">
            {error}
          </p>
        )}

        <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:gap-6 xl:grid-cols-3 2xl:grid-cols-4">
          {items?.map((g) => <GcodeCard key={g.id} g={g} thumb={thumb} onDelete={() => remove(g)} />)}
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
            className={`flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-6 text-center transition-colors focus-visible:outline-2 focus-visible:outline-accent sm:min-h-[328px] ${
              dragging ? 'border-accent bg-accent/5' : 'border-line hover:border-muted'
            }`}
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-accent/14 text-accent">
              <Icon name="upload" className="size-[22px]" />
            </span>
            <span className="text-sm font-medium">Drop a G-code file here</span>
            {/* shortcut: mirrors the default MAX_UPLOAD_MB, like UploadModal */}
            <span className="font-mono text-xs text-muted">.gcode · up to 200 MB</span>
          </button>
        </div>
      </section>

      {file && (
        <UploadForm
          modelId={modelId}
          file={file}
          onClose={() => setFile(null)}
          onSaved={() => {
            setFile(null)
            onChange()
          }}
        />
      )}
    </>
  )
}

function GcodeCard({ g, thumb, onDelete }: { g: Gcode; thumb: string; onDelete: () => void }) {
  const profile = [g.printer, g.material, g.layer_height && `${g.layer_height.toFixed(2)} mm`].filter(Boolean).join(' · ')
  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <div className="relative h-[180px] bg-thumb">
        <img src={thumb} alt="" className="size-full object-contain p-4" />
        <span className="absolute top-3 right-3 rounded-md border border-violet-400/55 bg-bg/85 px-2 py-[3px] font-mono text-[11px] leading-[14px] font-bold text-violet-300">
          GCODE
        </span>
        {g.slicer_name && (
          <span className="absolute bottom-3 left-3 rounded-md bg-bg/85 px-2 py-1 font-mono text-[11px] text-muted">
            {g.slicer_name}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="truncate font-mono text-[13px] font-medium" title={g.original_filename}>
          {g.label}
        </h3>
        <p className="truncate text-[13px] text-muted">{profile || 'No slicer profile found in the file'}</p>
        <p className="flex items-center gap-3 font-mono text-xs text-muted">
          {g.estimated_time && (
            <span className="flex items-center gap-1.5" title="Estimated print time">
              <Icon name="clock" className="size-3.5" />
              {g.estimated_time}
            </span>
          )}
          {g.filament_grams != null && (
            <span className="flex items-center gap-1.5" title="Filament">
              <Icon name="layers" className="size-3.5" />
              {Math.round(g.filament_grams)} g
            </span>
          )}
          <span className="ml-auto">{formatSize(g.size_bytes)}</span>
        </p>
        {g.notes && <p className="line-clamp-2 text-xs leading-4 whitespace-pre-line">{g.notes}</p>}
      </div>
      <div className="flex items-center gap-1 border-t border-line py-2 pr-2 pl-4">
        <span className="flex-1 font-mono text-xs text-muted">{day(g.printed_at)}</span>
        <a
          href={gcodeFileUrl(g.id)}
          download
          className={`${btn.base} ${btn.ghost} size-8 px-0`}
          aria-label={`Download ${g.label}`}
        >
          <Icon name="download" className="size-4" />
        </a>
        <button
          className={`${btn.base} ${btn.ghost} size-8 px-0 hover:text-danger`}
          onClick={onDelete}
          aria-label={`Delete ${g.label}`}
        >
          <Icon name="trash" className="size-4" />
        </button>
      </div>
    </article>
  )
}

function UploadForm({
  modelId,
  file,
  onClose,
  onSaved,
}: {
  modelId: string
  file: File
  onClose: () => void
  onSaved: () => void
}) {
  const today = new Date().toLocaleDateString('en-CA') // YYYY-MM-DD, local
  const [form, setForm] = useState<GcodeInput>({
    label: file.name.replace(/\.gcode$/i, ''),
    printer_id: '',
    printed_at: today,
    notes: '',
  })
  const [printers, setPrinters] = useState<Printer[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    listPrinters()
      .then(setPrinters)
      .catch((e: Error) => setError(e.message))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const set = (k: keyof GcodeInput) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await uploadGcode(modelId, file, form)
      onSaved()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const input = 'min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted/60'
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-scrim p-4 backdrop-blur-[6px]">
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="gcode-title"
        className="flex max-h-full w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-line bg-elevated shadow-[0_24px_64px_color-mix(in_srgb,var(--color-shadow)_55%,transparent)]"
      >
        <div className="flex items-start justify-between border-b border-line py-5 pr-4 pl-6">
          <div>
            <h2 id="gcode-title" className="text-lg leading-6 font-semibold">
              Upload G-code
            </h2>
            <p className="mt-1 text-xs text-muted">
              Material, layer height, print time and filament are read from the file.
            </p>
          </div>
          <button
            type="button"
            className={`${btn.base} ${btn.ghost} size-8 px-0`}
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
          >
            <Icon name="close" className="size-[18px]" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 overflow-y-auto p-6">
          <div className="col-span-2 flex items-center gap-2.5 rounded-lg border border-line bg-bg px-3 py-2.5">
            <Icon name="file" className="size-[18px] text-muted" />
            <span className="min-w-0 flex-1 truncate font-mono text-xs">{file.name}</span>
            <span className="font-mono text-xs text-muted">{formatSize(file.size)}</span>
          </div>
          <Field label="Label" wide>
            <span className={box}>
              <input value={form.label} onChange={set('label')} maxLength={200} autoFocus className={input} />
              <Icon name="pencil" className="size-4 text-muted" />
            </span>
          </Field>
          <Field label="Printer">
            <span className={box}>
              <select
                value={form.printer_id}
                onChange={set('printer_id')}
                className="min-w-0 flex-1 appearance-none bg-transparent text-sm outline-none"
              >
                <option value="" className="bg-elevated">
                  Detect from file
                </option>
                <PrinterOptions printers={printers} value={(p) => String(p.id)} />
              </select>
              <Icon name="chevron-down" className="pointer-events-none size-4 text-muted" />
            </span>
          </Field>
          <Field label="Printed on">
            <span className={box}>
              <input
                type="date"
                value={form.printed_at}
                onChange={set('printed_at')}
                required
                max={today}
                className={`${input} font-mono`}
              />
            </span>
          </Field>
          <Field label="Notes (optional)" wide>
            <textarea
              value={form.notes}
              onChange={set('notes')}
              maxLength={2000}
              rows={3}
              placeholder="Printed fine with the textured PEI plate. Glue stick on the corners."
              className="resize-y rounded-lg border border-line bg-bg px-3 py-2.5 text-sm outline-none placeholder:text-muted/60 focus:border-accent focus:shadow-[0_0_0_3px_rgba(249,115,22,0.18)]"
            />
          </Field>
          {error && (
            <p role="alert" className="col-span-2 text-sm text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-line bg-surface px-6 py-4">
          <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={`${btn.base} ${btn.primary}`} disabled={busy}>
            <Icon name="upload" />
            {busy ? 'Uploading…' : 'Upload G-code'}
          </button>
        </div>
      </form>
    </div>
  )
}
