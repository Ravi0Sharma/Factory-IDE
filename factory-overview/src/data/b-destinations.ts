// Content for the pages that external links land on (/external/destination/:id and /external/admin).
// Changed files and pull request summaries come from the AgentIde backend (desktop/src-tauri/src/overview/destinations.rs),
// and its `destinations.resolve` query says what a link points at.
import { query } from '@/api/overview'
import { ds } from './source'
import type { PullRequest, Run } from './types'

type ChangedFile = { path: string; additions: number; deletions: number }
const data = ds<{ changedFiles: Record<string, ChangedFile[]>; prSummaries: Record<string, string> }>('b-destinations')

export function changedFiles(pr: PullRequest): ChangedFile[] {
  if (pr.files.length) return pr.files.map((path) => ({ path, additions: 0, deletions: 0 }))
  return data.changedFiles[pr.number] ?? []
}

export const prSummary = (run: Run, pr: PullRequest): string => data.prSummaries[`${run.run_id}#${pr.number}`] ?? ''

export type Destination =
  | { kind: 'pr'; pr: PullRequest; run: Run }
  | { kind: 'linear'; key: string; run: Run | null }
  | { kind: 'slack'; channel: string; runs: Run[] }
  | { kind: 'repo'; name: string; repo: { name: string; kind: string } | null; runs: Run[] }
  | { kind: 'admin' }
  | { kind: 'unknown'; id: string }

// `pr-1207`, `linear-AIDE-12`, `slack-eng`, `repo-agentide/web`; no id is the admin panel.
export const resolveDestination = (id: string | undefined) => query<Destination>('destinations.resolve', { id: id ?? null })
