// Chat logs and timelines for run detail pages (spec: Körningsdetalj). The AgentIde backend
// (desktop/src-tauri/src/overview/run_logs) builds every run's log at CLOCK_START: the request, Foreman's reply, one
// "Launched 1 worker" block per stage, the stage row, the "Worked for" events and the final answer. Sub-runs get the
// worker's own log (commands, edits, reads, reasoning) instead. Live runs have their open ends moved to `now` here.
import { childrenOf, getRun } from './runs'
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
export type RunLog = { blocks: LogBlock[]; timeline: Timeline }

// ---------- Data ----------

type ShippedBlock = Exclude<LogBlock, { type: 'score' }> | (Omit<Extract<LogBlock, { type: 'score' }>, 'target'> & { target?: string })
type ShippedLog = { blocks: ShippedBlock[]; timeline: Timeline }
const data = ds<{
  laneOrder: AgentId[]
  laneColor: Record<AgentId, string>
  stageColor: Record<StageId, string>
  stageOfAgent: Record<AgentId, StageId>
  stageLabel: Record<StageId, string>
  workerTasks: Record<AgentId, string>
  reviewTasks: Record<string, string>
  repoOf: Record<string, string>
  logs: Record<string, ShippedLog>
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

// Score blocks ship the scored run's id; resolve it to the run itself.
function resolve(log: ShippedLog): RunLog {
  const blocks = log.blocks.map((b): LogBlock => {
    if (b.type !== 'score') return b
    const { target, ...rest } = b
    const run = target ? getRun(target) : undefined
    return run ? { ...rest, target: run } : rest
  })
  return { blocks, timeline: log.timeline }
}

// The shipped logs were built at CLOCK_START. A live run's open ends (the running stage, the run itself) follow `now`.
function extendLive(log: RunLog, run: Run, kids: Run[], now: number) {
  const { timeline } = log
  const worked = (id: string) => log.blocks.find((b): b is Extract<LogBlock, { type: 'worked' }> => b.type === 'worked' && b.id === id)
  if (run.root_run_id) {
    if (run.state !== 'INPROGRESS') return
    const start = Date.parse(run.created_at)
    const end = Math.max(now, start + 60_000)
    timeline.end = end
    for (const bar of timeline.bars) bar.end = end
    for (const stage of timeline.stages) stage.end = end
    const block = worked('worked')
    if (block) block.seconds = Math.round((end - start) / 1000 * 0.85)
    return
  }
  const end = run.state === 'INPROGRESS' ? Math.max(now, Date.parse(run.updated_at)) : Date.parse(run.updated_at)
  timeline.end = end
  kids.forEach((child, i) => {
    if (child.state === 'INPROGRESS') {
      const bar = timeline.bars.find((b) => b.id === `b${i}`)
      if (bar) bar.end = end
      timeline.stages[i].end = end
    } else if (i === kids.length - 1) {
      const block = worked(`worked-${i}`)
      if (block) block.seconds = Math.max(4, Math.round((end - Date.parse(child.updated_at)) / 1000))
    }
  })
}

const cache = new Map<string, RunLog>()
export function buildRunLog(run: Run, now: number): RunLog {
  const kids = childrenOf(run)
  const live = run.state === 'INPROGRESS' || kids.some((c) => c.state === 'INPROGRESS')
  const cached = cache.get(run.run_id)
  if (!live && cached) return cached
  const shipped = data.logs[run.run_id]
  if (!live) {
    const log = resolve(shipped)
    cache.set(run.run_id, log)
    return log
  }
  const log = resolve(structuredClone(shipped))
  extendLive(log, run, kids, now)
  return log
}

// The block the timeline marker and "Running" row refer to: the stage that is still going.
export function activeStage(run: Run) {
  const kids = childrenOf(run)
  return kids.find((c) => c.state === 'INPROGRESS')
}
