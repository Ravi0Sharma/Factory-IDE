// Blueprint diagram: stage nodes, run squares, transition lines and integrations, drawn in the canvas's own
// coordinates (760 × 1016 for the factory, 800 × 820 for the Delivery sub-stage). Spec: Blueprint, Blueprint-banor.
import { ArrowUpRight, ClipboardList, Code2, Flag, Package, Play, ScanEye, ScrollText, Stethoscope } from 'lucide-react'
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { Button as AriaButton } from 'react-aria-components'
import { useNavigate } from 'react-router'
import { StatePill } from '@/components/run'
import { Tip } from '@/components/ui'
import { agent, integrationsOnCanvas, nodeBoxes, transitions } from '@/data/factory'
import { deliveryNodes, deliveryPaths } from '@/data/delivery'
import { displayName, isNested } from '@/data/a-blueprint'
import { totalCost, type Run } from '@/data/types'
import { cn } from '@/lib/cn'
import { usd } from '@/lib/format'
import { SourceMark } from '@/components/run'
import { paths } from '@/shell/paths'
import { creatorOf, squareColour, squaresFor } from './model'

const stageIcons: Record<string, typeof Play> = { start: Play, delivery: Package, triage: Stethoscope, plan: ClipboardList, implement: Code2, review: ScanEye, end: Flag, recap: ScrollText }
export const StageIcon = ({ stageKey, className }: { stageKey: string; className?: string }) => {
  const Icon = stageIcons[stageKey.split('.').pop() ?? ''] ?? Play
  return <Icon className={className} aria-hidden />
}

export type DiagramProps = {
  scope: 'factory' | 'delivery'
  stage: string | null
  transition: string | null
  onStage: (key: string) => void
  onTransition: (id: string) => void
  onOpenDelivery: () => void
}

const activate = (fn: () => void) => (e: KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn() }
}

export function Diagram(p: DiagramProps) {
  const [hover, setHover] = useState<string | null>(null)
  const selT = p.transition ? transitions.find((t) => t.id === p.transition) : undefined
  const lit = selT ? new Set([selT.from, selT.to]) : null
  const groupSelected = p.stage !== null && isNested(p.stage)

  const boxes = p.scope === 'factory'
    ? Object.entries(nodeBoxes).map(([key, b]) => ({ key, ...b }))
    : deliveryNodes.map((n) => ({ ...n, nested: false }))
  const edges = p.scope === 'factory' ? transitions : transitions.filter((t) => deliveryPaths[t.id]).map((t) => ({ ...t, path: deliveryPaths[t.id] }))

  return (
    <>
      {boxes.map((b) => {
        const dim = lit ? !lit.has(b.key) && !(b.key === 'delivery' && [...lit].some(isNested)) : false
        return b.key === 'delivery'
          ? <DeliveryGroup key={b.key} box={b} selected={p.stage === 'delivery'} groupSelected={groupSelected} dim={dim} onSelect={() => p.onStage('delivery')} onOpen={p.onOpenDelivery} onHover={setHover} />
          : <StageNode key={b.key} stageKey={b.key} box={b} nested={!!b.nested} selected={p.stage === b.key} dim={dim} onSelect={() => p.onStage(b.key)} onHover={setHover}
              footer={p.scope === 'delivery' ? <WorkerFooter id={(b as (typeof deliveryNodes)[number]).worker} /> : !b.nested && b.key !== 'end' ? <WorkerFooter id="foreman" /> : null} />
      })}
      <svg className="pointer-events-none absolute inset-0 overflow-visible" width="100%" height="100%" aria-label="Transitions">
        <defs>
          {(['line', 'hot', 'sel'] as const).map((k) => (
            <marker key={k} id={`bp-arrow-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill={k === 'sel' ? '#3b82f6' : k === 'hot' ? 'var(--fg)' : 'var(--bp-line)'} />
            </marker>
          ))}
        </defs>
        {p.scope === 'factory' && integrationsOnCanvas.map((i) => <IntegrationLink key={i.id} id={i.id} />)}
        {edges.map((t) => {
          const selected = t.id === p.transition
          const hot = !selected && hover !== null && (t.from === hover || t.to === hover)
          const dim = (selT && !selected) || false
          const tone = selected ? 'sel' : hot ? 'hot' : 'line'
          return (
            <g key={t.id} className={cn('pointer-events-auto cursor-pointer outline-none transition-opacity [&:focus-visible>path:last-child]:stroke-[#3b82f6]', dim && 'opacity-30')} data-interactive
              role="button" tabIndex={0} aria-label={`Transition from ${qualified(t.from)} to ${qualified(t.to)}: ${t.label}`} aria-pressed={selected}
              onClick={() => p.onTransition(t.id)} onKeyDown={activate(() => p.onTransition(t.id))}>
              <path d={t.path} fill="none" stroke="transparent" strokeWidth={16} />
              <path d={t.path} fill="none" stroke={selected ? '#3b82f6' : hot ? 'var(--fg)' : 'var(--bp-line)'} strokeWidth={selected || hot ? 2 : 1.25} markerEnd={`url(#bp-arrow-${tone})`} />
              <circle cx={startOf(t.path)[0]} cy={startOf(t.path)[1]} r={2.5} fill={selected ? '#3b82f6' : hot ? 'var(--fg)' : 'var(--bp-line)'} />
            </g>
          )
        })}
      </svg>
      {p.scope === 'factory' && integrationsOnCanvas.map((i) => <IntegrationBox key={i.id} id={i.id} label={i.label} />)}
    </>
  )
}

const qualified = (key: string) => (isNested(key) ? `Delivery ${displayName(key)}` : displayName(key))
const startOf = (path: string) => (path.match(/^M\s*([\d.]+)[ ,]+([\d.]+)/)?.slice(1).map(Number) ?? [0, 0]) as [number, number]

const nodeBg = 'color-mix(in srgb, var(--page) 94%, var(--fg))'

function StageNode({ stageKey, box, nested, selected, dim, onSelect, onHover, footer }: {
  stageKey: string; box: { x: number; y: number; w: number; h: number }; nested: boolean; selected: boolean; dim: boolean
  onSelect: () => void; onHover: (k: string | null) => void; footer: ReactNode
}) {
  const { all, shown, more } = squaresFor(stageKey)
  return (
    <div data-interactive role="button" tabIndex={0} aria-pressed={selected} aria-label={`${qualified(stageKey)} stage, ${all.length} runs`}
      onClick={onSelect} onKeyDown={activate(onSelect)} onMouseEnter={() => onHover(stageKey)} onMouseLeave={() => onHover(null)}
      className={cn('absolute flex cursor-pointer flex-col justify-center rounded-lg px-3 text-fg outline-none transition-[opacity,border-color] focus-visible:ring-2 focus-visible:ring-blue-500',
        nested ? 'border' : 'border-2', selected ? 'border-blue-500 !bg-page' : 'border-line-field hover:border-fg-muted', dim && 'opacity-30')}
      style={{ left: box.x, top: box.y, width: box.w, height: box.h, background: nodeBg }}>
      <div className="flex items-center gap-2 text-sm font-medium">
        <StageIcon stageKey={stageKey} className="size-4 text-fg-3" />
        <span className="flex-1 truncate">{displayName(stageKey)}</span>
        {all.length > 0 && <span className="text-xs tabular-nums text-fg-3">{all.length}</span>}
      </div>
      {shown.length > 0 && (
        <div className="mt-1.5 flex items-center gap-1">
          {shown.map((r) => <RunSquare key={r.run_id} run={r} stageKey={stageKey} />)}
          {more > 0 && <span className="ml-0.5 text-xs text-fg-3">+{more}</span>}
        </div>
      )}
      {footer}
    </div>
  )
}

function WorkerFooter({ id }: { id: Parameters<typeof agent>[0] }) {
  return <p className="mt-1 truncate text-xs text-fg-3">Orchestrated by {agent(id).name.toLowerCase()}</p>
}

function DeliveryGroup({ box, selected, groupSelected, dim, onSelect, onOpen, onHover }: {
  box: { x: number; y: number; w: number; h: number }; selected: boolean; groupSelected: boolean; dim: boolean
  onSelect: () => void; onOpen: () => void; onHover: (k: string | null) => void
}) {
  const count = squaresFor('delivery').all.length
  return (
    <div className={cn('group/delivery absolute rounded-xl border-2 transition-[opacity,border-color]', selected ? 'border-blue-500' : groupSelected ? 'border-fg' : 'border-line-field', dim && 'opacity-30')}
      style={{ left: box.x, top: box.y, width: box.w, height: box.h, background: selected ? 'var(--page)' : 'color-mix(in srgb, var(--page) 60%, transparent)' }}
      onMouseEnter={() => onHover('delivery')} onMouseLeave={() => onHover(null)}>
      <div data-interactive role="button" tabIndex={0} aria-pressed={selected} aria-label={`Delivery stage, ${count} runs`} onClick={onSelect} onKeyDown={activate(onSelect)}
        className="flex h-10 cursor-pointer items-center gap-2 rounded-t-xl px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
        <StageIcon stageKey="delivery" className="size-4 text-fg-3" />
        <span>Delivery</span>
        <span className="text-xs font-normal text-fg-3">Orchestrated by foreman</span>
        <span className="flex-1" />
        <Tip content="Open the Delivery sub-stage">
          <AriaButton data-interactive aria-label="Open Delivery sub-stage" onPress={onOpen}
            className="grid size-6 place-items-center rounded text-fg-3 opacity-0 outline-none group-hover/delivery:opacity-100 hover:bg-surface-3 hover:text-fg data-[focus-visible]:opacity-100 data-[focus-visible]:ring-2 data-[focus-visible]:ring-blue-500">
            <ArrowUpRight className="size-4" />
          </AriaButton>
        </Tip>
      </div>
    </div>
  )
}

export function RunSquare({ run, stageKey, size = 16 }: { run: Run; stageKey: string; size?: number }) {
  const navigate = useNavigate()
  const who = creatorOf(run)
  return (
    <Tip delay={150} content={
      <span className="block w-56 space-y-1 py-1">
        <StatePill state={run.state} />
        <span className="block font-medium leading-snug">{run.title}</span>
        <span className="block text-neutral-300">{who.name} · {usd(totalCost(run))}</span>
      </span>
    }>
      <AriaButton data-interactive aria-label={`${run.title} (open run)`} onPress={() => navigate(paths.run(run.run_id))}
        className="shrink-0 rounded-[2px] outline-none transition-transform hover:scale-125 data-[focus-visible]:ring-2 data-[focus-visible]:ring-blue-500"
        style={{ width: size, height: size, background: squareColour(run, stageKey) }} />
    </Tip>
  )
}

// Integrations hang off the graph with dotted lines: Slack and Linear into Start, GitHub out of End.
const integrationBoxes: Record<string, { x: number; y: number; to: [number, number] }> = {
  slack: { x: 12, y: 28, to: [144, 56] },
  linear: { x: 12, y: 80, to: [144, 80] },
  github: { x: 540, y: 932, to: [464, 950] },
}
function IntegrationLink({ id }: { id: string }) {
  const b = integrationBoxes[id]
  const from: [number, number] = id === 'github' ? [b.to[0], b.to[1]] : [b.x + 96, b.y + 16]
  const to: [number, number] = id === 'github' ? [b.x, b.y + 16] : b.to
  return <path d={`M${from[0]} ${from[1]} C${(from[0] + to[0]) / 2} ${from[1]}, ${(from[0] + to[0]) / 2} ${to[1]}, ${to[0]} ${to[1]}`} fill="none" stroke="var(--bp-line)" strokeDasharray="2 4" strokeLinecap="round" />
}
function IntegrationBox({ id, label }: { id: string; label: string }) {
  const b = integrationBoxes[id]
  return (
    <div className="absolute flex h-8 w-24 items-center gap-1.5 rounded-md border border-line bg-page px-2 text-xs font-medium text-fg-2" style={{ left: b.x, top: b.y }}>
      <SourceMark source={id as 'slack' | 'linear' | 'github'} className="size-3.5" />{label}
    </div>
  )
}
