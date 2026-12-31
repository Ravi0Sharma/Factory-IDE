// Benchmark aggregation against docs/SPEC.md (Exempeldata → Benchmarks) and the results-page helpers.
import { describe, expect, it } from 'vitest'
import { axisById, costBreakdown, heatColor, missingByConfig, runStatus, sortResults, taskResults, tasksWithTags, trialRunId } from '@/data/b-benchmarks'
import { configResults, runSummary, suiteById, tagCounts } from '@/data/benchmarks'

const suite = suiteById('checkout-regressions')!
const run = suite.runs.find((r) => r.id === 'cr-15')!
const round = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100)

describe('Checkout regressions, newest run', () => {
  it('matches the spec scores per configuration', () => {
    const byId = Object.fromEntries(configResults(run).map((r) => [r.config.id, [round(r.scorer.correctness), round(r.scorer['pr-quality']), round(r.overall)]]))
    expect(byId).toEqual({
      'opus-5.5': [1, 0.83, 0.92],
      'sonnet-5.5': [0.83, 0.83, 0.83],
      'claude-sonnet-5.5': [0.8, 0.6, 0.7],
      'gpt-6.2-sol': [0.67, 0.67, 0.67],
      'gemini-4-hydrogen': [0.6, 0.6, 0.6],
      'codex-gpt-6.2-sol': [0.5, 0.5, 0.5],
    })
  })
  it('has 32 of 36 trials complete, $84.72 and opus-5.5 as winner', () => {
    const s = runSummary(run)
    expect([s.completed, s.total]).toEqual([32, 36])
    expect(run.cost).toBe(84.72)
    expect(Math.round(run.trials.reduce((a, t) => a + t.cost, 0) * 100)).toBe(8472)
    expect(s.winner.config.id).toBe('opus-5.5')
    expect(runStatus(run)).toEqual({ label: '32 of 36 completed', complete: false })
  })
  it('lists the configurations with missing trials', () => {
    expect(missingByConfig(run).map((m) => [m.config.id, m.missing])).toEqual([['claude-sonnet-5.5', 1], ['gemini-4-hydrogen', 1], ['codex-gpt-6.2-sol', 2]])
  })
  it('has 14 runs (1 + 13 others), payments has 6', () => {
    expect(suite.runs).toHaveLength(14)
    expect(suiteById('payments-reliability')!.runs).toHaveLength(6)
  })
})

describe('results helpers', () => {
  it('filters tasks by tag and counts tags', () => {
    expect(tagCounts(suite.tasks).storefront).toBe(2)
    expect(tasksWithTags(suite.tasks, []).length).toBe(3)
    expect(tasksWithTags(suite.tasks, ['offline']).map((t) => t.id)).toEqual(['offline-order-history'])
  })
  it('recomputes results for a tag filter', () => {
    const only = configResults(run, (id) => id === 'offline-order-history')
    expect(only.find((r) => r.config.id === 'codex-gpt-6.2-sol')!.overall).toBeNull()
  })
  it('sorts by any column in both directions', () => {
    const results = configResults(run)
    expect(sortResults(results, 'overall', 'desc')[0].config.id).toBe('opus-5.5')
    expect(sortResults(results, 'overall', 'asc')[0].config.id).toBe('codex-gpt-6.2-sol')
    expect(sortResults(results, 'name', 'asc')[0].config.id).toBe('claude-sonnet-5.5')
    const cheap = sortResults(results, 'avgCost', 'asc')
    expect(cheap[0].avgCost).toBeLessThanOrEqual(cheap[1].avgCost)
  })
  it('averages per task and falls back to Overall for unknown axes', () => {
    const tasks = taskResults(run, 'opus-5.5', suite.tasks)
    expect(tasks.every((t) => t.scorer.correctness === 1)).toBe(true)
    expect(axisById('nope', 'overall').id).toBe('overall')
  })
  it('splits cost into parts that add up exactly', () => {
    const c = costBreakdown(84.72)
    expect(Math.round((c.inference + c.compute + c.platform) * 100)).toBe(8472)
  })
  it('maps heat values from near white to dark purple', () => {
    expect(heatColor(0)).toBe('rgb(250 248 255)')
    expect(heatColor(1)).toBe('rgb(84 37 158)')
  })
  it('links each finished trial to a benchmark trial run of the same suite', () => {
    const id = trialRunId(suite, run.trials[0])
    expect(id).toBeTruthy()
    expect(trialRunId(suite, run.trials[0])).toBe(id)
  })
})
