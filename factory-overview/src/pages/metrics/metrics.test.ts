// Checks the parsed CSV series and the range maths against the numbers in docs/SPEC.md (Metrics, Mätserier).
import { beforeAll, describe, expect, it } from 'vitest'
import {
  buckets, change, chartPoints, days, matchPreset, parseRange, presetRange, previousRange, prsOpenedDaily, scorerEvaluations, totals, weekly,
  type Totals,
} from '@/data/metrics'

const TODAY = '2026-11-01'
const r90 = presetRange('90d', TODAY)
const none = { users: [], automations: [] }

describe('CSV parsing', () => {
  it('has 13 weeks starting on Mondays from 3 August', () => {
    expect(weekly.weeks).toHaveLength(13)
    expect(weekly.weeks[0]).toBe('2026-08-03')
    expect(weekly.weeks[12]).toBe('2026-10-26')
    for (const w of weekly.weeks) expect(new Date(`${w}T00:00:00Z`).getUTCDay()).toBe(1)
    expect(Object.keys(weekly.series)).toHaveLength(16)
  })
  it('has 90 daily opened-PR values summing to 313', () => {
    expect(prsOpenedDaily).toHaveLength(90)
    expect(prsOpenedDaily.reduce((a, b) => a + b, 0)).toBe(313)
  })
  it('spreads weeks over days without losing totals', () => {
    const sum = days.filter((d) => d.day >= '2026-08-03').reduce((a, d) => a + d.total, 0)
    expect(sum).toBeCloseTo(7558.94, 2)
  })
})

describe('date ranges', () => {
  it('Last 90 days covers the 13 weeks', () => {
    expect(r90).toEqual({ from: '2026-08-03', to: '2026-11-01' })
    expect(presetRange('7d', TODAY)).toEqual({ from: '2026-10-25', to: '2026-11-01' })
  })
  it('parses from/to and falls back to the default', () => {
    expect(parseRange(null, null, TODAY)).toEqual(r90)
    expect(parseRange('2026-13-40', '2026-10-01', TODAY)).toEqual(r90)
    expect(parseRange('2026-10-10', '2026-10-01', TODAY)).toEqual({ from: '2026-10-01', to: '2026-10-10' })
    expect(matchPreset({ from: '2026-10-02', to: TODAY }, TODAY)).toBe('30d')
    expect(matchPreset({ from: '2026-10-03', to: TODAY }, TODAY)).toBeNull()
  })
  it('previous period has the same length', async () => {
    expect(await previousRange({ from: '2026-10-01', to: '2026-10-10' })).toEqual({ from: '2026-09-21', to: '2026-09-30' })
  })
  it('buckets by week above 31 days and by day below', async () => {
    expect(await buckets(r90)).toHaveLength(13)
    expect(await buckets(presetRange('30d', TODAY))).toHaveLength(31)
  })
})

describe('headline numbers for Last 90 days', () => {
  let t: Totals
  let prev: Totals
  beforeAll(async () => {
    t = await totals(r90, none)
    prev = await totals(await previousRange(r90), none)
  })
  it('Spend tab', () => {
    expect(Math.round(t.total)).toBe(7559)
    expect(Math.round(t.inference)).toBe(5476)
    expect(Math.round(t.compute)).toBe(1670)
    expect(Math.round(t.platform)).toBe(413)
    expect((t.agentSeconds / 3600).toFixed(1)).toBe('971.3')
    expect(Math.round(t.agentSeconds / t.runs / 60)).toBe(20)
    // Quirk: the comparison period only has $102, which gives +7285%.
    expect(Math.round(prev.total)).toBe(102)
    expect(Math.round(change(t.total, prev.total)! * 100)).toBe(7285)
  })
  it('Efficiency tab', () => {
    expect(t.costPerPr!.toFixed(2)).toBe('17.93')
    expect(Math.round(change(t.costPerPr, prev.costPerPr)! * 100)).toBe(-17)
    expect(t.prsPer1k!.toFixed(1)).toBe('55.8')
    expect(t.agentHoursPerPr!.toFixed(1)).toBe('3.2')
  })
  it('Productivity tab', () => {
    expect(t.opened).toBe(313)
    expect(t.merged).toBe(300)
    expect(prev.merged).toBe(4)
    expect(t.abandoned).toBe(12)
    expect((t.medianCycle! / 3600).toFixed(1)).toBe('1.1')
    expect([t.kickoff, t.firstReview, t.reviewToMerge].map((s) => Math.round(s! / 60))).toEqual([43, 10, 14])
  })
  it('Scorers tab', () => {
    expect(t.evaluated).toBe(852)
    expect(Math.round(t.passRate! * 100)).toBe(81)
    const lowest = Object.entries(t.scorer).sort((a, b) => a[1].rate! - b[1].rate!)[0][0]
    expect(lowest).toBe('pr-quality')
    for (const [name, counts] of Object.entries(scorerEvaluations)) {
      const key = { 'pr-quality': 'pass_pr_quality', 'tests-run': 'pass_tests_run', 'triage-clarity': 'pass_triage_clarity' }[name] as 'pass_pr_quality'
      counts.forEach((n, i) => expect(Math.round(n * weekly.series[key][i]) / n).toBeCloseTo(weekly.series[key][i], 3))
    }
  })
  it('Autonomy tab', () => {
    expect(t.touchpoints!.toFixed(1)).toBe('1.4')
  })
  it('filters scale the numbers', async () => {
    const one = await totals(r90, { users: ['maya'], automations: [] })
    expect(one.total).toBeLessThan(t.total)
    expect(await chartPoints(r90, none)).toHaveLength(13)
    expect((await totals({ from: '2026-01-01', to: '2026-01-31' }, none)).total).toBe(0)
  })
})
