// Every run in the project, newest first. The Board shows the same runs grouped by stage.
import { Plus, Search } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { host } from '@/api/host'
import { useRuns } from '@/api/hooks'
import { RowsSkeleton, RunRows } from '@/components/run'
import { Button, Empty, LoadingState, Segmented } from '@/components/ui'
import { useNow } from '@/lib/clock'
import { filterRuns, type StateFilter } from '@/lib/stations'
import { Page } from '@/shell/Page'

const filters: { value: StateFilter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'needs_you', label: 'Needs you' }, { value: 'running', label: 'Running' },
  { value: 'paused', label: 'Paused' }, { value: 'open', label: 'Open' }, { value: 'ready', label: 'Ready' },
]

export default function Runs() {
  const { data, isLoading, error } = useRuns()
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const state = filters.find((f) => f.value === params.get('state'))?.value ?? 'all'
  const search = params.get('q') ?? ''
  const set = (key: string, value: string) => setParams((p) => { if (value) p.set(key, value); else p.delete(key); return p }, { replace: true })
  const all = data?.runs ?? []
  const list = filterRuns(all, state, search)
  return (
    <Page title="Runs" actions={<Button icon={<Plus className="size-4" />} onPress={() => host().newTask()}>New task</Button>}>
      <LoadingState loading={isLoading} error={error} skeleton={<RowsSkeleton />}>
        {all.length === 0 ? <div className="p-4 sm:p-6"><Empty title="No runs yet" text="Add a task and start a chat on it. That makes it a run." /></div> : (
          <>
            <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2">
              <div className="overflow-x-auto"><Segmented label="State" value={state} onChange={(v) => set('state', v === 'all' ? '' : v)} options={filters} /></div>
              <label className="ml-auto flex h-8 min-w-48 items-center gap-2 rounded border border-line-field px-2 focus-within:ring-2 focus-within:ring-accent-500">
                <Search className="size-4 text-fg-muted" aria-hidden />
                <input type="search" aria-label="Search runs" placeholder="Search runs" value={search} onChange={(e) => set('q', e.target.value)} className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-muted" />
              </label>
            </div>
            {list.length ? <RunRows runs={list} now={now} className="border-b border-line" /> : <div className="p-4 sm:p-6"><Empty title="No runs match" text="Change the state or the search." /></div>}
          </>
        )}
      </LoadingState>
    </Page>
  )
}
