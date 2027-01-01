// Benchmarks (spec: Exempeldata → Benchmarks). Two suites of saved tasks, replayed with different configurations.
// The Rust backend generates the trials deterministically so the aggregates match the spec (scores, 32 of 36
// complete, costs); they come from the dataset (`benchmarks`). This module keeps the lookups; the results (scores,
// summary, heatmaps, sorting) come from the backend's benchmark queries (overview/query/benchmarks.rs).
import { query } from '@/api/overview'
import { ds } from './source'
import type { AgentId, PersonId } from './types'

export type BenchConfig = { id: string; name: string; harness: string; model: string; color: string }
export type BenchTask = { id: string; title: string; description: string; prompt: string; criteria: string[]; tags: string[]; repos: string[] }
export type ScorerKey = 'correctness' | 'pr-quality'
export type Trial = {
  id: string
  taskId: string
  configId: string
  attempt: number
  completed: boolean
  scores: Record<ScorerKey, 0 | 1 | null>
  cost: number
  timeS: number
  inputTokens: number
  cacheRead: number
  cacheWrite: number
  turns: Partial<Record<AgentId, number>>
}

export type SuiteRun = {
  id: string
  suiteId: string
  title: string
  creator: PersonId
  startedAt: string
  endedAt: string
  durationS: number
  configIds: string[]
  trials: Trial[]
  cost: number
}

export type Suite = {
  id: string
  name: string
  description: string
  agent: AgentId
  createdBy: PersonId
  createdAt: string
  judgeModel: string
  runner: string
  tasks: BenchTask[]
  runs: SuiteRun[]
}

const d = ds<{ benchScorers: { key: ScorerKey; label: string }[]; configs: BenchConfig[]; suites: Suite[] }>('benchmarks')

export const benchScorers: { key: ScorerKey; label: string }[] = d.benchScorers
export const configs: BenchConfig[] = d.configs
export const configById = (id: string) => configs.find((c) => c.id === id)!

export const suites: Suite[] = d.suites
export const suiteById = (id: string) => suites.find((s) => s.id === id)

// ---------- Results (Rust queries) ----------

export type ConfigResult = {
  config: BenchConfig
  trials: Trial[]
  completed: number
  missing: number
  scorer: Record<ScorerKey, number | null>
  overall: number | null
  avgCost: number
  avgTime: number
  totalCost: number
  inputTokens: number
  cacheRead: number
  cacheWrite: number
  avgTurns: number
}
export type TaskResult = { task: BenchTask; trials: Trial[]; scorer: Record<ScorerKey, number | null>; overall: number | null; completed: number }
// Mean score of a task and configuration for the heatmap. `partial` when only some trials have a score.
export type HeatCell = { value: number | null; partial: boolean }
export type RunStatus = { label: string; complete: boolean }
// The best configuration overall, the most points per dollar and the cheapest, over scored configurations.
export type RunSummary = { winner: ConfigResult | null; efficient: ConfigResult | null; cheapest: ConfigResult | null; completed: number; total: number }
export type MissingTrials = { config: BenchConfig; completed: number; missing: number; total: number }

// Everything the results page shows for a run and a tag selection.
export type ResultsView = {
  // Tasks with one of the selected tags (all tasks when none are selected); `results` and `taskResults` cover these.
  tasks: BenchTask[]
  results: ConfigResult[]
  summary: RunSummary
  status: RunStatus
  // The run's cost split into parts that add up to the total in cents.
  cost: { inference: number; compute: number; platform: number }
  tagCounts: Record<string, number>
  missing: MissingTrials[]
  taskResults: Record<string, TaskResult[]>
  heat: Record<ScorerKey, Record<string, Record<string, HeatCell>>>
  // Each trial's BENCHMARK_TRIAL run of the same suite.
  trialRuns: Record<string, string | null>
}

export const resultsView = (suiteId: string, runId: string, tags: string[] = []) =>
  query<ResultsView>('benchmarks.run', { suiteId, runId, tags })
// Configuration ids sorted by a column (`name`, `completed` or an axis id); ties go by name.
export const sortedConfigIds = (suiteId: string, runId: string, tags: string[], key: string, dir: 'asc' | 'desc') =>
  query<string[]>('benchmarks.sort', { suiteId, runId, tags, key, dir })
export const runStatuses = (suiteId: string) => query<Record<string, RunStatus>>('benchmarks.statuses', { suiteId })
