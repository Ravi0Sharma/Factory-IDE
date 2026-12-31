// Workers (/factory/:alias/workers): the five agents as 280 × 190 cards. Search and type filter live in the URL.
import { Check, Ellipsis, ListFilter, Plug, Plus, Search, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { useFake } from '@/api/client'
import { Menu, MenuItem } from '@/components/menu'
import { Button, Empty, IconButton, LoadingState, Skeleton, Tip } from '@/components/ui'
import { agents } from '@/data/factory'
import type { Agent, AgentType } from '@/data/types'
import { cn } from '@/lib/cn'
import { useQueryParam } from '@/lib/url'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { AppHelp } from '@/pages/metrics/AppHelp'
import { AgentIcon } from './AgentIcon'

const filters: { id: string; label: string; type?: AgentType | 'CUSTOM' }[] = [
  { id: 'all', label: 'All workers' },
  { id: 'foreman', label: 'Foreman', type: 'FOREMAN' },
  { id: 'triage', label: 'Triage', type: 'TRIAGE' },
  { id: 'spec', label: 'Spec', type: 'SPEC' },
  { id: 'code', label: 'Code', type: 'IMPLEMENT' },
  { id: 'review', label: 'Review', type: 'REVIEW' },
  { id: 'custom', label: 'Custom', type: 'CUSTOM' },
]

function WorkerCard({ a }: { a: Agent }) {
  return (
    <div className="group relative h-[190px] rounded border border-line bg-page p-4 transition-colors hover:bg-surface">
      <Link to={paths.worker(a.id)} className="absolute inset-0 rounded outline-none focus-visible:ring-2 focus-visible:ring-accent-500" aria-label={a.name} />
      <div className="pointer-events-none relative flex h-full flex-col gap-3">
        <div className="flex items-start justify-between">
          <AgentIcon id={a.id} />
          {a.type !== 'FOREMAN' && (
            <span className="pointer-events-auto">
              <Menu label={`${a.name} actions`} placement="bottom end" trigger={<IconButton label="More actions"><Ellipsis className="size-4" /></IconButton>}>
                <MenuItem viewOnly>Duplicate</MenuItem>
                <MenuItem viewOnly>Rename</MenuItem>
                <MenuItem viewOnly>Delete</MenuItem>
              </Menu>
            </span>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-md font-semibold">{a.name}</p>
          <p className="mt-0.5 line-clamp-2 text-sm text-fg-2">{a.description}</p>
        </div>
        {a.mcps.length > 0 && (
          <Tip content={`MCP: ${a.mcps.join(', ')}`}>
            <span className="pointer-events-auto absolute right-0 bottom-0 grid size-6 place-items-center rounded border border-line bg-surface text-fg-2" aria-label={`Uses MCP ${a.mcps.join(', ')}`} tabIndex={0}>
              <Plug className="size-3.5" />
            </span>
          </Tip>
        )}
      </div>
    </div>
  )
}

export default function Workers() {
  const [type, setType] = useQueryParam('type', 'all')
  const [q, setQ] = useQueryParam('q', '')
  const [searching, setSearching] = useQueryParam('search', '')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (searching) input.current?.focus() }, [searching])
  const { data, isLoading, error } = useFake(['workers'], () => agents)
  const filter = filters.find((f) => f.id === type) ?? filters[0]
  const list = (data ?? []).filter((a) => (!filter.type || a.type === filter.type) && (!q || `${a.name} ${a.description}`.toLowerCase().includes(q.toLowerCase())))

  return (
    <Page title="Workers" actions={
      <>
        {searching ? (
          <label className="flex h-8 w-56 items-center gap-1.5 rounded border border-line-field px-2 focus-within:ring-2 focus-within:ring-accent-500">
            <Search className="size-4 text-fg-muted" />
            <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (setQ(''), setSearching(null))} placeholder="Search workers" aria-label="Search workers" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted" />
            <button aria-label="Close search" onClick={() => { setQ(''); setSearching(null) }} className="text-fg-muted hover:text-fg"><X className="size-3.5" /></button>
          </label>
        ) : <IconButton label="Search" onPress={() => setSearching('1')}><Search className="size-4" /></IconButton>}
        <Menu label="Filter workers" placement="bottom end" onAction={(k) => setType(k)} trigger={<IconButton label="Filter" active={type !== 'all'}><ListFilter className="size-4" /></IconButton>}>
          {filters.map((f) => <MenuItem key={f.id} id={f.id} icon={f.id === filter.id ? <Check /> : <span />}>{f.label}</MenuItem>)}
        </Menu>
        <Button viewOnly icon={<Plus className="size-4" />}>New</Button>
        <AppHelp />
      </>
    }>
      <div className="px-6 pt-2 pb-10">
        {type !== 'all' && (
          <p className="mb-3 flex items-center gap-2 text-sm text-fg-2">Showing <span className="font-medium text-fg">{filter.label}</span>
            <button onClick={() => setType(null)} className="text-accent-600 hover:underline">Show all</button></p>
        )}
        <LoadingState loading={isLoading} error={error} skeleton={
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-[190px]" />)}</div>
        }>
          {list.length ? (
            <div className={cn('grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]')}>
              {list.map((a) => <WorkerCard key={a.id} a={a} />)}
            </div>
          ) : <Empty title="No workers found" text={filter.type === 'CUSTOM' ? 'This factory only uses the built-in worker types.' : 'Try another search or filter.'} />}
        </LoadingState>
      </div>
    </Page>
  )
}
