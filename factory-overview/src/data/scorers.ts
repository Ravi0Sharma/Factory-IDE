// Scorers (spec: Exempeldata → Bedömare). AI judges that grade finished runs, shipped by the AgentIde backend
// (desktop/src-tauri/src/overview/scorers.rs). All have pass threshold 1 and the judge model GPT-5.6 Luna; the UI shows
// the model field empty (quirk kept).
import { days, scorerEvaluations, type ScorerName } from './metrics'
import { allRuns, getRun } from './runs'
import { ds } from './source'
import type { AgentId, Run } from './types'

export type Scorer = {
  id: ScorerName
  name: string
  description: string
  agent: AgentId
  labels: { value: string; description: string; score: 0 | 1 }[]
  sampleRate: number
  totalCost: number
  selfImprovement: boolean
  passThreshold: number
  judgeModel: string
}

export const scorers: Scorer[] = ds<{ scorers: Scorer[] }>('scorers').scorers
export const scorerById = (id: string) => scorers.find((s) => s.id === id)

const totalEvals = (id: ScorerName) => scorerEvaluations[id].reduce((a, b) => a + b, 0)

// Daily pass rate and cost for the last `n` days up to `today`. Days without scored runs have null values.
export function scorerDaily(id: ScorerName, today: string, n = 30) {
  const s = scorerById(id)!
  const perEval = s.totalCost / totalEvals(id)
  const list = days.filter((d) => d.day <= today).slice(-n)
  return list.map((d) => {
    const e = d.evals[id]
    return { date: d.day, passRate: e.n ? e.pass / e.n : null, cost: e.n ? e.n * perEval : null }
  })
}

// Judge runs for a scorer (newest first) and the sub-run they scored.
export function judgeRuns(id: ScorerName): Run[] {
  return allRuns.filter((r) => r.source === 'RUN_SCORER' && r.title.endsWith(` · ${id}`)).sort((a, b) => b.created_at.localeCompare(a.created_at))
}
export function scoredSubRun(judge: Run): Run | undefined {
  const target = judge.metadata.source_ref ? getRun(judge.metadata.source_ref) : undefined
  if (!target) return undefined
  return target.children.map((c) => getRun(c)).find((c) => c?.executor === judge.executor) ?? target
}
