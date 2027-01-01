// Benchmark results against docs/SPEC.md (Exempeldata → Benchmarks), computed by the Rust benchmark queries.
import { beforeAll, describe, expect, it } from 'vitest'
import { axisById, heatColor, summaryText } from '@/data/b-benchmarks'
import { resultsView, runStatuses, sortedConfigIds, suiteById, type ResultsView } from '@/data/benchmarks'

const suite = suiteById('checkout-regressions')!
const run = suite.runs.find((r) => r.id === 'cr-15')!
const round = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100)
let view: ResultsView
beforeAll(async () => {
  view = await resultsView(suite.id, run.id)
})

describe('Checkout regressions, newest run', () => {
  it('matches the spec scores per configuration', () => {
    const byId = Object.fromEntries(view.results.map((r) => [r.config.id, [round(r.scorer.correctness), round(r.scorer['pr-quality']), round(r.overall)]]))
    expect(byId).toEqual({
      'opus-5.5': [1, 0.83, 0.92],
      'sonnet-5.5': [0.83, 0.83, 0.83],
      'claude-sonnet-5.5': [0.8, 0.6, 0.7],
      'gpt-6.2-sol': [0.67, 0.67, 0.67],
      'gemini-4-hydrogen': [0.6, 0.6, 0.6],
      'codex-gpt-6.2-sol': [0.5, 0.5, 0.5],
    })
  })
  it('has 32 of 36 trials complete, $84.72 and opus-5.5 as winner', async () => {
    const s = view.summary
    expect([s.completed, s.total]).toEqual([32, 36])
    expect(run.cost).toBe(84.72)
    expect(Math.round(run.trials.reduce((a, t) => a + t.cost, 0) * 100)).toBe(8472)
    expect(s.winner!.config.id).toBe('opus-5.5')
    expect(view.status).toEqual({ label: '32 of 36 completed', complete: false })
    expect((await runStatuses(suite.id))[run.id]).toEqual(view.status)
    expect(summaryText(s)).toMatch(/^opus-5\.5 scored highest overall at 0\.92\./)
  })
  it('lists the configurations with missing trials', () => {
    expect(view.missing.map((m) => [m.config.id, m.missing])).toEqual([['claude-sonnet-5.5', 1], ['gemini-4-hydrogen', 1], ['codex-gpt-6.2-sol', 2]])
  })
  it('has 14 runs (1 + 13 others), payments has 6', () => {
    expect(suite.runs).toHaveLength(14)
    expect(suiteById('payments-reliability')!.runs).toHaveLength(6)
  })
})

describe('results helpers', () => {
  it('filters tasks by tag and counts tags', async () => {
    expect(view.tagCounts.storefront).toBe(2)
    expect(view.tasks.length).toBe(3)
    const offline = await resultsView(suite.id, run.id, ['offline'])
    expect(offline.tasks.map((t) => t.id)).toEqual(['offline-order-history'])
    expect(offline.results.find((r) => r.config.id === 'codex-gpt-6.2-sol')!.overall).toBeNull()
  })
  it('sorts by any column in both directions', async () => {
    const first = async (key: string, dir: 'asc' | 'desc') => (await sortedConfigIds(suite.id, run.id, [], key, dir))[0]
    expect(await first('overall', 'desc')).toBe('opus-5.5')
    expect(await first('overall', 'asc')).toBe('codex-gpt-6.2-sol')
    expect(await first('name', 'asc')).toBe('claude-sonnet-5.5')
    const cheap = (await sortedConfigIds(suite.id, run.id, [], 'avgCost', 'asc')).map((id) => view.results.find((r) => r.config.id === id)!)
    expect(cheap[0].avgCost).toBeLessThanOrEqual(cheap[1].avgCost)
  })
  it('averages per task and falls back to Overall for unknown axes', () => {
    expect(view.taskResults['opus-5.5'].every((t) => t.scorer.correctness === 1)).toBe(true)
    expect(axisById('nope', 'overall').id).toBe('overall')
  })
  it('splits cost into parts that add up exactly', () => {
    const c = view.cost
    expect(Math.round((c.inference + c.compute + c.platform) * 100)).toBe(8472)
  })
  it('maps heat values from near white to dark purple', () => {
    expect(heatColor(0)).toBe('rgb(250 248 255)')
    expect(heatColor(1)).toBe('rgb(84 37 158)')
  })
  it('links each finished trial to a benchmark trial run of the same suite', async () => {
    const id = view.trialRuns[run.trials[0].id]
    expect(id).toBeTruthy()
    expect((await resultsView(suite.id, run.id)).trialRuns[run.trials[0].id]).toBe(id)
  })
})
