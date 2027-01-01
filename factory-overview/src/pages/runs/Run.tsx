// One run: where it is in the pipeline, why, and the evidence behind it. A run that needs you is answered here or on Home.
import { Check, CircleHelp, MessageSquare } from 'lucide-react'
import type { ReactNode } from 'react'
import { useParams } from 'react-router'
import { host } from '@/api/host'
import { useReport, useRuns } from '@/api/hooks'
import type { Report, Run, Station } from '@/api/types'
import { Decision } from '@/components/decision'
import { ProofList } from '@/components/proof'
import { OpenChat, RowsSkeleton, StateBadge } from '@/components/run'
import { Button, Card, Empty, LoadingState } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useNow } from '@/lib/clock'
import { duration, formatDateTime, num, relativeTime, usd } from '@/lib/format'
import { measured, verdicts } from '@/lib/decisions'
import { agentName, outcomeColor, outcomeName, roleName, stateColor, stationName, stations } from '@/lib/stations'
import { Page } from '@/shell/Page'

export default function RunPage() {
  const { runId } = useParams()
  const { data, isLoading, error } = useRuns()
  const run = data?.runs.find((r) => r.id === runId)
  const report = useReport(run?.managed ? run.chatId : null)
  return (
    <Page title={run?.title ?? 'Run'} parent={{ label: 'Runs', to: '/runs' }} actions={run && (
      <>
        <Button variant="ghost" icon={<CircleHelp className="size-4" />} onPress={() => host().askAbout(`About the run "${run.title}"${run.beadId ? ` (${run.beadId})` : ''}: `)}>Ask about this</Button>
        <OpenChat run={run} />
      </>
    )}>
      <LoadingState loading={isLoading} error={error} skeleton={<RowsSkeleton />}>
        {run ? <Detail run={run} report={report.data} busy={!!data?.busy} /> : <div className="p-6"><Empty title="This run is gone" text="Its chats or task may have been deleted." /></div>}
      </LoadingState>
    </Page>
  )
}

function Detail({ run, report, busy }: { run: Run; report?: Report | null; busy: boolean }) {
  const now = useNow()
  const contract = report?.run?.contract
  const results = report?.run?.results ?? []
  const said = verdicts(report)
  const why = report?.run?.assessment?.roles ?? []
  const facts: [string, ReactNode][] = [
    ['Task', run.beadId ?? 'None'],
    ['Agent', run.agent ? agentName[run.agent] ?? run.agent : 'None'],
    ['Updated', relativeTime(run.updatedAt, now)],
    ...(run.startedAt ? [['Started', formatDateTime(run.startedAt)] as [string, ReactNode]] : []),
    ...(run.risk ? [['Risk', run.risk[0].toUpperCase() + run.risk.slice(1)] as [string, ReactNode]] : []),
    ...(run.managed ? [['Working time', `${Math.round(run.activeMs / 60_000)}${run.minuteLimit ? ` of ${run.minuteLimit}` : ''} min`], ['Tokens', `${num(run.tokens)}${run.tokenLimit ? ` of ${num(run.tokenLimit)}` : ''}`], ...(run.reviewTokens ? [['Review tokens', `${num(run.reviewTokens)}${run.reviewTokenLimit ? ` of ${num(run.reviewTokenLimit)}` : ''}`]] : []), ['Repairs', String(run.attempts)]] as [string, ReactNode][] : []),
    ...(run.rejected ? [['Sent back', times(run.rejected)] as [string, ReactNode]] : []),
    ...(run.reopened ? [['Reopened', times(run.reopened)] as [string, ReactNode]] : []),
    ...(run.measure ? [[run.measure.check, measured(run.measure)] as [string, ReactNode]] : []),
    ...(run.costUsd !== null ? [['Cost', usd(run.costUsd)] as [string, ReactNode]] : []),
  ]
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <section aria-label="Status" className="space-y-4">
        <StageTrack run={run} />
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><StateBadge state={run.state} /><span className="text-fg-2">{run.reason || (run.managed ? '' : 'This task runs as chats. Approve a task contract in the chat to run it through the factory.')}</span></p>
      </section>
      {run.state === 'needs_you' && <Decision run={run} busy={busy} />}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-y border-line py-4 sm:grid-cols-4">
        {facts.map(([k, v]) => <div key={k}><dt className="text-xs text-fg-3">{k}</dt><dd className="truncate font-medium tabular-nums">{v}</dd></div>)}
      </dl>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Section title="Conversation">
          <ul className="-mx-2">{run.chats.map((c) => (
            <li key={c.id}><button onClick={() => host().openChat(c.id)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-surface-2">
              <MessageSquare className="size-4 shrink-0 text-fg-muted" aria-hidden /><span className="min-w-0 flex-1 truncate">{c.title}</span>
              <span className="text-xs text-fg-3">{c.running ? 'Running' : agentName[c.agent] ?? c.agent}</span>
            </button></li>
          ))}</ul>
          {!run.chats.length && <p className="text-fg-3">The chats on this run were deleted.</p>}
        </Section>
        {run.chatId && run.state !== 'needs_you' && !!report?.proof?.length && <Section title="Proof"><ProofList chatId={run.chatId} proof={report.proof} /></Section>}
        {run.landed && (
          <Section title="In the project">
            <p className="text-fg-2">{run.landed.commit ? <>Committed on {run.landed.branch} as <code title={run.landed.commit}>{run.landed.commit.slice(0, 7)}</code>. Nothing was pushed.</> : run.landed.note}</p>
          </Section>
        )}
        {run.outcome && (
          <Section title="After Ready">
            <p className="flex items-center gap-2 font-medium"><span aria-hidden className="size-2 rounded-full" style={{ background: outcomeColor[run.outcome.state] }} />{outcomeName[run.outcome.state]}</p>
            {run.outcome.reason && <p className="mt-1 text-fg-2">{run.outcome.reason}</p>}
            {(run.outcome.commit || run.outcome.committedAt) && (
              <p className="mt-2 text-xs text-fg-3">Committed{run.outcome.commit && <> in <code title={run.outcome.commit}>{run.outcome.commit.slice(0, 7)}</code></>}{run.outcome.committedAt && <>, <time>{formatDateTime(run.outcome.committedAt)}</time></>}</p>
            )}
          </Section>
        )}
        {run.used.length > 0 && (
          <Section title="Notes and skills used">
            <ul className="space-y-1.5">{run.used.map((u, i) => (
              <li key={i} className="flex justify-between gap-3"><span className="min-w-0 truncate">{u.name}</span><span className="shrink-0 text-xs text-fg-3">{u.kind === 'skill' ? 'Skill' : 'Note'}{u.version && <> · <span title={u.version}>{u.version.slice(0, 12)}</span></>}</span></li>
            ))}</ul>
          </Section>
        )}
        {contract && (
          <Section title="Contract">
            <p className="whitespace-pre-wrap">{contract.goal}</p>
            <Paths label="Allowed" list={contract.scope} />
            <Paths label="Protected" list={contract.protected} />
            <p className="mt-3 text-xs text-fg-3">Done when</p>
            <ul className="list-disc pl-5">{contract.done_when.map((c, i) => <li key={i}>{typeof c === 'string' ? c : c.check ? `${c.check} passes` : c.name}</li>)}</ul>
          </Section>
        )}
        {(results.length > 0 || run.checks.length > 0) && (
          <Section title="Checks">
            <ul className="space-y-2">{(results.length ? results : run.checks).map((c) => (
              <li key={c.id}><details><summary className="flex cursor-pointer items-center gap-2"><span aria-hidden className="size-2 rounded-full" style={{ background: c.status === 'passed' ? stateColor.ready : stateColor.paused }} /><span className="flex-1 font-medium">{c.id}</span><span className="text-xs text-fg-3">{c.status}{c.durationMs ? ` · ${duration(c.durationMs / 1000)}` : ''}</span></summary>
                {'summary' in c && c.summary ? <pre className="mt-2 max-h-60 overflow-auto rounded bg-surface-2 p-2 text-xs whitespace-pre-wrap">{c.summary}</pre> : null}</details></li>
            ))}</ul>
          </Section>
        )}
        {(said.length > 0 || run.suggested.length > 0) && (
          <Section title="Reviews">
            <ul className="space-y-2">{said.map((v) => (
              <li key={v.id}><details><summary className="flex cursor-pointer items-center gap-2"><span aria-hidden className="size-2 rounded-full" style={{ background: v.ok ? stateColor.ready : stateColor.paused }} /><span className="flex-1 font-medium">{roleName[v.id]}</span><span className="text-xs text-fg-3">{v.ok ? 'Approved' : 'Wants changes'}</span></summary>
                <p className="mt-1 text-xs text-fg-3">{why.find((r) => r.id === v.id)?.why}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-fg-2">{v.feedback}</p></details></li>
            ))}</ul>
            {run.suggested.map((r) => <p key={r.id} className="mt-2 text-xs break-words text-fg-3">{roleName[r.id]} was suggested but not asked. {r.why}</p>)}
          </Section>
        )}
        {(run.changes.length > 0 || !!report?.edits?.length) && (
          <Section title="Changed files">
            {report?.edits?.length ? report.edits.map((e) => (
              <details key={e.file} className="py-1"><summary className="cursor-pointer truncate font-mono text-xs">{e.file}</summary>
                <p className="mt-2 text-xs text-fg-3">Before</p><pre className="max-h-60 overflow-auto rounded bg-surface-2 p-2 text-xs">{e.original ?? '(new file)'}</pre>
                <p className="mt-2 text-xs text-fg-3">After</p><pre className="max-h-60 overflow-auto rounded bg-surface-2 p-2 text-xs">{e.value}</pre></details>
            )) : <ul className="space-y-1 font-mono text-xs">{run.changes.map((c) => <li key={c} className="truncate">{c}</li>)}</ul>}
            {!!report?.putBack?.length && <p className="mt-3 text-xs break-words text-fg-3">Put back, outside the contract: {report.putBack.join(', ')}</p>}
          </Section>
        )}
        {run.history.length > 0 && (
          <Section title="History">
            <ol className="space-y-1.5">{[...run.history].reverse().map((h, i) => (
              <li key={i} className="flex justify-between gap-3"><span>{stationName[h.station as Station] ?? 'Paused'}</span><time className="text-xs tabular-nums text-fg-3">{formatDateTime(h.at)}</time></li>
            ))}</ol>
          </Section>
        )}
      </div>
    </div>
  )
}

const times = (n: number) => `${n} ${n === 1 ? 'time' : 'times'}`

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <Card className="p-4"><h2 className="mb-2 font-semibold">{title}</h2>{children}</Card>
}
const Paths = ({ label, list }: { label: string; list: string[] }) => (list.length ? <p className="mt-2"><span className="block text-xs text-fg-3">{label}</span><span className="font-mono text-xs break-words">{list.join(', ')}</span></p> : null)

// The eight stations in order. Visited ones come from the run's own history; the current one carries its state colour.
function StageTrack({ run }: { run: Run }) {
  const visited = new Set(run.history.map((h) => h.station))
  const at = stations.indexOf(run.stage)
  return (
    <ol className="grid grid-cols-4 gap-x-1.5 gap-y-3 sm:grid-cols-8">
      {stations.map((s, i) => {
        const current = s === run.stage
        const done = !current && i < at && visited.has(s)
        return (
          <li key={s} aria-current={current ? 'step' : undefined} className="min-w-0">
            <span aria-hidden className={cn('block h-1 rounded-full', !current && !done && 'bg-surface-3')} style={{ background: current ? stateColor[run.state] : done ? 'var(--fg-muted)' : undefined }} />
            <span className={cn('mt-1.5 flex items-center gap-1 text-xs', current ? 'font-semibold text-fg' : 'text-fg-3')}>{done && <Check className="size-3 shrink-0" aria-label="Done" />}<span className="truncate">{stationName[s]}</span></span>
          </li>
        )
      })}
    </ol>
  )
}
