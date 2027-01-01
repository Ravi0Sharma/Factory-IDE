// Numbers for the Metrics page, computed from the project's own runs.
import type { RoleId, Run } from '@/api/types'

// Fewer runs than this in either period say nothing about a change, so there is no arrow.
export const MIN_COMPARE = 5
// A note or skill needs this many ready runs before it is listed.
export const MIN_USED = 3
// A change holds up when this many days pass without rework (desktop/src-tauri/src/factory/outcome.rs).
export const HOLD_DAYS = 7

export const dayKey = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const median = (list: number[]) => {
  if (!list.length) return null
  const s = [...list].sort((a, b) => a - b), m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)

// A number and how many runs are behind it. Null when there are none.
export type Stat = { value: number | null; runs: number }
const share = (runs: Run[], good: (r: Run) => boolean) => ({ value: runs.length ? runs.filter(good).length / runs.length : null, good: runs.filter(good).length, runs: runs.length })

// The first time the run became ready. Later rework does not move a run to another period.
export const firstReadyAt = (r: Run) => r.history.find((h) => h.station === 'ready')?.at ?? r.readyAt
const becameReady = (r: Run) => firstReadyAt(r) !== null || r.state === 'ready'
const countedAt = (r: Run) => firstReadyAt(r) ?? r.updatedAt
const firstTry = (r: Run) => !r.attempts && !r.rejected && !r.reopened

function measure(runs: Run[]) {
  const ready = runs.filter(becameReady)
  const managed = ready.filter((r) => r.managed)
  const timed = managed.filter((r) => r.startedAt !== null && firstReadyAt(r) !== null)
  const costs = runs.filter((r) => r.costUsd !== null)
  const reviews = runs.flatMap((r) => r.reviews)
  const byRole = (['reviewer', 'security', 'tests'] as RoleId[]).map((id) => {
    const own = reviews.filter((v) => v.id === id)
    const paid = own.filter((v) => v.costUsd !== null)
    return { id, reviews: own.length, found: own.filter((v) => !v.ok).length, tokens: sum(own.map((v) => v.tokens ?? 0)), cost: paid.length ? sum(paid.map((v) => v.costUsd!)) : null }
  }).filter((r) => r.reviews)
  const readyWithCost = costs.filter(becameReady).length
  const cost = costs.length ? sum(costs.map((r) => r.costUsd!)) : null
  return {
    runs, cost,
    ready: ready.length,
    costRuns: costs.length,
    byRole,
    firstTry: share(managed, firstTry),
    timeToReady: { value: median(timed.map((r) => firstReadyAt(r)! - r.startedAt!)), runs: timed.length },
    costPerReady: { value: readyWithCost ? cost! / readyWithCost : null, runs: readyWithCost },
    used: usedBy(managed),
  }
}

// Rework shows at once but holding up takes a week, so only runs that have had their week are compared.
const heldUp = (runs: Run[]) => share(runs.filter((r) => r.outcome && r.outcome.state !== 'pending'), (r) => r.outcome!.state === 'held')

// First-try share of the ready runs that were given a note or skill, next to those that were not.
function usedBy(ready: Run[]) {
  const items = new Map(ready.flatMap((r) => r.used).map((u) => [`${u.kind} ${u.name}`, u]))
  return [...items].map(([key, { kind, name }]) => {
    const has = (r: Run) => r.used.some((u) => u.kind === kind && u.name === name)
    return { key, kind, name, with: share(ready.filter(has), firstTry), without: share(ready.filter((r) => !has(r)), firstTry) }
  }).filter((u) => u.with.runs >= MIN_USED).sort((a, b) => b.with.runs - a.with.runs || a.name.localeCompare(b.name))
}

// Change since the previous period: a fraction of the old value, or the plain difference for shares.
export function change(now: Stat, before: Stat, unit: 'percent' | 'points') {
  if (now.value === null || before.value === null || now.runs < MIN_COMPARE || before.runs < MIN_COMPARE) return null
  if (unit === 'points') return now.value - before.value
  return before.value ? now.value / before.value - 1 : null
}

// ---------- Time per station ----------

export type Step = 'plan' | 'build' | 'verify' | 'review' | 'confirm' | 'human' | 'start' | 'paused'
export const working: Step[] = ['plan', 'build', 'verify', 'review']
export const waiting: Step[] = ['confirm', 'human', 'start', 'paused']
type Event = Run['history'][number]

// What the time between event `i` and the next one was spent on, or null when the events cannot tell.
// run.rs records a station when it is next, when it starts and when it ends, so the same station often comes two or three times in a row.
function step(h: Event[], i: number): Step | null {
  const from = h[i].station, to = h[i + 1].station
  let first = i
  while (h[first - 1]?.station === from) first--
  const nth = i - first, before = h[first - 1]?.station
  switch (from) {
    case 'plan': return 'plan' // the contract was approved, until Build starts
    case 'build':
      if (to === 'risk') return 'build' // started, until the change is assessed
      return to === 'build' && (before === 'verify' || before === 'review') && confirmed(h, i) ? 'start' : null
    case 'risk': // assessed, then confirmed or sent back in Assisted mode
      if (nth === 0) return to === 'risk' ? 'confirm' : to === 'verify' ? null : 'paused'
      return to === 'verify' || to === 'plan' ? 'start' : null
    case 'verify': // started, ended, and verify again when a check could not run
      if (nth % 3 === 2) return 'start'
      return nth % 3 === 0 && to === 'verify' ? 'verify' : null
    case 'review': return nth === 0 && to === 'review' ? 'review' : null // next, until the reviewer answered
    case 'human': return nth === 0 ? 'human' : null // next, until a person answered
    case 'paused': return before === 'ready' ? null : 'paused'
    default: return null // nothing after Ready counts until the run is reopened
  }
}
// Only Assisted mode has a person confirm the blast radius. There every station also waits to be started.
function confirmed(h: Event[], i: number) {
  while (i >= 0 && h[i].station !== 'risk') i--
  return i > 0 && h[i - 1].station === 'risk'
}

// Median per run that had the step. Only steps that ended in the period count, so one still going on is left out.
export function stepTimes(all: Run[], from: number, to: number) {
  const times = new Map<Step, number[]>()
  for (const r of all) {
    if (!r.managed) continue
    const h = r.startedAt === null ? r.history : [{ at: r.startedAt, station: 'plan' }, ...r.history]
    const own = new Map<Step, number>()
    for (let i = 0; i + 1 < h.length; i++) {
      const end = h[i + 1].at, s = end >= from && end < to ? step(h, i) : null
      if (s) own.set(s, (own.get(s) ?? 0) + Math.max(0, end - h[i].at))
    }
    for (const [s, ms] of own) times.set(s, [...(times.get(s) ?? []), ms])
  }
  return [...working, ...waiting].flatMap((s) => { const list = times.get(s); return list ? [{ step: s, ms: median(list)!, runs: list.length }] : [] })
}

// `days` ends today, in the user's time zone. A run counts when it first became ready, or else when it last changed.
export function summarize(all: Run[], days: number, now: number) {
  const today = new Date(now)
  const day = (offset: number, hour = 0) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset, hour).getTime()
  const within = (from: number, to: number) => all.filter((r) => countedAt(r) >= from && countedAt(r) < to)
  const period = (from: number, to: number) => measure(within(from, to))
  const start = day(1 - days), end = day(1)
  const m = period(start, end), before = period(day(1 - 2 * days), start)
  const week = now - HOLD_DAYS * 86_400_000, heldFrom = day(1 - days - HOLD_DAYS)
  const held = heldUp(within(heldFrom, week)), heldBefore = heldUp(within(day(1 - 2 * days - HOLD_DAYS), heldFrom))
  return {
    ...m, held,
    pending: all.filter((r) => r.outcome?.state === 'pending').length,
    change: {
      firstTry: change(m.firstTry, before.firstTry, 'points'),
      held: change(held, heldBefore, 'points'),
      costPerReady: change(m.costPerReady, before.costPerReady, 'percent'),
      timeToReady: change(m.timeToReady, before.timeToReady, 'percent'),
    },
    steps: stepTimes(all, start, end),
    daily: Array.from({ length: days }, (_, i) => {
      const date = dayKey(day(1 - days + i, 12))
      const runs = m.runs.filter((r) => dayKey(countedAt(r)) === date)
      const ready = runs.filter(becameReady).length
      return { date, ready, other: runs.length - ready, cost: sum(runs.map((r) => r.costUsd ?? 0)) }
    }),
  }
}
