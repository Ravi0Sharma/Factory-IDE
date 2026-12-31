// Content for the demo pages that external links land on (/demo/destination/:id and /demo/outside/admin).
// Changed files and pull request summaries come from the AgentIde backend (desktop/src-tauri/src/demo/destinations.rs).
import { factory } from './factory'
import { topLevelRuns } from './runs'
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
  | { kind: 'linear'; key: string; run?: Run }
  | { kind: 'slack'; channel: string; runs: Run[] }
  | { kind: 'repo'; name: string; repo?: { name: string; kind: string }; runs: Run[] }
  | { kind: 'marketing'; id: 'book-a-demo' | 'get-started' | 'contact-sales' }
  | { kind: 'admin' }
  | { kind: 'unknown'; id: string }

export function resolveDestination(id: string | undefined): Destination {
  if (!id) return { kind: 'admin' }
  if (id === 'book-a-demo' || id === 'get-started' || id === 'contact-sales') return { kind: 'marketing', id }
  let m = /^pr-(\d+)$/.exec(id)
  if (m) {
    const n = Number(m[1])
    const run = topLevelRuns.find((r) => r.artifacts.prs.some((p) => p.number === n))
    if (run) return { kind: 'pr', run, pr: run.artifacts.prs.find((p) => p.number === n)! }
  }
  m = /^linear-(.+)$/.exec(id)
  if (m) return { kind: 'linear', key: m[1], run: topLevelRuns.find((r) => r.metadata.source_ref === m![1]) }
  m = /^slack-(.+)$/.exec(id)
  if (m) return { kind: 'slack', channel: m[1], runs: topLevelRuns.filter((r) => r.metadata.source_ref === `#${m![1]}`).slice(0, 5) }
  m = /^repo-(.+)$/.exec(id)
  if (m) {
    const name = m[1].replace(/^agentide\//, '')
    return { kind: 'repo', name, repo: factory.repositories.find((r) => r.name === `agentide/${name}`), runs: topLevelRuns.filter((r) => r.artifacts.prs.some((p) => p.repo === `agentide/${name}`)).slice(0, 5) }
  }
  return { kind: 'unknown', id }
}
