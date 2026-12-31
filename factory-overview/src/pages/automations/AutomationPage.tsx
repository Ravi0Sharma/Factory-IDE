// Automation page (/factory/:alias/automations/:id): name, Active pill, Pause, tabs Settings and Runs.
import { Ellipsis, Filter, Pause, Play, Plus, Save, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useFake } from '@/api/client'
import { Menu, MenuItem } from '@/components/menu'
import { Button, Empty, IconButton, LoadingState, Pill, Skeleton, ViewOnly } from '@/components/ui'
import { automationPrompt } from '@/data/definitionFiles'
import { agent, automations, stages } from '@/data/factory'
import { topLevelRuns } from '@/data/runs'
import { totalCost, type Automation } from '@/data/types'
import { clockNow } from '@/lib/clock'
import { duration, formatDateTime, usd } from '@/lib/format'
import { useQueryParam } from '@/lib/url'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { FakeInput, FakeSelect, Field, PageTabs } from '@/pages/factorySettings/fields'
import { AgentIcon } from '@/pages/workers/AgentIcon'
import { TriggerIcon } from './TriggerIcon'

// A selector inside a trigger sentence.
function Chip({ children }: { children: ReactNode }) {
  return (
    <ViewOnly className="inline-flex">
      <span className="inline-flex h-8 items-center gap-1 rounded border border-line-field bg-page px-2.5 text-sm font-medium">{children}</span>
    </ViewOnly>
  )
}
const Word = ({ children }: { children: ReactNode }) => <span className="text-sm text-fg-2">{children}</span>

// Next weekly run (Mondays 15:00 UTC) after the factory clock.
function nextMondayAt15(now = clockNow()) {
  const d = new Date(now)
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 15, 0))
  while (target.getUTCDay() !== 1 || target.getTime() <= now) target.setUTCDate(target.getUTCDate() + 1)
  return target.getTime()
}

function TriggerSentence({ a }: { a: Automation }) {
  switch (a.trigger.provider) {
    case 'slack':
      return <><Word>When</Word><Chip>the app is mentioned</Chip><Word>in</Word><Chip>#eng-requests</Chip><Word>by</Word><Chip>anyone</Chip></>
    case 'linear':
      return <><Word>When the label</Word><Chip>factory</Chip><Word>is</Word><Chip>added to an issue</Chip><Word>in team</Word><Chip>Engineering</Chip></>
    case 'github':
      return <><Word>When a review is requested from</Word><Chip>agentide-factory</Chip><Word>in</Word><Chip>3 repositories</Chip></>
    case 'schedule':
      return (
        <>
          <Word>Every</Word><Chip>week</Chip><Word>on</Word><Chip>Monday</Chip><Word>at</Word><Chip>3</Chip><Word>:</Word><Chip>00</Chip><Chip>PM</Chip><Chip>UTC</Chip>
        </>
      )
  }
}

function SettingsTab({ a }: { a: Automation }) {
  const stage = stages.find((s) => s.name === a.stage)
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-lg font-semibold">Triggers</h2>
        <p className="mb-3 text-sm text-fg-2">Each line is one event that starts a run.</p>
        <div className="rounded-lg border border-line p-4">
          <div className="flex flex-wrap items-center gap-2">
            <TriggerIcon a={a} />
            <TriggerSentence a={a} />
            <span className="flex-1" />
            <IconButton label="Remove trigger" viewOnly><Trash2 className="size-4" /></IconButton>
          </div>
          {a.trigger.provider === 'schedule' && (
            <p className="mt-3 text-xs text-fg-muted">Next run: {formatDateTime(nextMondayAt15())}</p>
          )}
          <div className="mt-3"><Button viewOnly variant="ghost" icon={<Filter className="size-4" />}>More filters</Button></div>
        </div>
        <div className="mt-3"><Button viewOnly icon={<Plus className="size-4" />}>Add trigger</Button></div>
      </section>
      <section>
        <h2 className="text-lg font-semibold">Stages</h2>
        <p className="mb-3 text-sm text-fg-2">Where in the blueprint the work starts.</p>
        <Field label="Start in"><FakeSelect value={stage?.parent ? `Delivery › ${stage.display_name}` : stage?.display_name ?? a.stage} /></Field>
      </section>
      <section>
        <h2 className="text-lg font-semibold">Worker prompt</h2>
        <p className="mb-3 text-sm text-fg-2">Added to {agent(a.agent).name}’s own prompt for runs from this automation.</p>
        <FakeInput multiline rows={5} value={automationPrompt(a.id)} />
      </section>
    </div>
  )
}

function RunsTab({ a }: { a: Automation }) {
  const navigate = useNavigate()
  const runs = topLevelRuns.filter((r) => r.metadata.automation_id === a.id && r.state !== 'INPROGRESS').slice(0, 50)
  return (
    <div>
      <p className="mb-3 text-sm text-fg-2">Run time and cost cover the run the automation started. Follow-up messages in the same thread are not counted.</p>
      {runs.length ? (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-fg-muted">
            <tr className="border-b border-line">{['Ran on', 'Status', 'Run time', 'Cost'].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.run_id} tabIndex={0} onClick={() => navigate(paths.run(r.run_id))} onKeyDown={(e) => e.key === 'Enter' && navigate(paths.run(r.run_id))}
                className="cursor-pointer border-b border-line hover:bg-surface focus-visible:bg-surface">
                <td className="py-2.5 pr-3">{formatDateTime(r.created_at)}<span className="ml-2 text-fg-muted">{r.title}</span></td>
                <td className="py-2.5 pr-3">{r.state === 'SUCCEEDED' ? <Pill tone="green">Successful</Pill> : r.state === 'FAILED' ? <Pill tone="red">Failed</Pill> : r.state === 'BLOCKED' ? <Pill tone="yellow">Blocked</Pill> : <Pill>Cancelled</Pill>}</td>
                <td className="py-2.5 pr-3 tabular-nums">{duration(r.duration_s)}</td>
                <td className="py-2.5 tabular-nums">{usd(totalCost(r))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <Empty title="No runs yet" text="Runs started by this automation show up here." />}
    </div>
  )
}

export default function AutomationPage() {
  const { automationId } = useParams()
  const [tab, setTab] = useQueryParam('tab', 'settings')
  const { data: a, isLoading, error } = useFake(['automation', automationId], () => {
    const found = automations.find((x) => x.id === automationId)
    if (!found) throw new Error(`There is no automation called “${automationId}”.`)
    return found
  })
  const name = a?.name ?? 'Automation'
  return (
    <Page title={name} crumbs={[{ label: 'Automations', to: paths.automations }, { label: name }]} actions={
      <>
        <Menu label="Automation actions" placement="bottom end" trigger={<IconButton label="More actions"><Ellipsis className="size-4" /></IconButton>}>
          <MenuItem viewOnly>Duplicate</MenuItem>
          <MenuItem viewOnly>Delete</MenuItem>
        </Menu>
        <IconButton label="Run now" viewOnly><Play className="size-4" /></IconButton>
        <Button viewOnly variant="primary" icon={<Save className="size-4" />}>Save</Button>
      </>
    }>
      <div className="mx-auto w-full max-w-[720px] px-6 pt-4 pb-16">
        <LoadingState loading={isLoading} error={error} skeleton={<div className="space-y-4"><Skeleton className="h-8 w-60" /><Skeleton className="h-64" /></div>}>
          {a && (
            <>
              <div className="flex items-center gap-3">
                <AgentIcon id={a.agent} size={36} />
                <h1 className="text-xl font-semibold">{a.name}</h1>
                <Pill tone="green">Active</Pill>
                <span className="flex-1" />
                <Button viewOnly icon={<Pause className="size-4" />}>Pause</Button>
              </div>
              <div className="mt-5">
                <PageTabs label="Automation sections" value={tab === 'runs' ? 'runs' : 'settings'} onChange={setTab} tabs={[{ id: 'settings', label: 'Settings' }, { id: 'runs', label: 'Runs' }]} />
              </div>
              <div className="pt-6">{tab === 'runs' ? <RunsTab a={a} /> : <SettingsTab a={a} />}</div>
            </>
          )}
        </LoadingState>
      </div>
    </Page>
  )
}
