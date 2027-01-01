// Is the factory working, is it getting better, and where does the time go?
import { useSearchParams } from 'react-router'
import { useRuns } from '@/api/hooks'
import type { Run } from '@/api/types'
import { Empty, LoadingState, Segmented } from '@/components/ui'
import { useNow } from '@/lib/clock'
import { duration, num, pct, usd } from '@/lib/format'
import { roleName, stateColor } from '@/lib/stations'
import { Page } from '@/shell/Page'
import { BarList, MetricChart } from './Chart'
import { HOLD_DAYS, MIN_COMPARE, MIN_USED, summarize, waiting, working, type Step } from './summarize'
import { ChartCard, MetricsSkeleton, StatCard } from './parts'

const ranges = [{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]
const count = (n: number, one = 'run') => `${num(n)} ${n === 1 ? one : `${one}s`}`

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
  if (!m.runs.length && !m.steps.length) return <Empty title="No runs in this range" text="Numbers show up here once runs have been worked on." />
  const arrow = ` The arrow compares with the ${days} days before. It needs at least ${MIN_COMPARE} runs in each period.`
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard title="Ready first try" unit="points" change={m.change.firstTry} value={m.firstTry.value === null ? 'No data' : pct(m.firstTry.value)}
          sub={m.firstTry.runs ? `${num(m.firstTry.good)} of ${count(m.firstTry.runs, 'ready run')}` : 'No ready runs'}
          help={`Share of factory runs that became ready without a repair, without being sent back and without being reopened later.${arrow}`} />
        <StatCard title="Held up" unit="points" change={m.change.held} value={m.held.value === null ? 'No data' : pct(m.held.value)}
          sub={`${m.held.runs ? `${num(m.held.good)} of ${count(m.held.runs)}, ` : ''}${num(m.pending)} pending`}
          help={`A change holds up when it is not reopened, reverted or largely changed again for ${HOLD_DAYS} days. To be fair to new runs, this covers the ${days} days that ended ${HOLD_DAYS} days ago.${arrow}`} />
        <StatCard title="Cost per ready run" goodWhen="down" change={m.change.costPerReady} value={m.costPerReady.value === null ? 'No data' : usd(m.costPerReady.value)}
          sub={`${num(m.costRuns)} of ${count(m.runs.length)} report cost`}
          help={`Cost of all runs, also those that stopped or are not done, divided by the runs that became ready. Runs without a reported cost are left out of both.${arrow}`} />
        <StatCard title="Time to ready" goodWhen="down" change={m.change.timeToReady} value={m.timeToReady.value === null ? 'No data' : duration(m.timeToReady.value / 1000)}
          sub={m.timeToReady.runs ? `Median of ${count(m.timeToReady.runs)}` : 'No ready runs'}
          help={`Median time from an approved contract to the first time a factory run was ready, with all waiting.${arrow}`} />
      </div>
      <ChartCard title="Time per station" sub="Median per run that was there, with all its rounds" help={<StepHelp />}>
        <Steps steps={m.steps} />
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Runs by day" sub={`${count(m.runs.length)}, ${num(m.ready)} became ready`} help="A run counts on the day it first became ready, or else on the day it last changed.">
          <MetricChart data={m.daily} kind="area" whole format={num} series={[{ key: 'ready', label: 'Ready', color: stateColor.ready }, { key: 'other', label: 'Not ready', color: stateColor.running }]} />
        </ChartCard>
        <ChartCard title="Cost by day" sub={m.cost === null ? undefined : `${usd(m.cost)} in total`} help="Cost the agent CLI reported. All cost of a run counts on the day it first became ready, or else on the day it last changed.">
          <MetricChart data={m.daily} kind="area" format={(v) => usd(v)} series={[{ key: 'cost', label: 'Cost', color: '#9352ff' }]} empty="No reported cost in this range" />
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
      {m.used.length > 0 && <Used used={m.used} />}
    </div>
  )
}

const stepName: Record<Step, string> = {
  plan: 'Plan, until Build starts', build: 'Build', verify: 'Verify', review: 'Review',
  confirm: 'To confirm the blast radius', human: 'To approve the change', start: 'To start the next station', paused: 'To resume a paused run',
}

function Steps({ steps }: { steps: ReturnType<typeof summarize>['steps'] }) {
  if (!steps.length) return <BarList rows={[]} format={String} />
  const max = Math.max(...steps.map((s) => s.ms))
  const groups: [string, Step[], string][] = [['Stations', working, stateColor.running], ['Waiting for a person', waiting, stateColor.needs_you]]
  return (
    <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
      {groups.map(([title, ids, color]) => (
        <section key={title} aria-label={title}>
          <h4 className="mb-2 text-xs font-medium text-fg-3">{title}</h4>
          <BarList max={max} color={color} format={(ms) => duration(ms / 1000)} empty="None in this range"
            rows={steps.filter((s) => ids.includes(s.step)).map((s) => ({ key: s.step, name: stepName[s.step], note: count(s.runs), value: s.ms }))} />
        </section>
      ))}
    </div>
  )
}

const StepHelp = () => (
  <div className="space-y-2">
    <p>Factory runs only, from steps that ended in this range. Something still going on is not counted, nor is time after Ready until a run is reopened.</p>
    <p>Plan starts when the contract is approved, so it includes time in the queue. Build includes working out the blast radius.</p>
    <p>In Assisted mode, Plan and Review also include the wait before someone starts them.</p>
    <p>Time in a Build or Review that was cut off is left out, because the history does not say when it stopped.</p>
  </div>
)

const SHOWN = 10
function Used({ used }: { used: ReturnType<typeof summarize>['used'] }) {
  const result = (s: { value: number | null; good: number; runs: number }) => (s.value === null ? 'No data' : <><span className="font-medium text-fg">{pct(s.value)}</span> ({num(s.good)} of {num(s.runs)})</>)
  return (
    <ChartCard title="What runs used" sub={`Ready first try, with and without. This is a comparison, not proof: the runs may differ in other ways.${used.length > SHOWN ? ` Shows the ${SHOWN} most used.` : ''}`}
      help={`Approved notes and skills that at least ${MIN_USED} ready factory runs in this range were given. All versions count together. Runs from before this was saved count as without it.`}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead><tr className="border-b border-line text-left text-xs text-fg-3">{['Name', 'With it', 'Without it'].map((h, i) => <th key={h} scope="col" className={i ? 'py-2 pl-4 text-right font-medium' : 'py-2 font-medium'}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {used.slice(0, SHOWN).map((u) => (
              <tr key={u.key} className="text-fg-2">
                <th scope="row" className="py-2 text-left font-normal"><span className="text-fg">{u.name}</span> <span className="text-xs text-fg-3">{u.kind === 'skill' ? 'Skill' : 'Note'}</span></th>
                <td className="py-2 pl-4 text-right whitespace-nowrap">{result(u.with)}</td>
                <td className="py-2 pl-4 text-right whitespace-nowrap">{result(u.without)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ChartCard>
  )
}
