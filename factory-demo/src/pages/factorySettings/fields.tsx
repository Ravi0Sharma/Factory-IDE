// Read-only form fields shared by the configuration pages (workers, scorers, self-improvement, settings).
// They look like real inputs but are view-only: faded, with the View only tooltip.
import { ChevronDown, Copy, Plus, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { HelpTip, IconButton, Pill, Tip, ViewOnly, ViewOnlyTip, viewOnlyToast } from '@/components/ui'
import { cn } from '@/lib/cn'

export const fieldHelp = {
  harness: 'The program that drives the model inside the sandbox: it reads files, runs commands and edits code.',
  model: 'The language model the worker thinks with. Stronger models cost more per run.',
  host: 'Where the sandbox runs. Cloud means a fresh machine managed for you for every run.',
  runner: 'The machine shape and setup commands for the sandbox, defined in runners/.',
  secrets: 'Environment variables injected into the sandbox. Only the names are visible.',
  mcps: 'Tool servers the worker can call, such as Sentry for error lookups.',
}

export const DefaultBadge = () => <Pill tone="blue">Default</Pill>

export function Field({ label, help, hint, children, className }: { label: string; help?: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center gap-1.5 text-sm font-medium">{label}{help && <HelpTip title={label}>{help}</HelpTip>}</div>
      {children}
      {hint && <p className="text-xs text-fg-muted">{hint}</p>}
    </div>
  )
}

export function FakeSelect({ value, badge, placeholder = 'Select…', className, icon }: { value?: ReactNode; badge?: ReactNode; placeholder?: string; className?: string; icon?: ReactNode }) {
  return (
    <ViewOnly className={cn('block w-full', className)}>
      <span className="flex h-9 w-full items-center gap-2 rounded border border-line-field bg-page px-3 text-left text-sm">
        {icon}
        <span className={cn('min-w-0 flex-1 truncate', !value && 'text-fg-muted')}>{value || placeholder}</span>
        {badge}
        <ChevronDown className="size-4 shrink-0 text-fg-muted" />
      </span>
    </ViewOnly>
  )
}

export function FakeInput({ value, multiline, rows = 3, mono, placeholder, className }: { value: string; multiline?: boolean; rows?: number; mono?: boolean; placeholder?: string; className?: string }) {
  const cls = cn('w-full rounded border border-line-field bg-page px-3 text-sm outline-none', mono && 'font-mono text-xs', className)
  return (
    <Tip content={<ViewOnlyTip />}>
      {multiline
        ? <textarea readOnly aria-readonly value={value} rows={rows} placeholder={placeholder} className={cn(cls, 'resize-none py-2 leading-6 opacity-80')} />
        : <input readOnly aria-readonly value={value} placeholder={placeholder} className={cn(cls, 'h-9 opacity-80')} />}
    </Tip>
  )
}

export function Tags({ items, label, add = true }: { items: { name: ReactNode; removable?: boolean; key: string }[]; label: string; add?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items.map((t) => (
        <span key={t.key} className="inline-flex h-7 items-center gap-1 rounded border border-line bg-surface px-2 text-sm">
          {t.name}
          {t.removable !== false && <IconButton label={`Remove ${t.key}`} viewOnly className="size-5"><X className="size-3" /></IconButton>}
        </span>
      ))}
      {!items.length && <span className="text-sm text-fg-muted">None</span>}
      {add && <IconButton label={`Add ${label}`} viewOnly className="size-7 border border-dashed border-line-field"><Plus className="size-3.5" /></IconButton>}
    </div>
  )
}

export function CopyValue({ value, mono = true }: { value: string; mono?: boolean }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      <span className={cn('truncate', mono && 'font-mono text-xs')}>{value}</span>
      <IconButton label="Copy" className="size-6" onPress={() => { void navigator.clipboard?.writeText(value); toast('Copied to clipboard', { position: 'bottom-center', duration: 1500 }) }}>
        <Copy className="size-3.5" />
      </IconButton>
    </span>
  )
}

export function SettingsCard({ title, description, children, actions, className }: { title?: ReactNode; description?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-lg border border-line bg-page p-5', className)}>
      {(title || actions) && (
        <div className="mb-4 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            {title && <h2 className="text-md font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-fg-2">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}

// Radio-like choice list rendered view-only (e.g. Pull request author, Thread reply mode).
export function Choices({ options, value, name }: { options: { id: string; label: string; description?: string }[]; value: string; name: string }) {
  return (
    <div role="radiogroup" aria-label={name} className="space-y-2">
      {options.map((o) => (
        <button key={o.id} role="radio" aria-checked={o.id === value} aria-disabled onClick={viewOnlyToast}
          className={cn('flex w-full cursor-not-allowed items-start gap-3 rounded-lg border p-3 text-left', o.id === value ? 'border-accent-500 bg-accent-50/60 dark:bg-accent-900/20' : 'border-line')}>
          <span className={cn('mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border', o.id === value ? 'border-accent-600' : 'border-line-field')}>
            {o.id === value && <span className="size-2 rounded-full bg-accent-600" />}
          </span>
          <span><span className="block text-sm font-medium">{o.label}</span>{o.description && <span className="block text-xs text-fg-2">{o.description}</span>}</span>
        </button>
      ))}
    </div>
  )
}

// Underlined page tabs (agent page, automation page, scorer page, suite page). Keyboard: arrow keys move between tabs.
export function PageTabs<T extends string>({ value, onChange, tabs, label }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: ReactNode }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-4 border-b border-line"
      onKeyDown={(e) => {
        const i = tabs.findIndex((t) => t.id === value)
        if (e.key === 'ArrowRight') onChange(tabs[(i + 1) % tabs.length].id)
        if (e.key === 'ArrowLeft') onChange(tabs[(i - 1 + tabs.length) % tabs.length].id)
      }}>
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === value} tabIndex={t.id === value ? 0 : -1} onClick={() => onChange(t.id)}
          className={cn('-mb-px border-b-2 px-0.5 pb-2 text-sm font-medium transition-colors', t.id === value ? 'border-fg text-fg' : 'border-transparent text-fg-2 hover:text-fg')}>
          {t.label}
        </button>
      ))}
    </div>
  )
}

// View-only slider with a number field next to it (Pass threshold, Sample rate).
export function FakeSlider({ value, min, max, label, format }: { value: number; min: number; max: number; label: string; format: (v: number) => string }) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <div className="flex items-center gap-4">
      <ViewOnly className="block flex-1">
        <span role="slider" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-readonly className="relative block h-5">
          <span className="absolute top-2 right-0 left-0 h-1 rounded-full bg-surface-3" />
          <span className="absolute top-2 left-0 h-1 rounded-full bg-primary" style={{ width: `${pct}%` }} />
          <span className="absolute top-0.5 size-4 -translate-x-1/2 rounded-full border-2 border-primary bg-page" style={{ left: `${pct}%` }} />
        </span>
      </ViewOnly>
      <FakeInput value={format(value)} className="w-20 text-right" />
    </div>
  )
}
