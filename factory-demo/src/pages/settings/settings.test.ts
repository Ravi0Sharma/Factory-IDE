// Settings section lookup, search and the compute numbers from docs/SPEC.md (Factory settings, Settings).
import { describe, expect, it } from 'vitest'
import { computeUsage, factorySections, findSection, integrationById, searchSections, settingsSections, teamCompute, teamPages } from '@/data/b-settings'

describe('section lookup', () => {
  it('has eight factory sections and eight settings sections', () => {
    expect(factorySections).toHaveLength(8)
    expect(settingsSections.map((s) => s.id)).toEqual(['account', 'interface', 'integrations', 'privacy', 'api-keys', 'networking', 'compute', 'billing'])
    expect(teamPages.map((p) => p.path)).toEqual(['/mcps', '/agent-harnesses', '/secrets'])
  })
  it('finds a section by id and returns undefined for unknown ids', () => {
    expect(findSection(factorySections, 'danger-zone')?.label).toBe('Danger zone')
    expect(findSection(settingsSections, 'nope')).toBeUndefined()
    expect(findSection(settingsSections, undefined)).toBeUndefined()
  })
  it('searches labels and keywords with every word', () => {
    expect(searchSections(factorySections, 'slack').map((s) => s.id)).toEqual(['integrations'])
    expect(searchSections(factorySections, 'harness model').map((s) => s.id)).toEqual(['worker-defaults', 'scorer-defaults'])
    expect(searchSections(factorySections, '  ')).toHaveLength(8)
  })
  it('knows the five integration providers', () => {
    expect(['github', 'slack', 'linear', 'aws', 'gcp'].map((id) => integrationById(id)?.connected)).toEqual([true, true, true, false, false])
  })
})

describe('compute', () => {
  it('uses 24 of 64 vCPU and 96 of 256 GB, 38 % each', () => {
    const c = teamCompute()
    expect([c.cpu.used, c.cpu.total, c.memory.used, c.memory.total]).toEqual([24, 64, 96, 256])
    expect(Math.round(c.cpu.share * 100)).toBe(38)
    expect(Math.round(c.memory.share * 100)).toBe(38)
  })
  it('filters by runner and worker', () => {
    expect(computeUsage({ runner: 'cloud-linux-large' }).vcpu).toBe(8)
    expect(computeUsage({ worker: 'foreman' }).list).toHaveLength(2)
  })
})
