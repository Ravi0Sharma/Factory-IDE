// Pure Blueprint helpers: run squares per stage, colours, human-review reasons and the Navigation tree.
import { agent } from '@/data/factory'
import { people } from '@/data/people'
import type { Run } from '@/data/types'
import { blueprintTone } from '@/data/runs'
import { displayName, isNested, nestedOf, runsInStage, stageKeys, transitionById } from '@/data/a-blueprint'

export const MAX_SQUARES = 14

// Running squares take the stage colour (Triage blue, Implement pink); needs a human is yellow; complete is grey.
const runningColour: Record<string, string> = { 'delivery.triage': '#60a5fa', 'delivery.implement': '#ec4899' }
export function squareColour(run: Run, key: string): string {
  const tone = blueprintTone(run)
  if (tone === 'human') return '#facc15'
  if (tone === 'done') return 'var(--bp-done)'
  return runningColour[key] ?? (run.stage === 'implement' ? '#ec4899' : '#60a5fa')
}

export function squaresFor(key: string, runs?: Run[]) {
  const all = runsInStage(key, runs)
  return { all, shown: all.slice(0, MAX_SQUARES), more: Math.max(0, all.length - MAX_SQUARES) }
}

export function creatorOf(run: Run): { name: string; color: string } {
  if (run.creator === 'foreman') return { name: 'Foreman', color: agent('foreman').color }
  const p = people.find((x) => x.id === run.creator)
  return { name: p?.name ?? run.creator, color: p?.color ?? '#737373' }
}

export function humanReason(run: Run): string {
  const where = displayName(`delivery.${run.stage}`)
  if (run.needs_human === 'question') return `${where} has a question for you`
  if (run.needs_human === 'failed') return `Run failed in ${where}`
  const pr = run.artifacts.prs[0]
  return pr ? `Pull request #${pr.number} is ready for review` : 'Ready for review'
}

// Navigation tree: Factory → outer stages, Delivery → its nested stages.
export type NavNode = { key: string; label: string; children: NavNode[] }
export function navTree(): NavNode {
  const outer = stageKeys.filter((k) => !isNested(k))
  return { key: 'factory', label: 'Factory', children: outer.map((k) => ({ key: k, label: displayName(k), children: nestedOf(k).map((c) => ({ key: c, label: displayName(c), children: [] })) })) }
}

// What a selection lights up: the stages a transition connects, or the edges that touch a stage.
export function emphasis(sel: { stage?: string; transition?: string }) {
  const t = sel.transition ? transitionById(sel.transition) : undefined
  return { stages: t ? new Set([t.from, t.to]) : null, transition: t?.id ?? null }
}

// A stage key is valid for the current scope (nested stages only exist inside Delivery).
export const validStage = (key: string) => stageKeys.includes(key as (typeof stageKeys)[number])
