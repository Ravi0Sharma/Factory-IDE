import { describe, expect, it } from 'vitest'
import type { Outcome, Run, Used } from '@/api/types'
import { change, dayKey, MIN_COMPARE, stepTimes, summarize } from './summarize'

const now = new Date(2027, 0, 15, 12).getTime()
const minute = 60_000, day = 86_400_000
const run = (r: Partial<Run>): Run => ({
  id: 'bead-1', chatId: 'c', beadId: '1', title: 'Fix login', goal: '', agent: 'claude', managed: true, stage: 'build', state: 'open', reason: '', ask: null, risk: null,
  startedAt: null, updatedAt: now, readyAt: null, activeMs: 0, minuteLimit: null, tokens: 0, tokenLimit: null, reviewTokens: 0, reviewTokenLimit: null, attempts: 0, suggested: [], reviews: [], rejected: 0, reopened: 0, outcome: null, landed: null, measure: null, used: [], costUsd: null, checks: [], history: [], changes: [], chats: [], ...r,
})
const ready = (r: Partial<Run> = {}, at = now) => run({ state: 'ready', stage: 'ready', readyAt: at, updatedAt: at, ...r })
const many = (n: number, make: (i: number) => Run) => Array.from({ length: n }, (_, i) => make(i))

describe('summarize', () => {
  it('puts runs on the local day they first became ready or last changed', () => {
    const m = summarize([ready({ costUsd: 1.5 }), ready({ updatedAt: now - 20 * day }), run({ state: 'paused', updatedAt: now - 3 * day, costUsd: 0.5 }), run({ updatedAt: now - 40 * day, costUsd: 99 })], 7, now)
    expect(m).toMatchObject({ ready: 2, cost: 2, costRuns: 2 })
    expect(m.daily).toHaveLength(7)
    expect(m.daily.at(-1)).toMatchObject({ date: dayKey(now), ready: 2, other: 0, cost: 1.5 })
    expect(m.daily.at(-4)).toMatchObject({ ready: 0, other: 1, cost: 0.5 })
  })
  it('only counts a run as first try without repairs, rejections and reopening', () => {
    const runs = [ready(), ready({ attempts: 1 }), ready({ rejected: 1 }), ready({ reopened: 1 }), ready({ managed: false }), run({})]
    expect(summarize(runs, 7, now).firstTry).toEqual({ value: 0.25, good: 1, runs: 4 })
  })
  it('divides all reported cost by the ready runs that report cost', () => {
    const runs = [ready({ costUsd: 2 }), ready({ costUsd: 1 }), ready(), run({ state: 'paused', costUsd: 3 }), run({})]
    expect(summarize(runs, 7, now)).toMatchObject({ cost: 6, costRuns: 3, costPerReady: { value: 3, runs: 2 } })
    expect(summarize([ready(), run({ costUsd: 3 })], 7, now)).toMatchObject({ cost: 3, costPerReady: { value: null, runs: 0 } })
  })
  it('leaves pending outcomes out of the held share', () => {
    const outcome = (state: Outcome['state'], at = now - 8 * day) => ready({ outcome: { state, reason: '', commit: null, committedAt: null } }, at)
    const m = summarize([outcome('held'), outcome('held'), outcome('reworked'), outcome('reworked', now - day), outcome('pending', now), ready()], 7, now)
    expect(m.held).toEqual({ value: 2 / 3, good: 2, runs: 3 })
    expect(m.pending).toBe(1)
    expect(summarize([outcome('pending')], 7, now)).toMatchObject({ held: { value: null }, pending: 1 })
  })
  it('counts what each role found, and leaves out roles that never looked', () => {
    const said = (id: 'reviewer' | 'security', ok: boolean, costUsd: number | null) => ({ id, ok, tokens: 10, costUsd })
    const { byRole } = summarize([run({ reviews: [said('reviewer', false, 0.1), said('reviewer', true, 0.2)] }), run({ reviews: [said('security', true, null)] })], 7, now)
    expect(byRole.map((r) => [r.id, r.reviews, r.found, r.tokens])).toEqual([['reviewer', 2, 1, 20], ['security', 1, 0, 10]])
    expect(byRole[0].cost).toBeCloseTo(0.3)
    expect(byRole[1].cost).toBeNull()
  })
  it('takes the median time to the first Ready', () => {
    const reopened = ready({ startedAt: now - 3 * day, reopened: 1, history: [{ at: now - 3 * day + 30 * minute, station: 'ready' }, { at: now - minute, station: 'plan' }, { at: now, station: 'ready' }] })
    expect(summarize([ready({ startedAt: now - 10 * minute }), reopened], 7, now).timeToReady).toEqual({ value: 20 * minute, runs: 2 })
  })
  it('says nothing instead of zero when there is no data', () => {
    const m = summarize([run({})], 7, now)
    expect([m.firstTry.value, m.held.value, m.costPerReady.value, m.timeToReady.value, m.cost]).toEqual([null, null, null, null, null])
    expect(Object.values(m.change)).toEqual([null, null, null, null])
    expect([m.steps, m.used]).toEqual([[], []])
  })
})

describe('previous period', () => {
  const start = new Date(2027, 0, 9).getTime(), previous = new Date(2027, 0, 2).getTime() // 7 days that end on January 15
  it('ends where this one starts', () => {
    const current = many(5, () => ready({ startedAt: start - 100 * minute }, start))
    const before = [...many(4, () => ready({ attempts: 1 }, previous)), ready({}, start - 1)]
    const m = summarize([...current, ...before, ready({}, previous - 1)], 7, now)
    expect(m.firstTry).toMatchObject({ value: 1, runs: 5 })
    expect(m.change.firstTry).toBeCloseTo(0.8) // from 1 of 5
  })
  it('keeps a run where it first became ready when it changes later', () => {
    const before = many(5, () => ready({ updatedAt: now, readyAt: null, state: 'open', reopened: 1, history: [{ at: previous, station: 'ready' }, { at: now, station: 'plan' }] }))
    const m = summarize([...many(5, () => ready()), ...before], 7, now)
    expect(m.runs).toHaveLength(5)
    expect(m.change.firstTry).toBe(1)
  })
  it('needs enough runs in both periods', () => {
    const stat = (value: number | null, runs = MIN_COMPARE) => ({ value, runs })
    expect(change(stat(3), stat(2), 'percent')).toBe(0.5)
    expect(change(stat(0.5), stat(0.25), 'points')).toBe(0.25)
    expect(change(stat(3, MIN_COMPARE - 1), stat(2), 'percent')).toBeNull()
    expect(change(stat(3), stat(2, MIN_COMPARE - 1), 'percent')).toBeNull()
    expect(change(stat(3), stat(0), 'percent')).toBeNull()
    expect(change(stat(null), stat(2), 'percent')).toBeNull()
  })
})

describe('time per station', () => {
  // Events as [minutes after the contract was approved, station], the way run.rs records them.
  const t0 = now - day
  const history = (...events: [number, string][]) => run({ startedAt: t0, history: events.map(([m, station]) => ({ at: t0 + m * minute, station })) })
  const times = (...runs: Run[]) => Object.fromEntries(stepTimes(runs, 0, now + day).map((s) => [s.step, s.ms / minute]))

  it('adds up every round of a repair loop', () => {
    const r = history([5, 'build'], [15, 'risk'], [15, 'verify'], [18, 'verify'], [18, 'build'], [18, 'build'], [22, 'risk'], [22, 'verify'], [24, 'verify'], [24, 'review'], [30, 'review'], [30, 'ready'])
    expect(times(r)).toEqual({ plan: 5, build: 14, verify: 5, review: 6 })
  })
  it('keeps waiting for a person apart', () => {
    const assisted = history([5, 'build'], [15, 'risk'], [35, 'risk'], [40, 'verify'], [43, 'verify'], [43, 'build'], [50, 'build'], [55, 'risk'], [56, 'risk'], [57, 'verify'], [58, 'verify'], [58, 'human'], [118, 'human'], [118, 'ready'])
    expect(times(assisted)).toEqual({ plan: 5, build: 15, verify: 4, confirm: 21, start: 13, human: 60 })
    const sentBack = history([5, 'build'], [15, 'risk'], [15, 'verify'], [16, 'verify'], [16, 'human'], [46, 'human'], [46, 'build'], [46, 'build'], [50, 'risk'])
    expect(times(sentBack)).toEqual({ plan: 5, build: 14, verify: 1, human: 30 })
  })
  it('counts a pause and a check that could not run as waiting', () => {
    const paused = history([5, 'build'], [15, 'risk'], [15, 'verify'], [16, 'verify'], [16, 'paused'], [76, 'plan'], [78, 'build'], [80, 'risk'])
    expect(times(paused)).toEqual({ plan: 7, build: 12, verify: 1, paused: 60 })
    const environment = history([5, 'build'], [15, 'risk'], [15, 'verify'], [16, 'verify'], [16, 'verify'], [36, 'verify'], [38, 'verify'], [38, 'ready'])
    expect(times(environment)).toEqual({ plan: 5, build: 10, verify: 3, start: 20 })
  })
  it('skips time after Ready until the run is reopened', () => {
    const reopened = history([5, 'build'], [15, 'risk'], [15, 'verify'], [16, 'verify'], [16, 'ready'], [500, 'paused'], [900, 'plan'], [903, 'build'], [905, 'risk'], [905, 'verify'], [906, 'verify'], [906, 'ready'])
    expect(times(reopened)).toEqual({ plan: 8, build: 12, verify: 2 })
  })
  it('leaves out what is still going on and a build that was cut off', () => {
    expect(times(history([5, 'build']))).toEqual({ plan: 5 })
    expect(times(history([5, 'build'], [300, 'plan'], [302, 'build'], [303, 'risk']))).toEqual({ plan: 7, build: 1 })
  })
  it('takes the median of the runs that were there, and only steps that ended in the period', () => {
    const runs = [history([10, 'build'], [20, 'risk']), history([20, 'build']), { ...history([99, 'build']), managed: false }]
    expect(stepTimes(runs, 0, now)).toEqual([{ step: 'plan', ms: 15 * minute, runs: 2 }, { step: 'build', ms: 10 * minute, runs: 1 }])
    expect(stepTimes(runs, t0 + 15 * minute, now)).toEqual([{ step: 'plan', ms: 20 * minute, runs: 1 }, { step: 'build', ms: 10 * minute, runs: 1 }])
  })
})

describe('what runs used', () => {
  const skill = (version: string): Used => ({ kind: 'skill', name: 'tdd', version })
  it('compares runs with and without it, over all versions', () => {
    const runs = [ready({ used: [skill('1'), skill('2')] }), ready({ used: [skill('2')] }), ready({ used: [skill('1')], attempts: 2 }), ready({ attempts: 1 }), ready({ used: [{ kind: 'note', name: 'tdd', version: null }] }), run({ used: [skill('1')] })]
    expect(summarize(runs, 7, now).used).toEqual([{ key: 'skill tdd', kind: 'skill', name: 'tdd', with: { value: 2 / 3, good: 2, runs: 3 }, without: { value: 0.5, good: 1, runs: 2 } }])
  })
  it('hides what few runs used, and has no share when every run used it', () => {
    expect(summarize(many(2, () => ready({ used: [skill('1')] })), 7, now).used).toEqual([])
    expect(summarize(many(3, () => ready({ used: [skill('1')] })), 7, now).used[0].without).toEqual({ value: null, good: 0, runs: 0 })
  })
})
