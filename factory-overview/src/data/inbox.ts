// Inbox (spec: Home → Inbox, Datamodell → Inbox-post). The seven notifications waiting on the signed-in user
// (built by the AgentIde backend, desktop/src-tauri/src/overview/inbox.rs), plus the run lists behind the other four
// filter pills (Active, Complete, Blocked, Failed), which the backend's `inbox.*` queries list and count.
import { query } from '@/api/overview'
import { ds } from './source'
import type { PersonId, Run, StageId } from './types'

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

// One filter's entries whose run title or reason contains `search`.
export const inboxEntries = (filter: InboxFilter, search = '') => query<InboxEntry[]>('inbox.entries', { filter, search })
// The count on each filter pill; above 50 shows as "50+".
export const inboxCounts = () => query<Record<InboxFilter, string>>('inbox.counts')
