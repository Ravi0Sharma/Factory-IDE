// Runs header tools: search, sort and filter menus, plus the quick filter pills (spec: Runs → Snabbfilter, Verktyg).
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ArrowUpDown, Bot, Calendar, Check, CircleGauge, Factory, ListFilter, Plug, User, X } from 'lucide-react'
import type { ReactNode } from 'react'
import {
  Autocomplete, Button as AriaButton, Dialog, DialogTrigger, Input, Menu as AriaMenu, MenuSection as AriaSection, MenuTrigger, Popover, SearchField, SubmenuTrigger, useFilter,
} from 'react-aria-components'
import { MenuItem, MenuSeparator, popoverClass } from '@/components/menu'
import { IconButton, Tip } from '@/components/ui'
import { agents, factory } from '@/data/factory'
import { people } from '@/data/people'
import { clockNow } from '@/lib/clock'
import { cn } from '@/lib/cn'
import { AgentIcon, CreatorAvatar } from './components'
import {
  allSourceKeys, hiddenSourceCount, isQuickActive, orderedQuick, sourceOptions, sourceParamFor, statusOptions, toggleQuick, visibleSourceKeys, clearedParams,
  type QuickKey, type RunsParams, type SortKey,
} from './filters'
import type { SetParams } from './useSetParams'


const localDate = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------- Sort ----------

const sortOptions: { key: SortKey; label: string }[] = [
  { key: 'updated', label: 'Updated' }, { key: 'created', label: 'Created' }, { key: 'title', label: 'Title' }, { key: 'worker', label: 'Worker' },
]
export const defaultDir = (s: SortKey) => (s === 'title' || s === 'worker' ? 'asc' : 'desc')

export function SortMenu({ p, set }: { p: RunsParams; set: SetParams }) {
  const dir = p.dir ?? defaultDir(p.sort)
  return (
    <DialogTrigger>
      <Tip content="Sort"><AriaButton aria-label="Sort" className="inline-grid size-8 place-items-center rounded text-fg-2 outline-none hover:bg-surface-2 hover:text-fg data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500"><ArrowUpDown className="size-4" /></AriaButton></Tip>
      <Popover placement="bottom end" offset={4} className={cn(popoverClass, 'w-52')}>
        <Dialog aria-label="Sort runs" className="outline-none">
          <p className="px-2 pt-1 pb-1 text-xs font-medium text-fg-muted">Sort by</p>
          <div role="radiogroup" aria-label="Sort by">
            {sortOptions.map((o) => (
              <button key={o.key} role="radio" aria-checked={p.sort === o.key} onClick={() => set({ sort: o.key === 'updated' ? null : o.key, dir: null })}
                className="flex h-8 w-full items-center gap-2 rounded px-2 text-left hover:bg-surface-2">
                <Check className={cn('size-4', p.sort === o.key ? 'opacity-100' : 'opacity-0')} />{o.label}
              </button>
            ))}
          </div>
          <div className="mt-1 flex gap-1 border-t border-line px-1 pt-1.5">
            {(['asc', 'desc'] as const).map((d) => (
              <button key={d} onClick={() => set({ dir: d === defaultDir(p.sort) ? null : d })} aria-pressed={dir === d}
                className={cn('flex h-7 flex-1 items-center justify-center gap-1 rounded text-xs font-medium', dir === d ? 'bg-surface-3 text-fg' : 'text-fg-2 hover:bg-surface-2')}>
                {d === 'asc' ? <ArrowUpNarrowWide className="size-3.5" /> : <ArrowDownWideNarrow className="size-3.5" />}{d === 'asc' ? 'Ascending' : 'Descending'}
              </button>
            ))}
          </div>
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}

// ---------- Filter ----------

function SubPopover({ children, className }: { children: ReactNode; className?: string }) {
  return <Popover offset={-2} className={cn(popoverClass, 'max-h-96', className)}>{children}</Popover>
}

function SearchableSub({ label, icon, placeholder, options, selected, onChange }: {
  label: string; icon: ReactNode; placeholder: string
  options: { id: string; label: string; icon: ReactNode }[]
  selected: string[]; onChange: (ids: string[]) => void
}) {
  const { contains } = useFilter({ sensitivity: 'base' })
  return (
    <SubmenuTrigger delay={120}>
      <MenuItem icon={icon}>{selected.length ? `${label} · ${selected.length}` : label}</MenuItem>
      <SubPopover className="w-60">
        <Autocomplete filter={contains}>
          <SearchField aria-label={placeholder} autoFocus className="mb-1 border-b border-line px-2 pb-1.5">
            <Input placeholder={placeholder} className="h-7 w-full bg-transparent text-sm outline-none placeholder:text-fg-muted" />
          </SearchField>
          <AriaMenu aria-label={label} selectionMode="multiple" shouldCloseOnSelect={false} selectedKeys={selected} className="outline-none"
            onSelectionChange={(k) => onChange(k === 'all' ? options.map((o) => o.id) : [...k].map(String))}
            renderEmptyState={() => <p className="px-2 py-1.5 text-sm text-fg-muted">No matches</p>}>
            {options.map((o) => <MenuItem key={o.id} id={o.id} textValue={o.label} icon={o.icon}>{o.label}</MenuItem>)}
          </AriaMenu>
        </Autocomplete>
      </SubPopover>
    </SubmenuTrigger>
  )
}

export function FilterMenu({ p, set }: { p: RunsParams; set: SetParams }) {
  const visible = visibleSourceKeys(p.source)
  const hidden = hiddenSourceCount(p.source)
  return (
    <MenuTrigger>
      <IconButton label="Filter"><ListFilter className="size-4" /></IconButton>
      <Popover placement="bottom end" offset={4} className={cn(popoverClass, 'w-56')}>
        <AriaMenu aria-label="Filter runs" className="outline-none">
          <SubmenuTrigger delay={120}>
            <MenuItem icon={<CircleGauge />}>{p.status.length ? `Status · ${p.status.length}` : 'Status'}</MenuItem>
            <SubPopover className="w-48">
              <AriaMenu aria-label="Status" selectionMode="multiple" shouldCloseOnSelect={false} selectedKeys={p.status} className="outline-none"
                onSelectionChange={(k) => { const v = k === 'all' ? [] : [...k].map(String); set({ status: v.length ? v.join(',') : null }) }}>
                {statusOptions.map((o) => <MenuItem key={o.key} id={o.key}>{o.label}</MenuItem>)}
                <MenuItem id="archived">Archived</MenuItem>
              </AriaMenu>
            </SubPopover>
          </SubmenuTrigger>
          <SearchableSub label="Worker" icon={<Bot />} placeholder="Search workers" selected={p.worker}
            options={agents.map((a) => ({ id: a.id, label: a.name, icon: <AgentIcon id={a.id} size={16} /> }))}
            onChange={(ids) => set({ worker: ids.length ? ids.join(',') : null })} />
          <SubmenuTrigger delay={120}>
            <MenuItem icon={<Factory />}>Factory</MenuItem>
            <SubPopover className="w-56">
              <AriaMenu aria-label="Factory" selectionMode="multiple" shouldCloseOnSelect={false} selectedKeys={p.inFactory ? ['agentide'] : []} className="outline-none"
                onSelectionChange={(k) => set({ factory_uid: k !== 'all' && [...k].length ? factory.uid : null })}>
                <MenuItem id="agentide">{factory.name}</MenuItem>
              </AriaMenu>
            </SubPopover>
          </SubmenuTrigger>
          <SubmenuTrigger delay={120}>
            <MenuItem icon={<Plug />}>{hidden ? `Source · ${hidden} hidden` : 'Source'}</MenuItem>
            <SubPopover className="w-64">
              <AriaMenu aria-label="Source" className="outline-none">
                <AriaSection>
                  <MenuItem id="__all" onAction={() => set({ source: 'all' })}>Show all sources</MenuItem>
                  <SubmenuTrigger delay={120}>
                    <MenuItem id="__only">Only…</MenuItem>
                    <SubPopover className="w-60">
                      <AriaMenu aria-label="Only this source" className="outline-none" onAction={(k) => set({ source: String(k) })}>
                        {sourceOptions.map((o) => <MenuItem key={o.key} id={o.key}>{o.label}</MenuItem>)}
                      </AriaMenu>
                    </SubPopover>
                  </SubmenuTrigger>
                </AriaSection>
                <MenuSeparator />
                <AriaSection selectionMode="multiple" shouldCloseOnSelect={false} selectedKeys={visible}
                  onSelectionChange={(k) => set({ source: sourceParamFor(k === 'all' ? allSourceKeys : [...k].map(String)) ?? null })}>
                  {sourceOptions.map((o) => <MenuItem key={o.key} id={o.key}>{o.label}</MenuItem>)}
                </AriaSection>
              </AriaMenu>
            </SubPopover>
          </SubmenuTrigger>
          <SearchableSub label="Creator" icon={<User />} placeholder="Search people" selected={p.creator}
            options={[...people.map((x) => ({ id: x.id, label: x.name, icon: <CreatorAvatar creator={x.id} size={16} /> })), { id: 'foreman', label: 'Foreman', icon: <CreatorAvatar creator="foreman" size={16} /> }]}
            onChange={(ids) => set({ creator: ids.length ? ids.join(',') : null })} />
          <MenuItem icon={<Calendar />} onAction={() => set({ createdOn: p.createdOn || localDate(clockNow()) })}>Created on</MenuItem>
        </AriaMenu>
      </Popover>
    </MenuTrigger>
  )
}

// ---------- Quick filter pills ----------

export function QuickFilters({ p, set }: { p: RunsParams; set: SetParams }) {
  const { active, inactive } = orderedQuick(p)
  const extra = p.worker.length + p.creator.length
  const hasMerged = p.inFactory || active.length > 0 || !!p.createdOn || extra > 0
  const pill = 'inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium'
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Quick filters">
      {hasMerged && (
        <span className="inline-flex h-6 items-stretch overflow-hidden rounded-full bg-neutral-700 text-xs font-medium text-white dark:bg-neutral-600">
          {(active.length > 0 || !!p.createdOn || extra > 0) && (
            <button aria-label="Clear filters" onClick={() => set(clearedParams)} className="grid w-6 place-items-center bg-neutral-900 hover:bg-black dark:bg-neutral-800"><X className="size-3.5" /></button>
          )}
          {p.inFactory && <span className="flex items-center gap-1 border-l border-white/15 px-2 first:border-l-0"><span className="grid size-3.5 place-items-center rounded-sm bg-white text-3xs font-bold text-neutral-950">A</span>{factory.name}</span>}
          {active.map((q) => (
            <button key={q.key} onClick={() => set(toggleQuick(p, q.key))} aria-pressed title={`Remove ${q.label}`}
              className={cn('flex items-center border-l border-white/15 px-2 hover:opacity-80', q.key === 'myRuns' ? 'bg-neutral-950 dark:bg-black' : 'bg-neutral-600 dark:bg-neutral-500')}>
              {q.label}
            </button>
          ))}
          {extra > 0 && <span className="flex items-center border-l border-white/15 bg-neutral-600 px-2">{extra} more</span>}
          {p.createdOn && (
            <span className="flex items-center gap-1 border-l border-white/15 bg-neutral-600 pr-1 pl-2">
              Created on
              <input type="date" aria-label="Created on" value={p.createdOn} onChange={(e) => set({ createdOn: e.target.value || null })}
                className="h-5 rounded bg-white/10 px-1 text-xs text-white [color-scheme:dark] outline-none" />
              <button aria-label="Remove Created on" onClick={() => set({ createdOn: null })} className="grid size-4 place-items-center rounded-full hover:bg-white/20"><X className="size-3" /></button>
            </span>
          )}
        </span>
      )}
      {inactive.map((q) => (
        <button key={q.key} onClick={() => set(toggleQuick(p, q.key as QuickKey))} aria-pressed={isQuickActive(p, q.key)}
          className={cn(pill, 'border border-line text-fg-2 hover:bg-surface-2 hover:text-fg')}>{q.label}</button>
      ))}
    </div>
  )
}
