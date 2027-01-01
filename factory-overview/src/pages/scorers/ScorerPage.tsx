// Scorer page (/factory/:alias/scorers/:id): tabs Details (cost, 30-day chart, judged runs) and Config (seven sections).
import { RotateCcw, Save, Settings2, Trash2, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useFake } from '@/api/client'
import { useOverview } from '@/api/overview'
import { Button, Empty, IconButton, LoadingState, Pill, Segmented, Skeleton, Toggle } from '@/components/ui'
import { scoreOf } from '@/data/a-runExtras'
import { scorerInstructions } from '@/data/definitionFiles'
import { agent, agents, runners } from '@/data/factory'
import { clockToday } from '@/data/metrics'
import { scorerById, type Scorer, type ScorerView } from '@/data/scorers'
import { totalCost, type AgentId } from '@/data/types'
import { duration, formatDateTime, usd } from '@/lib/format'
import { useQueryParam } from '@/lib/url'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { FakeInput, FakeSelect, FakeSlider, Field, PageTabs, Tags, fieldHelp } from '@/pages/factorySettings/fields'
import { MetricChart, chartColors } from '@/pages/metrics/Chart'
import { AgentIcon } from '@/pages/workers/AgentIcon'

function DetailsTab({ s }: { s: Scorer }) {
  const navigate = useNavigate()
  const [metric, setMetric] = useQueryParam('chart', 'pass')
  const [agentFilter, setAgentFilter] = useState<AgentId[]>([s.agent])
  const view = useOverview<ScorerView>('scorers.view', { id: s.id, today: clockToday(), days: 30 }).data
  const daily = view?.daily ?? []
  const rows = useMemo(() => (view?.judges ?? []).map(({ judge, sub }) => ({ judge, score: scoreOf(judge), sub: sub ?? undefined })), [view])
  const visible = rows.filter((r) => !agentFilter.length || agentFilter.includes(r.judge.executor))
  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-line p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm text-fg-2">Total cost</p>
            <p className="text-display-xs font-semibold tabular-nums">{usd(s.totalCost)}</p>
          </div>
          <Segmented label="Chart" style="soft" value={metric === 'cost' ? 'cost' : 'pass'} onChange={setMetric}
            options={[{ value: 'pass', label: 'Pass rate' }, { value: 'cost', label: 'Daily cost' }]} />
        </div>
        <p className="mt-1 mb-3 text-xs text-fg-muted">Last 30 days. Dotted segments join days without scored runs.</p>
        {metric === 'cost'
          ? <MetricChart kind="line-dots" gapsDotted legend={false} height={200} data={daily} format={(v) => usd(v)} axisFormat={(v) => usd(v)} series={[{ key: 'cost', label: 'Daily cost', color: chartColors.first }]} />
          : <MetricChart kind="line-dots" gapsDotted legend={false} height={200} data={daily} yDomain={[0, 1]} format={(v) => `${Math.round(v * 100)}%`} series={[{ key: 'passRate', label: 'Pass rate', color: chartColors.good }]} />}
      </div>
      <div>
        <div className="mb-3 flex items-center gap-2">
          {agentFilter.map((id) => (
            <span key={id} className="inline-flex h-7 items-center gap-1.5 rounded border border-line bg-surface px-2 text-sm">
              <AgentIcon id={agent(id).id} size={16} />{agent(id).name}
              <button aria-label={`Remove ${agent(id).name}`} onClick={() => setAgentFilter((l) => l.filter((x) => x !== id))} className="text-fg-muted hover:text-fg"><X className="size-3.5" /></button>
            </span>
          ))}
          {agentFilter.length > 0
            ? <button onClick={() => setAgentFilter([])} className="text-sm text-fg-2 hover:text-fg">Clear selection</button>
            : <button onClick={() => setAgentFilter([s.agent])} className="text-sm text-accent-600 hover:underline">Show {agent(s.agent).name} only</button>}
          <span className="flex-1" />
          <span className="text-xs text-fg-muted">{visible.length} runs</span>
        </div>
        {visible.length ? (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-fg-muted">
              <tr className="border-b border-line">{['Run', 'Result', 'Score', 'Classification', 'Run time', 'Cost'].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {visible.map(({ judge, score, sub }) => {
                const open = () => sub && navigate(`${paths.run(sub.run_id)}&panel=scores`)
                return (
                  <tr key={judge.run_id} tabIndex={0} onClick={open} onKeyDown={(e) => e.key === 'Enter' && open()} className="cursor-pointer border-b border-line hover:bg-surface focus-visible:bg-surface">
                    <td className="py-2.5 pr-3">
                      <span className="block">{formatDateTime(judge.created_at)}</span>
                      <span className="inline-flex items-center gap-1 text-xs text-fg-muted"><AgentIcon id={judge.executor} size={14} />{agent(judge.executor).name}</span>
                    </td>
                    <td className="py-2.5 pr-3">{score?.pass ? <Pill tone="green">Pass</Pill> : <Pill tone="red">Fail</Pill>}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{score?.pass ? '1' : '0'}</td>
                    <td className="py-2.5 pr-3 font-mono text-xs">{score?.classification}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{duration(judge.duration_s)}</td>
                    <td className="py-2.5 tabular-nums">{usd(totalCost(judge))}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : <Empty title="No scored runs" text="Pick an agent to see the runs this scorer judged." />}
      </div>
    </div>
  )
}

function Step({ n, title, description, children }: { n: number; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex gap-4">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-semibold">{n}</span>
      <div className="min-w-0 flex-1 space-y-3">
        <div><h2 className="text-md font-semibold">{title}</h2>{description && <p className="text-sm text-fg-2">{description}</p>}</div>
        {children}
      </div>
    </section>
  )
}

const inherited = <span>Inherited from <Link to={paths.factorySettings('scorer-defaults')} className="text-accent-600 hover:underline">Scorer defaults</Link></span>

function ConfigTab({ s }: { s: Scorer }) {
  return (
    <div className="space-y-8">
      <Step n={1} title="Scope" description="Which workers' runs this scorer judges.">
        <FakeSelect value="Specific workers" />
        <ul className="divide-y divide-line rounded-lg border border-line">
          {agents.filter((a) => a.id === s.agent).map((a) => (
            <li key={a.id} className="flex items-center gap-2 px-3 py-2 text-sm"><AgentIcon id={a.id} size={20} />{a.name}<span className="flex-1" /><IconButton label={`Remove ${a.name}`} viewOnly className="size-6"><X className="size-3.5" /></IconButton></li>
          ))}
        </ul>
      </Step>
      <Step n={2} title="Judge instructions" description="What the judge reads and how it decides.">
        <FakeInput multiline rows={6} value={scorerInstructions(s.id)} />
      </Step>
      <Step n={3} title="Classifications" description="The labels the judge can give, and the score each is worth.">
        <div className="space-y-2">
          {s.labels.map((l) => (
            <div key={l.value} className={`flex items-start gap-3 rounded-lg border p-3 ${l.score ? 'border-green-200 bg-green-50 dark:border-green-900 dark:bg-green-950/30' : 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30'}`}>
              <span className={`grid size-6 shrink-0 place-items-center rounded text-xs font-bold text-white ${l.score ? 'bg-green-600' : 'bg-red-600'}`}>{l.score}</span>
              <div className="min-w-0"><p className="font-mono text-sm font-semibold">{l.value}</p><p className="text-sm text-fg-2">{l.description}</p></div>
            </div>
          ))}
        </div>
      </Step>
      <Step n={4} title="Judge resources" description="Where and with what the judge runs.">
        <div className="flex gap-2"><Button viewOnly icon={<Settings2 className="size-4" />}>Customize</Button><Button viewOnly variant="ghost" icon={<RotateCcw className="size-4" />}>Reset to default</Button></div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Harness" help={fieldHelp.harness} hint={inherited}><FakeSelect value={agent('foreman').harness} /></Field>
          {/* Quirk kept from the original: the scorer file names a model, but the field shows empty. */}
          <Field label="Model" help={fieldHelp.model} hint={<span>Must be chosen per scorer</span>}><FakeSelect placeholder="Select a model" /></Field>
          <Field label="Runner" help={fieldHelp.runner} hint={inherited}><FakeSelect value={runners[0].name} /></Field>
          <Field label="Secrets" help={fieldHelp.secrets} hint={inherited}><Tags label="secret" items={[]} add={false} /></Field>
          <Field label="MCPs" help={fieldHelp.mcps} hint={inherited} className="col-span-2"><Tags label="MCP" items={[]} add={false} /></Field>
        </div>
      </Step>
      <Step n={5} title="Pass threshold" description="Runs scoring at or above this count as passed.">
        <FakeSlider label="Pass threshold" value={s.passThreshold} min={0} max={1} format={(v) => v.toFixed(1)} />
      </Step>
      <Step n={6} title="Sample rate" description="Share of eligible runs the judge looks at.">
        <FakeSlider label="Sample rate" value={s.sampleRate * 100} min={0} max={100} format={(v) => `${Math.round(v)}%`} />
      </Step>
      <Step n={7} title="Self-improvement">
        <div className="flex items-start gap-4 rounded-lg bg-surface-2 p-4">
          <div className="flex-1 text-sm">
            <p className="font-medium">Learn from failures</p>
            <p className="text-fg-2">When this scorer keeps failing runs for the same reason, the factory studies them and suggests a change to the worker’s prompt for you to review.</p>
          </div>
          <Toggle checked={s.selfImprovement} label="Self-improvement" />
        </div>
      </Step>
    </div>
  )
}

export default function ScorerPage() {
  const { scorerId } = useParams()
  const [tab, setTab] = useQueryParam('tab', 'details')
  const { data: s, isLoading, error } = useFake(['scorer', scorerId], () => {
    const found = scorerById(scorerId ?? '')
    if (!found) throw new Error(`There is no scorer called “${scorerId}”.`)
    return found
  })
  const name = s?.name ?? 'Scorer'
  return (
    <Page title={name} crumbs={[{ label: 'Scorers', to: paths.scorers }, { label: name }]} actions={
      <>
        <IconButton label="Delete scorer" viewOnly><Trash2 className="size-4" /></IconButton>
        <Button viewOnly variant="primary" icon={<Save className="size-4" />}>Save</Button>
      </>
    }>
      <div className="mx-auto w-full max-w-[880px] px-6 pt-4 pb-16">
        <LoadingState loading={isLoading} error={error} skeleton={<div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-72" /></div>}>
          {s && (
            <>
              <h1 className="font-mono text-xl font-semibold">{s.name}</h1>
              <p className="text-sm text-fg-2">{s.description}</p>
              <div className="mt-5"><PageTabs label="Scorer sections" value={tab === 'config' ? 'config' : 'details'} onChange={setTab} tabs={[{ id: 'details', label: 'Details' }, { id: 'config', label: 'Config' }]} /></div>
              <div className="pt-6">{tab === 'config' ? <ConfigTab s={s} /> : <DetailsTab s={s} />}</div>
            </>
          )}
        </LoadingState>
      </div>
    </Page>
  )
}
