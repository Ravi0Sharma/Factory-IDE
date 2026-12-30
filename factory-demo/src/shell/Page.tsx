// Page frame: 56 px header with breadcrumbs, page actions and (on factory pages) the Foreman chat icon.
import { ChevronRight, MessageSquare, PanelLeftOpen } from 'lucide-react'
import { Fragment, useEffect, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { IconButton } from '@/components/ui'
import { PRODUCT, factory } from '@/data/factory'
import { cn } from '@/lib/cn'
import { useShell, type Suggestion } from './context'
import { paths } from './paths'
import { sidebarMode } from './Sidebar'

export type Crumb = { label: ReactNode; to?: string }

export const defaultSuggestions: Suggestion[] = [
  { icon: 'summary', text: 'Summarize how my factory did this week' },
  { icon: 'cost', text: 'Where can I cut run costs?' },
  { icon: 'next', text: 'Suggest the next improvement to make' },
]

/** Sets the browser tab title as "X - AgentIde". */
export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} - ${PRODUCT}` }, [title])
}

export function PageHeader({ crumbs, actions, className }: { crumbs: Crumb[]; actions?: ReactNode; className?: string }) {
  const { pathname, search } = useLocation()
  const { foremanOpen, setForemanOpen, sidebarCollapsed, setSidebarCollapsed } = useShell()
  const inFactory = sidebarMode(pathname, search) === 'factory'
  return (
    <header className={cn('flex h-14 shrink-0 items-center gap-2 px-4', className)}>
      {sidebarCollapsed && <IconButton label="Expand sidebar" onPress={() => setSidebarCollapsed(false)}><PanelLeftOpen className="size-4" /></IconButton>}
      <nav aria-label="Breadcrumbs" className="flex min-w-0 flex-1 items-center gap-1 text-sm">
        {crumbs.map((c, i) => (
          <Fragment key={i}>
            {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-fg-muted" />}
            {c.to && i < crumbs.length - 1
              ? <Link to={c.to} className="truncate text-fg-3 hover:text-fg">{c.label}</Link>
              : <span className={cn('truncate', i === crumbs.length - 1 ? 'font-medium text-fg' : 'text-fg-3')}>{c.label}</span>}
          </Fragment>
        ))}
      </nav>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      {inFactory && !foremanOpen && (
        <>
          <span aria-hidden className="mx-1 h-5 w-px bg-line" />
          <IconButton label="Open Foreman" onPress={() => setForemanOpen(true)}><MessageSquare className="size-4" /></IconButton>
        </>
      )}
    </header>
  )
}

/**
 * Standard page: header + scrollable content. Factory pages get "Acme Engineering ›" as the first crumb automatically
 * when `factoryCrumb` is true (default).
 */
export function Page({ title, crumbs, actions, suggestions, children, factoryCrumb = true, scroll = true, className, headerClassName }: {
  title: string
  crumbs?: Crumb[]
  actions?: ReactNode
  suggestions?: Suggestion[]
  children: ReactNode
  factoryCrumb?: boolean
  scroll?: boolean
  className?: string
  headerClassName?: string
}) {
  useTitle(title)
  const { setSuggestions } = useShell()
  useEffect(() => { setSuggestions(suggestions ?? defaultSuggestions) }, [suggestions, setSuggestions])
  const all: Crumb[] = [...(factoryCrumb ? [{ label: factory.name, to: paths.blueprint }] : []), ...(crumbs ?? [{ label: title }])]
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <PageHeader crumbs={all} actions={actions} className={headerClassName} />
      <div className={cn('min-h-0 flex-1', scroll ? 'overflow-y-auto' : 'overflow-hidden', className)}>{children}</div>
    </div>
  )
}
