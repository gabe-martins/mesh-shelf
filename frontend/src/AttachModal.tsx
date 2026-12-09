// Figma "10 - Modal Anexar Cálculo ao Modelo".
import { useEffect, useState, type FormEvent } from 'react'
import { listFolders, listGcodes, listModels, saveCost, thumbUrl, type CostInputs, type Folder, type Gcode, type Model } from './lib/api'
import { calcCost, money, num2 } from './lib/cost'
import { Field, box } from './PrintSettings'
import { Icon, btn } from './ui'

export default function AttachModal({
  inputs,
  onClose,
  onSaved,
}: {
  inputs: CostInputs
  onClose: () => void
  onSaved: (modelId: string, modelName: string) => void
}) {
  const [models, setModels] = useState<Model[]>([])
  const [folders, setFolders] = useState<Folder[]>([])
  const [query, setQuery] = useState('')
  const [modelId, setModelId] = useState('')
  const [gcodes, setGcodes] = useState<Gcode[]>([])
  const [gcodeId, setGcodeId] = useState('')
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const r = calcCost(inputs)

  useEffect(() => {
    Promise.all([listModels(), listFolders()])
      .then(([m, f]) => (setModels(m), setFolders(f.folders)))
      .catch((e: Error) => setError(e.message))
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [busy, onClose])

  useEffect(() => {
    setGcodeId('')
    setGcodes([])
    if (modelId) listGcodes(modelId).then(setGcodes).catch(() => {})
  }, [modelId])

  const q = query.trim().toLowerCase()
  const shown = models.filter((m) => m.name.toLowerCase().includes(q))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!modelId) return setError('Select a 3D model.')
    setBusy(true)
    setError('')
    try {
      await saveCost(modelId, { ...inputs, label, gcode_id: gcodeId || null })
      onSaved(modelId, models.find((m) => m.id === modelId)!.name)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-scrim p-4 backdrop-blur-[6px]">
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="attach-title"
        className="flex max-h-full w-full max-w-[520px] flex-col overflow-hidden rounded-2xl border border-line bg-elevated shadow-[0_24px_64px_color-mix(in_srgb,var(--color-shadow)_55%,transparent)]"
      >
        <div className="flex items-start gap-3 border-b border-line py-5 pr-4 pl-6">
          <div className="min-w-0 flex-1">
            <h2 id="attach-title" className="text-lg font-semibold">
              Save Calculation to a 3D Model
            </h2>
            <p className="text-xs text-muted">The quote is stored with the model.</p>
          </div>
          <button type="button" className={`${btn.base} ${btn.ghost} size-8 px-0`} onClick={onClose} aria-label="Close">
            <Icon name="close" className="size-[18px]" />
          </button>
        </div>

        <div className="flex flex-col gap-4 overflow-y-auto p-6">
          <p className="self-start rounded-full border border-accent/45 bg-accent/12 px-3.5 py-2 font-mono text-xs text-accent">
            Weight: {num2(inputs.weight_g)}g • Cost: {money(r.withFailures)} • Suggested: {money(r.price)}
          </p>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-xs font-medium text-muted">Select 3D Model</legend>
            <label className={box}>
              <Icon name="search" className="size-4 text-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search models by name..."
                aria-label="Search models"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
              />
            </label>
            <ul className="flex max-h-[220px] flex-col gap-2 overflow-y-auto" role="radiogroup" aria-label="Models">
              {shown.map((m) => {
                const on = m.id === modelId
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setModelId(m.id)}
                      className={`flex w-full items-center gap-3 rounded-[10px] border p-2.5 text-left focus-visible:outline-2 focus-visible:outline-accent ${on ? 'border-accent/70 bg-accent/10' : 'border-line bg-bg hover:border-accent/40'}`}
                    >
                      <img src={thumbUrl(m.id)} alt="" className="h-11 w-16 shrink-0 rounded-lg bg-thumb object-contain" />
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="truncate text-sm font-medium">{m.name}</span>
                        <span className="flex items-center gap-1.5 self-start rounded-md border border-line bg-elevated px-1.5 py-0.5 text-xs text-muted">
                          <Icon name="folder" className="size-3" />
                          {folders.find((f) => f.id === m.folder_id)?.name ?? 'No folder'}
                        </span>
                      </span>
                      <span className={`flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] ${on ? 'border-accent bg-accent text-on-accent' : 'border-line'}`}>
                        {on && <Icon name="check" className="size-3" />}
                      </span>
                    </button>
                  </li>
                )
              })}
              {!shown.length && <li className="py-3 text-center text-sm text-muted">No models found.</li>}
            </ul>
          </fieldset>

          <Field label="Link to a G-code backup (optional)">
            <select
              value={gcodeId}
              onChange={(e) => setGcodeId(e.target.value)}
              disabled={!gcodes.length}
              className="h-10 rounded-lg border border-line bg-bg px-3 text-sm outline-none focus:border-accent disabled:opacity-60"
            >
              <option value="">{modelId && !gcodes.length ? 'This model has no G-code backups' : 'None'}</option>
              {gcodes.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.original_filename}
                  {g.estimated_time ? ` · ${g.estimated_time}` : ''}
                  {g.filament_grams ? ` · ${g.filament_grams} g` : ''}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Quote Name / Scenario">
            <span className={box}>
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                required
                maxLength={100}
                placeholder="Standard PLA - Single Sale"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
              />
            </span>
          </Field>
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-line bg-surface px-6 py-4">
          <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className={`${btn.base} ${btn.primary}`} disabled={busy || !modelId}>
            <Icon name="check" />
            {busy ? 'Saving…' : 'Save to Model'}
          </button>
        </div>
      </form>
    </div>
  )
}
