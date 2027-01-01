// Page frame: title row with optional breadcrumb and actions. Navigation between pages belongs to the AgentIde sidebar.
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { cn } from '@/lib/cn'

export function Page({ title, parent, actions, children, scroll = true }: {
  title: string
  parent?: { label: string; to: string }
  actions?: ReactNode
  children: ReactNode
  scroll?: boolean
}) {
  return (
    <div className="flex h-dvh min-w-0 flex-col bg-page text-fg">
      <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2">
        <h1 className="flex min-w-0 flex-1 items-center gap-1 text-sm font-semibold">
          {parent && <><Link to={parent.to} className="shrink-0 font-normal text-fg-3 hover:text-fg">{parent.label}</Link><ChevronRight className="size-3.5 shrink-0 text-fg-muted" aria-hidden /></>}
          <span className="truncate">{title}</span>
        </h1>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <main className={cn('min-h-0 flex-1', scroll ? 'overflow-y-auto' : 'overflow-hidden')}>{children}</main>
    </div>
  )
}
