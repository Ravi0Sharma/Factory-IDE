import { useSearchParams } from 'react-router'
import { useRuns } from '@/api/hooks'
import type { Run } from '@/api/types'
import { Empty, LoadingState, Segmented } from '@/components/ui'
import { useNow } from '@/lib/clock'
import { duration, num, pct, usd } from '@/lib/format'
import { agentName, roleName, stateColor, stationName, stations } from '@/lib/stations'
import { Page } from '@/shell/Page'
import { BarList, MetricChart } from './Chart'
import { summarize } from './summarize'
import { ChartCard, MetricsSkeleton, StatCard } from './parts'

const ranges = [{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]

export default function Metrics() {
  const { data, isLoading, error } = useRuns()
  const [params, setParams] = useSearchParams()
  const days = ranges.find((r) => r.value === params.get('days'))?.value ?? '30'
  return (
    <Page title="Metrics" actions={<Segmented label="Range" value={days} options={ranges} onChange={(v) => setParams({ days: v }, { replace: true })} />}>
      <div className="mx-auto max-w-6xl p-4 sm:p-6">
        <LoadingState loading={isLoading} error={error} skeleton={<MetricsSkeleton cols={4} />}>
          <Body runs={data?.runs ?? []} days={Number(days)} />
        </LoadingState>
      </div>
    </Page>
  )
}

function Body({ runs, days }: { runs: Run[]; days: number }) {
  const now = useNow(300_000)
  const m = summarize(runs, days, now)
  if (!m.runs.length) return <Empty title="No runs in this range" text="Numbers show up here once runs have been worked on." />
  const managed = m.runs.filter((r) => r.managed).length
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard title="Runs" help="Runs that last changed in this range." value={num(m.runs.length)} sub={`${m.ready} ready, ${m.needsYou} waiting or paused`} />
        <StatCard title="Time to ready" help="Median time from an approved contract to Ready, for runs through the factory." value={m.timeToReady === null ? 'No data' : duration(m.timeToReady / 1000)} sub="Median" />
        <StatCard title="Checks passed" help="Share of the latest check results that passed." value={m.checksPassed === null ? 'No data' : pct(m.checksPassed)} sub={m.checks ? `${num(m.checks)} checks, ${m.repairs} repairs` : 'No checks have run'} />
        <StatCard title="Cost" help="Cost the agent CLI reported. Chats from before cost was saved, and CLIs that do not report it, are not included." value={m.cost === null ? 'No data' : usd(m.cost)} sub={`${m.costRuns} of ${m.runs.length} runs report cost`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Runs by day" sub="By the day they last changed">
          <MetricChart data={m.daily} kind="area" format={(v) => num(v)} series={[{ key: 'ready', label: 'Ready', color: stateColor.ready }, { key: 'other', label: 'Not ready', color: stateColor.running }]} />
        </ChartCard>
        <ChartCard title="Cost by day" sub="All cost of a run counts on the day it last changed">
          <MetricChart data={m.daily} kind="area" format={(v) => usd(v)} series={[{ key: 'cost', label: 'Cost', color: '#9352ff' }]} empty="No reported cost in this range" />
        </ChartCard>
        <ChartCard title="Where runs are now">
          <BarList format={num} rows={stations.map((s) => ({ key: s, name: stationName[s], value: m.runs.filter((r) => r.stage === s).length })).filter((r) => r.value)} />
        </ChartCard>
        <ChartCard title="Runs by agent" sub={managed ? `${num(m.tokens)} tokens used by ${managed} factory ${managed === 1 ? 'run' : 'runs'}` : undefined}>
          <BarList format={num} rows={m.byAgent.map(([id, value]) => ({ key: id, name: agentName[id] ?? id, value }))} />
        </ChartCard>
      </div>
      {m.byRole.length > 0 && (
        <ChartCard title="What reviews find" sub="A role that rarely asks for changes may not be worth its cost">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="text-xs text-fg-3"><tr>{['Role', 'Reviews', 'Asked for changes', 'Tokens', 'Cost'].map((t, i) => <th key={t} className={`py-1 font-normal ${i ? 'text-right' : ''}`}>{t}</th>)}</tr></thead>
            <tbody>{m.byRole.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <th scope="row" className="py-2 font-medium">{roleName[r.id]}</th>
                <td className="text-right">{num(r.reviews)}</td>
                <td className="text-right">{num(r.found)} ({pct(r.found / r.reviews)})</td>
                <td className="text-right">{r.tokens ? num(r.tokens) : 'No data'}</td>
                <td className="text-right">{r.cost === null ? 'No data' : usd(r.cost)}</td>
              </tr>
            ))}</tbody>
          </table>
        </ChartCard>
      )}
    </div>
  )
}
