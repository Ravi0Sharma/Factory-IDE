import { MessageSquare } from 'lucide-react'
import { useNavigate } from 'react-router'
import { host } from '@/api/host'
import type { Run, RunState } from '@/api/types'
import { cn } from '@/lib/cn'
import { shortAgo, usd } from '@/lib/format'
import { agentName, stateColor, stateName, stationName } from '@/lib/stations'
import { Button, Pill, RunningPixels, Skeleton } from './ui'

export function StateBadge({ state }: { state: RunState }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-medium text-fg-2">
      {state === 'running' ? <RunningPixels className="size-3.5" /> : <span aria-hidden className="size-2 rounded-full" style={{ background: stateColor[state] }} />}
      {stateName[state]}
    </span>
  )
}

export function OpenChat({ run }: { run: Run }) {
  if (!run.chatId) return null
  return <Button icon={<MessageSquare className="size-3.5" />} onPress={() => host().openChat(run.chatId!)}>Open chat</Button>
}

// One run as a row: title and why it is where it is, then stage, state, agent, cost and time.
export function RunRow({ run, now }: { run: Run; now: number }) {
  const navigate = useNavigate()
  return (
    <li>
      <button onClick={() => navigate(`/runs/${encodeURIComponent(run.id)}`)}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-left hover:bg-surface md:grid-cols-[minmax(0,1fr)_110px_100px_100px_64px_44px]">
        <span className="min-w-0">
          <span className="flex items-center gap-2"><span className="truncate font-medium">{run.title}</span>{run.outcome?.state === 'reworked' && <Pill tone="yellow">Reworked</Pill>}</span>
          <span className="block truncate text-xs text-fg-3">{run.reason || run.beadId || run.goal || 'No task linked'}</span>
        </span>
        <span className="hidden truncate text-xs text-fg-2 md:block">{stationName[run.stage]}</span>
        <StateBadge state={run.state} />
        <span className="hidden truncate text-xs text-fg-3 md:block">{run.agent ? agentName[run.agent] ?? run.agent : ''}</span>
        <span className="hidden text-right text-xs tabular-nums text-fg-3 md:block">{run.costUsd === null ? '' : usd(run.costUsd)}</span>
        <span className="hidden text-right text-xs tabular-nums text-fg-3 md:block">{shortAgo(run.updatedAt, now)}</span>
      </button>
    </li>
  )
}

export function RunRows({ runs, now, className }: { runs: Run[]; now: number; className?: string }) {
  return <ul className={cn('divide-y divide-line', className)}>{runs.map((r) => <RunRow key={r.id} run={r} now={now} />)}</ul>
}

export const RowsSkeleton = () => <div aria-busy aria-label="Loading" className="space-y-2 p-4">{[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-11 w-full" />)}</div>
