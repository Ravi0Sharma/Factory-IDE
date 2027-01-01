// Inbox (spec: Home → Inbox). What waits on the signed-in user: five filter pills, search, rows grouped by day,
// selection with bulk actions, and /home/:runId opens the run in a side panel.
import { ChevronDown, ChevronRight, CircleCheck, CircleDot, ExternalLink, Hand, Search, SquarePen, Square, TriangleAlert, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useRun } from '@/api/client'
import { useOverview } from '@/api/overview'
import { Menu, MenuItem } from '@/components/menu'
import { StateGlyph } from '@/components/run'
import { Button, IconButton, LoadingState, Skeleton, errorToast } from '@/components/ui'
import { factory } from '@/data/factory'
import { me } from '@/data/people'
import type { InboxEntry, InboxFilter } from '@/data/inbox'
import { useNow } from '@/lib/clock'
import { cn } from '@/lib/cn'
import { relativeTime } from '@/lib/format'
import { useQueryParam } from '@/lib/url'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { RunView } from '../runs/RunView'
import { greeting, groupEntries } from './inboxLogic'

const filters: { key: InboxFilter; label: string; icon: typeof Hand }[] = [
  { key: 'waiting', label: 'Waiting on you', icon: Hand },
  { key: 'active', label: 'Active', icon: CircleDot },
  { key: 'complete', label: 'Complete', icon: CircleCheck },
  { key: 'blocked', label: 'Blocked', icon: Square },
  { key: 'failed', label: 'Failed', icon: TriangleAlert },
]

const bulkFailed = () => errorToast('Could not update notifications', 'Notifications are read-only here, so nothing was changed.')

function Row({ entry, selected, anySelected, active, onToggle, onOpen, now }: { entry: InboxEntry; selected: boolean; anySelected: boolean; active: boolean; onToggle: () => void; onOpen: () => void; now: number }) {
  const pr = entry.run.artifacts.prs[0]
  return (
    <div className={cn('group relative flex h-12 items-center gap-3 rounded-lg px-2', selected ? 'bg-accent-50 dark:bg-accent-900/25' : active ? 'bg-surface-2' : 'hover:bg-surface')}>
      <button type="button" onClick={onOpen} aria-label={entry.run.title} className="absolute inset-0 rounded-lg" />
      <span className="relative z-10 grid size-5 shrink-0 place-items-center">
        <span className={cn(selected || anySelected ? 'hidden' : 'group-hover:hidden group-focus-within:hidden')}><StateGlyph state={entry.run.state} /></span>
        <input type="checkbox" aria-label={`Select ${entry.run.title}`} checked={selected} onChange={onToggle}
          className={cn('size-4 accent-accent-600', selected || anySelected ? 'block' : 'hidden group-hover:block group-focus-within:block')} />
      </span>
      <span className="pointer-events-none flex min-w-0 flex-1 items-center gap-2">
        <span className={cn('min-w-0 shrink truncate', entry.item && !entry.item.is_read ? 'font-semibold' : 'font-medium')}>{entry.run.title}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-fg-2">{entry.reason}</span>
        {pr && <span className="inline-flex h-5 shrink-0 items-center rounded-full border border-line px-1.5 text-xs font-medium text-fg-2">#{pr.number}</span>}
        <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-surface-2 px-1.5 text-xs font-medium text-fg-2"><span className="grid size-3 place-items-center rounded-sm bg-fg text-[8px] font-bold text-page">A</span>{factory.name}</span>
        <span className="w-24 shrink-0 text-right text-xs text-fg-muted group-hover:invisible">{relativeTime(entry.at, now)}</span>
      </span>
      <span className="absolute right-2 z-10 hidden group-hover:block">
        <Button variant="ghost" viewOnly className="h-7 px-2 text-xs opacity-100 hover:opacity-100">Mark as resolved</Button>
      </span>
    </div>
  )
}

function InboxSkeleton() {
  return <div aria-busy className="space-y-2 pt-2">{Array.from({ length: 7 }, (_, i) => <div key={i} className="flex h-12 items-center gap-3 px-2"><Skeleton className="size-5 rounded-full" /><Skeleton className="h-4 w-1/3" /><Skeleton className="h-4 w-1/4" /></div>)}</div>
}

function RunSidePanel({ runId, onClose }: { runId: string; onClose: () => void }) {
  const navigate = useNavigate()
  const { data: run, isLoading, error } = useRun(runId)
  return (
    <section aria-label="Run" className="flex min-w-0 flex-1 flex-col border-l border-line">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{run?.title ?? '…'}</h2>
        <Button variant="secondary" className="h-7 text-xs" icon={<ExternalLink className="size-3.5" />} onPress={() => navigate(paths.run(runId))}>View run details</Button>
        <IconButton label="Mark as resolved" viewOnly><CircleCheck className="size-4" /></IconButton>
        <IconButton label="Close" onPress={onClose}><X className="size-4" /></IconButton>
      </div>
      <LoadingState loading={isLoading} error={error} skeleton={<div className="space-y-3 p-6"><Skeleton className="ml-auto h-14 w-2/3 rounded-2xl" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-24 w-full" /></div>}>
        {run && <RunView key={run.run_id} run={run} width={720} allowSkip onOpenSubRun={(id) => navigate(paths.run(id))} />}
      </LoadingState>
    </section>
  )
}

export default function Inbox() {
  const { runId } = useParams()
  const navigate = useNavigate()
  const now = useNow(30_000)
  const [filter, setFilter] = useQueryParam('filter', 'waiting')
  const [q, setQ] = useQueryParam('q', '')
  const f = (filters.find((x) => x.key === filter)?.key ?? 'waiting') as InboxFilter
  const { data, isLoading, error } = useOverview<InboxEntry[]>('inbox.entries', { filter: f, search: q })
  const counts = useOverview<Record<InboxFilter, string>>('inbox.counts').data
  const list = useMemo(() => data ?? [], [data])
  const groups = useMemo(() => groupEntries(list, now), [list, now])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const star = useRef(false)
  useEffect(() => setSelected(new Set()), [f])

  // Bulk shortcuts: E resolve, Shift+U unread, Esc or * then N unselect.
  useEffect(() => {
    if (!selected.size) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea')) return
      if (e.key === 'Escape') { setSelected(new Set()); return }
      if (e.key === '*') { star.current = true; return }
      if (star.current && e.key.toLowerCase() === 'n') { setSelected(new Set()); star.current = false; return }
      star.current = false
      if (e.key.toLowerCase() === 'e' && !e.shiftKey) bulkFailed()
      if (e.key === 'U' && e.shiftKey) bulkFailed()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected.size])

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const actions = (
    <>
      {selected.size === 0 ? (
        <Button onPress={() => setSelected(new Set(list.map((e) => e.id)))} isDisabled={!list.length}>Select all</Button>
      ) : (
        <Menu label="Selection" placement="bottom end" trigger={<Button icon={<ChevronDown className="size-3.5" />}>{selected.size} selected</Button>}>
          <MenuItem onAction={bulkFailed} shortcut="E">Mark as resolved</MenuItem>
          <MenuItem onAction={bulkFailed} shortcut="Shift+U">Mark as unread</MenuItem>
          <MenuItem onAction={() => setSelected(new Set())} shortcut="Esc">Unselect all</MenuItem>
        </Menu>
      )}
      <Button variant="primary" icon={<SquarePen className="size-4" />} onPress={() => navigate(paths.newRun(false))}>New run</Button>
    </>
  )

  return (
    <Page title="Inbox" factoryCrumb={false} crumbs={[{ label: `${greeting(now)}, ${me.name.split(' ')[0]}` }]} actions={actions} scroll={false}>
      <div className="flex h-full min-h-0">
        <div className={cn('flex min-h-0 flex-col overflow-y-auto px-4 pb-6', runId ? 'w-[440px] shrink-0' : 'flex-1')}>
          <div role="tablist" aria-label="Inbox filter" className="flex flex-wrap gap-1.5 pt-1">
            {filters.map((x) => {
              const Icon = x.icon
              const on = x.key === f
              return (
                <button key={x.key} role="tab" aria-selected={on} onClick={() => setFilter(x.key)}
                  className={cn('inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium', on ? 'bg-surface-3 text-fg' : 'border border-line text-fg-2 hover:bg-surface-2')}>
                  <Icon className="size-3.5" />{x.label}<span className="text-fg-muted">{counts?.[x.key]}</span>
                </button>
              )
            })}
          </div>
          <label className="mt-3 flex h-9 items-center gap-2 rounded-lg border border-line-field px-3 focus-within:border-accent-500">
            <Search className="size-4 text-fg-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your runs..." aria-label="Search your runs" className="h-full flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted" />
          </label>
          <LoadingState loading={isLoading} error={error} skeleton={<InboxSkeleton />}>
            {groups.length === 0 && (
              <div className="mt-4 grid flex-1 place-items-center rounded-lg bg-surface px-6 py-16 text-center">
                <div><p className="text-md font-semibold">{q ? 'No runs match' : 'Nothing here'}</p><p className="mt-1 text-sm text-fg-2">{q ? 'Try another word, or clear the search.' : 'When a run needs you, it shows up in this list.'}</p></div>
              </div>
            )}
            {groups.map((g) => {
              const isCollapsed = collapsed.has(g.key)
              return (
                <section key={g.key} className="mt-4">
                  <button type="button" aria-expanded={!isCollapsed} onClick={() => setCollapsed((c) => { const n = new Set(c); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); return n })}
                    className="mb-1 flex items-center gap-1 px-2 text-xs font-medium text-fg-muted hover:text-fg">
                    {isCollapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}{g.label}<span className="ml-1">{g.entries.length}</span>
                  </button>
                  {!isCollapsed && g.entries.map((e) => (
                    <Row key={e.id} entry={e} now={now} selected={selected.has(e.id)} anySelected={selected.size > 0} active={runId === e.run.run_id}
                      onToggle={() => toggle(e.id)} onOpen={() => navigate(paths.inboxRun(e.run.run_id))} />
                  ))}
                </section>
              )
            })}
          </LoadingState>
          {selected.size > 0 && <p className="mt-4 text-center text-xs text-fg-muted">Press <kbd className="rounded border border-line px-1">Esc</kbd> or <kbd className="rounded border border-line px-1">*</kbd> <kbd className="rounded border border-line px-1">N</kbd> to unselect.</p>}
        </div>
        {runId && <RunSidePanel runId={runId} onClose={() => navigate(paths.home)} />}
      </div>
    </Page>
  )
}
