// Figma "05 - Print Settings · Form" and "07 - Print Settings · Saved Notes".
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  deletePrintSettings,
  formatDate,
  listPrinters,
  listPrintSettings,
  savePrintSettings,
  type Printer,
  type PrintSettings,
  type PrintSettingsInput,
} from './lib/api'
import { Icon, btn } from './ui'

const MATERIALS = ['PLA', 'PETG', 'ABS', 'ASA', 'TPU', 'Nylon', 'Other']
const SUPPORTS = ['None', 'Normal (auto)', 'Tree (auto)']

type Form = Record<keyof PrintSettingsInput, string>
const EMPTY: Form = {
  printer: '',
  material: 'PLA',
  nozzle_mm: '0.4',
  layer_mm: '0.20',
  infill_pct: '15',
  supports: 'None',
  nozzle_temp: '',
  bed_temp: '',
  notes: '',
  link: '',
}

export default function PrintSettingsPanel({ modelId, onClose }: { modelId: string; onClose: () => void }) {
  const [items, setItems] = useState<PrintSettings[] | null>(null)
  const [editing, setEditing] = useState<PrintSettings | 'new' | null>(null)
  const [error, setError] = useState('')

  const load = () =>
    listPrintSettings(modelId)
      .then(setItems)
      .catch((e: Error) => setError(e.message))
  useEffect(() => void load(), [modelId])

  async function remove(s: PrintSettings) {
    if (!confirm(`Delete the ${s.printer} · ${s.material} settings? This can’t be undone.`)) return
    setError('')
    try {
      await deletePrintSettings(modelId, s.id)
      load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <>
      <aside
        aria-label="Print settings"
        className="absolute top-[76px] right-3 left-3 z-10 flex max-h-[calc(100%-176px)] flex-col gap-3 overflow-y-auto rounded-2xl border border-line bg-elevated/78 p-4 shadow-[0_8px_24px_color-mix(in_srgb,var(--color-shadow)_35%,transparent)] backdrop-blur-[16px] lg:top-[88px] lg:right-6 lg:left-auto lg:max-h-[calc(100%-188px)] lg:w-[384px]"
      >
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">Print Settings</h2>
            <p className="text-xs text-muted">
              {items?.length ? `${items.length} saved for this model` : 'Save what worked for this model'}
            </p>
          </div>
          <button className={`${btn.base} ${btn.secondary}`} onClick={() => setEditing('new')}>
            <Icon name="plus" />
            Add
          </button>
          <button className={`${btn.base} ${btn.ghost} size-8 px-0`} onClick={onClose} aria-label="Close print settings">
            <Icon name="close" className="size-[18px]" />
          </button>
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        {items?.length === 0 && (
          <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
            No print settings yet. Add the slicer settings that gave you a good print.
          </p>
        )}
        {items?.map((s) => (
          <SettingsCard key={s.id} s={s} onEdit={() => setEditing(s)} onDelete={() => remove(s)} />
        ))}
      </aside>

      {editing && (
        <SettingsForm
          modelId={modelId}
          initial={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            load()
          }}
        />
      )}
    </>
  )
}

function SettingsCard({ s, onEdit, onDelete }: { s: PrintSettings; onEdit: () => void; onDelete: () => void }) {
  const specs = [
    ['Nozzle', `${s.nozzle_mm} mm`],
    ['Layer', `${s.layer_mm.toFixed(2)} mm`],
    ['Infill', `${s.infill_pct} %`],
    ['Supports', s.supports.replace(' (auto)', '')],
    ['Nozzle temp', `${s.nozzle_temp} °C`],
    ['Bed temp', `${s.bed_temp} °C`],
  ]
  const title = `${s.printer} · ${s.material}`
  return (
    <article className="flex flex-col gap-3.5 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/14 text-accent">
          <Icon name="sliders" className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-medium">{title}</h3>
          <p className="font-mono text-xs text-muted">Saved {formatDate(s.created_at)}</p>
        </div>
        <button className={`${btn.base} ${btn.ghost} size-8 px-0`} onClick={onEdit} aria-label={`Edit ${title}`}>
          <Icon name="pencil" className="size-4" />
        </button>
        <button
          className={`${btn.base} ${btn.ghost} size-8 px-0 hover:text-danger`}
          onClick={onDelete}
          aria-label={`Delete ${title}`}
        >
          <Icon name="trash" className="size-4" />
        </button>
      </div>
      <dl className="grid grid-cols-3 gap-1.5">
        {specs.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-elevated px-2 py-2 sm:px-2.5 light:bg-bg">
            <dt className="truncate text-[11px] font-medium text-muted uppercase sm:tracking-wide">{label}</dt>
            <dd className="truncate font-mono text-[13px] font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {s.notes && <p className="text-sm leading-5 whitespace-pre-line">{s.notes}</p>}
      {s.link && (
        <a
          href={s.link}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-w-0 items-center gap-1.5 self-start rounded text-[13px] font-medium text-accent underline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Icon name="link" className="size-3.5" />
          <span className="truncate">{s.link.replace(/^https?:\/\//, '')}</span>
          <Icon name="external-link" className="size-3" />
        </a>
      )}
    </article>
  )
}

export const box =
  'flex h-10 items-center gap-2 rounded-lg border border-line bg-bg px-3 focus-within:border-accent focus-within:shadow-[0_0_0_3px_rgba(249,115,22,0.18)]'

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`flex flex-col gap-2 ${wide ? 'col-span-2' : ''}`}>
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
    </label>
  )
}

// Grouped by brand; also used by the G-code upload form.
export function PrinterOptions({ printers, value }: { printers: Printer[]; value: (p: Printer) => string }) {
  return [...new Set(printers.map((p) => p.brand))].map((brand) => (
    <optgroup key={brand} label={brand} className="bg-elevated">
      {printers
        .filter((p) => p.brand === brand)
        .map((p) => (
          <option key={p.id} value={value(p)}>
            {p.brand} {p.model}
          </option>
        ))}
    </optgroup>
  ))
}

function SettingsForm({
  modelId,
  initial,
  onClose,
  onSaved,
}: {
  modelId: string
  initial?: PrintSettings
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<Form>(() =>
    initial ? (Object.fromEntries(Object.keys(EMPTY).map((k) => [k, String(initial[k as keyof Form])])) as Form) : EMPTY,
  )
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

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })
  const name = (p: Printer) => `${p.brand} ${p.model}`
  const pickPrinter = (e: { target: { value: string } }) => {
    const nozzle = printers.find((p) => name(p) === e.target.value)?.default_nozzle
    setForm({ ...form, printer: e.target.value, nozzle_mm: nozzle ? String(nozzle) : form.nozzle_mm })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const body: PrintSettingsInput = {
        ...form,
        nozzle_mm: Number(form.nozzle_mm),
        layer_mm: Number(form.layer_mm),
        infill_pct: Number(form.infill_pct),
        nozzle_temp: Number(form.nozzle_temp),
        bed_temp: Number(form.bed_temp),
      }
      await savePrintSettings(modelId, body, initial?.id)
      onSaved()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const num = (k: keyof Form, unit: string, step: string, min: number, max: number) => (
    <span className={box}>
      <input
        type="number"
        inputMode="decimal"
        value={form[k]}
        onChange={set(k)}
        required
        step={step}
        min={min}
        max={max}
        className="min-w-0 flex-1 bg-transparent font-mono text-sm outline-none"
      />
      <span className="font-mono text-xs text-muted">{unit}</span>
    </span>
  )
  const select = (k: keyof Form, options: string[]) => (
    <span className={`${box} relative`}>
      <select value={form[k]} onChange={set(k)} className="min-w-0 flex-1 appearance-none bg-transparent text-sm outline-none">
        {options.map((o) => (
          <option key={o} className="bg-elevated">
            {o}
          </option>
        ))}
      </select>
      <Icon name="chevron-down" className="pointer-events-none size-4 text-muted" />
    </span>
  )
  const section = 'text-[11px] font-semibold tracking-wider text-muted uppercase col-span-2'

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-scrim p-4 backdrop-blur-[6px]">
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="flex max-h-full w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-line bg-elevated shadow-[0_24px_64px_color-mix(in_srgb,var(--color-shadow)_55%,transparent)]"
      >
        <div className="flex items-start justify-between border-b border-line py-5 pr-4 pl-6">
          <div>
            <h2 id="settings-title" className="text-lg leading-6 font-semibold">
              Print Settings
            </h2>
            <p className="mt-1 text-xs text-muted">Save the slicer settings that worked for this model.</p>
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

        <div className="grid gap-4 overflow-y-auto p-6 grid-cols-2">
          <p className={section}>Printer &amp; material</p>
          <Field label="Printer" wide>
            <span className={box}>
              <select
                value={form.printer}
                onChange={pickPrinter}
                required
                autoFocus
                className="min-w-0 flex-1 appearance-none bg-transparent text-sm outline-none"
              >
                <option value="" disabled className="bg-elevated">
                  {printers.length ? 'Choose a printer' : 'Loading…'}
                </option>
                <PrinterOptions printers={printers} value={name} />
              </select>
              <Icon name="chevron-down" className="pointer-events-none size-4 text-muted" />
            </span>
          </Field>
          <Field label="Material">{select('material', MATERIALS)}</Field>

          <p className={section}>Quality</p>
          <Field label="Nozzle">{num('nozzle_mm', 'mm', '0.05', 0.05, 5)}</Field>
          <Field label="Layer height">{num('layer_mm', 'mm', '0.01', 0.01, 5)}</Field>
          <Field label="Infill">{num('infill_pct', '%', '1', 0, 100)}</Field>
          <Field label="Supports">{select('supports', SUPPORTS)}</Field>

          <p className={section}>Temperature</p>
          <Field label="Nozzle temperature">{num('nozzle_temp', '°C', '1', 0, 500)}</Field>
          <Field label="Bed temperature">{num('bed_temp', '°C', '1', 0, 200)}</Field>

          <Field label="Notes (optional)" wide>
            <textarea
              value={form.notes}
              onChange={set('notes')}
              maxLength={2000}
              rows={3}
              placeholder="Print with a 5 mm brim. Rotate 90° so the hook prints flat on the bed."
              className="resize-y rounded-lg border border-line bg-bg px-3 py-2.5 text-sm outline-none placeholder:text-muted/60 focus:border-accent focus:shadow-[0_0_0_3px_rgba(249,115,22,0.18)]"
            />
          </Field>
          <div className="flex flex-col gap-1.5 col-span-2">
            <Field label="Reference link (optional)">
              <span className={box}>
                <input
                  type="url"
                  value={form.link}
                  onChange={set('link')}
                  maxLength={500}
                  pattern="https?://.+"
                  placeholder="https://makerworld.com/en/models/…"
                  aria-describedby="link-hint"
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted/60"
                />
                <Icon name="link" className="size-4 text-muted" />
              </span>
            </Field>
            <p id="link-hint" className="text-xs text-muted">
              Paste a MakerWorld, Printables or Thingiverse page. It shows as a link under your notes.
            </p>
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-400 col-span-2">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-line bg-surface px-6 py-4">
          <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={`${btn.base} ${btn.primary}`} disabled={busy}>
            <Icon name="check" />
            {busy ? 'Saving…' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  )
}
