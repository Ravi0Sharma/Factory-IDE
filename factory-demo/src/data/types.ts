// Data model (spec: Exempeldata → Datamodell). Field names follow the spec's API shape.

export type PersonId = 'maya' | 'jonas' | 'priya' | 'leo' | 'sam'
export type Person = { id: PersonId; name: string; email: string; role: 'Admin' | 'Editor' | 'Factory user'; initials: string; color: string }

export type AgentId = 'foreman' | 'triage' | 'planner' | 'implementer' | 'reviewer'
export type AgentType = 'FOREMAN' | 'TRIAGE' | 'SPEC' | 'IMPLEMENT' | 'REVIEW'
export type Agent = {
  id: AgentId
  name: string
  type: AgentType
  model: string
  description: string
  color: string // icon tile colour
  mcps: string[]
  secrets: string[]
  skills: string[]
  harness: string
  host: string
  runner: string
}

export type RunState = 'INPROGRESS' | 'SUCCEEDED' | 'BLOCKED' | 'FAILED' | 'CANCELLED'
export type RunSource =
  | 'SLACK'
  | 'LINEAR'
  | 'WEB_APP'
  | 'GITHUB_WEBHOOK'
  | 'ORCHESTRATION'
  | 'RUN_SCORER'
  | 'BENCHMARK_TRIAL'
  | 'SELF_IMPROVEMENT'
  | 'SCHEDULED'
  | 'WEBHOOK'
export type StageId = 'start' | 'triage' | 'plan' | 'implement' | 'review' | 'end' | 'recap'

export type PullRequest = { number: number; repo: string; branch: string; status: 'draft' | 'open' | 'merged' | 'closed'; title: string; additions: number; deletions: number; files: string[] }
export type Media = { kind: 'image' | 'video'; caption: string; src?: string }

export type Run = {
  run_id: string
  task_id: string
  conversation_id: string
  title: string
  prompt: string
  state: RunState
  source: RunSource
  root_run_id: string | null // null for top-level runs
  creator: PersonId | 'foreman'
  executor: AgentId
  agent_config: { name: string; model_id: string; environment_id: string; runner_id: string; worker_host: string }
  created_at: string // ISO, UTC
  updated_at: string
  started_at: string
  duration_s: number
  request_usage: { inference_cost_usd: number; compute_cost_usd: number; platform_cost_usd: number; total_tokens: number }
  metadata: { automation_id?: string; source_ref?: string } // source_ref: "ACME-482" or "#eng-requests"
  artifacts: { prs: PullRequest[]; media: Media[] }
  preferences: { archived: boolean; unread: boolean; pinned: boolean }
  stage: StageId // last stage reached (blueprint position: completed runs sit at 'end')
  needs_human?: 'question' | 'failed' | 'pr_review'
  children: string[] // sub-run ids (Triage, Plan, Implement, Review)
  failure?: { reason: string; debug_id: string }
}

export const totalCost = (r: Run) => r.request_usage.inference_cost_usd + r.request_usage.compute_cost_usd + r.request_usage.platform_cost_usd

export type Stage = {
  name: StageId | 'delivery'
  display_name: string
  worker: AgentId
  prompt?: string
  parent?: 'delivery'
  inputs?: string[]
  outputs?: string[]
  humanGates?: string[]
  entry?: { rule: string; from: string }[]
  exit?: { rule: string; to: string }[]
}

export type Transition = { id: string; from: string; to: string; label: string; priority?: number; isDefault?: boolean; path: string }

export type Automation = {
  id: string
  name: string
  agent: AgentId
  stage: StageId
  trigger: { provider: 'slack' | 'linear' | 'github' | 'schedule'; summary: string }
  enabled: boolean
  last_run: string
}

export type Webhook = {
  id: string
  name: string
  auth: string
  status: 'Active' | 'Disabled'
  last_delivery: string
  url: string
  uid: string
  secret: string
  created_at: string
  deliveries: { id: string; at: string; result: 'Accepted' | 'Duplicate' | 'Rejected (auth)' }[]
}
