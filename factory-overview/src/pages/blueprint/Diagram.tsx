// The pipeline drawn from factory.json: stations can be dragged, and runs sit on the station they are at.
import { Bot, ClipboardList, Code2, Flag, Radar, ScanEye, ShieldCheck, Stethoscope, UserCheck } from 'lucide-react'
import { useRef } from 'react'
import { useNavigate } from 'react-router'
import type { Config, Run, Station } from '@/api/types'
import { Tip } from '@/components/ui'
import { Button as AriaButton } from 'react-aria-components'
import { cn } from '@/lib/cn'
import { agentName, stateColor, stateName, stationName } from '@/lib/stations'
import { canvasSize, edgeLabel, edgePath, NODE, nodePoint, toConfig, type Point } from './layout'

const icons: Record<Station, typeof Bot> = { triage: Stethoscope, plan: ClipboardList, build: Code2, risk: Radar, verify: ShieldCheck, review: ScanEye, human: UserCheck, ready: Flag }
export const StationIcon = ({ id, className }: { id: Station; className?: string }) => { const Icon = icons[id]; return <Icon className={className} aria-hidden /> }
const SQUARES = 8

export function Diagram({ config, runs, selected, route, zoom, onSelect, onMove }: {
  config: Config
  runs: Run[]
  selected: Station | null
  route: Station[]
  zoom: number
  onSelect: (id: Station) => void
  onMove: (id: Station, at: Point) => void
}) {
  const navigate = useNavigate()
  const drag = useRef<{ id: Station; px: number; py: number; from: Point; moved: boolean } | null>(null)
  const { nodes, edges } = config.workflow
  const at = new Map(nodes.map((n) => [n.id, nodePoint(n)]))
  const size = canvasSize(nodes)
  const taken = (a: Station, b: Station) => route.some((id, i) => id === a && route[i + 1] === b)
  return (
    <div className="relative" style={{ width: size.w, height: size.h }}>
      <svg className="pointer-events-none absolute inset-0 overflow-visible" width={size.w} height={size.h} aria-hidden>
        <defs>{(['line', 'sel', 'done'] as const).map((k) => (
          <marker key={k} id={`arrow-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill={tones[k]} /></marker>
        ))}</defs>
        {edges.map((e, i) => {
          const a = at.get(e.from), b = at.get(e.to)
          if (!a || !b) return null
          const tone = taken(e.from, e.to) ? 'done' : selected && (e.from === selected || e.to === selected) ? 'sel' : 'line'
          const { d, label } = edgePath(a, b, e.when === 'repair')
          const text = edgeLabel(e)
          return (
            <g key={i}>
              <path d={d} fill="none" stroke={tones[tone]} strokeWidth={tone === 'line' ? 1.25 : 2} strokeDasharray={e.when === 'repair' ? '4 4' : undefined} markerEnd={`url(#arrow-${tone})`} />
              {text && e.from === selected && <text x={label.x} y={label.y + 4} textAnchor="middle" fontSize={12} fill="var(--fg-2)" stroke="var(--bp-canvas)" strokeWidth={5} paintOrder="stroke">{text}</text>}
            </g>
          )
        })}
      </svg>
      {nodes.map((n) => {
        const p = at.get(n.id)!
        const here = runs.filter((r) => r.stage === n.id)
        const agent = n.agent ? agentName[n.agent] : ''
        return (
          <div key={n.id} data-interactive className="absolute" style={{ left: p.x, top: p.y, width: NODE.w, height: NODE.h }}>
            <button aria-pressed={selected === n.id} aria-label={`${stationName[n.id]}, ${here.length} runs`}
              onClick={() => { if (!drag.current?.moved) onSelect(n.id); drag.current = null }}
              onPointerDown={(e) => { if (e.button === 0) { drag.current = { id: n.id, px: e.clientX, py: e.clientY, from: p, moved: false }; e.currentTarget.setPointerCapture(e.pointerId) } }}
              onPointerMove={(e) => {
                const d = drag.current
                if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return
                const dx = e.clientX - d.px, dy = e.clientY - d.py
                if (!d.moved && Math.abs(dx) + Math.abs(dy) < 5) return
                d.moved = true
                onMove(n.id, toConfig({ x: d.from.x + dx / zoom, y: d.from.y + dy / zoom }))
              }}
              className={cn('flex h-full w-full touch-none flex-col items-start rounded-lg border-2 bg-surface px-3 pt-2 text-left',
                selected === n.id ? 'border-accent-500' : route.includes(n.id) ? 'border-[#45bb00]' : 'border-line-field hover:border-fg-muted', !here.length && 'justify-center pt-0')}>
              <span className="flex w-full items-center gap-2 text-sm font-medium"><StationIcon id={n.id} className="size-4 shrink-0 text-fg-3" /><span className="flex-1 truncate">{stationName[n.id]}</span>
                {here.length > 0 && <span className="text-xs font-normal tabular-nums text-fg-3">{here.length}</span>}</span>
              {!here.length && agent && <span className="pl-6 text-xs text-fg-3">{agent}</span>}
            </button>
            {here.length > 0 && (
              <div className="absolute bottom-2 left-3 flex items-center gap-1">
                {here.slice(0, SQUARES).map((r) => (
                  <Tip key={r.id} delay={150} content={<span className="block max-w-56"><span className="block font-medium">{r.title}</span>{stateName[r.state]}</span>}>
                    <AriaButton aria-label={`${r.title}, ${stateName[r.state]}`} onPress={() => navigate(`/runs/${encodeURIComponent(r.id)}`)} className="size-4 rounded-[3px] outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500" style={{ background: stateColor[r.state] }} />
                  </Tip>
                ))}
                {here.length > SQUARES && <span className="text-xs text-fg-3">+{here.length - SQUARES}</span>}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
const tones = { line: 'var(--bp-line)', sel: '#387aff', done: '#45bb00' }
