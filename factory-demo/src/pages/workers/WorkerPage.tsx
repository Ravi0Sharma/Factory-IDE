// Agent page (/factory/:alias/workers/:id): icon, name and the tabs Config, Prompt and Automations in a 720 px column.
import { CalendarClock, Ellipsis, Save } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { useFake } from '@/api/client'
import { Menu, MenuItem } from '@/components/menu'
import { Button, Empty, IconButton, LoadingState, Skeleton } from '@/components/ui'
import { SourceMark } from '@/components/run'
import { agentPrompt } from '@/data/definitionFiles'
import { PRODUCT, agents, automations, factory, mcpServers, runners } from '@/data/factory'
import type { Agent } from '@/data/types'
import { relativeTime } from '@/lib/format'
import { useQueryParam } from '@/lib/url'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { DefaultBadge, FakeInput, FakeSelect, Field, PageTabs, Tags, fieldHelp } from '@/pages/factorySettings/fields'
import { AgentIcon } from './AgentIcon'
import { RichText } from './RichText'

type Tab = 'config' | 'prompt' | 'automations'

// MCP servers that come with a connected integration are managed for you and cannot be removed here.
const managedMcps: Record<string, string[]> = { foreman: ['linear'], triage: ['linear'] }

function ConfigTab({ a }: { a: Agent }) {
  const runner = runners.find((r) => r.name === a.runner)
  const mcps = [
    ...(managedMcps[a.id] ?? []).map((id) => ({ key: id, removable: false, name: <>{mcpServers.find((m) => m.id === id)?.name} <span className="text-fg-muted">({PRODUCT} managed)</span></> })),
    ...a.mcps.map((id) => ({ key: id, name: mcpServers.find((m) => m.id === id)?.name ?? id })),
  ]
  return (
    <div className="space-y-8">
      <Field label="Description"><FakeInput multiline rows={3} value={a.description} /></Field>
      <section className="space-y-5">
        <div>
          <h2 className="text-lg font-semibold">Resources</h2>
          <p className="text-sm text-fg-2">What the worker can reach and where it runs. Values marked Default come from the <Link to={paths.factorySettings('worker-defaults')} className="text-accent-600 hover:underline">worker defaults</Link>.</p>
        </div>
        <Field label="MCPs" help="Tool servers the worker can call, such as Sentry for error lookups."><Tags label="MCP" items={mcps} /></Field>
        <Field label="Secrets" help="Environment variables injected into the sandbox. Only the names are visible."><Tags label="secret" items={a.secrets.map((s) => ({ key: s, name: <span className="font-mono text-xs">{s}</span> }))} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Harness" help={fieldHelp.harness}><FakeSelect value={a.harness} badge={<DefaultBadge />} /></Field>
          <Field label="Model" help={fieldHelp.model} hint={<Link to={paths.settings('billing')} className="text-accent-600 hover:underline">See available models</Link>}>
            <FakeSelect value={a.model} badge={a.model === factory.default_model ? <DefaultBadge /> : undefined} />
          </Field>
          <Field label="Host" help={fieldHelp.host}><FakeSelect value={a.host} badge={<DefaultBadge />} /></Field>
          <Field label="Runner" help={fieldHelp.runner} hint={runner?.shape}><FakeSelect value={a.runner} badge={runner?.isDefault ? <DefaultBadge /> : undefined} /></Field>
        </div>
      </section>
    </div>
  )
}

function AutomationsTab({ a }: { a: Agent }) {
  const list = automations.filter((x) => x.agent === a.id)
  if (!list.length) {
    return (
      <div className="grid place-items-center rounded-lg bg-surface px-6 py-14 text-center">
        <p className="text-md font-semibold">No automations use {a.name}</p>
        <p className="mt-1 text-sm text-fg-2">This worker only runs when the blueprint hands it work.</p>
        <Link to={paths.automations} className="mt-3 text-sm font-medium text-accent-600 hover:underline">View automations</Link>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {list.map((x) => (
        <Link key={x.id} to={paths.automation(x.id)} className="flex items-center gap-3 rounded-lg border border-line p-4 hover:bg-surface">
          <span className="grid size-8 place-items-center rounded bg-surface-2">{x.trigger.provider === 'schedule' ? <CalendarClock className="size-4 text-fg-2" /> : <SourceMark source={x.trigger.provider} className="size-4" />}</span>
          <span className="min-w-0 flex-1"><span className="block font-medium">{x.name}</span><span className="block truncate text-sm text-fg-2">{x.trigger.summary}</span></span>
          <span className="text-xs text-fg-muted">Last run {relativeTime(x.last_run)}</span>
        </Link>
      ))}
    </div>
  )
}

export default function WorkerPage() {
  const { workerId } = useParams()
  const [tab, setTab] = useQueryParam('tab', 'config')
  const { data: a, isLoading, error } = useFake(['worker', workerId], () => {
    const found = agents.find((x) => x.id === workerId)
    if (!found) throw new Error(`There is no worker called “${workerId}”.`)
    return found
  })
  const name = a?.name ?? 'Worker'
  return (
    <Page title={name} crumbs={[{ label: 'Workers', to: paths.workers }, { label: name }]} actions={
      <>
        <Menu label="Worker actions" placement="bottom end" trigger={<IconButton label="More actions"><Ellipsis className="size-4" /></IconButton>}>
          <MenuItem viewOnly>Duplicate worker</MenuItem>
          <MenuItem viewOnly>Delete worker</MenuItem>
        </Menu>
        <Button viewOnly variant="primary" icon={<Save className="size-4" />}>Save</Button>
      </>
    }>
      <div className="mx-auto w-full max-w-[720px] px-6 pt-4 pb-16">
        <LoadingState loading={isLoading} error={error} skeleton={<div className="space-y-4"><Skeleton className="size-12" /><Skeleton className="h-6 w-40" /><Skeleton className="h-64" /></div>}>
          {a ? (
            <>
              <AgentIcon id={a.id} size={48} />
              <h1 className="mt-3 text-xl font-semibold">{a.name}</h1>
              <div className="mt-4">
                <PageTabs<Tab> label="Worker sections" value={(['config', 'prompt', 'automations'].includes(tab) ? tab : 'config') as Tab} onChange={setTab}
                  tabs={[{ id: 'config', label: 'Config' }, { id: 'prompt', label: 'Prompt' }, { id: 'automations', label: 'Automations' }]} />
              </div>
              <div className="pt-6">
                {tab === 'prompt' ? <RichText label={`${a.name} prompt`} source={agentPrompt(a.id)} />
                  : tab === 'automations' ? <AutomationsTab a={a} />
                  : <ConfigTab a={a} />}
              </div>
            </>
          ) : <Empty title="Worker not found" />}
        </LoadingState>
      </div>
    </Page>
  )
}
