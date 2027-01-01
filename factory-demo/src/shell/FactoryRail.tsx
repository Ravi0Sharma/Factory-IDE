// Leftmost factory rail: collapsed 48 px (icons) or expanded 240 px.
import { ChevronsLeft, ChevronsRight, Copy, Ellipsis, Home, Import, ListChecks, Link2, Pin, Plus, Search, Settings } from 'lucide-react'
import { useState } from 'react'
import { Button as AriaButton } from 'react-aria-components'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Menu, MenuItem, MenuSection, MenuSeparator, Submenu } from '@/components/menu'
import { IconButton, Logo, Pill, Tip, ViewOnly, viewOnlyToast } from '@/components/ui'
import { factory } from '@/data/factory'
import { me, person } from '@/data/people'
import { cn } from '@/lib/cn'
import { appUrl, goTo, openDemoPage } from '@/lib/desktop'
import { useTheme } from '@/lib/theme'
import { useShell, useTour } from './context'
import { externalLinks, paths } from './paths'

export function FactoryMark({ active = true, size = 24 }: { active?: boolean; size?: number }) {
  const { fullColorIcons } = useTheme()
  return (
    <span style={{ width: size, height: size }} className={cn('grid shrink-0 place-items-center rounded-md text-xs font-bold text-white', active || fullColorIcons ? 'bg-neutral-950 dark:bg-neutral-50 dark:text-neutral-950' : 'bg-neutral-400 dark:bg-neutral-600')}>A</span>
  )
}

function CreditsRing({ size = 16 }: { size?: number }) {
  const used = 1 - factory.credits.team / 40000
  const r = 6, c = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 16 16" style={{ width: size, height: size }} aria-hidden>
      <circle cx="8" cy="8" r={r} fill="none" stroke="var(--line-field)" strokeWidth="2" />
      <circle cx="8" cy="8" r={r} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={c} strokeDashoffset={c * used} transform="rotate(-90 8 8)" strokeLinecap="round" />
    </svg>
  )
}

function AccountMenu({ expanded }: { expanded: boolean }) {
  const tour = useTour()
  const navigate = useNavigate()
  const trigger = (
    <AriaButton aria-label="Account" className={cn('flex w-full items-center gap-2 rounded px-1.5 py-1 text-left outline-none hover:bg-rail data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500', !expanded && 'justify-center')}>
      <span className="grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: me.color }}>M</span>
      {expanded && <span className="min-w-0 leading-tight"><span className="block truncate text-sm font-medium">{me.name}</span><span className="block truncate text-xs text-fg-2">{factory.name}</span></span>}
    </AriaButton>
  )
  return (
    <Menu label="Account" trigger={trigger} placement="top start" className="w-64">
      <MenuSection>
        <MenuItem id="who" textValue={me.name} isDisabled className="h-auto py-1.5 data-[disabled]:opacity-100">
          <span className="block"><span className="flex items-center gap-2 font-medium">{me.name}<Pill tone="blue">Admin</Pill></span><span className="block text-xs text-fg-2">{me.email}</span></span>
        </MenuItem>
      </MenuSection>
      <MenuSeparator />
      <MenuItem icon={<FactoryMark size={16} />} onAction={() => navigate(paths.blueprint)}>{factory.name}</MenuItem>
      <MenuItem onAction={() => openDemoPage(externalLinks.getStarted)}>Build your own Factory</MenuItem>
      <MenuItem onAction={tour.start}>Start tour</MenuItem>
      <MenuItem onAction={() => { localStorage.clear(); goTo(paths.home) }}>Reset demo data</MenuItem>
      <MenuItem onAction={() => openDemoPage(externalLinks.contactSales)}>Contact sales</MenuItem>
    </Menu>
  )
}

function FactoryEntry({ expanded, active }: { expanded: boolean; active: boolean }) {
  const navigate = useNavigate()
  const [hover, setHover] = useState(false)
  const copy = (text: string, what: string) => { navigator.clipboard?.writeText(text); toast.success(`Copied ${what}`, { position: 'bottom-center' }) }
  const menu = (
    <Menu label="Factory options" placement="right top" trigger={<IconButton label="More options" className="size-6"><Ellipsis className="size-4" /></IconButton>}>
      <MenuItem icon={<ListChecks />} onAction={() => navigate(paths.runs())}>View runs</MenuItem>
      <MenuItem icon={<Link2 />} onAction={() => copy(appUrl(paths.blueprint), 'link to factory')}>Copy link to factory</MenuItem>
      <MenuItem icon={<Import />} viewOnly>Import work</MenuItem>
      <Submenu label="Copy factory handle or label" icon={<Copy />}>
        <MenuItem onAction={() => copy(factory.handle, 'handle')}>{factory.handle}</MenuItem>
        <MenuItem onAction={() => copy(factory.name, 'label')}>{factory.name}</MenuItem>
      </Submenu>
    </Menu>
  )
  return (
    <div className="relative" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <NavLink to={paths.blueprint} aria-label={factory.name}
        className={cn('flex h-9 items-center gap-2 rounded px-1.5 text-sm', active ? 'bg-rail font-medium text-fg' : 'text-fg-3 hover:bg-rail', !expanded && 'justify-center px-0')}>
        <FactoryMark active={active} />
        {expanded && <span className="min-w-0 flex-1 truncate">{factory.name}</span>}
      </NavLink>
      {expanded && hover && <div className="absolute right-1 top-1.5 flex items-center gap-0.5">{menu}<IconButton label="Pin factory" className="size-6" viewOnly><Pin className="size-3.5" /></IconButton></div>}
      {hover && (
        <div className={cn('pointer-events-none absolute z-40 w-60 rounded-lg border border-line bg-page p-3 shadow-menu', expanded ? 'left-full top-0 ml-2' : 'left-full top-0 ml-2')}>
          <p className="font-semibold">{factory.name}</p>
          <p className="text-xs text-fg-2">Created by {person(factory.created_by).email}</p>
        </div>
      )}
    </div>
  )
}

export function FactoryRail() {
  const { railExpanded: expanded, setRailExpanded } = useShell()
  const { pathname, search } = useLocation()
  const [query, setQuery] = useState('')
  const [logoHover, setLogoHover] = useState(false)
  const inFactory = pathname.startsWith('/factory') || search.includes('factory_uid')
  const matches = factory.name.toLowerCase().includes(query.toLowerCase())
  return (
    <nav aria-label="Factories" className={cn('flex h-full shrink-0 flex-col bg-rail pt-2 pb-3 transition-[width] duration-150', expanded ? 'w-60 px-2' : 'w-12 items-center px-1.5')}>
      <div className={cn('flex h-9 items-center', expanded ? 'justify-between px-1' : 'justify-center')} onMouseEnter={() => setLogoHover(true)} onMouseLeave={() => setLogoHover(false)}>
        {!expanded && logoHover ? (
          <IconButton label="Expand Factory list" onPress={() => setRailExpanded(true)}><ChevronsRight className="size-4" /></IconButton>
        ) : (
          <Link to={paths.home} aria-label="Home"><Logo /></Link>
        )}
        {expanded && <IconButton label="Collapse Factory list" onPress={() => setRailExpanded(false)}><ChevronsLeft className="size-4" /></IconButton>}
      </div>
      {expanded ? (
        <label className="mt-2 flex h-8 items-center gap-2 rounded border border-line-field bg-page px-2 text-sm">
          <Search className="size-4 text-fg-muted" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search factories" aria-label="Search factories" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-muted" />
        </label>
      ) : (
        <IconButton label="Search factories" className="mt-2" onPress={() => setRailExpanded(true)}><Search className="size-4" /></IconButton>
      )}
      <NavLink to={paths.home} aria-label="Home" className={({ isActive }) => cn('mt-2 flex h-9 items-center gap-2 rounded px-2 text-sm', isActive ? 'bg-rail font-medium' : 'text-fg-3 hover:bg-rail', !expanded && 'w-9 justify-center px-0')}>
        <Home className="size-4" />{expanded && 'Home'}
      </NavLink>
      {expanded && <p className="mt-4 mb-1 px-2 text-xs font-medium text-fg-muted">Recents</p>}
      {!expanded && <div className="my-2 h-px w-6 bg-line-field" />}
      {matches ? <FactoryEntry expanded={expanded} active={inFactory} /> : expanded && <p className="px-2 text-xs text-fg-muted">No factories match.</p>}
      {expanded ? (
        <ViewOnly toastOnClick className="mt-1 flex h-9 w-full items-center gap-2 rounded px-2 text-sm text-fg-3"><Plus className="size-4" />New factory</ViewOnly>
      ) : (
        <IconButton label="New factory" viewOnly className="mt-1"><Plus className="size-4" /></IconButton>
      )}
      <div className="flex-1" />
      <Tip content="25,010 credits remaining">
        <Link to={paths.settings('billing')} aria-label="25,010 credits remaining" className={cn('flex h-9 items-center gap-2 rounded px-2 text-xs text-fg-2 hover:bg-rail', !expanded && 'w-9 justify-center px-0')}>
          <CreditsRing />{expanded && '25,010 credits remaining'}
        </Link>
      </Tip>
      <NavLink to={paths.settings()} aria-label="Settings" className={({ isActive }) => cn('flex h-9 items-center gap-2 rounded px-2 text-sm', isActive ? 'bg-rail font-medium' : 'text-fg-3 hover:bg-rail', !expanded && 'w-9 justify-center px-0')}>
        <Settings className="size-4" />{expanded && 'Settings'}
      </NavLink>
      <div className="mt-1 w-full"><AccountMenu expanded={expanded} /></div>
      <span className="sr-only" onClick={viewOnlyToast} />
    </nav>
  )
}
