// Chat logs and timelines for run detail pages (spec: Körningsdetalj). The AgentIde backend
// (desktop/src-tauri/src/overview/run_logs) builds every run's log at CLOCK_START: the request, Foreman's reply, one
// "Launched 1 worker" block per stage, the stage row, the "Worked for" events and the final answer. Sub-runs get the
// worker's own log (commands, edits, reads, reasoning) instead. Its `runLogs.build` query moves a live run's open ends
// to `now` (overview/query/run_logs.rs).
import { query } from '@/api/overview'
import { ds } from './source'
import type { AgentId, Run, RunState, StageId } from './types'

// ---------- Types ----------

export type DiffLine = { kind: 'add' | 'del' | 'ctx'; text: string; n: number }
export type EditedFile = { path: string; additions: number; deletions: number; lines: DiffLine[] }
export type LogEvent =
  | { kind: 'command'; id: string; command: string; output: string; exit: number; seconds: number }
  | { kind: 'edit'; id: string; files: EditedFile[]; seconds: number }
  | { kind: 'message'; id: string; from: AgentId; heading: string; text: string; seconds: number }
  | { kind: 'linear'; id: string; issue: string; text: string; seconds: number }
  | { kind: 'slack'; id: string; channel: string; emoji: string; text: string; seconds: number }
  | { kind: 'read'; id: string; path: string; excerpt: string; seconds: number }
  | { kind: 'reasoning'; id: string; text: string; seconds: number }

export type SourceRef = { label: string; external?: string; internal?: string }
export type WorkerLaunch = { agent: AgentId; runId: string; task: string; state: RunState }
export type LogBlock =
  | { type: 'request'; id: string; text: string; author: Run['creator']; source: SourceRef; at: number }
  | { type: 'text'; id: string; author: AgentId; text: string; at: number }
  | { type: 'launch'; id: string; workers: WorkerLaunch[]; at: number }
  | { type: 'stage'; id: string; stage: StageId; agent: AgentId; runId: string; state: RunState; seconds: number; at: number }
  | { type: 'worked'; id: string; seconds: number; events: LogEvent[]; at: number }
  | { type: 'final'; id: string; author: AgentId; text: string; at: number }
  | { type: 'score'; id: string; scorer: string; pass: boolean; classification: string; text: string; target?: Run; at: number }

export type TimelineBar = { id: string; lane: AgentId; round: number; state: RunState; start: number; end: number; model: string; tokens: number; cost: number; runId: string }
export type TimelineStage = { stage: StageId; start: number; end: number }
export type Timeline = { start: number; end: number; bars: TimelineBar[]; stages: TimelineStage[] }
// `active` is the sub-run that is still going, for the "Running" row.
export type RunLog = { blocks: LogBlock[]; timeline: Timeline; active: Run | null }

// ---------- Data ----------

const data = ds<{
  laneOrder: AgentId[]
  laneColor: Record<AgentId, string>
  stageColor: Record<StageId, string>
  stageOfAgent: Record<AgentId, StageId>
  stageLabel: Record<StageId, string>
  workerTasks: Record<AgentId, string>
  reviewTasks: Record<string, string>
  repoOf: Record<string, string>
}>('runLogs')

export const laneOrder: AgentId[] = data.laneOrder
export const laneColor: Record<AgentId, string> = data.laneColor
export const stageColor: Record<StageId, string> = data.stageColor
export const stageOfAgent: Record<AgentId, StageId> = data.stageOfAgent
export const stageLabel: Record<StageId, string> = data.stageLabel

export const repoOf = (run: Run): string => data.repoOf[run.run_id]

export function workerTask(a: AgentId, run: Run): string {
  const pr = run.artifacts.prs[0]
  return a === 'reviewer' && pr ? data.reviewTasks[pr.number] : data.workerTasks[a]
}

// ---------- Logs ----------

// A run's log and timeline at factory time `now` (ms).
export const buildRunLog = (run: Run, now: number) => query<RunLog>('runLogs.build', { runId: run.run_id, now })
