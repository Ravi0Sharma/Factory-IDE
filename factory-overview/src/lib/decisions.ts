import type { AskKind, Report, Run } from '@/api/types'
import { stationName } from './stations'

type Question = { title: string; yes: string | null; no: string | null; feedback: boolean }

// What each kind of decision asks. Without a `yes` the answer needs the chat; `feedback` means a no has to say what should change.
export function question(run: Run, kind: AskKind): Question {
  switch (kind) {
    case 'change': return { title: 'Approve this change?', yes: 'Approve', no: 'Send back', feedback: true }
    case 'risk': return { title: 'Continue with this risk?', yes: 'Continue', no: 'Send back', feedback: true }
    case 'step': return { title: `Run ${stationName[run.stage]}?`, yes: 'Run', no: null, feedback: false }
    case 'build': return { title: 'Start Build?', yes: 'Start', no: 'Keep in Triage', feedback: false }
    case 'contract': return { title: 'Ready to build. Write the contract?', yes: null, no: 'Keep in Triage', feedback: false }
    case 'interrupted': return { title: `${stationName[run.stage]} was interrupted`, yes: null, no: null, feedback: false }
  }
}

// Runs that wait for an answer. A run whose chats were deleted has nothing to answer in. Decisions put off with Later go last, in the order they were put off.
export function decisionQueue(runs: Run[], later: string[]): Run[] {
  const waiting = runs.filter((r) => r.state === 'needs_you' && r.ask)
  const rank = (r: Run) => later.indexOf(r.id)
  return [...waiting.filter((r) => rank(r) < 0), ...waiting.filter((r) => rank(r) >= 0).sort((a, b) => rank(a) - rank(b))]
}

// The evidence worth a glance before answering. Logs and diffs stay on the run page.
export function evidence(run: Run, report?: Report | null): [string, string][] {
  const passed = run.checks.filter((c) => c.status === 'passed').length
  const review = report?.run?.review
  return [
    ...(run.risk ? [['Risk', run.risk[0].toUpperCase() + run.risk.slice(1)] as [string, string]] : []),
    ...(run.changes.length ? [['Changed', `${run.changes.length} file${run.changes.length === 1 ? '' : 's'}`] as [string, string]] : []),
    ...(run.checks.length ? [['Checks', `${passed} of ${run.checks.length} passed`] as [string, string]] : []),
    ...(run.ask?.kind === 'change' ? [['Reviewer', review ? (review.ok ? 'Approved' : 'Wants changes') : 'Not required'] as [string, string]] : []),
  ]
}
