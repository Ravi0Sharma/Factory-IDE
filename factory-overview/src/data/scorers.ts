// Scorers (spec: Exempeldata → Bedömare). AI judges that grade finished runs, shipped by the AgentIde backend
// (desktop/src-tauri/src/overview/scorers.rs). All have pass threshold 1 and the judge model GPT-5.6 Luna; the UI shows
// the model field empty (quirk kept).
import { query } from '@/api/overview'
import type { ScorerName } from './metrics'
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

export type ScorerView = {
  // Daily pass rate and cost up to today; null on days without scored runs.
  daily: { date: string; passRate: number | null; cost: number | null }[]
  // Judge runs, newest first, with the sub-run each one scored.
  judges: { judge: Run; sub: Run | null }[]
}
export const scorerView = (id: ScorerName, today: string, days = 30) => query<ScorerView>('scorers.view', { id, today, days })
