// Team configs: /mcps (MCPs and apps), /agent-harnesses and /secrets. Search and filter live in the URL.
import { Check, KeyRound, ListFilter, Lock, Plus, Search, Server, Trash2, X } from 'lucide-react'
import { useLocation } from 'react-router'
import { Menu, MenuItem } from '@/components/menu'
import { Avatar, Button, Empty, HelpTip, IconButton, Pill } from '@/components/ui'
import { findSection, harnessKeys, teamPages } from '@/data/b-settings'
import { mcpServers, secrets } from '@/data/factory'
import { person } from '@/data/people'
import { formatDate } from '@/lib/format'
import { useQueryParam } from '@/lib/url'
import { FakeSelect, Field, SettingsCard } from '@/pages/factorySettings/fields'
import { ProviderIcon } from '@/pages/factorySettings/ProviderIcon'
import { SettingsPage } from './parts'

const mcpFilters = [{ id: 'all', label: 'All' }, { id: 'apps', label: 'Managed apps' }, { id: 'custom', label: 'Custom servers' }]

function SearchBox({ placeholder }: { placeholder: string }) {
  const [q, setQ] = useQueryParam('q', '')
  return (
    <label className="flex h-9 flex-1 items-center gap-1.5 rounded border border-line-field bg-page px-2 focus-within:ring-2 focus-within:ring-accent-500">
      <Search className="size-4 text-fg-muted" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted" />
      {q && <button aria-label="Clear search" onClick={() => setQ(null)} className="text-fg-muted hover:text-fg"><X className="size-3.5" /></button>}
    </label>
  )
}

function Mcps() {
  const [q] = useQueryParam('q', '')
  const [filter, setFilter] = useQueryParam('filter', 'all')
  const list = mcpServers.filter((m) => (filter === 'all' || (filter === 'apps') === m.managed) && (!q || `${m.name} ${m.description}`.toLowerCase().includes(q.toLowerCase())))
  return (
    <>
      <div className="flex items-center gap-2">
        <SearchBox placeholder="Search MCPs and apps" />
        <Menu label="Filter MCPs" placement="bottom end" onAction={setFilter} trigger={<IconButton label="Filter" active={filter !== 'all'}><ListFilter className="size-4" /></IconButton>}>
          {mcpFilters.map((f) => <MenuItem key={f.id} id={f.id} icon={f.id === filter ? <Check /> : <span />}>{f.label}</MenuItem>)}
        </Menu>
      </div>
      {list.length ? (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {list.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-4 py-3">
              {m.id === 'linear' ? <ProviderIcon id="linear" className="size-7" /> : <span className="grid size-7 place-items-center rounded bg-surface-2 text-fg-2"><Server className="size-4" /></span>}
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{m.name}</span><span className="block truncate text-xs text-fg-2">{m.description}</span></span>
              <Pill tone={m.managed ? 'blue' : 'neutral'}>{m.managed ? 'App' : 'Custom'}</Pill>
              <IconButton label={`Remove ${m.name}`} viewOnly><Trash2 className="size-4" /></IconButton>
            </li>
          ))}
        </ul>
      ) : <Empty title="No MCPs found" text="Try another search or filter." />}
    </>
  )
}

function Harnesses() {
  const providerSecrets = secrets.filter((s) => s.type === 'Provider secret')
  return (
    <>
      <SettingsCard title="Default keys" description="The provider key each harness uses when a worker does not name its own.">
        <div className="space-y-4">
          {harnessKeys.map((h) => (
            <Field key={h.harness} label={h.harness} hint={h.provider}>
              <FakeSelect icon={<KeyRound className="size-4 text-fg-muted" />} value={h.secret ? <span className="font-mono text-xs">{h.secret}</span> : undefined} placeholder="Use included credits" />
            </Field>
          ))}
        </div>
      </SettingsCard>
      <SettingsCard title={<span className="inline-flex items-center gap-1.5">Provider secrets<HelpTip title="Provider secrets">API keys for model providers. With your own key, model usage is billed by the provider instead of drawn from team credits.</HelpTip></span>}
        actions={<Button viewOnly icon={<Plus className="size-4" />}>Add</Button>}>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {providerSecrets.map((s) => (
            <li key={s.name} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <Lock className="size-4 text-fg-muted" /><span className="flex-1 font-mono text-xs">{s.name}</span>
              <span className="text-xs text-fg-2">Added {formatDate(s.createdAt)}</span>
            </li>
          ))}
        </ul>
      </SettingsCard>
    </>
  )
}

function Secrets() {
  const [q] = useQueryParam('q', '')
  const list = secrets.filter((s) => !q || `${s.name} ${s.type}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <p className="text-sm text-fg-2">Values are encrypted and never shown again after they are saved. Workers receive them as environment variables.</p>
      <SearchBox placeholder="Search secrets" />
      {list.length ? (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-fg-muted"><tr className="border-b border-line">{['Name', 'Type', 'Created by', 'Created', ''].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {list.map((s) => {
              const p = person(s.createdBy)
              return (
                <tr key={s.name} className="border-b border-line">
                  <td className="py-2.5 pr-3 font-mono text-xs font-medium">{s.name}</td>
                  <td className="py-2.5 pr-3"><Pill>{s.type}</Pill></td>
                  <td className="py-2.5 pr-3"><span className="inline-flex items-center gap-1.5"><Avatar name={p.name} color={p.color} size={18} />{p.name}</span></td>
                  <td className="py-2.5 pr-3 text-fg-2">{formatDate(s.createdAt)}</td>
                  <td className="py-2.5 text-right"><IconButton label={`Delete ${s.name}`} viewOnly><Trash2 className="size-4" /></IconButton></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : <Empty title="No secrets found" text={`Nothing matches “${q}”.`} />}
    </>
  )
}

const content = { mcps: <Mcps />, 'agent-harnesses': <Harnesses />, secrets: <Secrets /> } as const
const newLabel = { mcps: 'New', 'agent-harnesses': null, secrets: 'New secret' } as const

export default function TeamConfig() {
  const { pathname } = useLocation()
  const page = findSection(teamPages, pathname.replace(/^\//, '').split('/')[0])
  const id = page?.id as keyof typeof content | undefined
  const view = id ? content[id] : undefined
  const label = id ? newLabel[id] : null
  return (
    <SettingsPage title={page?.label ?? 'Team configs'} crumbs={[{ label: 'Settings' }, { label: 'Team configs' }, { label: page?.label ?? 'Not found' }]} notFound={!view}
      actions={label && <Button viewOnly variant="primary" icon={<Plus className="size-4" />}>{label}</Button>}>
      {view}
    </SettingsPage>
  )
}
