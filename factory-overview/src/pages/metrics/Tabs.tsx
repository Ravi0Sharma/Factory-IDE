// The five Metrics tabs. Every number, chart and list is recomputed from the date range and the User/Automation filters.
import { Link } from 'react-router'
import { MergedPill } from '@/components/run'
import { Avatar } from '@/components/ui'
import { PRODUCT, automations, factory } from '@/data/factory'
import {
  agentHourShare, automationShare, backgroundSpend, change, chartPoints, costPerPrByAutomation, costPerPrByUser, mostExpensivePrs,
  spendByHarness, spendByModel, type ChartPoint, type MetricFilters, type Range, type ScorerName, type Totals,
} from '@/data/metrics'
import { person } from '@/data/people'
import { topLevelRuns } from '@/data/runs'
import { usd, usdShort } from '@/lib/format'
import { paths } from '@/shell/paths'
import { BarList, MetricChart, Sparkline, chartColors, palette, type Series } from './Chart'
import { ChartCard, StatCard } from './parts'

export type TabData = { range: Range; filters: MetricFilters; cur: Totals; prev: Totals; points: ChartPoint[]; daily: ChartPoint[]; weeklyPts: ChartPoint[]; weekly: boolean }

// 90-day reference totals that the leaderboards in the spec were read from.
const REF = { total: 7558.94, inference: 5475.77, costPerPr: 17.93 }

const hoursFmt = (h: number) => `${h.toFixed(1)}h`
const minutes = (s: number) => `${Math.round(s / 60)}m`
const cycleFmt = (s: number) => (s >= 3600 ? `${(s / 3600).toFixed(1)}h` : minutes(s))
const pctFmt = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`
const dash = '–'

function NoData({ text }: { text: string }) {
  return <p className="col-span-full rounded-lg bg-surface px-4 py-3 text-sm text-fg-2">{text}</p>
}

// ---------- Spend ----------

export function SpendTab({ d }: { d: TabData }) {
  const { cur, prev } = d
  const empty = cur.total === 0
  const ratio = cur.total / REF.total
  const selectedAutomations = d.filters.automations.length ? automations.filter((a) => d.filters.automations.includes(a.id)) : automations
  const byAutomation = chartPoints(d.range, { users: d.filters.users, automations: [] }, d.weekly ? 'week' : 'day').map((p) => {
    const row: ChartPoint = { date: p.date }
    for (const a of selectedAutomations) row[a.id] = (p.total as number) * automationShare[a.id]
    return row
  })
  const autoSeries: Series[] = selectedAutomations.map((a) => ({ key: a.id, label: a.name, color: palette[automations.indexOf(a)] }))
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <StatCard title="Total spend" value={usdShort(cur.total)} change={change(cur.total, prev.total)} goodWhen="down"
          sub={`vs. ${usdShort(prev.total)} in the previous period`}
          help="Everything the factory cost in this range: model inference, sandbox compute and the platform fee, summed over all runs." />
        <StatCard title="Inference" value={usdShort(cur.inference)} change={change(cur.inference, prev.inference)} goodWhen="down"
          sub={cur.total ? `${pctFmt(cur.inference / cur.total)} of spend` : dash}
          help="What the language models charged for the tokens your workers read and wrote." />
        <StatCard title="Compute" value={usdShort(cur.compute)} change={change(cur.compute, prev.compute)} goodWhen="down"
          sub={cur.total ? `${pctFmt(cur.compute / cur.total)} of spend` : dash}
          help="Time on the cloud runners where workers build, test and run commands." />
        <StatCard title="Platform" value={usdShort(cur.platform)} change={change(cur.platform, prev.platform)} goodWhen="down"
          sub={cur.total ? `${pctFmt(cur.platform / cur.total)} of spend` : dash}
          help={`The ${PRODUCT} fee for orchestration, storage and logs, charged per run.`} />
      </div>
      {empty ? <NoData text="No spend in this range." /> : (
        <div className="grid grid-cols-2 gap-4">
          <ChartCard title="Spend over time" help="Total spend per period, stacked by the automation that started the work.">
            <MetricChart kind="area" data={byAutomation} series={autoSeries} format={(v) => usd(v)} axisFormat={usdShort} weekly={d.weekly} />
          </ChartCard>
          <ChartCard title="Cost components" help="The same spend split into inference, compute and platform.">
            <MetricChart kind="area" data={d.points} weekly={d.weekly} format={(v) => usd(v)} axisFormat={usdShort} series={[
              { key: 'inference', label: 'Inference', color: chartColors.first },
              { key: 'compute', label: 'Compute', color: chartColors.second },
              { key: 'platform', label: 'Platform', color: chartColors.third },
            ]} />
          </ChartCard>
          <ChartCard title="Agent hours" sub={`${(cur.agentSeconds / 3600).toFixed(1)}h total · ${cur.runs ? minutes(cur.agentSeconds / cur.runs) : dash} avg per run`}
            help="Hours workers spent running, per worker. Waiting for a human does not count.">
            <MetricChart kind="area" data={d.points} weekly={d.weekly} format={hoursFmt} axisFormat={(v) => `${Math.round(v)}h`}
              series={agentHourShare.map((a, i) => ({ key: a.key, label: a.name, color: palette[i] }))} />
          </ChartCard>
          <ChartCard title="Spend by model" help="Inference spend per model. Models with very little use are grouped under Other.">
            <BarList format={usdShort} rows={spendByModel.map((m) => ({ name: m.name, value: m.value * (cur.inference / REF.inference) }))} />
          </ChartCard>
          <ChartCard title="Spend by harness" help="Spend per agent harness, the program that drives the model inside the sandbox.">
            <BarList format={usdShort} rows={spendByHarness(PRODUCT).map((m) => ({ name: m.name, value: m.value * ratio }))} />
          </ChartCard>
          <ChartCard title="Background spend" help="Work the factory does on its own: scoring runs, benchmark trials and self-improvement analysis.">
            <BarList format={usdShort} rows={backgroundSpend.map((m) => ({ name: m.name, value: m.value * ratio }))} />
          </ChartCard>
        </div>
      )}
    </div>
  )
}

// ---------- Efficiency ----------

export function EfficiencyTab({ d }: { d: TabData }) {
  const { cur, prev } = d
  const scale = cur.costPerPr ? cur.costPerPr / REF.costPerPr : 0
  const users = costPerPrByUser.filter((u) => !d.filters.users.length || d.filters.users.includes(u.id))
  const autos = costPerPrByAutomation.filter((a) => !d.filters.automations.length || d.filters.automations.includes(a.id))
  const prs = mostExpensivePrs
    .filter((p) => (!d.filters.users.length || d.filters.users.includes(p.owner)) && (!d.filters.automations.length || d.filters.automations.includes(p.automation)))
    .map((p) => ({ ...p, run: topLevelRuns.find((r) => r.artifacts.prs.some((x) => x.number === p.number)) }))
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <StatCard title="Cost per merged PR" value={cur.costPerPr ? usd(cur.costPerPr) : dash} change={change(cur.costPerPr, prev.costPerPr)} goodWhen="down"
          sub={`${cur.merged} merged PRs`} help="Average spend behind each pull request that was merged, including the runs that led up to it." />
        <StatCard title="PRs merged per $1K" value={cur.prsPer1k ? cur.prsPer1k.toFixed(1) : dash} change={change(cur.prsPer1k, prev.prsPer1k)} goodWhen="up"
          sub="Higher is better" help="How many merged pull requests every thousand dollars of spend buys." />
        <StatCard title="Agent hours / merged PR" value={cur.agentHoursPerPr ? hoursFmt(cur.agentHoursPerPr) : dash} change={change(cur.agentHoursPerPr, prev.agentHoursPerPr)} goodWhen="down"
          sub="Across all workers" help="Worker time divided by merged pull requests. Several workers can run at the same time." />
      </div>
      {!cur.merged ? <NoData text="No merged PRs in this range." /> : (
        <div className="grid grid-cols-2 gap-4">
          <ChartCard title="Cost per merged PR" sub="Per week" className="col-span-2" help="Weekly average, weighted by how many pull requests were merged that week.">
            <MetricChart kind="line-dots" data={d.weeklyPts} weekly legend={false} format={(v) => usd(v)} axisFormat={usdShort}
              series={[{ key: 'costPerPr', label: 'Cost per merged PR', color: chartColors.first }]} />
          </ChartCard>
          <ChartCard title="Cost per merged PR by automation" help="Which automation's work is cheapest to bring to a merge.">
            <BarList format={(v) => usd(v)} rows={autos.map((a) => ({ name: a.name, value: a.value * scale }))} empty="No automations selected" />
          </ChartCard>
          <ChartCard title="Cost per merged PR by user" help="Grouped by the person who asked for the work.">
            <BarList format={(v) => usd(v)} rows={users.map((u) => ({ name: person(u.id).name, value: u.value * scale }))} />
          </ChartCard>
          <ChartCard title="Cost per merged PR by factory" help="Compare factories in the team. This team has one.">
            <BarList format={(v) => usd(v)} rows={[{ name: factory.name, value: cur.costPerPr ?? 0 }]} />
          </ChartCard>
          <ChartCard title="Most expensive PRs" className="col-span-2" help="The five merged pull requests with the highest total spend, and what drove the cost.">
            {prs.length ? (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-fg-muted">
                  <tr className="border-b border-line">{['PR', 'Factory', 'Owner', 'Cost', 'Cost driver', 'Status'].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {prs.map((p) => (
                    <tr key={p.number} className="border-b border-line last:border-0">
                      <td className="max-w-64 py-2.5 pr-3">
                        <a href={paths.destination(`pr-${p.number}`)} target="_blank" rel="noreferrer" className="font-medium hover:underline">#{p.number}</a>
                        {p.run && <Link to={paths.run(p.run.run_id)} className="ml-2 truncate text-fg-2 hover:text-fg">{p.run.title}</Link>}
                      </td>
                      <td className="py-2.5 pr-3 text-fg-2">{factory.name}</td>
                      <td className="py-2.5 pr-3"><span className="inline-flex items-center gap-1.5"><Avatar name={person(p.owner).name} color={person(p.owner).color} size={18} />{person(p.owner).name}</span></td>
                      <td className="py-2.5 pr-3 tabular-nums">{usd(p.cost)}</td>
                      <td className="py-2.5 pr-3 text-fg-2">{p.driver}</td>
                      <td className="py-2.5"><MergedPill /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="py-6 text-center text-sm text-fg-muted">No PRs match these filters</p>}
          </ChartCard>
        </div>
      )}
    </div>
  )
}

// ---------- Productivity ----------

export function ProductivityTab({ d }: { d: TabData }) {
  const { cur, prev } = d
  const steps = [
    { name: 'Kickoff to PR opened', value: cur.kickoff, key: 'kickoff', color: chartColors.first },
    { name: 'PR opened to first review', value: cur.firstReview, key: 'firstReview', color: chartColors.second },
    { name: 'First review to merge', value: cur.reviewToMerge, key: 'reviewToMerge', color: chartColors.third },
  ]
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <StatCard title="PRs opened" value={cur.opened} change={change(cur.opened, prev.opened)} goodWhen="up" sub="Drafts included" help="Pull requests the workers opened in this range." />
        <StatCard title="PRs shipped" value={cur.merged} change={change(cur.merged, prev.merged)} goodWhen="up" sub="Merged by a human" help="Pull requests from the factory that a person merged." />
        <StatCard title="PRs abandoned" value={cur.abandoned} change={change(cur.abandoned, prev.abandoned)} goodWhen="down" sub="Closed without merging" help="Pull requests that were closed without being merged, for example when the request was dropped." />
        <StatCard title="Median kickoff to merge" value={cur.medianCycle ? cycleFmt(cur.medianCycle) : dash} change={change(cur.medianCycle, prev.medianCycle)} goodWhen="down"
          sub="Median of the weekly values" help="Time from when a request reached the factory to when its pull request was merged." />
      </div>
      {!cur.opened && !cur.merged ? <NoData text="No pull requests in this range." /> : (
        <div className="grid grid-cols-2 gap-4">
          <ChartCard title="PR throughput" sub="Per day" className="col-span-2" help="Pull requests opened, shipped and abandoned each day.">
            <MetricChart kind="area" data={d.daily} format={(v) => String(Math.round(v))} series={[
              { key: 'opened', label: 'Opened', color: chartColors.first },
              { key: 'shipped', label: 'Shipped', color: chartColors.good },
              { key: 'abandoned', label: 'Abandoned', color: chartColors.bad },
            ]} />
          </ChartCard>
          <ChartCard title="Cycle time (DORA)" help="The path from request to merge, split in three steps. Values are averages weighted by merged PRs.">
            <table className="w-full text-sm">
              <tbody>
                {steps.map((s) => (
                  <tr key={s.key} className="border-b border-line last:border-0">
                    <td className="py-3 pr-3"><span className="inline-flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: s.color }} />{s.name}</span></td>
                    <td className="py-3 pr-3 text-right font-semibold tabular-nums">{s.value !== null ? minutes(s.value) : dash}</td>
                    <td className="w-28 py-3 text-right"><Sparkline values={d.points.map((p) => p[s.key] as number | null)} color={s.color} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-fg-muted">Each mini chart is scaled to its own values, so compare shapes rather than heights.</p>
          </ChartCard>
          <ChartCard title="End-to-end cycle" help="Average time from kickoff to merge per period.">
            <MetricChart kind="line-dots" data={d.points} weekly={d.weekly} legend={false} format={cycleFmt} axisFormat={(v) => `${Math.round(v / 60)}m`}
              series={[{ key: 'cycle', label: 'Kickoff to merge', color: chartColors.first }]} />
          </ChartCard>
          <ChartCard title="Revert rate" className="col-span-2" help="Share of merged pull requests that were later reverted.">
            <MetricChart kind="line-dots" data={d.points} weekly={d.weekly} legend={false} format={(v) => pctFmt(v, 1)} axisFormat={(v) => pctFmt(v)}
              series={[{ key: 'revertRate', label: 'Revert rate', color: chartColors.bad }]} />
          </ChartCard>
        </div>
      )}
    </div>
  )
}

// ---------- Scorers ----------

const scorerColors: Record<ScorerName, string> = { 'pr-quality': chartColors.first, 'tests-run': chartColors.good, 'triage-clarity': chartColors.second }

export function ScorersTab({ d }: { d: TabData }) {
  const { cur, prev } = d
  const names = Object.keys(cur.scorer) as ScorerName[]
  const rated = names.filter((n) => cur.scorer[n].rate !== null)
  const lowest = [...rated].sort((a, b) => cur.scorer[a].rate! - cur.scorer[b].rate!)[0]
  const improving = names.filter((n) => {
    const vals = d.points.map((p) => p[n]).filter((v): v is number => typeof v === 'number')
    return vals.length > 1 && vals[vals.length - 1] > vals[0]
  })
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <StatCard title="Overall pass rate" value={cur.passRate !== null ? pctFmt(cur.passRate) : dash} change={change(cur.passRate, prev.passRate)} goodWhen="up"
          sub="Across all scorers" help="Share of judged runs that met the scorer's pass threshold." />
        <StatCard title="Runs evaluated" value={cur.evaluated} change={change(cur.evaluated, prev.evaluated)} goodWhen="up" sub={`${names.length} scorers`}
          help="How many runs a scorer judged. Scorers can sample only part of the runs." />
        <StatCard title="Lowest scorer" value={lowest ?? dash} sub={lowest ? `${pctFmt(cur.scorer[lowest].rate!)} pass rate` : 'No scores in this range'}
          help="The scorer with the lowest pass rate in this range. A good place to look for improvements." />
        <StatCard title="Improving scorers" value={`${improving.length} of ${names.length}`} sub={improving.length ? improving.join(', ') : 'None rising'}
          help="Scorers whose pass rate is higher at the end of the range than at the start." />
      </div>
      {!cur.evaluated ? <NoData text="No scored runs in this range." /> : (
        <>
          <ChartCard title="Pass rate by scorer" help="Pass rate per period for each scorer.">
            <MetricChart kind="line" data={d.points} weekly={d.weekly} format={(v) => pctFmt(v, 1)} axisFormat={(v) => pctFmt(v)} yDomain={[0, 1]}
              series={names.map((n) => ({ key: n, label: n, color: scorerColors[n] }))} />
          </ChartCard>
          <div className="grid grid-cols-3 gap-4">
            {names.map((n) => (
              <Link key={n} to={paths.scorer(n)} className="block rounded-lg border border-line bg-page p-4 hover:bg-surface">
                <p className="text-sm font-medium">{n}</p>
                <div className="mt-1 flex items-end justify-between gap-2">
                  <div>
                    <p className="text-display-xs font-semibold tabular-nums">{cur.scorer[n].rate !== null ? pctFmt(cur.scorer[n].rate!) : dash}</p>
                    <p className="text-xs text-fg-muted">{cur.scorer[n].n} runs evaluated</p>
                  </div>
                  <Sparkline values={d.points.map((p) => p[n] as number | null)} color={scorerColors[n]} width={120} height={36} />
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// ---------- Autonomy ----------

export function AutonomyTab({ d }: { d: TabData }) {
  const { cur, prev } = d
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <StatCard title="Human touchpoints per merged PR" value={cur.touchpoints !== null ? cur.touchpoints.toFixed(1) : dash}
          change={change(cur.touchpoints, prev.touchpoints)} goodWhen="down" sub="Answers, approvals and review comments"
          help="How often a person had to step in before a pull request was merged. Lower means the factory works more on its own." />
      </div>
      {!cur.merged ? <NoData text="No merged PRs in this range." /> : (
        <ChartCard title="Human touchpoints per merged PR" sub="Per week" help="Weekly average, weighted by merged pull requests.">
          <MetricChart kind="line-dots" data={d.weeklyPts} weekly legend={false} format={(v) => v.toFixed(2)} axisFormat={(v) => v.toFixed(1)}
            series={[{ key: 'touchpoints', label: 'Touchpoints per merged PR', color: chartColors.first }]} />
        </ChartCard>
      )}
    </div>
  )
}
