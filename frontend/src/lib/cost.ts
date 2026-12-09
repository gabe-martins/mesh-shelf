// Same formulas as resources/calculadora_impressao_3d.xlsx. Single home: the API only stores the inputs.
import type { CostInputs } from './api'

export function calcCost(i: CostInputs) {
  const material = (i.weight_g / 1000) * i.filament_price_kg
  const kwh = (i.power_w / 1000) * i.hours
  const energy = kwh * i.energy_kwh_price
  const wear = i.wear_per_hour * i.hours
  const base = material + energy + wear
  const failure = base * (i.failure_pct / 100)
  const withFailures = base + failure
  const margin = withFailures * (i.margin_pct / 100)
  const price = withFailures + margin
  return {
    material, kwh, energy, wear, base, failure, withFailures, margin, price,
    perGram: i.weight_g > 0 ? base / i.weight_g : 0,
    perHour: i.hours > 0 ? base / i.hours : 0,
    realMargin: price > 0 ? (margin / price) * 100 : 0,
  }
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const money = (n: number) => brl.format(Number.isFinite(n) ? n : 0).replace(/\s/g, ' ')
export const num2 = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })

// 1.5 -> "1h 30m"
export function hoursLabel(h: number) {
  const m = Math.round((Number.isFinite(h) ? h : 0) * 60)
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

// "1h 22m" / "45m" (the parsed G-code header) -> 1.3667
export function parseHours(t: string | null) {
  const m = t?.match(/^(?:(\d+)h)?\s*(?:(\d+)m)?/)
  return m ? Number(m[1] ?? 0) + Number(m[2] ?? 0) / 60 : 0
}
