// Figma "09 - Calculadora de Impressão 3D" and "12 - Calculadora Mobile".
import { useEffect, useState } from 'react'
import { listAllGcodes, type CostInputs, type GcodeSummary } from './lib/api'
import { calcCost, hoursLabel, money, num2, parseHours } from './lib/cost'
import AttachModal from './AttachModal'
import { Field, box } from './PrintSettings'
import { Icon, Logo, ThemeToggle, btn } from './ui'

export const LOAD_KEY = 'calculator-load' // set by the viewer's "Load in Calculator"

const DEFAULTS: CostInputs = {
  weight_g: 11.09,
  filament_price_kg: 100,
  hours: 1,
  power_w: 250,
  energy_kwh_price: 0.85,
  failure_pct: 10,
  margin_pct: 30,
  wear_per_hour: 2.5,
}
type Form = Record<keyof CostInputs, string>
const toForm = (i: CostInputs) => Object.fromEntries(Object.entries(i).map(([k, v]) => [k, String(v)])) as Form
const fromForm = (f: Form) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, Number(v) || 0])) as CostInputs

const FIELDS: [key: keyof CostInputs, label: string, unit: string, hint: string, max: number][] = [
  ['weight_g', 'Print weight', 'g', 'From the slicer or the G-code', 100000],
  ['filament_price_kg', 'Filament price', 'R$/kg', 'Spool price per kg', 100000],
  ['hours', 'Print time', 'hours', '', 10000],
  ['power_w', 'Printer power', 'Watts', 'Typical: 150–300 W', 100000],
  ['energy_kwh_price', 'Energy cost', 'R$/kWh', 'Rate on your power bill', 1000],
  ['failure_pct', 'Failure rate', '%', 'Margin for reprints', 1000],
  ['margin_pct', 'Profit margin', '%', 'On the total cost with failures', 99.99],
  ['wear_per_hour', 'Printer wear', 'R$/hour', 'Maintenance and depreciation', 100000],
]

export default function Calculator() {
  const [form, setForm] = useState<Form>(() => {
    const saved = sessionStorage.getItem(LOAD_KEY)
    sessionStorage.removeItem(LOAD_KEY)
    return toForm(saved ? JSON.parse(saved) : DEFAULTS)
  })
  const [gcodes, setGcodes] = useState<GcodeSummary[]>([])
  const [attaching, setAttaching] = useState(false)
  const [saved, setSaved] = useState<{ id: string; name: string } | null>(null)
  useEffect(() => void listAllGcodes().then(setGcodes).catch(() => {}), []) // quick fill is optional

  const inputs = fromForm(form)
  const r = calcCost(inputs)
  const valid = inputs.weight_g > 0 && inputs.hours > 0

  function fill(id: string) {
    const g = gcodes.find((x) => x.id === id)
    if (!g) return
    setForm({
      ...form,
      ...(g.filament_grams ? { weight_g: String(g.filament_grams) } : {}),
      ...(parseHours(g.estimated_time) ? { hours: String(+parseHours(g.estimated_time).toFixed(2)) } : {}),
    })
  }

  const attach = (
    <button className={`${btn.base} ${btn.primary} w-full`} onClick={() => setAttaching(true)} disabled={!valid}>
      <Icon name="link" />
      Attach Calculation to a 3D Model
    </button>
  )

  return (
    <div className="min-h-dvh pb-24 lg:pb-0">
      <header className="sticky top-0 z-10 border-b border-line bg-bg">
        <div className="flex h-16 items-center justify-between gap-3 px-4 lg:px-8">
          <Logo />
          <div className="flex gap-2">
            <ThemeToggle className="size-9" />
            <a href="#/" className={`${btn.base} ${btn.ghost} ${btn.sm}`}>
              <Icon name="arrow-left" />
              <span className="hidden sm:inline">Gallery</span>
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1440px] flex-col gap-6 p-4 lg:px-10 lg:py-8">
        <div>
          <h1 className="text-xl font-semibold lg:text-2xl">3D Print Cost Calculator</h1>
          <p className="text-sm text-muted">Work out the real cost and the selling price of a print.</p>
        </div>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <section aria-label="Print data" className="flex flex-1 flex-col gap-5 rounded-2xl border border-line bg-surface p-4 lg:p-6">
            <div>
              <h2 className="text-lg font-semibold">Print Data</h2>
              <p className="text-xs text-muted">Enter the slicer values and your machine costs.</p>
            </div>

            <div className="flex flex-col items-stretch gap-3 rounded-xl border border-line bg-bg p-3.5 sm:flex-row sm:items-end">
              <div className="flex-1">
              <Field label="Fill from a model/G-code (optional)">
                <select
                  value=""
                  onChange={(e) => fill(e.target.value)}
                  disabled={!gcodes.length}
                  className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent disabled:opacity-60"
                >
                  <option value="">{gcodes.length ? 'Select a G-code…' : 'No G-code backups yet'}</option>
                  {gcodes.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.model_name} · {g.label}
                      {g.filament_grams ? ` · ${g.filament_grams} g` : ''}
                    </option>
                  ))}
                </select>
              </Field>
              </div>
              <button
                className="h-10 shrink-0 px-1 text-sm font-medium text-accent underline focus-visible:outline-2 focus-visible:outline-accent"
                onClick={() => setForm(toForm(DEFAULTS))}
              >
                Reset to defaults
              </button>
            </div>

            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {FIELDS.map(([k, label, unit, hint, max]) => (
                <Field key={k} label={label}>
                  <span className={box}>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={form[k]}
                      onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                      min={0}
                      max={max}
                      step="any"
                      className="min-w-0 flex-1 bg-transparent font-mono text-sm outline-none"
                    />
                    <span className="font-mono text-xs text-muted">{unit}</span>
                  </span>
                  <span className="font-mono text-xs text-muted">{k === 'hours' ? hoursLabel(inputs.hours) : hint}</span>
                </Field>
              ))}
            </div>
          </section>

          <section aria-label="Result" className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-4 lg:sticky lg:top-24 lg:w-[500px] lg:p-6">
            <h2 className="text-lg font-semibold">Result &amp; Cost Analysis</h2>
            <div className="rounded-xl border border-accent/55 bg-accent/12 p-4" aria-live="polite">
              <p className="font-mono text-[11px] font-bold text-muted">SUGGESTED FINAL PRICE</p>
              <p className="font-mono text-4xl leading-tight font-bold text-accent lg:text-[44px]">{money(r.price)}</p>
              <p className="font-mono text-xs text-muted">Total cost with failures: {money(r.withFailures)}</p>
            </div>

            <dl className="flex flex-col gap-2 text-sm">
              <p className="font-mono text-[11px] font-bold text-muted">COST BREAKDOWN</p>
              <Row label="Material cost" value={money(r.material)} />
              <Row label="Energy" value={`${num2(r.kwh)} kWh • ${money(r.energy)}`} />
              <Row label="Printer wear" value={money(r.wear)} />
              <Row label="Base total" value={money(r.base)} strong />
              <Row label={`Failure adjustment (${num2(inputs.failure_pct)}%)`} value={`+ ${money(r.failure)}`} accent />
              <Row label={`Profit margin (${num2(inputs.margin_pct)}%)`} value={`+ ${money(r.margin)}`} accent />
            </dl>

            <div className="flex flex-col gap-2">
              <p className="font-mono text-[11px] font-bold text-muted">COST ANALYSIS</p>
              <div className="grid grid-cols-3 gap-2">
                <Stat label="COST / GRAM" value={money(r.perGram)} />
                <Stat label="COST / HOUR" value={money(r.perHour)} />
                <Stat label="REAL MARGIN" value={`${num2(r.realMargin)}%`} />
              </div>
            </div>

            <div className="hidden flex-col gap-2.5 lg:flex">
              {attach}
              <button className={`${btn.base} ${btn.secondary} w-full`} onClick={() => setForm(toForm(DEFAULTS))}>
                Clear / New Calculation
              </button>
            </div>
            {saved && (
              <p role="status" className="text-sm text-emerald-400">
                Saved to <a className="underline" href={`#/modelo/${saved.id}`}>{saved.name}</a>.
              </p>
            )}
          </section>
        </div>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-10 flex items-center gap-3 border-t border-line bg-bg px-4 py-3 lg:hidden">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">Suggested Price</p>
          <p className="font-mono text-xl font-bold text-accent">{money(r.price)}</p>
        </div>
        <button className={`${btn.base} ${btn.primary}`} onClick={() => setAttaching(true)} disabled={!valid}>
          <Icon name="link" />
          Attach
        </button>
      </div>

      {attaching && (
        <AttachModal
          inputs={inputs}
          onClose={() => setAttaching(false)}
          onSaved={(id, name) => {
            setAttaching(false)
            setSaved({ id, name })
          }}
        />
      )}
    </div>
  )
}

function Row({ label, value, strong, accent }: { label: string; value: string; strong?: boolean; accent?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'border-t border-line pt-2.5 font-medium' : 'text-muted'}`}>
      <dt>{label}</dt>
      <dd className={`font-mono ${accent ? 'text-accent2' : strong ? 'font-bold' : 'text-fg'}`}>{value}</dd>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-bg px-3 py-2.5">
      <p className="font-mono text-[10px] font-bold text-muted">{label}</p>
      <p className="font-mono text-sm">{value}</p>
    </div>
  )
}
