import type { Outcome, RoleId, Run, RunState, Station } from '@/api/types'

export const stations: Station[] = ['triage', 'plan', 'build', 'risk', 'verify', 'review', 'human', 'ready']
export const stationName: Record<Station, string> = {
  triage: 'Triage', plan: 'Plan', build: 'Build', risk: 'Blast radius', verify: 'Verify', review: 'Review', human: 'Human decision', ready: 'Ready',
}
export const agentName: Record<string, string> = { claude: 'Claude Code', codex: 'Codex CLI', gemini: 'Gemini CLI' }
export const roleName: Record<RoleId, string> = { reviewer: 'Reviewer', security: 'Security', tests: 'Tests' }

export const stateName: Record<RunState, string> = { running: 'Running', needs_you: 'Needs you', paused: 'Paused', queued: 'Queued', ready: 'Ready', open: 'Open' }
export const stateColor: Record<RunState, string> = { running: '#68aaff', needs_you: '#ffbf51', paused: '#ff7383', queued: '#a3a3a3', ready: '#5edb94', open: '#737373' }

export const outcomeName: Record<Outcome['state'], string> = { pending: 'Pending', held: 'Held up', reworked: 'Reworked' }
export const outcomeColor: Record<Outcome['state'], string> = { pending: stateColor.open, held: stateColor.ready, reworked: stateColor.needs_you }

export type StateFilter = 'all' | RunState
export function filterRuns(runs: Run[], state: StateFilter, search: string) {
  const q = search.trim().toLowerCase()
  return runs.filter((r) => (state === 'all' || r.state === state)
    && (!q || [r.title, r.goal, r.beadId, r.agent && agentName[r.agent], stationName[r.stage], r.reason].join(' ').toLowerCase().includes(q)))
}
