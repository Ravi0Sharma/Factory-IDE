import type { Run, RunList } from '@/api/types'

// An older backend does not send these. Filled in once here, so no page has to check.
const complete = (r: Run): Run => ({ ...r, rejected: r.rejected ?? 0, reopened: r.reopened ?? 0, outcome: r.outcome ?? null, landed: r.landed ?? null, measure: r.measure ?? null, used: r.used ?? [] })
export const completeRuns = (list: RunList): RunList => ({ ...list, guards: list.guards ?? [], runs: list.runs.map(complete) })
