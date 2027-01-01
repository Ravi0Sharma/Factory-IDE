// Inbox data and grouping (spec: Home → Inbox).
import { describe, expect, it } from 'vitest'
import { inboxCounts, inboxEntries, inboxItems } from '@/data/inbox'
import { CLOCK_START } from '@/lib/clock'
import { greeting, groupEntries } from './inboxLogic'

describe('inbox', () => {
  it('has the pill counts from the spec: 7, 1, 50+, 1, 4', async () => {
    expect(await inboxCounts()).toEqual({ waiting: '7', active: '1', complete: '50+', blocked: '1', failed: '4' })
  })
  it('uses the three reasons and leaves the failed webhook run out', () => {
    expect(new Set(inboxItems.map((i) => i.kind))).toEqual(new Set(['question', 'failed', 'pr_review']))
    expect(inboxItems.some((i) => i.title.startsWith('Webhook charge.refunded'))).toBe(false)
    expect(inboxItems.find((i) => i.kind === 'pr_review')?.description).toContain('#1207')
    expect(inboxItems.filter((i) => i.kind === 'question').every((i) => i.questions.length > 0)).toBe(true)
  })
  it('groups entries newest first, every entry in exactly one group', async () => {
    const entries = await inboxEntries('waiting')
    const groups = groupEntries(entries, CLOCK_START)
    expect(groups.reduce((n, g) => n + g.entries.length, 0)).toBe(7)
    expect(groups[0].key).toBe('today')
    const all = groups.flatMap((g) => g.entries.map((e) => e.at))
    expect([...all].sort().reverse()).toEqual(all)
  })
  it('searches titles and reasons', async () => {
    expect(await inboxEntries('waiting', 'klarna')).toHaveLength(1)
    expect(await inboxEntries('waiting', '  ')).toHaveLength(7)
  })
  it('greets by time of day', () => {
    const at = (h: number) => new Date(2026, 10, 1, h).getTime()
    expect(greeting(at(9))).toBe('Good morning')
    expect(greeting(at(14))).toBe('Good afternoon')
    expect(greeting(at(20))).toBe('Good evening')
  })
})
