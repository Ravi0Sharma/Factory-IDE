// Inbox helpers: greeting by time of day, search and grouping into Today / This week / Earlier.
import type { InboxEntry } from '@/data/inbox'

export function greeting(now: number) {
  const h = new Date(now).getHours()
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

const startOfDay = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime() }
const startOfWeek = (ms: number) => {
  const d = new Date(startOfDay(ms))
  const back = (d.getDay() + 6) % 7 // weeks start on Monday
  d.setDate(d.getDate() - back)
  return d.getTime()
}

export type InboxGroup = { key: 'today' | 'week' | 'earlier'; label: string; entries: InboxEntry[] }

export function groupEntries(entries: InboxEntry[], now: number): InboxGroup[] {
  const today = startOfDay(now)
  const week = startOfWeek(now)
  const groups: InboxGroup[] = [
    { key: 'today', label: 'Today', entries: [] },
    { key: 'week', label: 'This week', entries: [] },
    { key: 'earlier', label: 'Earlier', entries: [] },
  ]
  for (const e of [...entries].sort((a, b) => b.at.localeCompare(a.at))) {
    const t = Date.parse(e.at)
    groups[t >= today ? 0 : t >= week ? 1 : 2].entries.push(e)
  }
  return groups.filter((g) => g.entries.length > 0)
}

export const searchEntries = (entries: InboxEntry[], q: string) => {
  const s = q.trim().toLowerCase()
  return s ? entries.filter((e) => e.run.title.toLowerCase().includes(s) || e.reason.toLowerCase().includes(s)) : entries
}
