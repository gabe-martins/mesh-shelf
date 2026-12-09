// Figma "11 - Custos Salvos no Visualizador 3D" (side panel, same shell as PrintSettingsPanel).
import { useEffect, useState } from 'react'
import { deleteCost, formatDate, listCosts, type Cost, type Gcode } from './lib/api'
import { calcCost, money, num2 } from './lib/cost'
import { LOAD_KEY } from './Calculator'
import { Icon, btn } from './ui'

export default function CostsPanel({ modelId, gcodes, onClose }: { modelId: string; gcodes: Gcode[]; onClose: () => void }) {
  const [items, setItems] = useState<Cost[] | null>(null)
  const [error, setError] = useState('')
  const load = () =>
    listCosts(modelId)
      .then(setItems)
      .catch((e: Error) => setError(e.message))
  useEffect(() => void load(), [modelId])

  async function remove(c: Cost) {
    if (!confirm(`Delete the “${c.label}” quote? This can’t be undone.`)) return
    setError('')
    try {
      await deleteCost(c.id)
      load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function loadInCalculator(c: Cost) {
    sessionStorage.setItem(LOAD_KEY, JSON.stringify(c))
    location.hash = '#/calculator'
  }

  return (
    <aside
      aria-label="Costs & Price"
      className="absolute top-[76px] right-3 left-3 z-10 flex max-h-[calc(100%-176px)] flex-col gap-3 overflow-y-auto rounded-2xl border border-line bg-elevated/78 p-4 shadow-[0_8px_24px_color-mix(in_srgb,var(--color-shadow)_35%,transparent)] backdrop-blur-[16px] lg:top-[88px] lg:right-6 lg:left-auto lg:max-h-[calc(100%-188px)] lg:w-[384px]"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">Costs &amp; Price {!!items?.length && <span className="font-mono text-muted">({items.length})</span>}</h2>
          <p className="text-xs text-muted">Quotes saved for this model</p>
        </div>
        <a href="#/calculator" className={`${btn.base} ${btn.secondary}`}>
          <Icon name="plus" />
          New
        </a>
        <button className={`${btn.base} ${btn.ghost} size-8 px-0`} onClick={onClose} aria-label="Close costs">
          <Icon name="close" className="size-[18px]" />
        </button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      {items && !items.length && <p className="py-6 text-center text-sm text-muted">No quotes yet. Use the calculator and attach one.</p>}

      {items?.map((c) => {
        const r = calcCost(c)
        const g = gcodes.find((x) => x.id === c.gcode_id)
        return (
          <article key={c.id} className="flex flex-col gap-3.5 rounded-xl border border-line bg-surface p-4">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/14 text-accent">
                <Icon name="calculator" className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-sm font-medium">{c.label}</h3>
                <p className="font-mono text-xs text-muted">Saved {formatDate(c.created_at)}</p>
              </div>
              <button className={`${btn.base} ${btn.ghost} size-8 px-0 hover:text-danger`} onClick={() => remove(c)} aria-label={`Delete ${c.label}`}>
                <Icon name="trash" className="size-4" />
              </button>
            </div>
            <p className="font-mono text-xs text-muted">
              {num2(c.weight_g)}g • {num2(c.hours)}h • {money(c.filament_price_kg).replace(',00', '')}/kg
            </p>
            {g && (
              <p className="flex items-center gap-1.5 font-mono text-xs text-accent2">
                <Icon name="layers" className="size-3.5" />
                <span className="truncate">{g.original_filename}</span>
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-bg px-3 py-2.5">
                <p className="font-mono text-[10px] font-bold text-muted">COST WITH FAILURES</p>
                <p className="font-mono text-lg font-bold">{money(r.withFailures)}</p>
              </div>
              <div className="rounded-lg border border-accent/55 bg-accent/12 px-3 py-2.5">
                <p className="font-mono text-[10px] font-bold text-muted">SUGGESTED PRICE</p>
                <p className="font-mono text-lg font-bold text-accent">{money(r.price)}</p>
              </div>
            </div>
            <button className={`${btn.base} ${btn.secondary} w-full`} onClick={() => loadInCalculator(c)}>
              <Icon name="calculator" />
              Load in Calculator
            </button>
          </article>
        )
      })}
    </aside>
  )
}
