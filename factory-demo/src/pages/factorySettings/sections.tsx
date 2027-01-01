// Factory settings sections: General info, Worker defaults, Scorer defaults, Factory integrations and Runners.
import { ChevronRight, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { Link } from 'react-router'
import { Button, HelpTip, IconButton, Pill } from '@/components/ui'
import { integrationGroups, integrations } from '@/data/b-settings'
import { agent, factory, mcpServers, runners } from '@/data/factory'
import { person } from '@/data/people'
import { formatDate } from '@/lib/format'
import { paths } from '@/shell/paths'
import { Choices, CopyValue, DefaultBadge, FakeInput, FakeSelect, Field, SettingsCard, Tags, fieldHelp } from './fields'
import { ProviderIcon } from './ProviderIcon'

const card = 'bg-surface'

export function GeneralInfo() {
  const creator = person(factory.created_by)
  return (
    <div className="space-y-4">
      <SettingsCard className={card} title="Factory">
        <div className="space-y-4">
          <Field label="Factory name" hint={<>Created by {creator.name} on {formatDate(factory.created_at)}</>}><FakeInput value={factory.name} /></Field>
          <Field label="Factory UID" help="A stable id for this factory. Use it in the API and in CI scripts; it never changes, even if you rename the factory.">
            <div className="flex h-9 items-center rounded border border-line bg-page px-3"><CopyValue value={factory.uid} /></div>
          </Field>
        </div>
      </SettingsCard>
      <SettingsCard className={card} title="Foreman" description="How the factory’s coordinator shows up in Slack, Linear and GitHub.">
        <div className="space-y-4">
          <Field label="Foreman name" help="The handle people mention to send work to the factory."><FakeInput value={factory.handle} /></Field>
          <Field label="Avatar">
            <div className="flex items-center gap-3">
              <span className="grid size-12 place-items-center rounded-lg bg-neutral-900 text-lg font-semibold text-white dark:bg-neutral-100 dark:text-neutral-900">A</span>
              <Button viewOnly icon={<Upload className="size-4" />}>Upload image</Button>
            </div>
          </Field>
        </div>
      </SettingsCard>
      <SettingsCard className={card} title="Pull request author" description="Whose name appears on pull requests the factory opens.">
        <Choices name="Pull request author" value="worker" options={[
          { id: 'worker', label: 'Worker', description: 'Pull requests come from the factory’s own GitHub app.' },
          { id: 'creator', label: 'Run creator', description: 'Pull requests are opened in the name of the person who started the run.' },
        ]} />
      </SettingsCard>
      <SettingsCard className={card} title="Who can send follow-ups" description="Who may steer a run that is already going.">
        <Choices name="Who can send follow-ups" value="anyone" options={[
          { id: 'anyone', label: 'Anyone with access to the factory' },
          { id: 'creator', label: 'Only the person who started the run' },
        ]} />
      </SettingsCard>
    </div>
  )
}

function ResourceFields({ scorer }: { scorer?: boolean }) {
  const d = agent('implementer')
  const inherited = scorer ? <span>Inherited from <Link to={paths.factorySettings('worker-defaults')} className="text-accent-600 hover:underline">Worker defaults</Link></span> : undefined
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field label="Harness" help={fieldHelp.harness} hint={inherited}><FakeSelect value={d.harness} badge={<DefaultBadge />} /></Field>
      {scorer
        ? <Field label="Model" help="Judges are picked per scorer, so each scorer can use the model that suits its criteria." hint="Chosen per scorer"><FakeSelect placeholder="Set on each scorer" /></Field>
        : <Field label="Default model" help={fieldHelp.model}><FakeSelect value={factory.default_model} /></Field>}
      <Field label="Host" help={fieldHelp.host} hint={inherited}><FakeSelect value="Cloud" /></Field>
      <Field label="Runner" help={fieldHelp.runner} hint={inherited}><FakeSelect value={runners[0].name} badge={<DefaultBadge />} /></Field>
      <Field label="Secrets" help={fieldHelp.secrets} hint={inherited} className="col-span-2">
        <Tags label="secret" items={scorer ? [] : [{ key: 'NPM_READ_TOKEN', name: <span className="font-mono text-xs">NPM_READ_TOKEN</span> }]} add={!scorer} />
      </Field>
      <Field label="MCPs" help={fieldHelp.mcps} hint={inherited} className="col-span-2">
        <Tags label="MCP" items={scorer ? [] : mcpServers.filter((m) => m.id !== 'linear').map((m) => ({ key: m.id, name: m.name }))} add={!scorer} />
      </Field>
    </div>
  )
}

export function WorkerDefaults() {
  return (
    <SettingsCard className={card} title="Worker defaults" description="Every worker starts from these values. A worker can override any of them on its own page.">
      <ResourceFields />
    </SettingsCard>
  )
}

export function ScorerDefaults() {
  return (
    <SettingsCard className={card} title="Scorer defaults" description="Judges run with the same resources as workers unless you change them here. Only the model has to be set per scorer.">
      <ResourceFields scorer />
    </SettingsCard>
  )
}

export function FactoryIntegrations() {
  return (
    <div className="space-y-4">
      {integrationGroups.map((g) => (
        <SettingsCard key={g} className={card} title={g}>
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-page">
            {integrations.filter((i) => i.group === g).map((i) => (
              <li key={i.id}>
                <Link to={paths.integration(i.id)} className="flex items-center gap-3 px-3 py-3 outline-none hover:bg-surface focus-visible:bg-surface">
                  <ProviderIcon id={i.id} className="size-6" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{i.name}</span>
                    <span className="block truncate text-xs text-fg-2">{i.connected ? i.detail : i.description}</span>
                  </span>
                  {i.connected ? <Pill tone="green">Connected</Pill> : <Pill>Set up</Pill>}
                  <ChevronRight className="size-4 text-fg-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </SettingsCard>
      ))}
    </div>
  )
}

export function Runners() {
  return (
    <SettingsCard className={card} title="Runners" description="Machine shapes and setup steps for the sandboxes workers run in."
      actions={<Button viewOnly icon={<Plus className="size-4" />}>New runner</Button>}>
      <ul className="divide-y divide-line rounded-lg border border-line bg-page">
        {runners.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-3 py-3">
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-sm font-medium">{r.name}{r.isDefault && <DefaultBadge />}</span>
              <span className="block text-xs text-fg-2">{r.shape} · {r.description} · <span className="font-mono">runners/{r.id}.yaml</span></span>
            </span>
            <IconButton label={`Edit ${r.name}`} viewOnly><Pencil className="size-4" /></IconButton>
            <IconButton label={`Delete ${r.name}`} viewOnly><Trash2 className="size-4" /></IconButton>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-fg-muted">Need something else?<HelpTip title="Runners">A runner is a YAML file with a machine size and the commands that prepare the sandbox, such as installing dependencies. Workers pick one by name.</HelpTip></p>
    </SettingsCard>
  )
}

