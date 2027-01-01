// One shared chart component (recharts) for every graph: stacked areas, lines with hollow points,
// plain lines and the dotted "no data" bridge. Plus the horizontal meter bars for leaderboards and a sparkline.
import { useId, useState, type ReactNode } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { cn } from '@/lib/cn'

// Spec "Design och mått → Diagram". Areas use 30 % fill and a 1.5 px line; lines with hollow points are 2 px.
export const chartColors = {
  first: '#9352ff', // first series, inference, opened
  second: '#2563eb', // blue-600, compute
  third: '#ea580c', // orange-600, platform
  good: '#16a34a', // green-600, shipped, tests-run
  bad: '#dc2626', // red-600, abandoned, revert rate
} as const
export const palette = [chartColors.first, chartColors.second, chartColors.third, chartColors.good, chartColors.bad]

export type Series = { key: string; label: string; color: string }
export type ChartKind = 'area' | 'line-dots' | 'line'

const dayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const longDayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
export const formatDay = (day: string) => dayFormat.format(Date.parse(`${day}T00:00:00Z`))
export const formatLongDay = (day: string) => longDayFormat.format(Date.parse(`${day}T00:00:00Z`))

type Row = Record<string, unknown> & { date: string }

function ChartTooltip({ active, payload, label, series, format, weekly }: {
  active?: boolean
  payload?: readonly { dataKey?: unknown; value?: unknown }[]
  label?: unknown
  series: Series[]
  format: (v: number) => string
  weekly?: boolean
}) {
  if (!active || !payload?.length) return null
  const seen = new Set<string>()
  const rows = payload.filter((p) => {
    const key = String(p.dataKey).replace(/__gap$/, '')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return (
    <div className="min-w-40 rounded-lg border border-line bg-page px-3 py-2 text-xs shadow-menu">
      <p className="mb-1 font-medium text-fg-2">{weekly ? `Week of ${formatLongDay(String(label))}` : formatLongDay(String(label))}</p>
      {rows.map((p) => {
        const key = String(p.dataKey).replace(/__gap$/, '')
        const s = series.find((x) => x.key === key)
        if (!s) return null
        return (
          <p key={key} className="flex items-center gap-2 py-0.5">
            <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="min-w-0 flex-1 truncate text-fg-2">{s.label}</span>
            <span className="font-medium tabular-nums text-fg">{typeof p.value === 'number' ? format(p.value) : 'No data'}</span>
          </p>
        )
      })}
    </div>
  )
}

// Legend made of coloured checkboxes that turn a series on and off.
export function Legend({ series, hidden, onToggle }: { series: Series[]; hidden: Set<string>; onToggle: (key: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {series.map((s) => {
        const on = !hidden.has(s.key)
        return (
          <label key={s.key} className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-fg-2 select-none">
            <input type="checkbox" checked={on} onChange={() => onToggle(s.key)} className="peer sr-only" />
            <span aria-hidden className="grid size-3.5 place-items-center rounded-[3px] border peer-focus-visible:ring-2 peer-focus-visible:ring-accent-500"
              style={{ borderColor: s.color, background: on ? s.color : 'transparent' }}>
              {on && <svg viewBox="0 0 10 10" className="size-2.5"><path d="m2 5.2 2 2 4-4.4" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            </span>
            {s.label}
          </label>
        )
      })}
    </div>
  )
}

export function MetricChart({ data, series, kind, format, axisFormat, height = 220, weekly, legend = series.length > 1, gapsDotted, whole, yDomain, className, empty }: {
  data: Row[]
  series: Series[]
  kind: ChartKind
  format: (v: number) => string
  axisFormat?: (v: number) => string
  height?: number
  weekly?: boolean
  legend?: boolean
  gapsDotted?: boolean // join days without data with a dotted line
  whole?: boolean // counts, so no fractions on the axis
  yDomain?: [number, number]
  className?: string
  empty?: ReactNode
}) {
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const gradientId = useId()
  const toggle = (key: string) => setHidden((h) => { const n = new Set(h); if (n.has(key)) n.delete(key); else n.add(key); return n })
  const visible = series.filter((s) => !hidden.has(s.key))
  const hasData = data.some((d) => series.some((s) => typeof d[s.key] === 'number' && (d[s.key] as number) !== 0))
  if (!data.length || !hasData) return <div style={{ height }} className="grid place-items-center text-sm text-fg-muted">{empty ?? 'No data in this range'}</div>
  return (
    <div className={className}>
      {legend && <div className="mb-3"><Legend series={series} hidden={hidden} onToggle={toggle} /></div>}
      <div style={{ height }} role="img" aria-label={`Chart of ${series.map((s) => s.label).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            <defs>
              {series.map((s, i) => (
                <linearGradient key={s.key} id={`${gradientId}-${i}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={s.color} stopOpacity={0.3} />
                  <stop offset="1" stopColor={s.color} stopOpacity={0.3} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="date" tickFormatter={formatDay} tickLine={false} axisLine={false} minTickGap={28} interval="preserveStartEnd"
              tick={{ fontSize: 11, fill: 'var(--fg-muted)' }} tickMargin={8} />
            <YAxis tickFormatter={axisFormat ?? format} tickLine={false} axisLine={false} width={52} domain={yDomain ?? [0, 'auto']}
              tick={{ fontSize: 11, fill: 'var(--fg-muted)' }} allowDecimals={!whole} />
            <Tooltip
              cursor={{ stroke: 'var(--fg-muted)', strokeWidth: 1 }}
              content={(p) => <ChartTooltip active={p.active} payload={p.payload as never} label={p.label} series={series} format={format} weekly={weekly} />}
              isAnimationActive={false}
            />
            {visible.map((s) => {
              const i = series.indexOf(s)
              if (kind === 'area') {
                return (
                  <Area key={s.key} type="linear" dataKey={s.key} name={s.label} stackId="stack" stroke={s.color} strokeWidth={1.5}
                    fill={`url(#${gradientId}-${i})`} activeDot={{ r: 4, fill: s.color, stroke: 'var(--page)', strokeWidth: 2 }} isAnimationActive={false} />
                )
              }
              const dots = kind === 'line-dots'
              return [
                gapsDotted && (
                  <Line key={`${s.key}__gap`} type="linear" dataKey={s.key} name={`${s.label} (no data)`} stroke={s.color} strokeWidth={1.5}
                    strokeDasharray="2 4" connectNulls dot={false} activeDot={false} isAnimationActive={false} legendType="none" tooltipType="none" />
                ),
                <Line key={s.key} type="linear" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2}
                  dot={dots ? { r: 3.5, fill: 'var(--page)', stroke: s.color, strokeWidth: 2 } : false}
                  activeDot={{ r: 4.5, fill: s.color, stroke: 'var(--page)', strokeWidth: 2 }} isAnimationActive={false} connectNulls={false} />,
              ]
            })}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

// Horizontal meter bars on a grey track, one colour per row (time per station). `max` lets two lists share one scale.
export function BarList({ rows, format, max = Math.max(...rows.map((r) => r.value), 0), color, empty = 'No data in this range' }: { rows: { name: ReactNode; value: number; key?: string; note?: string }[]; format: (v: number) => string; max?: number; color?: string; empty?: string }) {
  if (!rows.length || max === 0) return <p className="py-6 text-center text-sm text-fg-muted">{empty}</p>
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li key={r.key ?? i}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-fg-2">{r.name}</span>
            <span className="shrink-0 tabular-nums">{r.note && <span className="mr-2 text-xs text-fg-muted">{r.note}</span>}<span className="font-medium">{format(r.value)}</span></span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={r.value} aria-label={typeof r.name === 'string' ? r.name : undefined}>
            <div className="h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: color ?? palette[i % palette.length] }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

// Tiny line without axes. Each sparkline has its own scale.
export function Sparkline({ values, color, width = 96, height = 24, className }: { values: (number | null)[]; color: string; width?: number; height?: number; className?: string }) {
  const nums = values.filter((v): v is number => typeof v === 'number')
  if (nums.length < 2) return <span className={cn('inline-block', className)} style={{ width, height }} />
  const min = Math.min(...nums), max = Math.max(...nums)
  const span = max - min || 1
  const pts = values.map((v, i) => (v === null ? null : `${(i / (values.length - 1)) * (width - 2) + 1},${height - 2 - ((v - min) / span) * (height - 4)}`)).filter(Boolean)
  return (
    <svg aria-hidden width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className}>
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}
