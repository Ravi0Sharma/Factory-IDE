import type { AskKind, Guard, Measure, Reply, Report, Run } from '@/api/types'
import { roleName, stationName } from './stations'

type Question = { title: string; yes: string | null; no: string | null; feedback: boolean }

// What each kind of decision asks. Without a `yes` the answer needs the chat; `feedback` means a no has to say what should change.
export function question(run: Run, kind: AskKind): Question {
  switch (kind) {
    case 'change': return { title: 'Approve this change?', yes: 'Approve', no: 'Send back', feedback: true }
    case 'land': return { title: 'Put this change in the project?', yes: 'Put it in', no: 'Send back', feedback: true }
    case 'risk': return { title: 'Continue with this risk?', yes: 'Continue', no: 'Send back', feedback: true }
    case 'step': return { title: `Run ${stationName[run.stage]}?`, yes: 'Run', no: null, feedback: false }
    case 'build': return { title: 'Start Build?', yes: 'Start', no: 'Keep in Triage', feedback: false }
    case 'contract': return { title: 'Ready to build. Write the contract?', yes: null, no: 'Keep in Triage', feedback: false }
    case 'interrupted': return { title: `${stationName[run.stage]} was interrupted`, yes: null, no: null, feedback: false }
  }
}

export type Item = { id: string } & (
  | { run: Run; reply?: undefined; guard?: undefined }
  | { reply: Reply; run?: undefined; guard?: undefined }
  | { guard: Guard; run?: undefined; reply?: undefined })

// Everything that waits for the user: decisions on runs, then questions, then replies to read, and last what could stop a mistake from coming back.
// A run whose chats were deleted has nothing to answer in. What was put off with Later goes last, in the order it was put off.
export function inbox(runs: Run[], replies: Reply[], later: string[], guards: Guard[] = []): Item[] {
  const asks = (r: Reply) => r.kind === 'ask' || r.kind === 'todo'
  const items: Item[] = [
    ...runs.filter((r) => r.state === 'needs_you' && r.ask).map((run) => ({ id: run.id, run })),
    ...[...replies.filter(asks), ...replies.filter((r) => !asks(r))].map((reply) => ({ id: reply.messageId, reply })),
    ...guards.map((guard) => ({ id: guard.id, guard })),
  ]
  const rank = (i: Item) => later.indexOf(i.id)
  return [...items.filter((i) => rank(i) < 0), ...items.filter((i) => rank(i) >= 0).sort((a, b) => rank(a) - rank(b))]
}

// What each role said about the change. Reviews from before roles existed have one reviewer.
export const verdicts = (report?: Report | null) => {
  const review = report?.run?.review
  return review ? review.roles ?? [{ id: 'reviewer' as const, ok: review.ok, feedback: review.feedback }] : []
}

export function measured({ goal, value, before, now }: Measure) {
  const seen = now === null ? 'not measured yet' : before === null ? String(now) : `${before} → ${now}`
  return `${seen} (${goal === 'atLeast' ? 'at least' : 'at most'} ${value})`
}

// The evidence worth a glance before answering. Logs and diffs stay on the run page.
export function evidence(run: Run, report?: Report | null): [string, string][] {
  const passed = run.checks.filter((c) => c.status === 'passed').length
  const said = verdicts(report).map((v) => [roleName[v.id], v.ok ? 'Approved' : 'Wants changes'] as [string, string])
  return [
    ...(run.risk ? [['Risk', run.risk[0].toUpperCase() + run.risk.slice(1)] as [string, string]] : []),
    ...(run.changes.length ? [['Changed', `${run.changes.length} file${run.changes.length === 1 ? '' : 's'}`] as [string, string]] : []),
    ...(run.checks.length ? [['Checks', `${passed} of ${run.checks.length} passed`] as [string, string]] : []),
    ...(run.measure ? [[run.measure.check, measured(run.measure)] as [string, string]] : []),
    ...(report?.putBack?.length ? [['Put back', `${report.putBack.length} outside the contract`] as [string, string]] : []),
    ...(run.ask?.kind === 'change' || run.ask?.kind === 'land' ? (said.length ? said : [['Reviewer', 'Not required'] as [string, string]]) : []),
  ]
}
