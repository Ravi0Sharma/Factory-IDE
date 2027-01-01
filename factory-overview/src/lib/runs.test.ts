import { describe, expect, it } from 'vitest'
import type { Config, Reply, Run } from '@/api/types'
import { canvasSize, edgePath, nodePoint, toConfig } from '@/pages/blueprint/layout'
import { areaGraph, areaOf, fileGraph, fileRows, folderGraph, place } from '@/pages/dependencies/graph'
import { evidence, inbox, measured, question } from './decisions'
import { completeRuns } from './runs'
import { filterRuns, stations } from './stations'

const now = new Date(2027, 0, 15, 12).getTime()
const run = (r: Partial<Run>): Run => ({
  id: 'bead-1', chatId: 'c', beadId: '1', title: 'Fix login', goal: '', agent: 'claude', managed: true, stage: 'build', state: 'open', reason: '', ask: null, risk: null,
  startedAt: null, updatedAt: now, readyAt: null, activeMs: 0, minuteLimit: null, tokens: 0, tokenLimit: null, reviewTokens: 0, reviewTokenLimit: null, attempts: 0, suggested: [], reviews: [], rejected: 0, reopened: 0, outcome: null, landed: null, measure: null, used: [], costUsd: null, checks: [], history: [], changes: [], chats: [], ...r,
})

describe('completeRuns', () => {
  it('fills in what an older backend does not send', () => {
    const { rejected: _1, reopened: _2, outcome: _3, used: _4, landed: _5, measure: _6, ...old } = run({})
    const list = { active: true, mode: null, busy: false, queue: false, guards: [], runs: [old as Run, run({ rejected: 2, used: [{ kind: 'note', name: 'a', version: null }] })] }
    expect(completeRuns(list).runs[0]).toMatchObject({ rejected: 0, reopened: 0, outcome: null, used: [] })
    expect(completeRuns(list).runs[0]).toMatchObject({ landed: null, measure: null })
    expect(completeRuns(list).runs[1]).toEqual(list.runs[1])
    const { guards: _, ...before } = list
    expect(completeRuns(before as never).guards).toEqual([])
  })
})

describe('filterRuns', () => {
  const runs = [run({ id: 'a', state: 'needs_you', stage: 'human' }), run({ id: 'b', title: 'Add search', agent: 'codex' })]
  it('filters by state', () => expect(filterRuns(runs, 'needs_you', '').map((r) => r.id)).toEqual(['a']))
  it('searches title, stage and agent names', () => {
    expect(filterRuns(runs, 'all', 'SEARCH').map((r) => r.id)).toEqual(['b'])
    expect(filterRuns(runs, 'all', 'human decision').map((r) => r.id)).toEqual(['a'])
    expect(filterRuns(runs, 'all', 'codex cli').map((r) => r.id)).toEqual(['b'])
  })
})

describe('decisions', () => {
  const waiting = (id: string) => run({ id, state: 'needs_you', stage: 'human', ask: { kind: 'change', chatId: 'c' } })
  it('puts postponed decisions last, in the order they were postponed', () => {
    const runs = [waiting('a'), run({ id: 'moving', state: 'running' }), waiting('b'), waiting('c')]
    expect(inbox(runs, [], []).map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(inbox(runs, [], ['b', 'a', 'gone']).map((r) => r.id)).toEqual(['c', 'b', 'a'])
  })
  it('puts decisions and questions before replies to read', () => {
    const reply = (messageId: string, kind: Reply['kind']): Reply => ({ chatId: 'c', messageId, title: '', agent: 'codex', beadId: null, at: now, kind, question: null, options: [], text: '' })
    const replies = [reply('read', 'reply'), reply('broken', 'error'), reply('question', 'ask'), reply('hands', 'todo')]
    expect(inbox([waiting('a')], replies, []).map((i) => i.id)).toEqual(['a', 'question', 'hands', 'read', 'broken'])
    expect(inbox([waiting('a')], replies, ['a']).map((i) => i.id).at(-1)).toBe('a')
  })
  it('puts suggested guards after everything that waits for an answer', () => {
    const guard = { id: 'g', title: 'unit: timeout', text: '', files: [], created: '' }
    expect(inbox([waiting('a')], [], [], [guard]).map((i) => i.id)).toEqual(['a', 'g'])
    expect(inbox([waiting('a')], [], ['a'], [guard]).map((i) => i.id)).toEqual(['g', 'a'])
  })
  it('shows what was measured before and after, and what was put back', () => {
    const measure = { check: 'speed', goal: 'atMost' as const, value: 1, before: 2.5, now: 0.8 }
    const landing = run({ state: 'needs_you', stage: 'human', ask: { kind: 'land', chatId: 'c' }, measure })
    expect(Object.fromEntries(evidence(landing, { busy: false, putBack: ['a', 'b'] }))).toEqual({ speed: '2.5 → 0.8 (at most 1)', 'Put back': '2 outside the contract', Reviewer: 'Not required' })
    expect(measured({ ...measure, goal: 'atLeast', before: null })).toBe('0.8 (at least 1)')
    expect(measured({ ...measure, now: null })).toContain('not measured yet')
  })
  it('only asks for feedback when a no sends the change back', () => {
    const ask = (kind: Parameters<typeof question>[1]) => question(run({ stage: 'verify' }), kind)
    expect(ask('land')).toMatchObject({ no: 'Send back', feedback: true })
    expect([ask('change').feedback, ask('risk').feedback, ask('build').feedback]).toEqual([true, true, false])
    expect(ask('step')).toMatchObject({ title: 'Run Verify?', no: null })
    expect([ask('contract').yes, ask('interrupted').yes]).toEqual([null, null])
  })
  it('says when no reviewer has looked at the change', () => {
    const facts = (review?: { ok: boolean; feedback: string }) => Object.fromEntries(evidence({ ...waiting('a'), risk: 'high', changes: ['x'], checks: [{ id: 'unit', status: 'passed', durationMs: 1 }] }, { busy: false, run: { review } } as never))
    expect(facts()).toEqual({ Risk: 'High', Changed: '1 file', Checks: '1 of 1 passed', Reviewer: 'Not required' })
    expect(facts({ ok: true, feedback: '' }).Reviewer).toBe('Approved')
    const roles = [{ id: 'reviewer', ok: true, feedback: '' }, { id: 'security', ok: false, feedback: 'Token in the log' }]
    expect(facts({ ok: false, feedback: '', roles } as never)).toMatchObject({ Reviewer: 'Approved', Security: 'Wants changes' })
  })
})

describe('blueprint layout', () => {
  const nodes = stations.map((id) => ({ id })) as Config['workflow']['nodes']
  it('keeps the default stations apart', () => {
    const p = nodes.map(nodePoint)
    for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) expect(Math.abs(p[i].x - p[j].x) >= 200 || Math.abs(p[i].y - p[j].y) >= 62).toBe(true)
    expect(canvasSize(nodes).h).toBeGreaterThan(600)
  })
  it('stores positions factory.json accepts', () => {
    expect(toConfig(nodePoint({ id: 'plan', x: 120, y: 64 }))).toEqual({ x: 120, y: 64 })
    expect(toConfig({ x: -500, y: 99_999 })).toEqual({ x: 0, y: 2000 })
  })
  it('sends repairs around the outside', () => expect(edgePath({ x: 100, y: 300 }, { x: 100, y: 0 }, true).d).toContain('C36 331'))
})

describe('dependencies', () => {
  const files = ['a/one.ts', 'a/two.ts', 'b/base.ts', 'top.ts'].map((path) => ({ path, changed: path === 'b/base.ts' }))
  // one and two use base, and one and two use each other
  const data = { state: 'ready' as const, note: '', files, links: [[0, 2, 3], [1, 2, 1], [0, 1, 1], [1, 0, 1]] as [number, number, number][] }
  const rows = fileRows(data)
  it('marks the files that use a changed file', () => {
    expect([...rows.values()].filter((r) => r.affected).map((r) => r.path)).toEqual(['a/one.ts', 'a/two.ts'])
    expect(rows.get('b/base.ts')).toMatchObject({ changed: true, affected: false, usedBy: ['a/one.ts', 'a/two.ts'] })
  })
  it('groups files by folder, and by parent folder when there are many', () => {
    expect(areaGraph(data, rows).links).toEqual([{ from: 'a', to: 'b', count: 4 }])
    const deep = Array.from({ length: 40 }, (_, i) => `src/${i % 5}/${i}/x.ts`)
    expect(new Set(deep.map(areaOf(deep))).size).toBe(5)
  })
  it('puts a box before what it uses, also when files use each other', () => {
    const graph = folderGraph(data, rows, 'a')
    const { at } = place(graph)
    expect(graph.links).toHaveLength(2)
    expect(at.get('a/one.ts')).not.toEqual(at.get('a/two.ts'))
    const around = place(fileGraph(data, rows, 'b/base.ts'))
    const layer = (id: string) => around.at.get(id)![around.down ? 'y' : 'x']
    expect(layer('a/one.ts')).toBeLessThan(layer('b/base.ts'))
  })
  it('places every box, without links too, and none on top of another', () => {
    const graph = areaGraph(data, rows)
    const points = [...place(graph).at.values()].map((p) => `${p.x} ${p.y}`)
    expect(new Set(points).size).toBe(graph.boxes.length)
  })
})
