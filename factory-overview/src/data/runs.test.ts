// Checks that the generated example data matches the numbers in docs/SPEC.md.
import { describe, expect, it } from 'vitest'
import { allRuns, blueprintPosition, blueprintRuns, blueprintTone, childrenOf, topLevelRuns } from './runs'

const count = <T,>(list: T[], key: (t: T) => string) => list.reduce<Record<string, number>>((acc, t) => ({ ...acc, [key(t)]: (acc[key(t)] ?? 0) + 1 }), {})

describe('example runs', () => {
  it('has the 20 spec runs first', () => {
    const main = topLevelRuns.filter((r) => !['RUN_SCORER', 'BENCHMARK_TRIAL', 'SELF_IMPROVEMENT'].includes(r.source))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
    expect(main[0].title).toBe('Investigate p95 latency spike on /v1/charges')
    expect(main[19].title).toBe('Review PR #1201: lazy-load product images')
  })
  it('blueprint shows 100 runs: 91 complete, 4 failed, 3 blocked, 2 running', () => {
    expect(blueprintRuns).toHaveLength(100)
    expect(count(blueprintRuns, (r) => r.state)).toEqual({ SUCCEEDED: 91, FAILED: 4, BLOCKED: 3, INPROGRESS: 2 })
  })
  it('places runs per stage like the diagram', () => {
    expect(count(blueprintRuns, blueprintPosition)).toEqual({ 'delivery.triage': 4, 'delivery.plan': 1, 'delivery.implement': 4, end: 91 })
    const tones = (pos: string) => count(blueprintRuns.filter((r) => blueprintPosition(r) === pos), blueprintTone)
    expect(tones('delivery.triage')).toEqual({ running: 1, human: 3 })
    expect(tones('delivery.plan')).toEqual({ human: 1 })
    expect(tones('delivery.implement')).toEqual({ running: 2, human: 2 })
    expect(tones('end')).toEqual({ human: 1, done: 90 })
  })
  it('has 7 runs needing a human: Triage 3, Plan 1, Implement 2, End 1', () => {
    const human = blueprintRuns.filter((r) => r.needs_human)
    expect(human).toHaveLength(7)
    expect(count(human, blueprintPosition)).toEqual({ 'delivery.triage': 3, 'delivery.plan': 1, 'delivery.implement': 2, end: 1 })
  })
  it('has 3 pinned runs and child runs for orchestration', () => {
    expect(topLevelRuns.filter((r) => r.preferences.pinned)).toHaveLength(3)
    const saved = topLevelRuns.find((r) => r.title === 'Add saved carts for signed-in users')!
    expect(childrenOf(saved).length).toBeGreaterThan(0)
    expect(allRuns.length).toBeGreaterThan(topLevelRuns.length)
  })
  it('reports total top-level runs', () => {
    expect(topLevelRuns.length).toBe(396)
  })
})
