// Factory settings sections: Compute (three working filters), Access (searchable people list) and Danger zone.
import { Check, ChevronDown, Search, UserPlus, X } from 'lucide-react'
import { Button as AriaButton } from 'react-aria-components'
import { Link } from 'react-router'
import { Menu, MenuItem } from '@/components/menu'
import { Avatar, Button, Empty, HelpTip } from '@/components/ui'
import { useOverview } from '@/api/overview'
import { accessRoles, computeQuota, computeRanges, prewarmPools, runnerName, workerName, type ComputeRange, type ComputeUsage } from '@/data/b-settings'
import { agents, runners } from '@/data/factory'
import { people } from '@/data/people'
import { topLevelRuns } from '@/data/runs'
import { cn } from '@/lib/cn'
import { pct, relativeTime } from '@/lib/format'
import { useQueryParam } from '@/lib/url'
import { paths } from '@/shell/paths'
import { AgentIcon } from '@/pages/workers/AgentIcon'
import { FakeSelect, SettingsCard } from './fields'

// Horizontal meter: used part, optional striped reserve (prewarmed sandboxes) and the free rest.
export function Meter({ used, reserve = 0, total, label }: { used: number; reserve?: number; total: number; label: string }) {
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={used} className="flex h-2.5 overflow-hidden rounded-full bg-surface-3">
      <span className="bg-primary" style={{ width: `${(used / total) * 100}%` }} />
      {reserve > 0 && <span className="bg-[repeating-linear-gradient(135deg,var(--fg-muted)_0_2px,transparent_2px_6px)] opacity-70" style={{ width: `${(reserve / total) * 100}%` }} />}
    </div>
  )
}

function FilterMenu({ label, value, options, onChange }: { label: string; value: string; options: { id: string; label: string }[]; onChange: (v: string) => void }) {
  const current = options.find((o) => o.id === value) ?? options[0]
  return (
    <Menu label={label} onAction={onChange} trigger={
      <AriaButton aria-label={`${label}: ${current.label}`} className={cn('inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500', current.id === options[0].id ? 'border-line text-fg-2 hover:bg-surface-2' : 'border-fg bg-primary text-primary-fg')}>
        {current.label}<ChevronDown className="size-3" />
      </AriaButton>
    }>
      {options.map((o) => <MenuItem key={o.id} id={o.id} icon={o.id === current.id ? <Check /> : <span />}>{o.label}</MenuItem>)}
    </Menu>
  )
}

const runFor = (title: string) => topLevelRuns.find((r) => r.title === title || r.title.startsWith(title.split(':')[0]))

export function Compute() {
  const [range, setRange] = useQueryParam('range', '24h')
  const [runner, setRunner] = useQueryParam('runner', 'all')
  const [worker, setWorker] = useQueryParam('worker', 'all')
  const usage = useOverview<ComputeUsage>('settings.compute', { runner: runner === 'all' ? null : runner, worker: worker === 'all' ? null : worker }).data ?? { list: [], vcpu: 0, memoryGb: 0 }
  const r = (computeRanges.find((x) => x.id === range) ?? computeRanges[1]).id as ComputeRange
  const pools = prewarmPools.filter((p) => runner === 'all' || p.runner === runner)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <FilterMenu label="Time range" value={r} onChange={setRange} options={computeRanges} />
        <FilterMenu label="Runner" value={runner} onChange={setRunner} options={[{ id: 'all', label: 'All runners' }, ...runners.map((x) => ({ id: x.id, label: x.name }))]} />
        <FilterMenu label="Worker" value={worker} onChange={setWorker} options={[{ id: 'all', label: 'All workers' }, ...agents.map((a) => ({ id: a.id, label: a.name }))]} />
      </div>
      <SettingsCard className="bg-surface" title="Usage now" description="Resources held by sandboxes that are running at this moment.">
        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="text-sm text-fg-2">CPU</p>
            <p className="mb-2"><span className="text-display-xs font-semibold tabular-nums">{usage.vcpu}</span> <span className="text-sm text-fg-2">of {computeQuota.vcpu} vCPU</span></p>
            <Meter used={usage.vcpu} total={computeQuota.vcpu} label="CPU in use" />
          </div>
          <div>
            <p className="text-sm text-fg-2">Memory</p>
            <p className="mb-2"><span className="text-display-xs font-semibold tabular-nums">{usage.memoryGb}</span> <span className="text-sm text-fg-2">of {computeQuota.memoryGb} GB</span></p>
            <Meter used={usage.memoryGb} total={computeQuota.memoryGb} label="Memory in use" />
          </div>
        </div>
      </SettingsCard>
      <SettingsCard className="bg-surface" title={`Active agents · ${usage.list.length}`}>
        {usage.list.length ? (
          <ul className="divide-y divide-line rounded-lg border border-line bg-page">
            {usage.list.map((s) => {
              const run = runFor(s.runTitle)
              return (
                <li key={s.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                  <AgentIcon id={s.worker} size={24} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{run ? <Link to={paths.run(run.run_id)} className="hover:underline">{s.runTitle}</Link> : s.runTitle}</span>
                    <span className="block text-xs text-fg-2">{workerName(s.worker)} · {runnerName(s.runner)} · started {relativeTime(s.startedAt)}</span>
                  </span>
                  <span className="text-xs tabular-nums text-fg-2">{s.vcpu} vCPU · {s.memoryGb} GB</span>
                </li>
              )
            })}
          </ul>
        ) : <Empty className="py-8" title="No active agents" text="Nothing matches these filters right now." />}
      </SettingsCard>
      <SettingsCard className="bg-surface" title={<span className="inline-flex items-center gap-1.5">Prewarmed sandboxes<HelpTip title="Prewarmed sandboxes">Ready machines kept waiting so a new run starts in seconds instead of minutes. Utilization is how often a warm sandbox was picked up before it expired.</HelpTip></span>}>
        <ul className="space-y-3">
          {pools.map((p) => (
            <li key={p.runner} className="rounded-lg border border-line bg-page p-3 text-sm">
              <div className="mb-2 flex items-center justify-between"><span className="font-medium">{runnerName(p.runner)}</span><span className="text-fg-2">{p.warm} warm · {pct(p.utilization[r])} utilization</span></div>
              <Meter used={p.utilization[r] * 100} total={100} label={`${runnerName(p.runner)} utilization`} />
            </li>
          ))}
        </ul>
      </SettingsCard>
    </div>
  )
}

export function Access() {
  const [q, setQ] = useQueryParam('q', '')
  const list = people.filter((p) => !q || `${p.name} ${p.email} ${accessRoles[p.id]}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <SettingsCard className="bg-surface" title="Access" description="People on the team who can see and use this factory." actions={<Button viewOnly icon={<UserPlus className="size-4" />}>Invite</Button>}>
      <label className="mb-3 flex h-9 items-center gap-1.5 rounded border border-line-field bg-page px-2 focus-within:ring-2 focus-within:ring-accent-500">
        <Search className="size-4 text-fg-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" aria-label="Search people" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted" />
        {q && <button aria-label="Clear search" onClick={() => setQ(null)} className="text-fg-muted hover:text-fg"><X className="size-3.5" /></button>}
      </label>
      {list.length ? (
        <ul className="divide-y divide-line rounded-lg border border-line bg-page">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
              <Avatar name={p.name} color={p.color} size={28} />
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{p.name}</span><span className="block truncate text-xs text-fg-2">{p.email}</span></span>
              <FakeSelect value={accessRoles[p.id]} className="w-36" />
            </li>
          ))}
        </ul>
      ) : <Empty className="py-8" title="No people found" text={`Nobody matches “${q}”.`} />}
    </SettingsCard>
  )
}

export function DangerZone() {
  return (
    <section className="rounded-lg border border-red-300 bg-surface p-5 dark:border-red-900">
      <h2 className="text-md font-semibold text-red-700 dark:text-red-400">Danger zone</h2>
      <div className="mt-3 flex items-center gap-4">
        <p className="flex-1 text-sm text-fg-2">Deleting the factory stops its automations and removes its runs, scorers and benchmarks. The Git repository with its definition is left untouched.</p>
        <Button viewOnly className="border-red-300 text-red-700 dark:border-red-900 dark:text-red-400">Delete Factory</Button>
      </div>
    </section>
  )
}
