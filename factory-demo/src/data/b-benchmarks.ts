// Derived views over the benchmark data for the suite and results pages: axes, sorting, per-task results,
// missing trials, cost breakdown and the links from a trial to its run.
import { duration, num, usd } from '@/lib/format'
import {
  configResults, runSummary, scorerMean, type BenchTask, type ConfigResult, type ScorerKey, type Suite, type SuiteRun, type Trial,
} from './benchmarks'
import { topLevelRuns } from './runs'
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

// Tasks that carry at least one of the selected tags (all tasks when none are selected).
export const tasksWithTags = (tasks: BenchTask[], tags: string[]) => (tags.length ? tasks.filter((t) => t.tags.some((x) => tags.includes(x))) : tasks)

export type SortKey = 'name' | AxisId | 'completed'
export function sortResults(results: ConfigResult[], key: SortKey, dir: 'asc' | 'desc') {
  const value = (r: ConfigResult): number | string => {
    if (key === 'name') return r.config.name
    if (key === 'completed') return r.completed
    return axisById(key, 'overall').get(r) ?? -Infinity
  }
  const sign = dir === 'asc' ? 1 : -1
  return [...results].sort((a, b) => {
    const va = value(a), vb = value(b)
    const c = typeof va === 'string' ? va.localeCompare(String(vb)) : va - (vb as number)
    return c * sign || a.config.name.localeCompare(b.config.name)
  })
}

export type TaskResult = { task: BenchTask; trials: Trial[]; scorer: Record<ScorerKey, number | null>; overall: number | null; completed: number }
export function taskResults(run: SuiteRun, configId: string, tasks: BenchTask[]): TaskResult[] {
  return tasks.map((task) => {
    const trials = run.trials.filter((t) => t.configId === configId && t.taskId === task.id)
    const done = trials.filter((t) => t.completed)
    const scorer = { correctness: scorerMean(done, 'correctness'), 'pr-quality': scorerMean(done, 'pr-quality') }
    const vals = Object.values(scorer).filter((v): v is number => v !== null)
    return { task, trials, scorer, overall: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, completed: done.length }
  })
}

// Configurations with trials that never finished, for the warning box.
export function missingByConfig(run: SuiteRun) {
  return configResults(run).filter((r) => r.missing > 0).map((r) => ({ config: r.config, completed: r.completed, missing: r.missing, total: r.trials.length }))
}

export function runStatus(run: SuiteRun): { label: string; complete: boolean } {
  const done = run.trials.filter((t) => t.completed).length
  return done === run.trials.length ? { label: 'Completed', complete: true } : { label: `${done} of ${run.trials.length} completed`, complete: false }
}

// Split a total cost into inference, compute and platform. The parts always add up to the total in cents.
export function costBreakdown(total: number) {
  const cents = Math.round(total * 100)
  const inference = Math.round(cents * 0.86)
  const compute = Math.round(cents * 0.11)
  return { inference: inference / 100, compute: compute / 100, platform: (cents - inference - compute) / 100 }
}

// Each trial links to one of the hidden BENCHMARK_TRIAL runs of the same suite, chosen deterministically.
const trialRuns = topLevelRuns.filter((r) => r.source === 'BENCHMARK_TRIAL')
export function trialRunId(suite: Suite, trial: Trial) {
  const pool = trialRuns.filter((r) => r.title.startsWith(suite.name))
  if (!pool.length) return undefined
  let h = 0
  for (const ch of trial.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return pool[h % pool.length].run_id
}

export function summaryText(run: SuiteRun) {
  const { winner, efficient, cheapest, completed, total } = runSummary(run)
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
