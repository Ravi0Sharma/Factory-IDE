// Benchmark results (/factory/:alias/benchmarks/:suiteId/:suiteRunId): recommendation, facts, tag filter, scatter,
// missing-results warning, sortable results table and heatmaps. Tag filter, axes, sort and expansion live in the URL.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AlertTriangle, Ellipsis, Play, Trophy } from 'lucide-react'
import type { ReactNode } from 'react'
import { useParams } from 'react-router'
import { useFake } from '@/api/client'
import { Menu, MenuItem } from '@/components/menu'
import { Avatar, Button, IconButton, LoadingState, Skeleton } from '@/components/ui'
import { summaryText, workerTypeLabel } from '@/data/b-benchmarks'
import { resultsView, suiteById, type ConfigResult, type MissingTrials, type ResultsView, type Suite, type SuiteRun } from '@/data/benchmarks'
import { agent } from '@/data/factory'
import { person } from '@/data/people'
import { cn } from '@/lib/cn'
import { duration, formatDateTime, usd } from '@/lib/format'
import { useListParam } from '@/lib/url'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { AgentIcon } from '@/pages/workers/AgentIcon'
import { Heatmaps, ResultsScatter } from './ResultCharts'
import { ConfigInfo, ResultsTable } from './ResultsTable'

function Recommendation({ winner }: { winner: ConfigResult | null }) {
  return (
    <section aria-label="Recommendation" className="relative isolate flex min-h-[240px] flex-col justify-center overflow-hidden rounded-lg p-8">
      {/* Soft, irregular blue shape behind the winner. */}
      <svg aria-hidden viewBox="0 0 400 260" preserveAspectRatio="none" className="absolute inset-0 -z-10 size-full">
        <path d="M38 22C112-6 220 8 302 18s104 52 94 118-30 106-112 116S96 262 46 226 -6 150 4 96 -2 38 38 22Z" className="fill-accent-50 dark:fill-accent-900/20" />
        <path d="M70 52c62-20 150-14 214-4s78 44 70 96-40 78-104 82-120 2-160-24S20 136 26 104s4-38 44-52Z" className="fill-accent-100/70 dark:fill-accent-800/15" />
      </svg>
      {winner ? (
        <>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-accent-700 uppercase dark:text-accent-300"><Trophy className="size-3.5" />Highest quality</p>
          <p className="mt-2 flex items-center gap-2 text-display-sm font-semibold"><span className="size-3 rounded-full" style={{ background: winner.config.color }} />{winner.config.name}</p>
          <p className="text-sm text-fg-2">{winner.config.harness} · {winner.config.model}</p>
          <p className="mt-4 flex items-baseline gap-2"><span className="text-display-xs font-semibold tabular-nums">{winner.overall!.toFixed(2)}</span><span className="text-sm text-fg-2">overall score</span></p>
        </>
      ) : <p className="text-sm text-fg-2">No configuration has been scored yet.</p>}
    </section>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grid grid-cols-[140px_1fr] gap-3 py-1.5 text-sm"><dt className="text-fg-2">{label}</dt><dd className="min-w-0">{children}</dd></div>
}

function Facts({ suite, run, view }: { suite: Suite; run: SuiteRun; view: ResultsView }) {
  const s = view.summary
  const a = agent(suite.agent)
  const creator = person(run.creator)
  const cost = view.cost
  const option = (r: ConfigResult | null, note: string | null) => r && (
    <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: r.config.color }} /><span className="font-medium">{r.config.name}</span><span className="text-fg-muted">{note}</span><ConfigInfo r={r} /></span>
  )
  return (
    <section aria-label="Run facts" className="rounded-lg border border-line p-5">
      <dl className="divide-y divide-line">
        <Fact label="Agent"><span className="inline-flex items-center gap-1.5"><AgentIcon id={a.id} size={18} />{a.name} <span className="text-fg-muted">· {workerTypeLabel[a.type]}</span></span></Fact>
        <Fact label="Created by"><span className="inline-flex items-center gap-1.5"><Avatar name={creator.name} color={creator.color} size={18} />{creator.name}</span></Fact>
        <Fact label="Started">{formatDateTime(run.startedAt)}</Fact>
        <Fact label="Ended">{formatDateTime(run.endedAt)} <span className="text-fg-muted">· {duration(run.durationS)}</span></Fact>
        <Fact label="Completed runs"><span className="tabular-nums">{s.completed} of {s.total}</span></Fact>
        <Fact label="Total cost">
          <span className="font-medium tabular-nums">{usd(run.cost)}</span>
          <span className="block text-xs text-fg-muted tabular-nums">Inference {usd(cost.inference)} · Compute {usd(cost.compute)} · Platform {usd(cost.platform)}</span>
        </Fact>
        <Fact label="Most efficient">{option(s.efficient, s.efficient && `${(s.efficient.overall! / s.efficient.avgCost).toFixed(2)} points per $`)}</Fact>
        <Fact label="Lowest cost option">{option(s.cheapest, s.cheapest && `${usd(s.cheapest.avgCost)} per trial`)}</Fact>
      </dl>
      <p className="mt-3 border-t border-line pt-3 text-sm leading-6 text-fg-2">{summaryText(s)}</p>
    </section>
  )
}

function TagFilter({ suite, counts }: { suite: Suite; counts: Record<string, number> }) {
  const [tags, setTags] = useListParam('tags')
  return (
    <section aria-label="Tags" className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-sm font-medium">Tags</span>
      <button aria-pressed={!tags.length} onClick={() => setTags([])} className={cn('inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs font-medium', !tags.length ? 'border-fg bg-primary text-primary-fg' : 'border-line text-fg-2 hover:bg-surface-2')}>
        All <span className="opacity-70">{suite.tasks.length}</span>
      </button>
      {Object.entries(counts).map(([tag, n]) => {
        const on = tags.includes(tag)
        return (
          <button key={tag} aria-pressed={on} onClick={() => setTags(on ? tags.filter((t) => t !== tag) : [...tags, tag])}
            className={cn('inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs font-medium', on ? 'border-fg bg-primary text-primary-fg' : 'border-line text-fg-2 hover:bg-surface-2')}>
            {tag} <span className="opacity-70">{n}</span>
          </button>
        )
      })}
    </section>
  )
}

function MissingWarning({ missing }: { missing: MissingTrials[] }) {
  if (!missing.length) return null
  const total = missing.reduce((a, m) => a + m.missing, 0)
  return (
    <section aria-label="Missing results" className="rounded-lg border-2 border-fg p-4">
      <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4" />{total} trials have no results</p>
      <p className="mt-1 text-sm text-fg-2">These trials stopped before a result was saved. Averages only count finished trials, so compare the affected setups with care.</p>
      <table className="mt-3 w-full max-w-lg text-sm">
        <thead className="text-left text-xs text-fg-muted"><tr className="border-b border-line"><th className="py-1.5 font-medium">Configuration</th><th className="py-1.5 font-medium">Completed</th><th className="py-1.5 font-medium">Missing</th></tr></thead>
        <tbody>
          {missing.map((m) => (
            <tr key={m.config.id} className="border-b border-line last:border-0">
              <td className="py-1.5"><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: m.config.color }} />{m.config.name}</span></td>
              <td className="py-1.5 tabular-nums">{m.completed}/{m.total}</td>
              <td className="py-1.5 tabular-nums">{m.missing}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Results({ suite, run }: { suite: Suite; run: SuiteRun }) {
  const [tags] = useListParam('tags')
  const { data: view, error } = useQuery({
    queryKey: ['benchmark-results', suite.id, run.id, tags],
    queryFn: () => resultsView(suite.id, run.id, tags),
    placeholderData: keepPreviousData,
  })
  return (
    <LoadingState loading={!view} error={error} skeleton={<Skeleton className="h-80" />}>
      {view && (
        <div className="space-y-6">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <Recommendation winner={view.summary.winner} />
            <Facts suite={suite} run={run} view={view} />
          </div>
          <TagFilter suite={suite} counts={view.tagCounts} />
          <ResultsScatter results={view.results} />
          <MissingWarning missing={view.missing} />
          <ResultsTable suite={suite} run={run} view={view} tags={tags} />
          <Heatmaps view={view} />
        </div>
      )}
    </LoadingState>
  )
}

export default function SuiteRunPage() {
  const { suiteId, suiteRunId } = useParams()
  const { data, isLoading, error } = useFake(['suite-run', suiteId, suiteRunId], () => {
    const suite = suiteById(suiteId ?? '')
    const run = suite?.runs.find((r) => r.id === suiteRunId)
    if (!suite || !run) throw new Error('This benchmark run does not exist.')
    return { suite, run }
  })
  const title = data?.run.title ?? 'Benchmark results'
  return (
    <Page title={title} crumbs={[{ label: 'Benchmarks', to: paths.benchmarks }, { label: data?.suite.name ?? '…', to: suiteId ? paths.suite(suiteId) : undefined }, { label: title }]} actions={
      <>
        <Menu label="Run actions" placement="bottom end" trigger={<IconButton label="More actions"><Ellipsis className="size-4" /></IconButton>}>
          <MenuItem viewOnly>Rename</MenuItem>
          <MenuItem viewOnly>Delete run</MenuItem>
        </Menu>
        <Button viewOnly icon={<Play className="size-4" />}>Run again</Button>
      </>
    }>
      <div className="mx-auto w-full max-w-[1120px] px-6 pt-4 pb-16">
        <LoadingState loading={isLoading} error={error} skeleton={
          <div className="space-y-4"><Skeleton className="h-8 w-80" /><div className="grid grid-cols-[5fr_7fr] gap-4"><Skeleton className="h-60" /><Skeleton className="h-60" /></div><Skeleton className="h-80" /></div>
        }>
          {data && (
            <>
              <h1 className="mb-5 text-xl font-semibold">{data.run.title}</h1>
              <Results suite={data.suite} run={data.run} />
            </>
          )}
        </LoadingState>
      </div>
    </Page>
  )
}
