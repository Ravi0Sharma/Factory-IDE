// Blueprint squares, human-review groups, navigation tree and viewport maths (spec: Blueprint, Exempeldata).
import { describe, expect, it } from 'vitest'
import { humanReviewGroups, transitionById } from '@/data/a-blueprint'
import { displayName } from '@/data/a-blueprint'
import { blueprintRuns } from '@/data/runs'
import { humanReason, navTree, squareColour, squaresFor } from './model'
import { fitView, MAX_ZOOM, zoomAt } from './useViewport'

describe('run squares', () => {
  it('matches the spec counts per stage', () => {
    expect(squaresFor('delivery.triage').all).toHaveLength(4)
    expect(squaresFor('delivery.plan').all).toHaveLength(1)
    expect(squaresFor('delivery.implement').all).toHaveLength(4)
    expect(squaresFor('delivery').all).toHaveLength(9)
    const end = squaresFor('end')
    expect(end.all).toHaveLength(91)
    expect(end.shown).toHaveLength(14)
    expect(end.more).toBe(77)
  })
  it('colours running, human and complete runs', () => {
    const tones = (key: string) => squaresFor(key).all.map((r) => squareColour(r, key)).sort()
    expect(tones('delivery.triage')).toEqual(['#60a5fa', '#facc15', '#facc15', '#facc15'])
    expect(tones('delivery.plan')).toEqual(['#facc15'])
    expect(tones('delivery.implement')).toEqual(['#ec4899', '#ec4899', '#facc15', '#facc15'])
    const end = squaresFor('end').shown.map((r) => squareColour(r, 'end'))
    expect(end.filter((c) => c === '#facc15')).toHaveLength(1)
    expect(end.filter((c) => c === 'var(--bp-done)')).toHaveLength(13)
  })
})

describe('human review', () => {
  it('groups 7 runs as Triage 3, Plan 1, Implement 2, End 1', () => {
    const g = humanReviewGroups(blueprintRuns).map((x) => [displayName(x.key), x.runs.length])
    expect(g).toEqual([['Triage', 3], ['Plan', 1], ['Implement', 2], ['End', 1]])
    for (const x of humanReviewGroups(blueprintRuns)) for (const r of x.runs) expect(humanReason(r)).toBeTruthy()
  })
})

describe('navigation and transitions', () => {
  it('builds the Factory tree with Delivery’s six stages', () => {
    const t = navTree()
    expect(t.children.map((c) => c.label)).toEqual(['Start', 'Delivery', 'Recap', 'End'])
    expect(t.children[1].children.map((c) => c.label)).toEqual(['Start', 'Triage', 'Plan', 'Implement', 'Review', 'End'])
  })
  it('knows all 13 transitions', () => {
    for (let i = 1; i <= 13; i++) expect(transitionById(`t${i}`)).toBeDefined()
    expect(transitionById('t14')).toBeUndefined()
  })
})

describe('viewport', () => {
  it('fits the canvas inside the box and centres it', () => {
    const v = fitView({ w: 760, h: 1016 }, { w: 800, h: 700 }, 32)
    expect(v.k).toBeCloseTo((700 - 64) / 1016)
    expect(v.x + (760 * v.k) / 2).toBeCloseTo(400)
  })
  it('zooms around the cursor and clamps', () => {
    const v = zoomAt({ x: 0, y: 0, k: 1 }, 2, 100, 100)
    expect(v).toEqual({ k: 2, x: -100, y: -100 })
    expect(zoomAt({ x: 0, y: 0, k: 2 }, 10, 0, 0).k).toBe(MAX_ZOOM)
  })
})
