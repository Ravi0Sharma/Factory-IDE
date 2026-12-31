// Self-improvement (spec: Exempeldata → Förbättringsförslag). Suggestions the factory made from failed scores,
// plus three analyses that found nothing to change. Each suggestion is a branch with a small diff to review.
// The suggestions and their diffs come from the AgentIde backend (desktop/src-tauri/src/overview/improvements.rs).
import { topLevelRuns } from './runs'
import { ds } from './source'
import type { AgentId, Run } from './types'

export type ImprovementStatus = 'Open' | 'Approved' | 'No Change'
export type Improvement = {
  id: string
  title: string
  status: ImprovementStatus
  target: { kind: 'stage' | 'agent'; id: string; label: string; agent: AgentId }
  problem: string
  solution: string
  branch: string
  stage: string
  failedTasks: number
  scorer: 'pr-quality' | 'tests-run'
  createdAt: string
  cost: number
  diff?: { file: string; after: string; added: string[] }
}

export type DiffLine = { kind: 'context' | 'add'; oldNo: number | null; newNo: number; text: string }

const data = ds<{ improvements: Improvement[]; diffLines: Record<string, DiffLine[]> }>('improvements')

export const improvements: Improvement[] = data.improvements

export const openCount = improvements.filter((i) => i.status === 'Open').length
export const totalImprovementCost = improvements.reduce((a, i) => a + i.cost, 0)

// The self-improvement run behind each suggestion (matched on the day it ran).
export function improvementRun(i: Improvement): Run | undefined {
  return topLevelRuns.find((r) => r.source === 'SELF_IMPROVEMENT' && r.created_at.slice(0, 10) === i.createdAt.slice(0, 10))
}

export const improvementByBranch = (branch: string) => improvements.find((i) => i.branch === branch)

// The diff lines for a suggestion: the original file with the added lines inserted after `diff.after`.
export const diffLines = (i: Improvement): DiffLine[] => (i.diff ? data.diffLines[i.id] ?? [] : [])
