// Benchmarks (/factory/:alias/benchmarks): suites of saved tasks that compare agent setups. Search and agent filter in the URL.
import { Check, ListFilter, Plus, Search, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { useFake } from '@/api/client'
import { Menu, MenuItem } from '@/components/menu'
import { Avatar, Button, Empty, HelpTip, IconButton, LoadingState, Pill, Skeleton } from '@/components/ui'
import { workerTypeLabel } from '@/data/b-benchmarks'
import { suites } from '@/data/benchmarks'
import { agent } from '@/data/factory'
import { person } from '@/data/people'
import type { AgentType } from '@/data/types'
import { relativeTime } from '@/lib/format'
import { useQueryParam } from '@/lib/url'
import type { Suggestion } from '@/shell/context'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { useSetParams } from '@/pages/runs/useSetParams'

const suggestions: Suggestion[] = [
  { icon: 'summary', text: 'Which setup should the Implementer use?' },
  { icon: 'cost', text: 'Compare cost per task across benchmark runs' },
  { icon: 'next', text: 'Suggest a new task for Checkout regressions' },
]
const typeFilters: { id: string; label: string; type?: AgentType }[] = [
  { id: 'all', label: 'All agent types' },
  { id: 'triage', label: 'Triage worker', type: 'TRIAGE' },
  { id: 'spec', label: 'Spec worker', type: 'SPEC' },
  { id: 'code', label: 'Code worker', type: 'IMPLEMENT' },
  { id: 'review', label: 'Review worker', type: 'REVIEW' },
]

export default function Benchmarks() {
  const [q, setQ] = useQueryParam('q', '')
  const [type, setType] = useQueryParam('type', 'all')
  const [searching, setSearching] = useQueryParam('search', '')
  const setParams = useSetParams()
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (searching) input.current?.focus() }, [searching])
  const { data, isLoading, error } = useFake(['suites'], () => suites)
  const filter = typeFilters.find((f) => f.id === type) ?? typeFilters[0]
  const list = (data ?? []).filter((s) => (!filter.type || agent(s.agent).type === filter.type) && (!q || `${s.name} ${s.description}`.toLowerCase().includes(q.toLowerCase())))

  return (
    <Page title="Benchmarks" actions={
      <>
        {searching ? (
          <label className="flex h-8 w-56 items-center gap-1.5 rounded border border-line-field px-2 focus-within:ring-2 focus-within:ring-accent-500">
            <Search className="size-4 text-fg-muted" />
            <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setParams({ q: null, search: null })} placeholder="Search benchmarks" aria-label="Search benchmarks" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted" />
            <button aria-label="Close search" onClick={() => setParams({ q: null, search: null })} className="text-fg-muted hover:text-fg"><X className="size-3.5" /></button>
          </label>
        ) : <IconButton label="Search" onPress={() => setSearching('1')}><Search className="size-4" /></IconButton>}
        <Menu label="Filter by agent type" placement="bottom end" onAction={(k) => setType(k)} trigger={<IconButton label="Filter by agent type" active={type !== 'all'}><ListFilter className="size-4" /></IconButton>}>
          {typeFilters.map((f) => <MenuItem key={f.id} id={f.id} icon={f.id === filter.id ? <Check /> : <span />}>{f.label}</MenuItem>)}
        </Menu>
        <HelpTip title="Benchmarks">Replay the same saved tasks with different models and harnesses, then compare quality, time and cost side by side before you change a worker.</HelpTip>
        <Button viewOnly variant="primary" icon={<Plus className="size-4" />}>New benchmark</Button>
      </>
    } suggestions={suggestions}>
      <div className="px-6 pt-2 pb-10">
        {(type !== 'all' || q) && (
          <p className="mb-3 flex items-center gap-2 text-sm text-fg-2">
            {list.length} of {data?.length ?? 0} suites
            <button onClick={() => setParams({ type: null, q: null, search: null })} className="text-accent-600 hover:underline">Clear filters</button>
          </p>
        )}
        <LoadingState loading={isLoading} error={error} skeleton={<div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-[76px]" />)}</div>}>
          {list.length ? (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {list.map((s) => {
                const creator = person(s.createdBy)
                const latest = s.runs[0]
                return (
                  <li key={s.id} className="relative flex items-center gap-4 px-4 py-3.5 hover:bg-surface">
                    <Link to={paths.suite(s.id)} aria-label={s.name} className="absolute inset-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent-500" />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-md font-semibold">{s.name}<Pill>{workerTypeLabel[agent(s.agent).type]}</Pill></p>
                      <p className="truncate text-sm text-fg-2">{s.description}</p>
                    </div>
                    <span className="hidden shrink-0 text-xs text-fg-muted md:block">{s.tasks.length} tasks · {s.runs.length} runs{latest && ` · last run ${relativeTime(latest.startedAt)}`}</span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-fg-2">
                      <Avatar name={creator.name} color={creator.color} size={20} />{relativeTime(s.createdAt)}
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : <Empty title="No benchmarks found" text="Try another search or agent type." />}
        </LoadingState>
      </div>
    </Page>
  )
}
