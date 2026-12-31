// The run's chat log (spec: Körningsdetalj → Loggens delar i ordning): request bubble, Foreman's reply,
// "Launched 1 worker", stage and worker rows, "Worked for" and the final answer.
import { Bot, Check, ChevronDown, ChevronRight, CircleCheck, CircleX, GitBranch } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { StateBox } from '@/components/run'
import { RunningPixels } from '@/components/ui'
import { agent } from '@/data/factory'
import type { LogBlock, RunLog, SourceRef } from '@/data/runLogs'
import { stageLabel } from '@/data/runLogs'
import type { Run } from '@/data/types'
import { useNow } from '@/lib/clock'
import { cn } from '@/lib/cn'
import { duration, formatDateTime, formatTime, relativeTime } from '@/lib/format'
import { paths } from '@/shell/paths'
import { AgentIcon, CreatorAvatar, PRLink, StageIcon, creatorName } from './components'
import { WorkedFor } from './WorkedFor'

export function internalHref(ref: string) {
  const [kind, id] = ref.split(':')
  if (kind === 'automation') return paths.automation(id)
  if (kind === 'webhook') return paths.webhook(id)
  if (kind === 'run') return paths.run(id)
  if (kind === 'self-improvement') return paths.selfImprovement
  return paths.runs()
}

function SourceLink({ source }: { source: SourceRef }) {
  if (source.external) return <a href={paths.destination(source.external)} target="_blank" rel="noreferrer" className="hover:text-fg hover:underline">{source.label}</a>
  if (source.internal) return <Link to={internalHref(source.internal)} className="hover:text-fg hover:underline">{source.label}</Link>
  return <span>{source.label}</span>
}

function Request({ block }: { block: Extract<LogBlock, { type: 'request' }> }) {
  const now = useNow(30_000)
  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-surface-2 px-4 py-2.5 text-sm whitespace-pre-line text-fg">{block.text}</div>
      <div className="flex items-center gap-1.5 text-xs text-fg-muted">
        <CreatorAvatar creator={block.author} size={16} />
        <span className="font-medium text-fg-2">{creatorName(block.author)}</span>
        <SourceLink source={block.source} />
        <span aria-hidden>·</span>
        <time dateTime={new Date(block.at).toISOString()} title={formatDateTime(block.at)}>{relativeTime(block.at, now)}</time>
      </div>
    </div>
  )
}

function Launch({ block, onOpen }: { block: Extract<LogBlock, { type: 'launch' }>; onOpen: (runId: string) => void }) {
  const [open, setOpen] = useState(false)
  const n = block.workers.length
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-1.5 text-sm text-fg-2 hover:text-fg">
        <Bot className="size-4 text-fg-muted" />Launched {n} worker{n === 1 ? '' : 's'}
        {open ? <ChevronDown className="size-3.5 text-fg-muted" /> : <ChevronRight className="size-3.5 text-fg-muted" />}
      </button>
      {open && (
        <div className="mt-1.5 space-y-1 border-l border-line pl-3">
          {block.workers.map((w) => (
            <button key={w.runId} type="button" onClick={() => onOpen(w.runId)} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-surface-2">
              <StateBox state={w.state} />
              <span className="font-medium">{agent(w.agent).name}</span>
              <span className="min-w-0 flex-1 truncate text-fg-2">{w.task}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Stage row + worker row. Quirk kept from the original: blocked and failed stages still say "Completed".
function StageRows({ block, onOpen }: { block: Extract<LogBlock, { type: 'stage' }>; onOpen: (runId: string) => void }) {
  const now = useNow(1000)
  const running = block.state === 'INPROGRESS'
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <div className="flex h-9 items-center gap-2 border-b border-line bg-surface px-3 text-sm">
        <StageIcon name={block.stage} className="text-fg-muted" />
        <span className="font-medium">{stageLabel[block.stage]}</span>
        <span className="text-xs text-fg-muted">Stage</span>
      </div>
      <button type="button" onClick={() => onOpen(block.runId)} className="flex h-10 w-full items-center gap-2 px-3 text-left text-sm hover:bg-surface-2">
        <AgentIcon id={block.agent} size={20} />
        <span className="font-medium">{agent(block.agent).name}</span>
        <span className="flex-1" />
        {running ? (
          <span className="flex items-center gap-1.5 text-xs text-fg-2"><RunningPixels />Running for {duration(Math.max(0, (now - block.at) / 1000))}</span>
        ) : (
          <span className="flex items-center gap-1.5 text-xs text-fg-2">Completed in {duration(block.seconds, 'long')}<CircleCheck className="size-4 text-[#45bb00]" /></span>
        )}
      </button>
    </div>
  )
}

function Final({ block, run }: { block: Extract<LogBlock, { type: 'final' }>; run: Run }) {
  const pr = run.root_run_id ? undefined : run.artifacts.prs[0]
  return (
    <div className="space-y-2">
      {block.author !== 'foreman' && <p className="flex items-center gap-1.5 text-xs text-fg-muted"><AgentIcon id={block.author} size={16} />{agent(block.author).name}</p>}
      <p className="text-sm leading-6 whitespace-pre-line text-fg">{block.text}</p>
      {pr && (
        <div className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm">
          <PRLink pr={pr} />
          <span className="min-w-0 flex-1 truncate">{pr.title}</span>
          <span className="flex items-center gap-1 font-mono text-xs text-fg-muted"><GitBranch className="size-3.5" />{pr.branch}</span>
        </div>
      )}
      <p className="text-xs text-fg-muted">{formatTime(block.at)}</p>
    </div>
  )
}

function ScoreResult({ block }: { block: Extract<LogBlock, { type: 'score' }> }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-sm">
        {block.pass ? <CircleCheck className="size-4 text-[#45bb00]" /> : <CircleX className="size-4 text-red-600" />}
        <span className="font-semibold">{block.pass ? 'PASS' : 'FAIL'}</span>
        <span className="rounded bg-surface-2 px-1.5 font-mono text-xs">{block.classification}</span>
        <span className="text-xs text-fg-muted">{block.scorer}</span>
      </div>
      <p className="text-sm text-fg-2">{block.text}</p>
      {block.target && <Link to={paths.run(block.target.run_id)} className="text-xs font-medium text-accent-600 hover:underline">Open the scored run</Link>}
    </div>
  )
}

export function RunLogView({ run, log, showThinking = true, showToolCalls = true, onOpenSubRun, blockRef }: {
  run: Run
  log: RunLog
  showThinking?: boolean
  showToolCalls?: boolean
  onOpenSubRun: (runId: string) => void
  blockRef?: (id: string, at: number) => (el: HTMLElement | null) => void
}) {
  return (
    <div className="space-y-5">
      {log.blocks.map((b) => (
        <section key={b.id} ref={blockRef?.(b.id, b.at)} data-at={b.at} className={cn(b.type === 'text' && 'text-sm leading-6')}>
          {b.type === 'request' && <Request block={b} />}
          {b.type === 'text' && (
            <div>
              {b.author !== 'foreman' && <p className="mb-1 flex items-center gap-1.5 text-xs text-fg-muted"><AgentIcon id={b.author} size={16} />{agent(b.author).name}</p>}
              <p className="whitespace-pre-line">{b.text}</p>
            </div>
          )}
          {b.type === 'launch' && <Launch block={b} onOpen={onOpenSubRun} />}
          {b.type === 'stage' && <StageRows block={b} onOpen={onOpenSubRun} />}
          {b.type === 'worked' && <WorkedFor seconds={b.seconds} events={b.events} showThinking={showThinking} showToolCalls={showToolCalls} />}
          {b.type === 'final' && <Final block={b} run={run} />}
          {b.type === 'score' && <ScoreResult block={b} />}
        </section>
      ))}
      {run.root_run_id && run.state === 'SUCCEEDED' && (
        <p className="flex items-center justify-center gap-1.5 border-t border-line pt-4 text-xs text-fg-muted"><Check className="size-3.5 text-[#45bb00]" />Worker task completed</p>
      )}
    </div>
  )
}
