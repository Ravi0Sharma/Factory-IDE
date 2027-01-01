// Editor tabs (keep vs italic preview) and the file tree filter for Factory definition.
import { beforeAll, describe, expect, it } from 'vitest'
import { buildTree, definitionFiles, type TreeNode } from '@/data/definitionFiles'
import { closeTab, countFiles, filterTree, openFile, visibleTabs, type TabState } from './tabs'

const start: TabState = { tabs: [], preview: 'factory.yaml', active: 'factory.yaml' }

describe('tabs', () => {
  it('replaces the preview tab on a single click', () => {
    const s = openFile(start, 'README.md', false)
    expect(visibleTabs(s)).toEqual(['README.md'])
    expect(s.active).toBe('README.md')
  })
  it('keeps a tab on double click and activates kept tabs', () => {
    let s = openFile(start, 'factory.yaml', true)
    expect(s).toEqual({ tabs: ['factory.yaml'], preview: null, active: 'factory.yaml' })
    s = openFile(s, 'README.md', false)
    expect(visibleTabs(s)).toEqual(['factory.yaml', 'README.md'])
    s = openFile(s, 'factory.yaml', false)
    expect(s.active).toBe('factory.yaml')
    expect(s.preview).toBe('README.md')
  })
  it('moves to a neighbour when the active tab closes', () => {
    const s: TabState = { tabs: ['a', 'b', 'c'], preview: null, active: 'b' }
    expect(closeTab(s, 'b')).toEqual({ tabs: ['a', 'c'], preview: null, active: 'c' })
    expect(closeTab({ ...s, active: 'c' }, 'c').active).toBe('b')
    expect(closeTab({ tabs: [], preview: 'x', active: 'x' }, 'x')).toEqual({ tabs: [], preview: null, active: null })
  })
})

describe('tree', () => {
  let tree: TreeNode[]
  beforeAll(async () => {
    tree = await buildTree(definitionFiles.map((f) => f.path))
  })
  it('has 34 files', () => expect(countFiles(tree)).toBe(34))
  it('filters files and keeps their folders', () => {
    const hit = filterTree(tree, 'scorer.md')
    expect(countFiles(hit)).toBe(3)
    expect(hit.map((n) => n.name)).toEqual(['scorers'])
    expect(filterTree(tree, 'zzz')).toEqual([])
  })
})
