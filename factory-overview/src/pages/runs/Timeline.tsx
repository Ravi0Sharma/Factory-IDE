// Run timeline (spec: Körningsdetalj → Tidslinje): a Stages strip and one 36 px lane per agent, a time axis,
// a blue marker for where the log is scrolled to, a two-handle range to zoom in time, lane filter and follow-log.
import { Check, ListFilter, LocateFixed, Square, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Slider, SliderThumb, SliderTrack } from 'react-aria-components'
import { Menu, MenuItem } from '@/components/menu'
import { IconButton } from '@/components/ui'
import { stateLabel } from '@/components/run'
import { agent } from '@/data/factory'
import { laneColor, laneOrder, stageColor, stageLabel, type Timeline as TL, type TimelineBar } from '@/data/runLogs'
import type { AgentId } from '@/data/types'
import { cn } from '@/lib/cn'
import { duration, formatTime, num, usd } from '@/lib/format'

const LABEL_W = 128

export function niceTicks(start: number, end: number, target = 6) {
  const span = Math.max(1, end - start)
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 240].map((m) => m * 60_000)
  const step = steps.find((s) => span / s <= target) ?? steps[steps.length - 1]
  const out: number[] = []
  for (let t = Math.ceil(start / step) * step; t <= end; t += step) out.push(t)
  return out
}

const barColor = (lane: AgentId) => (lane === 'foreman' ? 'var(--fg)' : laneColor[lane])

export function Timeline({ timeline, marker, follow, onFollow, onBarClick }: {
  timeline: TL
  marker: number | null
  follow: boolean
  onFollow: (v: boolean) => void
  onBarClick: (runId: string) => void
}) {
  const [range, setRange] = useState<number[]>([0, 100])
  const [lanes, setLanes] = useState<AgentId[]>(laneOrder)
  const [hover, setHover] = useState<{ bar: TimelineBar; x: number; y: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const span = timeline.end - timeline.start || 1
  const viewStart = timeline.start + (span * range[0]) / 100
  const viewEnd = timeline.start + (span * range[1]) / 100
  const vspan = Math.max(1, viewEnd - viewStart)
  const pos = (t: number) => ((t - viewStart) / vspan) * 100
  const ticks = useMemo(() => niceTicks(viewStart, viewEnd), [viewStart, viewEnd])
  const clip = (s: number, e: number) => {
    const l = Math.max(0, pos(s)), r = Math.min(100, pos(e))
    return r <= 0 || l >= 100 ? null : { left: `${l}%`, width: `${Math.max(0.4, r - l)}%` }
  }

  return (
    <section aria-label="Timeline" className="relative border-b border-line bg-page px-4 pt-2 pb-3">
      <div className="mb-1 flex items-center gap-1">
        <h2 className="text-xs font-semibold text-fg-2">Timeline</h2>
        <span className="flex-1" />
        <Menu label="Filter lanes" placement="bottom end" selectionMode="multiple" selectedKeys={lanes}
          onSelectionChange={(k) => setLanes(laneOrder.filter((l) => k.has(l)))}
          trigger={<IconButton label="Filter lanes" className="size-7"><ListFilter className="size-3.5" /></IconButton>}>
          {laneOrder.map((l) => <MenuItem key={l} id={l}>{agent(l).name}</MenuItem>)}
        </Menu>
        <IconButton label={follow ? 'Stop following the log' : 'Follow the log'} active={follow} className="size-7" onPress={() => onFollow(!follow)}><LocateFixed className="size-3.5" /></IconButton>
      </div>

      <div ref={box} className="relative" onMouseLeave={() => setHover(null)}>
        {/* Stages strip */}
        <div className="flex h-5 items-center">
          <span style={{ width: LABEL_W }} className="shrink-0 text-3xs font-medium text-fg-muted">Stages</span>
          <div className="relative h-1.5 flex-1">
            {timeline.stages.map((s, i) => {
              const style = clip(s.start, s.end)
              return style && <span key={i} title={stageLabel[s.stage]} style={{ ...style, background: stageColor[s.stage] }} className="absolute top-0 h-1.5 rounded-full" />
            })}
          </div>
        </div>
        {/* Lanes */}
        {lanes.map((lane) => (
          <div key={lane} className="flex h-9 items-center border-t border-line/60">
            <span style={{ width: LABEL_W }} className="shrink-0 truncate text-xs text-fg-2">{agent(lane).name}</span>
            <div className="relative h-full flex-1">
              {timeline.bars.filter((b) => b.lane === lane).map((b) => {
                const style = clip(b.start, b.end)
                if (!style) return null
                const Icon = b.state === 'SUCCEEDED' ? Check : b.state === 'FAILED' ? X : b.state === 'INPROGRESS' ? null : Square
                return (
                  <button key={b.id} type="button" aria-label={`${agent(b.lane).name}, round ${b.round}, ${stateLabel[b.state]}`}
                    onClick={() => onBarClick(b.runId)}
                    onMouseMove={(e) => { const r = box.current!.getBoundingClientRect(); setHover({ bar: b, x: e.clientX - r.left, y: e.clientY - r.top }) }}
                    onFocus={(e) => { const r = box.current!.getBoundingClientRect(), t = e.currentTarget.getBoundingClientRect(); setHover({ bar: b, x: t.left - r.left + 8, y: t.bottom - r.top }) }}
                    onBlur={() => setHover(null)}
                    style={{ ...style, background: barColor(b.lane) }}
                    className={cn('absolute top-2 flex h-5 items-center justify-end overflow-hidden rounded px-1 text-white outline-none focus-visible:ring-2 focus-visible:ring-accent-500', b.lane === 'foreman' && 'text-page', b.state === 'INPROGRESS' && 'animate-pulse')}>
                    {Icon && <Icon className="size-3 shrink-0" strokeWidth={3} />}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        {/* Axis */}
        <div className="flex h-5 items-end border-t border-line">
          <span style={{ width: LABEL_W }} className="shrink-0" />
          <div className="relative h-full flex-1">
            {ticks.map((t) => <span key={t} style={{ left: `${pos(t)}%` }} className="absolute bottom-0 -translate-x-1/2 text-3xs text-fg-muted tabular-nums">{formatTime(t)}</span>)}
          </div>
        </div>
        {/* Marker */}
        {marker !== null && pos(marker) >= 0 && pos(marker) <= 100 && (
          <div aria-hidden className="pointer-events-none absolute top-0 bottom-5" style={{ left: `calc(${LABEL_W}px + (100% - ${LABEL_W}px) * ${pos(marker) / 100})` }}>
            <span className="absolute top-0 bottom-0 w-px bg-accent-500" />
            <span className="absolute -top-1 -translate-x-1/2 rounded bg-accent-600 px-1 text-3xs font-medium text-white tabular-nums">{formatTime(marker)}</span>
          </div>
        )}
        {hover && (
          <div role="tooltip" style={{ left: Math.min(hover.x + 12, (box.current?.clientWidth ?? 600) - 240), top: hover.y + 12 }}
            className="pointer-events-none absolute z-20 w-56 rounded-lg border border-line bg-page p-3 text-xs shadow-menu">
            <p className="mb-1 flex items-center gap-1.5 font-semibold"><span className="size-2 rounded-full" style={{ background: barColor(hover.bar.lane) }} />{agent(hover.bar.lane).name} · round {hover.bar.round}</p>
            <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5 text-fg-2">
              <dt className="text-fg-muted">Status</dt><dd>{stateLabel[hover.bar.state]}</dd>
              <dt className="text-fg-muted">Start</dt><dd>{formatTime(hover.bar.start)}</dd>
              <dt className="text-fg-muted">End</dt><dd>{hover.bar.state === 'INPROGRESS' ? 'Running' : formatTime(hover.bar.end)}</dd>
              <dt className="text-fg-muted">Duration</dt><dd>{duration((hover.bar.end - hover.bar.start) / 1000)}</dd>
              <dt className="text-fg-muted">Model</dt><dd>{hover.bar.model}</dd>
              <dt className="text-fg-muted">Usage</dt><dd>{num(hover.bar.tokens)} tokens · {usd(hover.bar.cost)}</dd>
            </dl>
          </div>
        )}
      </div>

      {/* Zoom range */}
      <div className="mt-2 flex items-center">
        <span style={{ width: LABEL_W }} className="shrink-0 text-3xs text-fg-muted">Zoom</span>
        <Slider aria-label="Time range" value={range} onChange={(v) => setRange(v[1] - v[0] < 2 ? range : v)} minValue={0} maxValue={100} className="flex-1">
          <SliderTrack className="relative h-5 w-full">
            {({ state }) => (
              <>
                <span className="absolute top-1/2 h-1 w-full -translate-y-1/2 rounded-full bg-surface-3" />
                <span className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-accent-400" style={{ left: `${state.getThumbPercent(0) * 100}%`, width: `${(state.getThumbPercent(1) - state.getThumbPercent(0)) * 100}%` }} />
                {state.values.map((_, i) => (
                  <SliderThumb key={i} index={i} aria-label={i === 0 ? 'Range start' : 'Range end'}
                    className="top-1/2 size-3.5 rounded-full border-2 border-accent-600 bg-page shadow outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500" />
                ))}
              </>
            )}
          </SliderTrack>
        </Slider>
      </div>
    </section>
  )
}
