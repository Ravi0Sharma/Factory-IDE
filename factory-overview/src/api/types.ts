// What the AgentIde backend returns (desktop/src-tauri/src/chat/inbox.rs, desktop/src-tauri/src/factory/runs.rs, config.rs and store.rs).
export type Station = 'triage' | 'plan' | 'build' | 'risk' | 'verify' | 'review' | 'human' | 'ready'
export type RunState = 'running' | 'needs_you' | 'paused' | 'queued' | 'ready' | 'open'
export type Risk = 'low' | 'medium' | 'high'
export type AgentId = 'claude' | 'codex' | 'gemini'

// What a run that needs you asks. `chatId` is the chat that takes the answer.
export type AskKind = 'change' | 'risk' | 'step' | 'build' | 'contract' | 'interrupted'
export type RunAsk = { kind: AskKind; chatId: string }

// Who reviews a change (desktop/src-tauri/src/factory/roles.rs).
export type RoleId = 'reviewer' | 'security' | 'tests'
export type Role = { id: RoleId; why: string }

export type RunChat = { id: string; title: string; agent: string; stepId: string | null; running: boolean }
// What happened to the change after Ready. Null when the run never was ready, is unmanaged or changed no files.
export type Outcome = { state: 'pending' | 'held' | 'reworked'; reason: string; commit: string | null; committedAt: number | null }
export type Used = { kind: 'note' | 'skill'; name: string; version: string | null }
export type Run = {
  id: string
  chatId: string | null
  beadId: string | null
  title: string
  goal: string
  agent: string | null
  managed: boolean // runs through the approved factory, rather than as plain chats on a task
  stage: Station
  state: RunState
  reason: string
  ask: RunAsk | null
  risk: Risk | null
  startedAt: number | null
  updatedAt: number
  readyAt: number | null
  activeMs: number // time stations have worked, without waiting
  minuteLimit: number | null
  tokens: number
  tokenLimit: number | null
  reviewTokens: number // reviews have their own budget
  reviewTokenLimit: number | null
  attempts: number
  suggested: Role[] // roles that fit the change but were not asked
  reviews: { id: RoleId; ok: boolean; tokens: number | null; costUsd: number | null }[] // every review so far, oldest first
  rejected: number // times a person sent the change back
  reopened: number // times work started again after Ready
  outcome: Outcome | null
  used: Used[] // approved notes and skills the run was given
  costUsd: number | null
  checks: { id: string; status: string; durationMs: number }[]
  history: { at: number; station: string }[]
  changes: string[]
  chats: RunChat[]
}
export type CodeGraph = {
  state: 'ready' | 'built' | 'available' | 'none' // built: a graph exists, but graphify is not installed to update it
  note: string // why the graph could not be brought up to date
  files: { path: string; changed: boolean }[]
  links: [from: number, to: number, count: number][] // positions in files; from uses to
}
export type RunList = { active: boolean; mode: string | null; busy: boolean; queue: boolean; runs: Run[] }

// Something an agent said that waits for the user (chat/inbox.rs). `text` is the reply without its question.
export type Reply = {
  chatId: string
  messageId: string
  title: string
  agent: string
  beadId: string | null
  at: number
  kind: 'ask' | 'todo' | 'reply' | 'error'
  question: string | null
  options: string[]
  text: string
}

export type Criterion = string | { check?: string; name?: string }
export type Report = {
  busy: boolean
  run?: {
    version?: string | null
    contract: { goal: string; scope: string[]; protected: string[]; done_when: Criterion[] }
    attempts: number
    limits: { minutes: number; tokens: number; attempts: number }
    assessment?: { reasons?: string[]; lines?: string[]; roles?: Role[] } | null
    results: { id: string; status: string; exitCode: number | null; summary?: string; durationMs?: number; command?: string[] }[]
    review?: { ok: boolean; feedback: string; roles?: { id: RoleId; ok: boolean; feedback: string }[] } | null
  }
  edits?: { file: string; original: string | null; value: string }[]
}

export type Condition = 'pass' | 'review' | 'high' | 'notHigh' | 'repair'
export type FlowNode = { id: Station; agent?: AgentId; skills?: string[]; x?: number; y?: number }
export type FlowEdge = { from: Station; to: Station; when: Condition; limit?: number }
export type Line = { name: string; risk: Risk; paths: string[]; required?: string[]; enabled?: boolean; review?: boolean }
export type Config = {
  version: number
  template: string
  cwd: string
  mode: 'Assisted' | 'Factory' | 'Autonomous'
  review: 'always' | 'medium' | 'high' | 'never'
  workflow: { nodes: FlowNode[]; edges: FlowEdge[] }
  lines: Line[]
  checks: Record<string, string[]>
  required: string[]
  fromMedium: string[]
  timeoutSeconds: number
  maxRepairAttempts: number
  taskBudget: { maxMinutes: number; maxTokens: number; maxReviewTokens?: number }
  [key: string]: unknown
}
export type Factory = { config: Config; templates: Record<string, Config>; active: boolean }
export type Simulation = {
  risk: Risk
  route: Station[]
  lines: string[]
  reasons: string[]
  checks: string[]
  uncertain: boolean
  requiresHuman: boolean
}
export type Step = { id?: string; name: string; prompt: string; agent: AgentId | null; skills: string[] }
export type Skill = { id: string; name: string; description?: string }
