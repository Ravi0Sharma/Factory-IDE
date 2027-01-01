// Presentation for the suite and results pages: worker type labels, chart axes, the summary sentence and heatmap
// colours. The numbers themselves come from the benchmark queries in ./benchmarks.
import { duration, num, usd } from '@/lib/format'
import type { ConfigResult, RunSummary, ScorerKey } from './benchmarks'
import { ds } from './source'
import type { AgentType } from './types'

export type AxisId = 'overall' | ScorerKey | 'avgCost' | 'avgTime' | 'inputTokens' | 'cacheRead' | 'cacheWrite'
export type Axis = { id: AxisId; label: string; get: (r: ConfigResult) => number | null; format: (v: number) => string }

// Labels come from the Rust-generated dataset (`b-benchmarks`); the value getters and formatters are added here by id.
const d = ds<{ workerTypeLabel: Record<AgentType, string>; axes: { id: AxisId; label: string }[] }>('b-benchmarks')

// Worker type labels, as on the suite list ("Code worker").
export const workerTypeLabel: Record<AgentType, string> = d.workerTypeLabel

const score = (v: number) => v.toFixed(2)
const tokens = (v: number) => num(Math.round(v))
const scorerAxis = (key: ScorerKey): Pick<Axis, 'get' | 'format'> => ({ get: (r) => r.scorer[key], format: score })
const axisFns: Record<AxisId, Pick<Axis, 'get' | 'format'>> = {
  overall: { get: (r) => r.overall, format: score },
  correctness: scorerAxis('correctness'),
  'pr-quality': scorerAxis('pr-quality'),
  avgCost: { get: (r) => r.avgCost, format: (v) => usd(v) },
  avgTime: { get: (r) => r.avgTime, format: (v) => duration(v) },
  inputTokens: { get: (r) => r.inputTokens, format: tokens },
  cacheRead: { get: (r) => r.cacheRead, format: tokens },
  cacheWrite: { get: (r) => r.cacheWrite, format: tokens },
}
export const axes: Axis[] = d.axes.map((a) => ({ ...a, ...axisFns[a.id] }))
export const axisById = (id: string, fallback: AxisId) => axes.find((a) => a.id === id) ?? axes.find((a) => a.id === fallback)!

export type SortKey = 'name' | AxisId | 'completed'

export function summaryText({ winner, efficient, cheapest, completed, total }: RunSummary) {
  if (!winner) return 'No trials have been scored yet.'
  const parts = [`${winner.config.name} scored highest overall at ${winner.overall!.toFixed(2)}.`]
  if (efficient && efficient.config.id !== winner.config.id) parts.push(`${efficient.config.name} gave the most quality per dollar at ${usd(efficient.avgCost)} a trial.`)
  if (cheapest && cheapest.config.id !== efficient?.config.id) parts.push(`${cheapest.config.name} was the cheapest at ${usd(cheapest.avgCost)} a trial.`)
  if (completed < total) parts.push(`${total - completed} of ${total} trials did not finish and are left out of the averages.`)
  return parts.join(' ')
}

// Heatmap cell colour: dark purple at 1.0, light purple at 0.5, almost white at 0.
export function heatColor(value: number) {
  const stops = [[250, 248, 255], [201, 168, 255], [84, 37, 158]] // ~white, lila-300, lila-900
  const [a, b, t] = value <= 0.5 ? [stops[0], stops[1], value / 0.5] : [stops[1], stops[2], (value - 0.5) / 0.5]
  const c = a.map((x, i) => Math.round(x + (b[i] - x) * t))
  return `rgb(${c[0]} ${c[1]} ${c[2]})`
}
