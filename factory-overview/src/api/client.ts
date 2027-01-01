// Fake API over the static factory data, read through TanStack Query so pages get real loading states.
// Add page-specific hooks in your own files (e.g. src/api/metrics.ts) using `fake()` and `useFake()`.
import { QueryClient, useQuery } from '@tanstack/react-query'
import { blueprintRuns, childrenOf, getRun, topLevelRuns } from '@/data/runs'
import { query, useOverview } from './overview'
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

export type RunFilters = {
  states?: (RunState | 'ARCHIVED')[]
  sources?: RunSource[] // when set, only these
  hiddenSources?: RunSource[] // default: scorer, benchmark and self-improvement runs
  creators?: (PersonId | 'foreman')[]
  workers?: string[] // the run's executor or one of its sub-runs' executors
  search?: string
  createdOn?: string // YYYY-MM-DD in the user's time zone
  background?: boolean // only background sources
  includeArchived?: boolean
  sort?: 'updated' | 'created' | 'title' | 'worker'
  dir?: 'asc' | 'desc'
}

// Filtered and sorted by the Rust backend (overview/query/runs.rs). `createdOn` is a day in the user's time zone,
// so it is sent as that day's time window.
export function filterRuns(f: RunFilters = {}): Promise<Run[]> {
  const { createdOn, ...rest } = f
  let window = {}
  if (createdOn) {
    const [y, m, d] = createdOn.split('-').map(Number)
    window = { createdFrom: new Date(y, m - 1, d).getTime(), createdTo: new Date(y, m - 1, d + 1).getTime() }
  }
  return query<Run[]>('runs.filter', { ...rest, ...window })
}

export const useRuns = (f: RunFilters = {}) => useQuery({ queryKey: ['runs', f], queryFn: () => filterRuns(f) })
export const useRun = (id: string | undefined) =>
  useQuery({ queryKey: ['run', id], enabled: !!id, queryFn: () => fake(() => { const r = getRun(id!); if (!r) throw new Error(`Run ${id} not found`); return r }) })
export const useRunChildren = (run: Run | undefined) => useQuery({ queryKey: ['run-children', run?.run_id], enabled: !!run, queryFn: () => fake(() => childrenOf(run!)) })
export const useBlueprintRuns = () => useFake(['blueprint-runs'], () => blueprintRuns)

// Pinned (3) and recents (about 40, narrowed by the Recents filter menu) for the sidebar.
export type RecentsFilter = { unreadOnly: boolean; order: 'updated' | 'created'; status: string[]; pr: string[]; source: string[] }
export const usePinnedRuns = () => useOverview<Run[]>('runs.pinned')
export const useRecentRuns = (f: RecentsFilter) => useOverview<Run[]>('runs.recent', f)
export const findRunByTitle = (title: string) => topLevelRuns.find((r) => r.title === title)
