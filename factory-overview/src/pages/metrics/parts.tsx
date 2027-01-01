// Building blocks for the Metrics tabs: stat cards with comparison arrows and titled chart cards.
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card, HelpTip, Skeleton } from '@/components/ui'
import { cn } from '@/lib/cn'

// Red means worse and green better: rising cost is red, rising PR count is green.
// `points` is for a change in a share, where "up 10 %" could mean two things.
export function Delta({ change, goodWhen, unit = 'percent' }: { change: number | null; goodWhen: 'up' | 'down'; unit?: 'percent' | 'points' }) {
  if (change === null || !Number.isFinite(change)) return null
  const up = change > 0
  const size = Math.abs(Math.round(change * 100))
  const flat = size === 0
  const good = flat ? null : up === (goodWhen === 'up')
  const Icon = up ? ArrowUp : ArrowDown
  return (
    <span role="img" className={cn('inline-flex shrink-0 items-center gap-0.5 text-xs font-medium', good === null ? 'text-fg-muted' : good ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400')}
      aria-label={flat ? 'No change from the previous period' : `${up ? 'Up' : 'Down'} ${size}${unit === 'points' ? ` percentage ${size === 1 ? 'point' : 'points'}` : '%'} from the previous period`}>
      {!flat && <Icon className="size-3" />}{size}{unit === 'points' ? ' pts' : '%'}
    </span>
  )
}

export function StatCard({ title, help, value, sub, change, goodWhen = 'up', unit }: {
  title: string
  help: ReactNode
  value: ReactNode
  sub?: ReactNode
  change?: number | null
  goodWhen?: 'up' | 'down'
  unit?: 'percent' | 'points'
}) {
  return (
    <Card className="flex min-h-[108px] flex-col p-4">
      <div className="flex items-center gap-1.5 text-sm text-fg-2">
        <span>{title}</span>
        <HelpTip title={title}>{help}</HelpTip>
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="text-display-xs font-semibold tabular-nums">{value}</span>
        {change !== undefined && <Delta change={change} goodWhen={goodWhen} unit={unit} />}
      </div>
      {sub && <p className="mt-auto pt-1 text-xs text-fg-muted">{sub}</p>}
    </Card>
  )
}

export function ChartCard({ title, help, sub, children, className, actions }: { title: string; help?: ReactNode; sub?: ReactNode; children: ReactNode; className?: string; actions?: ReactNode }) {
  return (
    <Card className={cn('p-4', className)}>
      <div className="mb-3 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-1.5 text-md font-semibold">{title}{help && <HelpTip title={title}>{help}</HelpTip>}</h3>
          {sub && <p className="text-xs text-fg-muted">{sub}</p>}
        </div>
        {actions}
      </div>
      {children}
    </Card>
  )
}

export function MetricsSkeleton({ cols }: { cols: number }) {
  return (
    <div className="space-y-4" aria-busy aria-label="Loading metrics">
      <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: cols === 3 ? 3 : 4 }, (_, i) => <Skeleton key={i} className="h-[108px] rounded-lg" />)}
      </div>
      <div className="grid grid-cols-2 gap-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-72 rounded-lg" />)}
      </div>
    </div>
  )
}
