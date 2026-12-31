// Fake API over the static factory data, read through TanStack Query so pages get real loading states.
// Add page-specific hooks in your own files (e.g. src/api/metrics.ts) using `fake()` and `useFake()`.
import { QueryClient, useQuery } from '@tanstack/react-query'
import { blueprintRuns, childrenOf, getRun, topLevelRuns } from '@/data/runs'
import type { PersonId, Run, RunSource, RunState } from '@/data/types'

export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false, refetchOnWindowFocus: false } } })

// Resolves after a short, slightly random delay, like a network call.
export function fake<T>(produce: () => T, ms = 120 + Math.random() * 180): Promise<T> {
  return new Promise((resolve, reject) => setTimeout(() => { try { resolve(produce()) } catch (e) { reject(e) } }, ms))
}

export function useFake<T>(key: unknown[], produce: () => T) {
  return useQuery({ queryKey: key, queryFn: () => fake(produce) })
}

// ---------- Runs ----------

export const hiddenByDefault: RunSource[] = ['RUN_SCORER', 'BENCHMARK_TRIAL', 'SELF_IMPROVEMENT']

export type RunFilters = {
  states?: (RunState | 'ARCHIVED')[]
  sources?: RunSource[] // when set, only these
  hiddenSources?: RunSource[] // default: hiddenByDefault
  creators?: (PersonId | 'foreman')[]
  workers?: string[]
  search?: string
  createdOn?: string // YYYY-MM-DD in the user's time zone
  background?: boolean // only background sources
  includeArchived?: boolean
  sort?: 'updated' | 'created' | 'title' | 'worker'
  dir?: 'asc' | 'desc'
}

export function filterRuns(f: RunFilters = {}): Run[] {
  const hidden = f.background ? [] : f.hiddenSources ?? hiddenByDefault
  let list = topLevelRuns.filter((r) => {
    if (f.background) { if (!hiddenByDefault.includes(r.source)) return false }
    else if (hidden.includes(r.source)) return false
    if (f.sources?.length && !f.sources.includes(r.source)) return false
    const archivedOnly = f.states?.includes('ARCHIVED')
    if (archivedOnly ? !r.preferences.archived : r.preferences.archived && !f.includeArchived) return false
    const states = f.states?.filter((s) => s !== 'ARCHIVED') ?? []
    if (states.length && !states.includes(r.state)) return false
    if (f.creators?.length && !f.creators.includes(r.creator)) return false
    if (f.workers?.length && !f.workers.includes(r.executor)) return false
    if (f.search && !r.title.toLowerCase().includes(f.search.toLowerCase())) return false
    if (f.createdOn) {
      const d = new Date(r.created_at)
      const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      if (local !== f.createdOn) return false
    }
    return true
  })
  const sort = f.sort ?? 'updated'
  const key = (r: Run) => (sort === 'created' ? r.created_at : sort === 'title' ? r.title.toLowerCase() : sort === 'worker' ? r.executor : r.updated_at)
  list = [...list].sort((a, b) => key(a).localeCompare(key(b)))
  if ((f.dir ?? (sort === 'title' || sort === 'worker' ? 'asc' : 'desc')) === 'desc') list.reverse()
  return list
}

export const useRuns = (f: RunFilters = {}) => useFake(['runs', f], () => filterRuns(f))
export const useRun = (id: string | undefined) =>
  useQuery({ queryKey: ['run', id], enabled: !!id, queryFn: () => fake(() => { const r = getRun(id!); if (!r) throw new Error(`Run ${id} not found`); return r }) })
export const useRunChildren = (run: Run | undefined) => useQuery({ queryKey: ['run-children', run?.run_id], enabled: !!run, queryFn: () => fake(() => childrenOf(run!)) })
export const useBlueprintRuns = () => useFake(['blueprint-runs'], () => blueprintRuns)

// Pinned (3) and recents (about 40) for the sidebar.
export const pinnedRuns = () => topLevelRuns.filter((r) => r.preferences.pinned)
export const recentRuns = () => topLevelRuns.filter((r) => !r.preferences.pinned && !r.preferences.archived && !hiddenByDefault.includes(r.source)).slice(0, 40)
export const findRunByTitle = (title: string) => topLevelRuns.find((r) => r.title === title)
