// Metrics data (spec: Exempeldata → Mätserier and Topplistor).
// The Rust backend parses the weekly CSV from the spec and spreads it over days (dataset key `metrics`). This module
// sums any date range (presets or a custom calendar range), compares it with the previous period and buckets it for charts.
import { clockNow } from '@/lib/clock'
import { ds } from './source'
import type { PersonId } from './types'

export type SeriesKey =
  | 'spend_total_usd' | 'spend_inference_usd' | 'spend_compute_usd' | 'spend_platform_usd' | 'agent_time_s' | 'cost_per_merged_pr_usd'
  | 'merged_prs' | 'kickoff_to_open_s' | 'first_review_s' | 'review_to_merge_s' | 'cycle_time_s' | 'revert_rate' | 'human_touchpoints'
  | 'pass_pr_quality' | 'pass_tests_run' | 'pass_triage_clarity'
export type ScorerName = 'pr-quality' | 'tests-run' | 'triage-clarity'

export type DayRow = {
  day: string
  inference: number
  compute: number
  platform: number
  total: number
  agentSeconds: number
  runs: number
  merged: number
  opened: number
  abandoned: number
  // rates (the week's value; aggregated weighted by merged PRs)
  costPerPr: number
  kickoff: number
  firstReview: number
  reviewToMerge: number
  cycle: number
  revertRate: number
  touchpoints: number
  // scorer evaluations
  evals: Record<ScorerName, { n: number; pass: number }>
}

export type PresetId = '7d' | '30d' | '90d'
type Ranked = { name: string; value: number }

const d = ds<{
  WEEKLY_CSV: string
  PRS_OPENED_CSV: string
  weekly: { weeks: string[]; series: Record<SeriesKey, number[]> }
  prsOpenedDaily: number[]
  scorerEvaluations: Record<ScorerName, number[]>
  scorerSeriesKey: { 'pr-quality': 'pass_pr_quality'; 'tests-run': 'pass_tests_run'; 'triage-clarity': 'pass_triage_clarity' }
  FIRST_DAY: string
  LAST_DAY: string
  days: DayRow[]
  userShare: Record<PersonId, number>
  automationShare: Record<string, number>
  spendByModel: Ranked[]
  harnessSpend: { product: number; others: Ranked[] }
  backgroundSpend: Ranked[]
  costPerPrByAutomation: { id: string; name: string; value: number }[]
  costPerPrByUser: { id: PersonId; value: number }[]
  mostExpensivePrs: { number: number; cost: number; owner: PersonId; automation: string; driver: string }[]
  agentHourShare: { key: string; name: string; share: number }[]
  presets: readonly { id: PresetId; label: string; days: number }[]
  DEFAULT_PRESET: PresetId
  userOptions: { id: PersonId; label: string }[]
  automationOptions: { id: string; label: string }[]
}>('metrics')

// ---------- Raw series (pasted exactly in the spec, parsed by the backend) ----------

export const WEEKLY_CSV = d.WEEKLY_CSV
// Opened pull requests per day, 90 days from 4 August to 1 November.
export const PRS_OPENED_CSV = d.PRS_OPENED_CSV
export const weekly = d.weekly
export const prsOpenedDaily = d.prsOpenedDaily

// How many runs each scorer judged per week. Passes / evaluated reproduces the CSV pass rates to three decimals and
// the 13 weeks add up to the 852 "Runs evaluated" shown on the Scorers tab.
export const scorerEvaluations = d.scorerEvaluations
export const scorerSeriesKey = d.scorerSeriesKey

// ---------- Days ----------

const DAY = 86_400_000
export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`)
export const addDays = (day: string, n: number) => isoDay(dayMs(day) + n * DAY)
export const daysBetween = (from: string, to: string) => Math.round((dayMs(to) - dayMs(from)) / DAY) + 1

// The series starts with the factory's trial week (27 July), one week before the CSV.
export const FIRST_DAY = d.FIRST_DAY
export const LAST_DAY = d.LAST_DAY

export const days: DayRow[] = d.days

// ---------- Filters ----------

export type MetricFilters = { users: string[]; automations: string[] }
// Share of the factory's work per person and per automation, used when the User or Automation filter is set.
export const userShare = d.userShare
export const automationShare = d.automationShare

// ---------- Leaderboards (spec: Topplistor), for the default 90-day range ----------

export const spendByModel = d.spendByModel
export const spendByHarness = (product: string): Ranked[] => [
  { name: product, value: d.harnessSpend.product },
  ...d.harnessSpend.others.map((r) => ({ ...r })),
]
export const backgroundSpend = d.backgroundSpend
export const costPerPrByAutomation = d.costPerPrByAutomation
export const costPerPrByUser = d.costPerPrByUser
export const mostExpensivePrs = d.mostExpensivePrs
// Agent hours split by worker for the stacked "Agent hours" chart.
export const agentHourShare = d.agentHourShare

// ---------- Aggregation ----------
export type Range = { from: string; to: string }

function shares(f: MetricFilters) {
  const u = f.users.length ? f.users.reduce((a, id) => a + (userShare[id as PersonId] ?? 0), 0) : 1
  const a = f.automations.length ? f.automations.reduce((s, id) => s + (automationShare[id] ?? 0), 0) : 1
  return u * a
}
// How the selected people/automations differ from the factory average in cost per merged PR.
function costPerPrFactor(f: MetricFilters) {
  const overallUsers = costPerPrByUser.reduce((s, r) => s + r.value * userShare[r.id], 0)
  let factor = 1
  if (f.users.length) {
    const sel = costPerPrByUser.filter((r) => f.users.includes(r.id))
    const w = sel.reduce((s, r) => s + userShare[r.id], 0)
    if (w > 0) factor *= sel.reduce((s, r) => s + r.value * userShare[r.id], 0) / w / overallUsers
  }
  if (f.automations.length) {
    const vals = f.automations.map((id) => costPerPrByAutomation.find((r) => r.id === id)?.value ?? 17.93)
    factor *= vals.reduce((a, b) => a + b, 0) / vals.length / 17.93
  }
  return factor
}

export type Totals = {
  days: number
  total: number; inference: number; compute: number; platform: number
  agentSeconds: number; runs: number
  merged: number; opened: number; abandoned: number
  costPerPr: number | null; prsPer1k: number | null; agentHoursPerPr: number | null
  kickoff: number | null; firstReview: number | null; reviewToMerge: number | null; cycle: number | null; medianCycle: number | null
  revertRate: number | null; touchpoints: number | null
  evaluated: number; passRate: number | null
  scorer: Record<ScorerName, { n: number; pass: number; rate: number | null }>
}

const inRange = (r: Range) => days.filter((d) => d.day >= r.from && d.day <= r.to)

function weighted(rows: DayRow[], key: 'costPerPr' | 'kickoff' | 'firstReview' | 'reviewToMerge' | 'cycle' | 'revertRate' | 'touchpoints') {
  const w = rows.reduce((s, r) => s + r.merged, 0)
  if (!rows.length) return null
  if (w === 0) return rows.reduce((s, r) => s + r[key], 0) / rows.length
  return rows.reduce((s, r) => s + r[key] * r.merged, 0) / w
}

export function totals(range: Range, f: MetricFilters = { users: [], automations: [] }): Totals {
  const rows = inRange(range)
  const k = shares(f)
  const sum = (key: 'total' | 'inference' | 'compute' | 'platform' | 'agentSeconds' | 'runs' | 'merged' | 'opened' | 'abandoned') => rows.reduce((s, r) => s + r[key], 0) * k
  const merged = Math.round(sum('merged'))
  const total = sum('total')
  const agentSeconds = sum('agentSeconds')
  const costPerPr = merged ? (weighted(rows, 'costPerPr') ?? 0) * costPerPrFactor(f) : null
  const kickoff = merged ? weighted(rows, 'kickoff') : null
  const firstReview = merged ? weighted(rows, 'firstReview') : null
  const cycle = merged ? weighted(rows, 'cycle') : null
  // The end-to-end cycle is split in three steps; the last step is what remains of the weighted cycle time.
  const reviewToMerge = cycle !== null && kickoff !== null && firstReview !== null ? cycle - kickoff - firstReview : null
  const weekCycles = buckets(range, 'week').filter((b) => b.rows.some((r) => r.merged > 0)).map((b) => b.rows[0].cycle)
  const scorer = Object.fromEntries((Object.keys(scorerEvaluations) as ScorerName[]).map((s) => {
    const n = Math.round(rows.reduce((a, r) => a + r.evals[s].n, 0) * k)
    const pass = Math.round(rows.reduce((a, r) => a + r.evals[s].pass, 0) * k)
    return [s, { n, pass, rate: n ? pass / n : null }]
  })) as Totals['scorer']
  const evaluated = Object.values(scorer).reduce((a, s) => a + s.n, 0)
  const passed = Object.values(scorer).reduce((a, s) => a + s.pass, 0)
  return {
    days: rows.length,
    total, inference: sum('inference'), compute: sum('compute'), platform: sum('platform'),
    agentSeconds, runs: Math.round(sum('runs')),
    merged, opened: Math.round(sum('opened')), abandoned: Math.round(sum('abandoned')),
    costPerPr, prsPer1k: costPerPr ? 1000 / costPerPr : null, agentHoursPerPr: merged ? agentSeconds / 3600 / merged : null,
    kickoff, firstReview, reviewToMerge, cycle, medianCycle: weekCycles.length ? median(weekCycles) : null,
    revertRate: merged ? weighted(rows, 'revertRate') : null, touchpoints: merged ? weighted(rows, 'touchpoints') : null,
    evaluated, passRate: evaluated ? passed / evaluated : null, scorer,
  }
}

export function median(list: number[]) {
  const s = [...list].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

export function previousRange(r: Range): Range {
  const n = daysBetween(r.from, r.to)
  return { from: addDays(r.from, -n), to: addDays(r.from, -1) }
}

// Relative change; null when there is nothing to compare against.
export function change(current: number | null, previous: number | null) {
  if (current === null || previous === null || previous === 0) return null
  return (current - previous) / previous
}

// ---------- Chart buckets ----------

export type Bucket = { key: string; from: string; to: string; label: string; rows: DayRow[] }

// Daily points up to 31 days, otherwise weeks starting on Monday (matching the CSV).
export function buckets(range: Range, granularity?: 'day' | 'week'): Bucket[] {
  const rows = inRange(range)
  const g = granularity ?? (daysBetween(range.from, range.to) <= 31 ? 'day' : 'week')
  const out: Bucket[] = []
  for (const r of rows) {
    const dow = (new Date(dayMs(r.day)).getUTCDay() + 6) % 7
    const key = g === 'day' ? r.day : addDays(r.day, -dow)
    let b = out[out.length - 1]
    if (!b || b.key !== key) { b = { key, from: r.day, to: r.day, label: key, rows: [] }; out.push(b) }
    b.rows.push(r)
    b.to = r.day
  }
  return out
}

export type ChartPoint = Record<string, number | string | null> & { date: string }

export function chartPoints(range: Range, f: MetricFilters, granularity?: 'day' | 'week'): ChartPoint[] {
  const k = shares(f)
  const cf = costPerPrFactor(f)
  return buckets(range, granularity).map((b) => {
    const s = (fn: (r: DayRow) => number) => b.rows.reduce((a, r) => a + fn(r), 0)
    const merged = s((r) => r.merged) * k
    const hours = (s((r) => r.agentSeconds) * k) / 3600
    const point: ChartPoint = {
      date: b.key,
      total: s((r) => r.total) * k,
      inference: s((r) => r.inference) * k,
      compute: s((r) => r.compute) * k,
      platform: s((r) => r.platform) * k,
      hours,
      opened: Math.round(s((r) => r.opened) * k),
      shipped: Math.round(merged),
      abandoned: Math.round(s((r) => r.abandoned) * k),
      costPerPr: merged ? (weighted(b.rows, 'costPerPr') ?? 0) * cf : null,
      cycle: weighted(b.rows, 'cycle'),
      kickoff: weighted(b.rows, 'kickoff'),
      firstReview: weighted(b.rows, 'firstReview'),
      reviewToMerge: weighted(b.rows, 'reviewToMerge'),
      revertRate: weighted(b.rows, 'revertRate'),
      touchpoints: weighted(b.rows, 'touchpoints'),
    }
    for (const a of agentHourShare) point[a.key] = hours * a.share
    for (const sc of Object.keys(scorerEvaluations) as ScorerName[]) {
      const n = s((r) => r.evals[sc].n)
      point[sc] = n ? s((r) => r.evals[sc].pass) / n : null
    }
    return point
  })
}

// ---------- Date range presets ----------

export const presets = d.presets
export const presetRange = (id: PresetId, today: string): Range => ({ from: addDays(today, -presets.find((p) => p.id === id)!.days), to: today })
export const DEFAULT_PRESET: PresetId = d.DEFAULT_PRESET

const validDay = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(dayMs(s))

// Reads ?from=&to= (YYYY-MM-DD). Missing or invalid values fall back to the default preset; reversed ranges are swapped.
export function parseRange(from: string | null, to: string | null, today: string): Range {
  if (!validDay(from) || !validDay(to)) return presetRange(DEFAULT_PRESET, today)
  return from! <= to! ? { from: from!, to: to! } : { from: to!, to: from! }
}
export function matchPreset(r: Range, today: string): PresetId | null {
  return presets.find((p) => { const pr = presetRange(p.id, today); return pr.from === r.from && pr.to === r.to })?.id ?? null
}

export const userOptions = d.userOptions
export const automationOptions = d.automationOptions

// Today in the user's time zone, on the factory clock.
export function clockToday() {
  const now = new Date(clockNow())
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
