// Runs list URL params, filtering and the generated run logs.
import { describe, expect, it } from 'vitest'
import { topLevelRuns, childrenOf, getRun } from '@/data/runs'
import { buildRunLog } from '@/data/runLogs'
import { scoresForRun } from '@/data/a-runExtras'
import { CLOCK_START } from '@/lib/clock'
import {
  applyRunsParams, hiddenSourceCount, isQuickActive, orderedQuick, parseRunsParams, sourceParamFor, toggleQuick, visibleSourceKeys,
} from './filters'

const params = (q: string) => parseRunsParams(new URLSearchParams(q))

describe('runs filters', () => {
  it('hides scorer, benchmark and self-improvement by default (300 of 396)', async () => {
    expect(hiddenSourceCount(null)).toBe(3)
    expect(await applyRunsParams(params(''))).toHaveLength(300)
    expect(await applyRunsParams(params('source=all'))).toHaveLength(396)
  })
  it('My runs only shows Maya’s runs', async () => {
    const list = await applyRunsParams(params('myRuns=true'))
    expect(list.length).toBeGreaterThan(0)
    expect(list.every((r) => r.creator === 'maya')).toBe(true)
  })
  it('filters by status keys', async () => {
    expect((await applyRunsParams(params('status=running'))).map((r) => r.state)).toEqual(['INPROGRESS', 'INPROGRESS'])
    expect((await applyRunsParams(params('status=blocked,failed'))).every((r) => r.state === 'BLOCKED' || r.state === 'FAILED')).toBe(true)
  })
  it('Background runs shows only the three hidden sources', async () => {
    const p = params('')
    const next = toggleQuick(p, 'background')
    const bg = params(`source=${next.source}`)
    expect(isQuickActive(bg, 'background')).toBe(true)
    expect(await applyRunsParams(bg)).toHaveLength(96)
    expect((await applyRunsParams(bg)).every((r) => ['RUN_SCORER', 'BENCHMARK_TRIAL', 'SELF_IMPROVEMENT'].includes(r.source))).toBe(true)
  })
  it('round-trips the source param', async () => {
    expect(sourceParamFor(visibleSourceKeys(null))).toBeNull()
    expect(sourceParamFor(visibleSourceKeys('all'))).toBe('all')
    expect(visibleSourceKeys('slack')).toEqual(['slack'])
    expect((await applyRunsParams(params('source=slack'))).every((r) => r.source === 'SLACK')).toBe(true)
  })
  it('moves active quick filters first', () => {
    const { active, inactive } = orderedQuick(params('myRuns=true&status=failed'))
    expect(active.map((q) => q.key)).toEqual(['myRuns', 'failed'])
    expect(inactive).toHaveLength(6)
  })
  it('searches titles and sorts by title ascending', async () => {
    const found = await applyRunsParams(params('q=klarna'))
    expect(found.map((r) => r.title)).toEqual(['Add Klarna as a payment method'])
    const sorted = await applyRunsParams(params('sort=title'))
    expect(sorted[0].title.localeCompare(sorted[1].title)).toBeLessThanOrEqual(0)
  })
  it('filters by worker through sub-runs', async () => {
    const list = await applyRunsParams(params('worker=planner'))
    expect(list.length).toBeGreaterThan(0)
    expect(list.every((r) => childrenOf(r).some((c) => c.executor === 'planner'))).toBe(true)
  })
  it('shows "No runs found" territory for archived', async () => {
    expect(await applyRunsParams(params('status=archived'))).toHaveLength(0)
  })
})

describe('run logs', () => {
  const byTitle = (t: string) => topLevelRuns.find((r) => r.title === t)!
  it('orders the parts: request, reply, launch, stage, worked, final', async () => {
    const log = await buildRunLog(byTitle('Redact search queries from storefront API logs'), CLOCK_START)
    const types = log.blocks.map((b) => b.type)
    expect(types.slice(0, 5)).toEqual(['request', 'text', 'launch', 'stage', 'worked'])
    expect(types[types.length - 1]).toBe('final')
  })
  it('has no final answer for blocked and failed runs, but stage rows are still there', async () => {
    for (const t of ['Rotate the payments sandbox webhook secret', 'Fix Android push notification deep links']) {
      const log = await buildRunLog(byTitle(t), CLOCK_START)
      expect(log.blocks.some((b) => b.type === 'final')).toBe(false)
      expect(log.blocks.some((b) => b.type === 'stage')).toBe(true)
    }
  })
  it('builds a timeline with Foreman and worker lanes', async () => {
    const log = await buildRunLog(byTitle('Add saved carts for signed-in users'), CLOCK_START)
    const lanes = new Set(log.timeline.bars.map((b) => b.lane))
    expect(lanes.has('foreman')).toBe(true)
    expect(lanes.has('implementer')).toBe(true)
    expect(log.timeline.end).toBeGreaterThan(log.timeline.start)
  })
  it('gives sub-runs their own worker log with edits for Implement', async () => {
    const run = byTitle('Redact search queries from storefront API logs')
    const impl = childrenOf(run).find((c) => c.executor === 'implementer')!
    const log = await buildRunLog(impl, CLOCK_START)
    const worked = log.blocks.find((b) => b.type === 'worked')
    expect(worked && worked.type === 'worked' && worked.events.some((e) => e.kind === 'edit')).toBe(true)
  })
  it('scorer runs show a short classification log, and their sub-run carries the score', async () => {
    const judge = topLevelRuns.find((r) => r.source === 'RUN_SCORER' && r.title.endsWith('pr-quality'))!
    const log = await buildRunLog(judge, CLOCK_START)
    expect(log.blocks.map((b) => b.type)).toEqual(['request', 'score'])
    const target = getRun(judge.metadata.source_ref!)!
    const impl = childrenOf(target).find((c) => c.executor === 'implementer')
    if (impl) expect(scoresForRun(impl).length).toBeGreaterThan(0)
  })
})
