// Runs list state from URL params (spec: Runs). Params: status, source, myRuns, createdOn, search_mode, plus q, sort,
// dir, worker and creator. Pure functions so they can be tested without React.
import { filterRuns, type RunFilters } from '@/api/client'
import { PRODUCT } from '@/data/factory'
import { childrenOf } from '@/data/runs'
import type { AgentId, PersonId, Run, RunSource, RunState } from '@/data/types'

// ---------- Status ----------

export const statusOptions = [
  { key: 'running', label: 'Running', state: 'INPROGRESS' },
  { key: 'complete', label: 'Complete', state: 'SUCCEEDED' },
  { key: 'failed', label: 'Failed', state: 'FAILED' },
  { key: 'blocked', label: 'Blocked', state: 'BLOCKED' },
  { key: 'cancelled', label: 'Cancelled', state: 'CANCELLED' },
] as const satisfies readonly { key: string; label: string; state: RunState }[]

// ---------- Sources (20 in the menu; only some appear in the data) ----------

export const sourceOptions: { key: string; label: string; source?: RunSource }[] = [
  { key: 'linear', label: 'Linear', source: 'LINEAR' },
  { key: 'slack', label: 'Slack', source: 'SLACK' },
  { key: 'teams', label: 'Teams' },
  { key: 'api', label: 'API' },
  { key: 'factory-mcp', label: 'Factory MCP' },
  { key: 'local-agent', label: `${PRODUCT} (local agent)` },
  { key: 'scheduled', label: 'Scheduled', source: 'SCHEDULED' },
  { key: 'web', label: `${PRODUCT} Web`, source: 'WEB_APP' },
  { key: 'github-action', label: 'GitHub Action' },
  { key: 'github', label: 'GitHub', source: 'GITHUB_WEBHOOK' },
  { key: 'gitlab', label: 'GitLab' },
  { key: 'azure-devops', label: 'Azure DevOps' },
  { key: 'cloud-agent', label: `${PRODUCT} (cloud agent)` },
  { key: 'cli', label: 'CLI' },
  { key: 'jira', label: 'Jira' },
  { key: 'scorer', label: 'Scorer', source: 'RUN_SCORER' },
  { key: 'benchmark', label: 'Benchmark', source: 'BENCHMARK_TRIAL' },
  { key: 'self-improvement', label: 'Self-improvement', source: 'SELF_IMPROVEMENT' },
  { key: 'orchestration', label: 'Orchestration', source: 'ORCHESTRATION' },
  { key: 'webhook', label: 'Webhook', source: 'WEBHOOK' },
]
export const allSourceKeys = sourceOptions.map((s) => s.key)
export const defaultHiddenSources = ['scorer', 'benchmark', 'self-improvement']
export const backgroundSourceKeys = defaultHiddenSources

// `source` param: absent → default (3 hidden) · "all" → every source · otherwise the visible keys.
export function visibleSourceKeys(param: string | null): string[] {
  if (!param) return allSourceKeys.filter((k) => !defaultHiddenSources.includes(k))
  if (param === 'all') return [...allSourceKeys]
  const keys = param.split(',').filter((k) => allSourceKeys.includes(k))
  return keys
}
export function sourceParamFor(visible: string[]): string | null {
  const set = new Set(visible)
  if (set.size === allSourceKeys.length) return 'all'
  const def = allSourceKeys.filter((k) => !defaultHiddenSources.includes(k))
  if (set.size === def.length && def.every((k) => set.has(k))) return null
  return allSourceKeys.filter((k) => set.has(k)).join(',')
}
export const isBackgroundOnly = (param: string | null) =>
  !!param && param.split(',').sort().join(',') === [...backgroundSourceKeys].sort().join(',')

// ---------- Params ----------

export type SortKey = 'updated' | 'created' | 'title' | 'worker'
export type RunsParams = {
  status: string[] // status keys + 'archived'
  source: string | null
  myRuns: boolean
  createdOn: string
  searchMode: boolean
  q: string
  sort: SortKey
  dir: 'asc' | 'desc' | null
  worker: string[]
  creator: string[]
  inFactory: boolean
}

export function parseRunsParams(sp: URLSearchParams): RunsParams {
  const list = (k: string) => (sp.get(k) ?? '').split(',').filter(Boolean)
  const sort = sp.get('sort') as SortKey | null
  const dir = sp.get('dir')
  return {
    status: list('status'),
    source: sp.get('source'),
    myRuns: sp.get('myRuns') === 'true',
    createdOn: sp.get('createdOn') ?? '',
    searchMode: !!sp.get('search_mode'),
    q: sp.get('q') ?? '',
    sort: sort && ['updated', 'created', 'title', 'worker'].includes(sort) ? sort : 'updated',
    dir: dir === 'asc' || dir === 'desc' ? dir : null,
    worker: list('worker'),
    creator: list('creator'),
    inFactory: !!sp.get('factory_uid'),
  }
}

export function toRunFilters(p: RunsParams): RunFilters {
  const visible = visibleSourceKeys(p.source)
  const sources = sourceOptions.filter((s) => visible.includes(s.key) && s.source).map((s) => s.source!)
  const states = p.status.map((k) => (k === 'archived' ? 'ARCHIVED' as const : statusOptions.find((o) => o.key === k)?.state)).filter((s): s is RunState | 'ARCHIVED' => !!s)
  const creators = p.creator as (PersonId | 'foreman')[]
  return {
    states: states.length ? states : undefined,
    sources: sources.length ? sources : ['__none__' as RunSource],
    hiddenSources: [],
    creators: p.myRuns ? ['maya'] : creators.length ? creators : undefined,
    search: p.q || undefined,
    createdOn: p.createdOn || undefined,
    sort: p.sort,
    dir: p.dir ?? undefined,
  }
}

// Worker filter: a run matches when one of its workers (sub-runs) or its executor is selected.
export const runWorkers = (r: Run): AgentId[] => Array.from(new Set([r.executor, ...childrenOf(r).map((c) => c.executor)]))

export function applyRunsParams(p: RunsParams): Run[] {
  let list = filterRuns(toRunFilters(p))
  if (p.worker.length) list = list.filter((r) => runWorkers(r).some((w) => p.worker.includes(w)))
  return list
}

// ---------- Quick filter pills ----------

export type QuickKey = 'myRuns' | 'running' | 'complete' | 'failed' | 'blocked' | 'cancelled' | 'archived' | 'background'
export const quickFilters: { key: QuickKey; label: string }[] = [
  { key: 'myRuns', label: 'My runs' },
  { key: 'running', label: 'Running' },
  { key: 'complete', label: 'Complete' },
  { key: 'failed', label: 'Failed' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'archived', label: 'Archived' },
  { key: 'background', label: 'Background runs' },
]

export function isQuickActive(p: RunsParams, key: QuickKey) {
  if (key === 'myRuns') return p.myRuns
  if (key === 'background') return isBackgroundOnly(p.source)
  return p.status.includes(key)
}

// Returns the param changes for toggling a quick filter.
export function toggleQuick(p: RunsParams, key: QuickKey): Record<string, string | null> {
  if (key === 'myRuns') return { myRuns: p.myRuns ? null : 'true' }
  if (key === 'background') return { source: isBackgroundOnly(p.source) ? null : backgroundSourceKeys.join(',') }
  const status = p.status.includes(key) ? p.status.filter((s) => s !== key) : [...p.status, key]
  return { status: status.length ? status.join(',') : null }
}

// Active pills first (in pill order), then the inactive ones.
export function orderedQuick(p: RunsParams) {
  const active = quickFilters.filter((q) => isQuickActive(p, q.key))
  const inactive = quickFilters.filter((q) => !isQuickActive(p, q.key))
  return { active, inactive }
}

export const clearedParams: Record<string, null> = { status: null, source: null, myRuns: null, createdOn: null, worker: null, creator: null, q: null, search_mode: null }

export const hiddenSourceCount = (param: string | null) => allSourceKeys.length - visibleSourceKeys(param).length
