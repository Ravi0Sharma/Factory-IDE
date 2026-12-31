// Inbox (spec: Home → Inbox, Datamodell → Inbox-post). The seven notifications waiting on the signed-in user
// (built by the AgentIde backend, desktop/src-tauri/src/overview/inbox.rs), plus the run lists behind the other four
// filter pills (Active, Complete, Blocked, Failed).
import { topLevelRuns } from './runs'
import { stageLabel } from './runLogs'
import { ds } from './source'
import type { PersonId, Run, RunSource, StageId } from './types'

const hiddenByDefault: RunSource[] = ['RUN_SCORER', 'BENCHMARK_TRIAL', 'SELF_IMPROVEMENT']

export type InboxKind = 'question' | 'failed' | 'pr_review'
export type InboxQuestion = {
  id: string
  text: string
  options: { label: string; detail?: string; recommended?: boolean }[]
}
export type InboxItem = {
  notification_uid: string
  run_id: string
  title: string
  stage: StageId
  kind: InboxKind
  description: string
  recipients: PersonId[]
  questions: InboxQuestion[]
  is_read: boolean
  created_at: string
}

const data = ds<{ questionsByTitle: Record<string, InboxQuestion[]>; inboxItems: InboxItem[] }>('inbox')

// The 7 runs that need a human (the failed webhook run is left out, as in the original).
export const inboxItems: InboxItem[] = data.inboxItems

// Worker questions for the blocked runs, keyed by run title so they stay attached to the right run.
export const questionsForRun = (run: Run) => data.questionsByTitle[run.title] ?? []
export const inboxItemForRun = (runId: string) => inboxItems.find((i) => i.run_id === runId)

// ---------- Filter pills ----------

export type InboxFilter = 'waiting' | 'active' | 'complete' | 'blocked' | 'failed'
export type InboxEntry = { id: string; run: Run; reason: string; kind: InboxKind | 'active' | 'complete' | 'blocked'; item?: InboxItem; at: string }

const mainRuns = topLevelRuns.filter((r) => !hiddenByDefault.includes(r.source))
const mine = (r: Run) => r.creator === 'maya'

export function inboxEntries(filter: InboxFilter): InboxEntry[] {
  switch (filter) {
    case 'waiting':
      return inboxItems.map((item) => ({ id: item.notification_uid, run: mainRuns.find((r) => r.run_id === item.run_id)!, reason: item.description, kind: item.kind, item, at: item.created_at }))
    case 'active':
      return mainRuns.filter((r) => mine(r) && r.state === 'INPROGRESS').map((r) => ({ id: r.run_id, run: r, reason: `Running in ${stageLabel[r.stage]}`, kind: 'active', at: r.updated_at }))
    case 'blocked':
      return mainRuns.filter((r) => mine(r) && r.state === 'BLOCKED').map((r) => ({ id: r.run_id, run: r, reason: `Waiting for an answer in ${stageLabel[r.stage]}`, kind: 'blocked', at: r.updated_at }))
    case 'failed':
      return mainRuns.filter((r) => r.state === 'FAILED').map((r) => ({ id: r.run_id, run: r, reason: r.failure?.reason ?? 'The run stopped with an error', kind: 'failed', at: r.updated_at }))
    case 'complete':
      // Runs I started, plus automated Foreman runs, which report to the factory admin.
      return mainRuns.filter((r) => (mine(r) || r.creator === 'foreman') && r.state === 'SUCCEEDED').map((r) => {
        const pr = r.artifacts.prs[0]
        return { id: r.run_id, run: r, reason: pr ? `Pull request #${pr.number} ${pr.status}` : 'Answered', kind: 'complete' as const, at: r.updated_at }
      })
  }
}

export const inboxCountLabel = (filter: InboxFilter) => {
  const n = inboxEntries(filter).length
  return n > 50 ? '50+' : String(n)
}
