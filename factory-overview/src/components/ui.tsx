// Shared UI primitives. Every page uses these so the factory overview looks and behaves the same everywhere.
import { CircleHelp, Loader2 } from 'lucide-react'
import { type ReactElement, type ReactNode, type CSSProperties, useEffect, useState } from 'react'
import { Button as AriaButton, Dialog, DialogTrigger, Popover, Switch, Tooltip, TooltipTrigger, type ButtonProps } from 'react-aria-components'
import { toast } from 'sonner'
import { cn } from '@/lib/cn'
import { PRODUCT } from '@/data/factory'

// ---------- Toasts ----------

const VIEW_ONLY_TEXT = 'Changes are turned off in this factory.'
export function viewOnlyToast() {
  toast.custom(() => (
    <div className="rounded-lg bg-neutral-950 px-4 py-2.5 text-sm text-white shadow-menu dark:bg-black">
      <span className="font-semibold">View only.</span> <span className="text-white/80">{VIEW_ONLY_TEXT}</span>
    </div>
  ), { position: 'bottom-center', duration: 2600 })
}
export function errorToast(title: string, text: string) {
  toast.custom((id) => (
    <div className="flex w-[356px] items-start gap-3 rounded-lg border border-line bg-page p-3 text-sm shadow-menu">
      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-red-100 text-xs font-bold text-red-600">!</span>
      <div className="min-w-0 flex-1"><p className="font-semibold">{title}</p><p className="text-fg-2">{text}</p></div>
      <button aria-label="Close" onClick={() => toast.dismiss(id)} className="text-fg-muted hover:text-fg">×</button>
    </div>
  ), { position: 'bottom-right', duration: 5000 })
}

// ---------- Tooltips ----------

export function Tip({ content, children, placement = 'top', delay = 400 }: { content: ReactNode; children: ReactElement; placement?: 'top' | 'bottom' | 'left' | 'right'; delay?: number }) {
  return (
    <TooltipTrigger delay={delay} closeDelay={0}>
      {children}
      <Tooltip placement={placement} offset={6} className="max-w-72 rounded-md bg-neutral-950 px-2 py-1 text-xs text-white shadow-menu dark:bg-black">
        {content}
      </Tooltip>
    </TooltipTrigger>
  )
}

export const ViewOnlyTip = () => (
  <div className="py-0.5"><p className="font-semibold">View only</p><p className="text-white/75">{VIEW_ONLY_TEXT}</p></div>
)

// ---------- Buttons ----------

type Variant = 'primary' | 'secondary' | 'ghost' | 'outline'
const variants: Record<Variant, string> = {
  primary: 'bg-primary text-primary-fg hover:opacity-90',
  secondary: 'border border-line-field bg-page text-fg shadow-button hover:bg-surface-2',
  outline: 'border border-line-field bg-transparent text-fg hover:bg-surface-2',
  ghost: 'text-fg-2 hover:bg-surface-2 hover:text-fg',
}

export function Button({ variant = 'secondary', className, children, icon, viewOnly, toastOnPress = true, ...props }: ButtonProps & { variant?: Variant; icon?: ReactNode; viewOnly?: boolean; toastOnPress?: boolean; children?: ReactNode }) {
  const button = (
    <AriaButton
      {...props}
      aria-disabled={viewOnly || undefined}
      onPress={viewOnly ? () => toastOnPress && viewOnlyToast() : props.onPress}
      className={cn(
        'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded px-3 text-sm font-semibold transition-colors duration-150 outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500',
        variants[variant],
        viewOnly && 'cursor-not-allowed opacity-45 hover:opacity-45',
        props.isDisabled && 'opacity-45',
        typeof className === 'string' ? className : undefined,
      )}
    >
      {icon}
      {children}
    </AriaButton>
  )
  return viewOnly ? <Tip content={<ViewOnlyTip />}>{button}</Tip> : button
}

// Icon-only button: always has an aria-label and a black tooltip.
export function IconButton({ label, children, className, viewOnly, tooltip = true, active, ...props }: ButtonProps & { label: string; children: ReactNode; viewOnly?: boolean; tooltip?: boolean; active?: boolean }) {
  const button = (
    <AriaButton
      {...props}
      aria-label={label}
      aria-disabled={viewOnly || undefined}
      onPress={viewOnly ? viewOnlyToast : props.onPress}
      className={cn(
        'inline-grid size-8 shrink-0 place-items-center rounded text-fg-2 transition-colors duration-150 outline-none hover:bg-surface-2 hover:text-fg data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500',
        active && 'bg-surface-2 text-fg',
        viewOnly && 'cursor-not-allowed opacity-45',
        typeof className === 'string' ? className : undefined,
      )}
    >
      {children}
    </AriaButton>
  )
  if (viewOnly) return <Tip content={<ViewOnlyTip />}>{button}</Tip>
  return tooltip ? <Tip content={label}>{button}</Tip> : button
}

// Wraps any control that would change data: faded, View only tooltip, optional toast on click.
export function ViewOnly({ children, toastOnClick = false, className }: { children: ReactNode; toastOnClick?: boolean; className?: string }) {
  return (
    <Tip content={<ViewOnlyTip />}>
      <AriaButton
        aria-disabled
        onPress={() => toastOnClick && viewOnlyToast()}
        className={cn('cursor-not-allowed opacity-50 outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500', className)}
      >
        <span className="pointer-events-none contents">{children}</span>
      </AriaButton>
    </Tip>
  )
}

// ---------- Small building blocks ----------

export function Card({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return <div style={style} className={cn('rounded-lg border border-line bg-page', className)}>{children}</div>
}

export function Pill({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'green' | 'red' | 'purple' | 'blue' | 'yellow' | 'running' | 'queued' | 'waiting'; className?: string }) {
  const tones = {
    neutral: 'bg-surface-2 text-fg-2',
    green: 'bg-[#45bb00]/10 text-[#235e00] dark:text-[#7fdc4a]',
    red: 'bg-red-500/10 text-red-700 dark:text-red-400',
    purple: 'bg-lila-100 text-lila-800 dark:bg-lila-900/40 dark:text-lila-300',
    blue: 'bg-accent-100 text-accent-700 dark:bg-accent-900/40 dark:text-accent-300',
    yellow: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
    running: 'bg-[#eeebf2] text-[#523c79] dark:bg-[#523c79]/30 dark:text-[#cdbdf0]',
    queued: 'bg-[#ebf0f5] text-[#3c5a82]',
    waiting: 'bg-[#ebf2fa] text-[#3264a0]',
  }
  return <span className={cn('inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium', tones[tone], className)}>{children}</span>
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div style={style} className={cn('skeleton rounded', className)} />
}

export function Empty({ title, text, className }: { title: string; text?: string; className?: string }) {
  return (
    <div className={cn('grid place-items-center rounded-lg bg-surface px-6 py-16 text-center', className)}>
      <div><p className="text-md font-semibold">{title}</p>{text && <p className="mt-1 text-sm text-fg-2">{text}</p>}</div>
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 aria-hidden className={cn('size-4 animate-spin-ease text-fg-muted', className)} />
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-surface px-1 text-3xs text-fg-2">{children}</kbd>
}

export function Avatar({ name, color = '#737373', size = 20, className }: { name: string; color?: string; size?: number; className?: string }) {
  return (
    <span aria-label={name} title={name} style={{ width: size, height: size, background: color, fontSize: Math.max(9, size * 0.45) }}
      className={cn('inline-grid shrink-0 place-items-center rounded-full font-semibold text-white', className)}>
      {name.charAt(0).toUpperCase()}
    </span>
  )
}

// Read-only switch. Pass viewOnly (default) to fade it and show the View only tooltip.
export function Toggle({ checked, onChange, label, viewOnly = true }: { checked: boolean; onChange?: (v: boolean) => void; label: string; viewOnly?: boolean }) {
  const sw = (
    <Switch isSelected={checked} onChange={viewOnly ? () => viewOnlyToast() : onChange} aria-label={label} className={cn('group inline-flex items-center outline-none', viewOnly && 'cursor-not-allowed opacity-60')}>
      <span className="flex h-5 w-9 items-center rounded-full bg-surface-3 p-0.5 transition-colors duration-150 group-data-[selected]:bg-primary group-data-[focus-visible]:ring-2 group-data-[focus-visible]:ring-accent-500">
        <span className="size-4 rounded-full bg-white shadow transition-transform duration-150 group-data-[selected]:translate-x-4 dark:group-data-[selected]:bg-black" />
      </span>
    </Switch>
  )
  return viewOnly ? <Tip content={<ViewOnlyTip />}>{sw}</Tip> : sw
}

// Question mark next to a metric or field: opens a short explanation (title + one to three sentences).
export function HelpTip({ title, children, label }: { title: string; children: ReactNode; label?: string }) {
  return (
    <DialogTrigger>
      <AriaButton aria-label={label ?? `About ${title}`} className="inline-grid size-4 place-items-center rounded-full text-fg-muted outline-none hover:text-fg data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">
        <CircleHelp className="size-3.5" />
      </AriaButton>
      <Popover placement="bottom start" offset={6} className="w-72 rounded-lg border border-line bg-page p-3 text-sm shadow-menu outline-none">
        <Dialog className="outline-none">
          <p className="font-semibold">{title}</p>
          <div className="mt-1 text-fg-2">{children}</div>
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}

// Segmented control / tab strip. Active tab is black with white text (Metrics style) or grey fill.
export function Segmented<T extends string>({ value, onChange, options, style = 'solid', label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; style?: 'solid' | 'soft'; label: string }) {
  return (
    <div role="tablist" aria-label={label} className={cn('flex items-center gap-1', style === 'soft' && 'rounded-lg bg-surface-2 p-1')}>
      {options.map((o) => {
        const active = o.value === value
        return (
          <button key={o.value} role="tab" aria-selected={active} onClick={() => onChange(o.value)}
            className={cn('h-8 rounded px-3 text-sm font-medium transition-colors duration-150',
              style === 'solid' ? (active ? 'bg-primary text-primary-fg' : 'border border-line text-fg-2 hover:bg-surface-2') : active ? 'bg-page text-fg shadow-button' : 'text-fg-2 hover:text-fg')}>
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

// Running run indicator: five 3 px squares in a 16 px box, lighting up on their own rhythm (2 s loop).
export function RunningPixels({ className }: { className?: string }) {
  const cells = [[2, 2], [9, 2], [5.5, 6.5], [2, 11], [9, 11]]
  return (
    <svg aria-label="Running" viewBox="0 0 16 16" className={cn('size-4 shrink-0', className)}>
      {cells.map(([x, y], i) => (
        <rect key={i} x={x + 1} y={y} width={3} height={3} fill="var(--pixel)" style={{ animation: `pixel 2s steps(4) ${i * 0.37}s infinite`, filter: 'brightness(0.7)' }} />
      ))}
    </svg>
  )
}

export function Logo({ className, faded }: { className?: string; faded?: boolean }) {
  return (
    <svg aria-label={PRODUCT} viewBox="0 0 32 32" className={cn('size-6', faded && 'opacity-25', className)}>
      <rect width="32" height="32" rx="8" className="fill-fg" />
      <path d="M9 22 16 8l7 14h-4.2L16 16.2 13.2 22z" fill="#ffb547" />
    </svg>
  )
}

// Delays showing a loading state so fast loads do not flash; after `slowMs` shows "Still loading…" with Reload.
export function useSlow(loading: boolean, slowMs = 6000) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!loading) { setSlow(false); return }
    const id = setTimeout(() => setSlow(true), slowMs)
    return () => clearTimeout(id)
  }, [loading, slowMs])
  return slow
}

export function LoadingState({ loading, error, children, skeleton }: { loading: boolean; error?: unknown; children: ReactNode; skeleton: ReactNode }) {
  const slow = useSlow(loading)
  if (error) return <ReloadMessage title="Something went wrong" text={error instanceof Error ? error.message : String(error)} />
  if (loading) return <>{skeleton}{slow && <ReloadMessage title="Still loading…" text="This is taking longer than usual." />}</>
  return <>{children}</>
}

export function ReloadMessage({ title, text }: { title: string; text: string }) {
  return (
    <div className="mx-auto my-6 flex max-w-md items-center justify-between gap-4 rounded-lg border border-line bg-surface p-4 text-sm">
      <div><p className="font-semibold">{title}</p><p className="text-fg-2">{text}</p></div>
      <Button onPress={() => window.location.reload()}>Reload</Button>
    </div>
  )
}
