// Metrics data (spec: Exempeldata → Mätserier and Topplistor).
// The Rust backend parses the weekly CSV from the spec and spreads it over days (dataset key `metrics`), and its
// metrics queries (overview/query/metrics.rs) sum any date range, compare it with the previous period and bucket it
// for charts. This module holds the data, the types and the date range presets.
import { query } from '@/api/overview'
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

// ---------- Aggregation (Rust queries) ----------
export type Range = { from: string; to: string }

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

export type ChartPoint = Record<string, number | string | null> & { date: string }

export type MetricsView = {
  cur: Totals
  prev: Totals
  points: ChartPoint[]
  daily: ChartPoint[]
  weeklyPts: ChartPoint[]
  weekly: boolean
  // Spend per automation over time (User filter only), one key per automation id.
  spendByAutomation: ChartPoint[]
}

const none: MetricFilters = { users: [], automations: [] }

// Everything the Metrics page shows for a range and filter selection.
export const metricsView = (range: Range, filters: MetricFilters = none) => query<MetricsView>('metrics.view', { range, filters })
export const totals = (range: Range, filters: MetricFilters = none) => query<Totals>('metrics.totals', { range, filters })
export const chartPoints = (range: Range, filters: MetricFilters = none, granularity?: 'day' | 'week') =>
  query<ChartPoint[]>('metrics.points', { range, filters, granularity })
// Bucket keys: days up to 31 days, otherwise weeks starting on Monday.
export const buckets = (range: Range, granularity?: 'day' | 'week') => query<string[]>('metrics.buckets', { range, granularity })
export const previousRange = (range: Range) => query<Range>('metrics.previousRange', { range })

// Relative change; null when there is nothing to compare against.
export function change(current: number | null, previous: number | null) {
  if (current === null || previous === null || previous === 0) return null
  return (current - previous) / previous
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
