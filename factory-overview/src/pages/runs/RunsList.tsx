// Runs list (spec: Runs). 48 px rows sorted by last update, quick filters, search, sort and filter in the header.
// Every bit of state lives in the URL; more rows load as you scroll.
import { useQuery } from '@tanstack/react-query'
import { Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Empty, IconButton, LoadingState } from '@/components/ui'
import { Page } from '@/shell/Page'
import { RunRow, RunRowSkeleton } from './components'
import { applyRunsParams, parseRunsParams } from './filters'
import { FilterMenu, QuickFilters, SortMenu } from './RunsToolbar'
import { useSetParams } from './useSetParams'

const PAGE = 50

export default function RunsList() {
  const [sp] = useSearchParams()
  const set = useSetParams()
  const p = useMemo(() => parseRunsParams(sp), [sp])
  const key = sp.toString()
  const { data, isLoading, error } = useQuery({ queryKey: ['runs-list', key], queryFn: () => applyRunsParams(p) })
  const [shown, setShown] = useState(PAGE)
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => setShown(PAGE), [key])
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver((entries) => { if (entries[0]?.isIntersecting) setShown((n) => n + PAGE) }, { rootMargin: '400px' })
    io.observe(el)
    return () => io.disconnect()
  }, [data])

  const searchField = (
    <span className="flex items-center gap-2">
      <Search className="size-4 text-fg-muted" />
      <input autoFocus aria-label="Search runs" placeholder="Search runs…" value={p.q} onChange={(e) => set({ q: e.target.value || null })}
        onKeyDown={(e) => { if (e.key === 'Escape') set({ q: null, search_mode: null }) }}
        className="h-8 w-72 bg-transparent text-sm font-normal outline-none placeholder:text-fg-muted" />
    </span>
  )
  const list = data ?? []
  return (
    <Page
      title="Runs"
      factoryCrumb={p.inFactory}
      crumbs={[{ label: p.searchMode ? searchField : 'Runs' }]}
      actions={
        <>
          {p.searchMode
            ? <IconButton label="Close search" onPress={() => set({ q: null, search_mode: null })}><X className="size-4" /></IconButton>
            : <IconButton label="Search" onPress={() => set({ search_mode: '1' })}><Search className="size-4" /></IconButton>}
          <SortMenu p={p} set={set} />
          <FilterMenu p={p} set={set} />
        </>
      }
      className="flex flex-col"
    >
      <div className="px-4 pt-1 pb-2"><QuickFilters p={p} set={set} /></div>
      <div className="flex min-h-0 flex-1 flex-col px-2 pb-6">
        <LoadingState loading={isLoading} error={error} skeleton={<RunRowSkeleton count={12} />}>
          {list.length === 0 ? (
            <Empty className="m-2 flex-1" title="No runs found" text="Nothing matches these filters. Try a different search or remove a filter." />
          ) : (
            <div role="list" aria-label={`${list.length} runs`}>
              {list.slice(0, shown).map((r) => <div role="listitem" key={r.run_id}><RunRow run={r} to={`/runs/${r.run_id}${p.inFactory ? `?factory_uid=${sp.get('factory_uid')}` : ''}`} /></div>)}
              {shown < list.length && <div ref={sentinel}><RunRowSkeleton count={3} /></div>}
              {shown >= list.length && <p className="py-4 text-center text-xs text-fg-muted">{list.length} runs</p>}
            </div>
          )}
        </LoadingState>
      </div>
    </Page>
  )
}
