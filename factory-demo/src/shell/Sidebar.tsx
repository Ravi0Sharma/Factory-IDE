// Sidebar (240 px, draggable wider). Three modes with the same frame: Home, factory and Settings.
import {
  Archive, BarChart3, Bot, Check, ChevronDown, ChevronRight, ChevronsUpDown, CircleGauge, FileCode2, FlaskConical, Inbox, KeyRound, ListFilter, Network,
  PanelLeftClose, Pin, PinOff, Plus, Search, Server, Settings2, Sparkles, SquarePen, User, Palette, Plug, Shield, Cpu, CreditCard, Workflow, Zap, Wrench, Lock, Target, ListChecks,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from 'react-aria-components'
import { NavLink, useLocation, useNavigate } from 'react-router'
import { Menu, MenuItem, MenuSection, MenuSeparator, Submenu } from '@/components/menu'
import { IconButton, RunningPixels, Tip, viewOnlyToast } from '@/components/ui'
import { pinnedRuns, recentRuns } from '@/api/client'
import { factory } from '@/data/factory'
import type { Run, RunState } from '@/data/types'
import { cn } from '@/lib/cn'
import { useShell } from './context'
import { FactoryMark } from './FactoryRail'
import { paths } from './paths'
import { useResizable } from './useResizable'

export type SidebarMode = 'home' | 'factory' | 'settings'

export function sidebarMode(pathname: string, search: string): SidebarMode {
  if (pathname.startsWith('/settings') || ['/mcps', '/agent-harnesses', '/secrets'].includes(pathname)) return 'settings'
  if (pathname.startsWith('/factory') || search.includes('factory_uid')) return 'factory'
  return 'home'
}

type Item = { label: string; to: string; icon: ReactNode; badge?: number; match?: string }
const factoryItems: Item[] = [
  { label: 'New run', to: paths.newRun(), icon: <SquarePen />, match: '/runs/new' },
  { label: 'Metrics', to: paths.metrics, icon: <BarChart3 /> },
  { label: 'Runs', to: paths.runs(), icon: <ListChecks />, match: '/runs' },
  { label: 'Blueprint', to: paths.blueprint, icon: <Workflow /> },
  { label: 'Workers', to: paths.workers, icon: <Bot /> },
  { label: 'Automations', to: paths.automations, icon: <Zap />, match: '/automations|/webhooks' },
  { label: 'Scorers', to: paths.scorers, icon: <Target /> },
  { label: 'Self-improvement', to: paths.selfImprovement, icon: <Sparkles />, badge: 2, match: '/self-improvement|/review' },
  { label: 'Benchmarks', to: paths.benchmarks, icon: <FlaskConical /> },
  { label: 'Factory definition', to: paths.definition, icon: <FileCode2 /> },
  { label: 'Factory settings', to: paths.factorySettings(), icon: <Settings2 />, match: '/factory/acme-engineering/settings' },
]
const homeItems: Item[] = [
  { label: 'Inbox', to: paths.home, icon: <Inbox />, match: '/home' },
  { label: 'New run', to: paths.newRun(false), icon: <SquarePen />, match: '/runs/new' },
  { label: 'Metrics', to: paths.metrics, icon: <BarChart3 /> },
  { label: 'Runs', to: paths.runs(false), icon: <ListChecks />, match: '/runs' },
]
const personal: Item[] = [
  { label: 'Account', to: paths.settings('account'), icon: <User /> },
  { label: 'Interface and theme', to: paths.settings('interface'), icon: <Palette /> },
  { label: 'Integrations', to: paths.settings('integrations'), icon: <Plug /> },
  { label: 'Privacy', to: paths.settings('privacy'), icon: <Shield /> },
]
const team: Item[] = [
  { label: 'MCPs and apps', to: paths.mcps, icon: <Server /> },
  { label: 'Agent harnesses', to: paths.harnesses, icon: <Wrench /> },
  { label: 'Secrets', to: paths.secrets, icon: <Lock /> },
  { label: 'Factory API keys', to: paths.settings('api-keys'), icon: <KeyRound /> },
  { label: 'Networking', to: paths.settings('networking'), icon: <Network /> },
  { label: 'Compute', to: paths.settings('compute'), icon: <Cpu /> },
  { label: 'Billing and usage', to: paths.settings('billing'), icon: <CreditCard /> },
]

function NavItem({ item }: { item: Item }) {
  const { pathname } = useLocation()
  const base = item.to.split('?')[0]
  const active = item.match ? new RegExp(item.match.split('|').map((m) => `^${m.startsWith('/') && !m.startsWith('/factory') && !m.startsWith('/home') && !m.startsWith('/runs') ? `/factory/acme-engineering${m}` : m}`).join('|')).test(pathname) && !(item.match === '/runs' && pathname === '/runs/new') : pathname === base || pathname.startsWith(base + '/')
  return (
    <NavLink to={item.to} className={cn('flex h-9 items-center gap-1.5 rounded px-2 py-1.5 text-sm [&_svg]:size-4', active ? 'bg-rail font-medium text-fg' : 'text-fg-3 hover:bg-rail hover:text-fg')}>
      {item.icon}<span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.badge ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-surface-3 px-1 text-xs font-medium text-fg-2">{item.badge}</span> : null}
    </NavLink>
  )
}

function Switcher({ mode }: { mode: SidebarMode }) {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const label = mode === 'factory' ? factory.name : mode === 'settings' ? 'Settings' : 'Home'
  const options = [{ id: 'home', label: 'Home', to: paths.home }, { id: 'factory', label: factory.name, to: paths.blueprint }].filter((o) => o.label.toLowerCase().includes(q.toLowerCase()))
  return (
    <DialogTrigger>
      <AriaButton className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded px-1.5 text-sm font-semibold outline-none hover:bg-rail data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">
        {mode === 'factory' && <FactoryMark size={20} />}
        <span className="truncate">{label}</span><ChevronsUpDown className="size-3.5 shrink-0 text-fg-muted" />
      </AriaButton>
      <Popover placement="bottom start" offset={4} className="w-64 rounded-lg border border-line bg-page p-1 shadow-menu outline-none">
        <Dialog aria-label="Switch" className="outline-none">
          {({ close }) => (
            <>
              <label className="flex items-center gap-2 border-b border-line px-2 pb-1.5"><Search className="size-4 text-fg-muted" />
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search this team" className="h-7 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted" /></label>
              <p className="px-2 pt-2 pb-1 text-xs font-medium text-fg-muted">{factory.name}</p>
              {options.map((o) => (
                <button key={o.id} onClick={() => { navigate(o.to); close() }} className="flex h-8 w-full items-center gap-2 rounded px-2 text-left text-sm hover:bg-surface-2">
                  {o.id === 'factory' ? <FactoryMark size={16} /> : <Inbox className="size-4" />}
                  <span className="flex-1">{o.label}</span>{o.id === mode && <Check className="size-4" />}
                </button>
              ))}
            </>
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}

// ---------- Run lists (Pinned, Recents) ----------

const statusFilters: [string, RunState][] = [['Needs attention', 'BLOCKED'], ['Running', 'INPROGRESS'], ['Complete', 'SUCCEEDED'], ['Failed', 'FAILED'], ['Blocked', 'BLOCKED'], ['Cancelled', 'CANCELLED']]
const prFilters = ['PR draft', 'PR open', 'PR merged', 'PR closed', 'No PR']

function RunLink({ run, inFactory }: { run: Run; inFactory: boolean }) {
  const { pathname } = useLocation()
  const active = pathname.endsWith(run.run_id)
  return (
    <div className="group relative">
      <NavLink to={inFactory ? paths.run(run.run_id) : paths.inboxRun(run.run_id)} title={run.title}
        className={cn('flex h-8 items-center gap-1.5 overflow-hidden rounded px-2 text-sm', active ? 'bg-rail text-fg' : 'text-fg-3 hover:bg-rail hover:text-fg')}>
        <span className="marquee-host relative min-w-0 flex-1 overflow-hidden whitespace-nowrap">
          <span className="marquee-text block truncate">{run.title}</span>
        </span>
        {run.state === 'INPROGRESS' && <RunningPixels className="group-hover:hidden" />}
        {run.preferences.unread && <span aria-label="Unread" className="size-1.5 shrink-0 rounded-full bg-accent-500 group-hover:hidden" />}
        <span className="w-12 shrink-0 group-hover:block hidden" />
      </NavLink>
      <div className="absolute right-1 top-1 hidden items-center group-hover:flex">
        <IconButton label="Archive" className="size-6" onPress={viewOnlyToast}><Archive className="size-3.5" /></IconButton>
        <IconButton label={run.preferences.pinned ? 'Unpin' : 'Pin'} className="size-6" onPress={viewOnlyToast}>{run.preferences.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}</IconButton>
      </div>
    </div>
  )
}

function RunList({ title, runs, inFactory, filter }: { title: string; runs: Run[]; inFactory: boolean; filter?: ReactNode }) {
  const [open, setOpen] = useState(true)
  const navigate = useNavigate()
  return (
    <section className="mt-3">
      <div className="group flex h-7 items-center gap-1 px-2">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-1 text-xs font-medium text-fg-muted hover:text-fg">
          {title}<span className="opacity-0 group-hover:opacity-100">{open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}</span>
        </button>
        <span className="flex items-center opacity-0 group-hover:opacity-100 focus-within:opacity-100">
          {filter}
          <IconButton label="New run" className="size-6" onPress={() => navigate(paths.newRun(inFactory))}><Plus className="size-3.5" /></IconButton>
        </span>
      </div>
      {open && runs.map((r) => <RunLink key={r.run_id} run={r} inFactory={inFactory} />)}
      {open && !runs.length && <p className="px-2 py-1 text-xs text-fg-muted">No runs match.</p>}
    </section>
  )
}

function RecentsFilter({ value, onChange }: { value: RecentsState; onChange: (v: RecentsState) => void }) {
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  return (
    <Menu label="Filter recents" placement="bottom start" trigger={<IconButton label="Filter recents" className="size-6"><ListFilter className="size-3.5" /></IconButton>}>
      <MenuSection title="Show">
        <MenuItem id="all" onAction={() => onChange({ ...value, unreadOnly: false })} icon={!value.unreadOnly ? <Check /> : <span />}>All</MenuItem>
        <MenuItem id="unread" onAction={() => onChange({ ...value, unreadOnly: true })} icon={value.unreadOnly ? <Check /> : <span />}>Unread only</MenuItem>
      </MenuSection>
      <MenuSeparator />
      <MenuSection title="Order by">
        <MenuItem id="updated" onAction={() => onChange({ ...value, order: 'updated' })} icon={value.order === 'updated' ? <Check /> : <span />}>Updated</MenuItem>
        <MenuItem id="created" onAction={() => onChange({ ...value, order: 'created' })} icon={value.order === 'created' ? <Check /> : <span />}>Created</MenuItem>
      </MenuSection>
      <MenuSeparator />
      <MenuSection title="Filters">
        <Submenu label="Status" icon={<CircleGauge />}>
          {statusFilters.map(([label]) => <MenuItem key={label} onAction={() => onChange({ ...value, status: toggle(value.status, label) })} icon={value.status.includes(label) ? <Check /> : <span />}>{label}</MenuItem>)}
        </Submenu>
        <Submenu label="PR" icon={<Workflow />}>
          {prFilters.map((label) => <MenuItem key={label} onAction={() => onChange({ ...value, pr: toggle(value.pr, label) })} icon={value.pr.includes(label) ? <Check /> : <span />}>{label}</MenuItem>)}
        </Submenu>
        <Submenu label="Source" icon={<Plug />}>
          {['Slack', 'Linear', 'GitHub', 'Web'].map((label) => <MenuItem key={label} onAction={() => onChange({ ...value, source: toggle(value.source, label) })} icon={value.source.includes(label) ? <Check /> : <span />}>{label}</MenuItem>)}
        </Submenu>
      </MenuSection>
      <MenuSeparator />
      <MenuItem viewOnly>Mark all as read</MenuItem>
    </Menu>
  )
}

type RecentsState = { unreadOnly: boolean; order: 'updated' | 'created'; status: string[]; pr: string[]; source: string[] }

function applyRecents(runs: Run[], f: RecentsState) {
  let list = runs.filter((r) => {
    if (f.unreadOnly && !r.preferences.unread) return false
    if (f.status.length) {
      const states = statusFilters.filter(([l]) => f.status.includes(l)).map(([, s]) => s)
      const attention = f.status.includes('Needs attention') && !!r.needs_human
      if (!attention && !states.includes(r.state)) return false
    }
    if (f.pr.length) {
      const pr = r.artifacts.prs[0]
      const label = pr ? `PR ${pr.status}` : 'No PR'
      if (!f.pr.includes(label)) return false
    }
    if (f.source.length) {
      const s = { SLACK: 'Slack', LINEAR: 'Linear', GITHUB_WEBHOOK: 'GitHub', WEB_APP: 'Web' }[r.source as string]
      if (!s || !f.source.includes(s)) return false
    }
    return true
  })
  if (f.order === 'created') list = [...list].sort((a, b) => b.created_at.localeCompare(a.created_at))
  return list
}

export function Sidebar() {
  const { pathname, search } = useLocation()
  const mode = sidebarMode(pathname, search)
  const { sidebarCollapsed, setSidebarCollapsed } = useShell()
  const { width, handleProps } = useResizable({ initial: 240, min: 240, max: 420, side: 'left', storageKey: 'fl-sidebar' })
  const [recents, setRecents] = useState<RecentsState>({ unreadOnly: false, order: 'updated', status: [], pr: [], source: [] })
  const pinned = useMemo(pinnedRuns, [])
  const recentList = useMemo(() => applyRecents(recentRuns(), recents), [recents])
  if (sidebarCollapsed) return null
  const inFactory = mode === 'factory'
  return (
    <aside aria-label="Sidebar" style={{ width }} className="relative flex h-full shrink-0 flex-col bg-sidebar">
      <div className="flex h-14 items-center gap-1 px-2">
        <Switcher mode={mode} />
        <Tip content="Search"><SearchButton /></Tip>
        <IconButton label="Collapse sidebar" onPress={() => setSidebarCollapsed(true)}><PanelLeftClose className="size-4" /></IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {mode === 'settings' ? (
          <>
            <p className="px-2 pt-1 pb-1 text-xs font-medium text-fg-muted">Personal</p>
            {personal.map((i) => <NavItem key={i.to} item={i} />)}
            <p className="px-2 pt-4 pb-1 text-xs font-medium text-fg-muted">Team configs</p>
            {team.map((i) => <NavItem key={i.to} item={i} />)}
          </>
        ) : (
          <>
            {(inFactory ? factoryItems : homeItems).map((i) => <NavItem key={i.label} item={i} />)}
            <RunList title="Pinned" runs={pinned} inFactory={inFactory} />
            <RunList title="Recents" runs={recentList} inFactory={inFactory} filter={<RecentsFilter value={recents} onChange={setRecents} />} />
          </>
        )}
      </div>
      <div {...handleProps} aria-label="Resize sidebar" />
    </aside>
  )
}

function SearchButton() {
  const navigate = useNavigate()
  return (
    <AriaButton aria-label="Search" onPress={() => navigate(`${paths.runs()}&search_mode=1`)} className="grid size-8 place-items-center rounded text-fg-2 outline-none hover:bg-rail hover:text-fg data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">
      <Search className="size-4" />
    </AriaButton>
  )
}
