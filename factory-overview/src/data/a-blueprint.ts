// Blueprint details for the diagram and its detail panel (Agent A): stage keys, prompts, transition rules and
// the runs sitting in each stage. Coordinates and paths come from factory.ts (nodeBoxes, transitions); the stage
// order, rule expressions and prompts come from the Rust-generated dataset (`a-blueprint`).
import { nodeBoxes, stages, transitions } from './factory'
import { blueprintPosition, blueprintRuns } from './runs'
import { ds } from './source'
import type { Run, Stage, Transition } from './types'

export type StageKey = keyof typeof nodeBoxes & string

const d = ds<{ stageKeys: StageKey[]; transitionRules: Record<string, string>; stagePrompts: Record<string, string> }>('a-blueprint')

// Order used for Tab, the Navigation tree and the Overview list.
export const stageKeys: StageKey[] = d.stageKeys

export const keyOf = (s: Stage) => (s.parent ? `${s.parent}.${s.name}` : s.name) as StageKey
export const stageByKey = (key: string): Stage | undefined => stages.find((s) => keyOf(s) === key)
export const isNested = (key: string) => key.startsWith('delivery.')
export const parentOf = (key: string) => (isNested(key) ? 'delivery' : null)
export const transitionById = (id: string): Transition | undefined => transitions.find((t) => t.id === id)

// Rule expressions shown when a condition or transition is opened (the label is the plain-language meaning).
export const transitionRules: Record<string, string> = d.transitionRules

export const outgoing = (key: string) => transitions.filter((t) => t.from === key).sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
export const incoming = (key: string) => transitions.filter((t) => t.to === key)
export const touching = (key: string) => transitions.filter((t) => t.from === key || t.to === key)
export const nestedOf = (key: string) => stageKeys.filter((k) => k.startsWith(`${key}.`))

export const displayName = (key: string) => {
  if (key === 'factory') return 'Factory'
  const s = stageByKey(key)
  return s?.display_name ?? key
}
// "Delivery › Triage" style label used in lists so the two Starts and Ends can be told apart.
export const qualifiedName = (key: string) => (isNested(key) ? `Delivery › ${displayName(key)}` : displayName(key))

// ---------- Runs per stage ----------

export function runsInStage(key: string, runs: Run[] = blueprintRuns): Run[] {
  if (key === 'delivery') return runs.filter((r) => blueprintPosition(r).startsWith('delivery.'))
  return runs.filter((r) => blueprintPosition(r) === key)
}

// Runs that need a human, grouped by stage in diagram order (Triage 3, Plan 1, Implement 2, End 1).
export function humanReviewGroups(runs: Run[] = blueprintRuns) {
  const human = runs.filter((r) => r.needs_human)
  return stageKeys
    .map((key) => ({ key, runs: human.filter((r) => blueprintPosition(r) === key) }))
    .filter((g) => g.runs.length > 0)
}

// ---------- Prompts (written for this factory) ----------

export const stagePrompts: Record<string, string> = d.stagePrompts
