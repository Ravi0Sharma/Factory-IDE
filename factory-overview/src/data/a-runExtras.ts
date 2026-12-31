// Small lookups used by the run pages (Agent A): scorers for the Score run dialog, benchmark suites for
// Add to benchmark, and the score a scorer run gave. Kept separate from Agent B's full scorer and benchmark data.
// The tables and scores come from the AgentIde backend (desktop/src-tauri/src/overview/run_extras.rs).
import type { AgentId, Run } from './types'
import { allRuns, getRun } from './runs'
import { ds } from './source'

export type ScorerLite = { id: string; name: string; agent: AgentId; pass: string; fail: string; description: string }
export type SuiteLite = { id: string; name: string; agent: AgentId; description: string; created_at: string; tasks: number }
export type Score = { scorer: ScorerLite; pass: boolean; classification: string; rationale: string; judgeRun: Run }

type ShippedScore = { scorer: string; pass: boolean; classification: string; rationale: string }
const data = ds<{ scorerList: ScorerLite[]; suiteList: SuiteLite[]; scores: Record<string, ShippedScore> }>('a-runExtras')

export const scorerList: ScorerLite[] = data.scorerList
export const suiteList: SuiteLite[] = data.suiteList

// Scorer runs carry the scored main run in metadata.source_ref and the scored agent as executor.
export function scoreOf(judge: Run): Score | null {
  if (judge.source !== 'RUN_SCORER') return null
  const s = data.scores[judge.run_id]
  const scorer = s && scorerList.find((x) => x.id === s.scorer)
  if (!scorer) return null
  return { scorer, pass: s.pass, classification: s.classification, rationale: s.rationale, judgeRun: judge }
}

// Scores given to a sub-run: judge runs on its parent that scored the same agent.
export function scoresForRun(run: Run): Score[] {
  if (!run.root_run_id) return []
  return allRuns
    .filter((r) => r.source === 'RUN_SCORER' && r.metadata.source_ref === run.root_run_id && r.executor === run.executor)
    .map(scoreOf)
    .filter((s): s is Score => !!s)
}

export const scoredTarget = (judge: Run) => (judge.metadata.source_ref ? getRun(judge.metadata.source_ref) : undefined)
