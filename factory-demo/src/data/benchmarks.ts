// Benchmarks (spec: Exempeldata → Benchmarks). Two suites of saved tasks, replayed with different configurations.
// The Rust backend generates the trials deterministically so the aggregates match the spec (scores, 32 of 36
// complete, costs); they come from the dataset (`benchmarks`). This module keeps the lookups and aggregates.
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

// ---------- Aggregates ----------

const mean = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null)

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

export function scorerMean(trials: Trial[], key: ScorerKey) {
  return mean(trials.map((t) => t.scores[key]).filter((v): v is 0 | 1 => v !== null))
}

export function configResults(run: SuiteRun, taskFilter?: (taskId: string) => boolean): ConfigResult[] {
  return run.configIds.map((id) => {
    const trials = run.trials.filter((t) => t.configId === id && (!taskFilter || taskFilter(t.taskId)))
    const done = trials.filter((t) => t.completed)
    const scorer = { correctness: scorerMean(done, 'correctness'), 'pr-quality': scorerMean(done, 'pr-quality') }
    const vals = Object.values(scorer).filter((v): v is number => v !== null)
    return {
      config: configById(id), trials, completed: done.length, missing: trials.length - done.length, scorer,
      overall: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null,
      avgCost: mean(done.map((t) => t.cost)) ?? 0, avgTime: mean(done.map((t) => t.timeS)) ?? 0, totalCost: done.reduce((a, t) => a + t.cost, 0),
      inputTokens: mean(done.map((t) => t.inputTokens)) ?? 0, cacheRead: mean(done.map((t) => t.cacheRead)) ?? 0, cacheWrite: mean(done.map((t) => t.cacheWrite)) ?? 0,
      avgTurns: mean(done.map((t) => t.turns.implementer ?? 0)) ?? 0,
    }
  })
}

// Mean score per task and configuration for the heatmap. `partial` when only some trials have a score.
export function heatCell(run: SuiteRun, taskId: string, configId: string, key: ScorerKey) {
  const trials = run.trials.filter((t) => t.taskId === taskId && t.configId === configId)
  const scored = trials.map((t) => t.scores[key]).filter((v): v is 0 | 1 => v !== null)
  return { value: mean(scored), partial: scored.length > 0 && scored.length < trials.length }
}

export function runSummary(run: SuiteRun) {
  const results = configResults(run).filter((r) => r.overall !== null)
  const byOverall = [...results].sort((a, b) => b.overall! - a.overall! || a.avgCost - b.avgCost)
  const winner = byOverall[0]
  const efficient = [...results].sort((a, b) => b.overall! / b.avgCost - a.overall! / a.avgCost)[0]
  const cheapest = [...results].sort((a, b) => a.avgCost - b.avgCost)[0]
  const completed = run.trials.filter((t) => t.completed).length
  return { winner, efficient, cheapest, completed, total: run.trials.length, results }
}

export const tagCounts = (tasks: BenchTask[]) =>
  tasks.reduce<Record<string, number>>((acc, t) => { for (const tag of t.tags) acc[tag] = (acc[tag] ?? 0) + 1; return acc }, {})
