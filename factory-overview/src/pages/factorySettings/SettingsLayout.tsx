// Frame shared by Factory settings and the integration pages: section column on the left, 640 px content,
// and the header search that filters the sections (?q=).
import { Search, X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { NavLink } from 'react-router'
import { IconButton } from '@/components/ui'
import { useOverview } from '@/api/overview'
import { factorySections, type Section } from '@/data/b-settings'
import { cn } from '@/lib/cn'
import { useQueryParam } from '@/lib/url'
import { paths } from '@/shell/paths'
import { useSetParams } from '@/pages/runs/useSetParams'

export function SettingsLayout({ active, children }: { active: string; children: ReactNode }) {
  const [q] = useQueryParam('q', '')
  const visible = useOverview<Section[]>('settings.sections', { list: 'factory', query: q }).data ?? factorySections
  return (
    <div className="flex min-h-full">
      <nav aria-label="Factory settings sections" className="w-56 shrink-0 px-3 pt-2">
        <ul className="space-y-0.5">
          {visible.map((s) => (
            <li key={s.id}>
              <NavLink to={paths.factorySettings(s.id)} aria-current={s.id === active ? 'page' : undefined}
                className={cn('flex h-9 items-center rounded px-2 text-sm', s.id === active ? 'bg-rail font-medium text-fg' : 'text-fg-3 hover:bg-surface-2 hover:text-fg', s.id === 'danger-zone' && 'text-red-700 dark:text-red-400')}>
                {s.label}
              </NavLink>
            </li>
          ))}
        </ul>
        {!visible.length && <p className="px-2 py-3 text-sm text-fg-muted">No settings match “{q}”.</p>}
      </nav>
      <div className="min-w-0 flex-1 px-6 pt-2 pb-16">
        <div className="w-full max-w-[640px]">{children}</div>
      </div>
    </div>
  )
}

export function SettingsSearch() {
  const [q, setQ] = useQueryParam('q', '')
  const [open] = useQueryParam('search', '')
  const setParams = useSetParams()
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (open) input.current?.focus() }, [open])
  if (!open && !q) return <IconButton label="Search settings" onPress={() => setParams({ search: '1' })}><Search className="size-4" /></IconButton>
  return (
    <label className="flex h-8 w-56 items-center gap-1.5 rounded border border-line-field px-2 focus-within:ring-2 focus-within:ring-accent-500">
      <Search className="size-4 text-fg-muted" />
      <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setParams({ q: null, search: null })} placeholder="Search settings" aria-label="Search settings" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted" />
      <button aria-label="Close search" onClick={() => setParams({ q: null, search: null })} className="text-fg-muted hover:text-fg"><X className="size-3.5" /></button>
    </label>
  )
}

