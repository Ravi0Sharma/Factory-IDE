// Numbers for the Metrics page, computed from the project's own runs.
import type { RoleId, Run } from '@/api/types'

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

// Runs count in a range when they last changed in it. `days` ends today, in the user's time zone.
export function summarize(all: Run[], days: number, now: number) {
  const today = new Date(now)
  const dates = Array.from({ length: days }, (_, i) => dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + 1 + i, 12).getTime()))
  const inRange = new Set(dates)
  const runs = all.filter((r) => inRange.has(dayKey(r.updatedAt)))
  const ready = runs.filter((r) => r.state === 'ready')
  const timed = ready.filter((r) => r.managed && r.startedAt !== null && r.readyAt !== null)
  const checks = runs.flatMap((r) => r.checks)
  const costs = runs.filter((r) => r.costUsd !== null)
  const reviews = runs.flatMap((r) => r.reviews)
  const byRole = (['reviewer', 'security', 'tests'] as RoleId[]).map((id) => {
    const own = reviews.filter((v) => v.id === id)
    const paid = own.filter((v) => v.costUsd !== null)
    return { id, reviews: own.length, found: own.filter((v) => !v.ok).length, tokens: sum(own.map((v) => v.tokens ?? 0)), cost: paid.length ? sum(paid.map((v) => v.costUsd!)) : null }
  }).filter((r) => r.reviews)
  const byAgent = new Map<string, number>()
  for (const r of runs) if (r.agent) byAgent.set(r.agent, (byAgent.get(r.agent) ?? 0) + 1)
  return {
    runs,
    ready: ready.length,
    needsYou: runs.filter((r) => r.state === 'needs_you' || r.state === 'paused').length,
    timeToReady: median(timed.map((r) => r.readyAt! - r.startedAt!)),
    tokens: sum(runs.map((r) => r.tokens + r.reviewTokens)),
    repairs: sum(runs.map((r) => r.attempts)),
    checksPassed: checks.length ? checks.filter((c) => c.status === 'passed').length / checks.length : null,
    checks: checks.length,
    cost: costs.length ? sum(costs.map((r) => r.costUsd!)) : null,
    costRuns: costs.length,
    daily: dates.map((date) => {
      const day = runs.filter((r) => dayKey(r.updatedAt) === date)
      return { date, ready: day.filter((r) => r.state === 'ready').length, other: day.filter((r) => r.state !== 'ready').length, cost: sum(day.map((r) => r.costUsd ?? 0)) }
    }),
    byRole,
    byAgent: [...byAgent].sort((a, b) => b[1] - a[1]),
  }
}
