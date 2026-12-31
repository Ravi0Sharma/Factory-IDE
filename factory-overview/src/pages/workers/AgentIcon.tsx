// Worker icon in a coloured tile (Workers, agent page, Self-improvement rows, Automations).
import { ClipboardList, Code2, HardHat, ScanEye, Stethoscope } from 'lucide-react'
import { agent } from '@/data/factory'
import type { AgentId } from '@/data/types'
import { cn } from '@/lib/cn'

const icons = { foreman: HardHat, triage: Stethoscope, planner: ClipboardList, implementer: Code2, reviewer: ScanEye }

export function AgentIcon({ id, size = 40, className }: { id: AgentId; size?: number; className?: string }) {
  const Icon = icons[id]
  const a = agent(id)
  return (
    <span aria-hidden className={cn('grid shrink-0 place-items-center rounded-md text-white', className)} style={{ width: size, height: size, background: a.color }}>
      <Icon style={{ width: size * 0.5, height: size * 0.5 }} />
    </span>
  )
}
