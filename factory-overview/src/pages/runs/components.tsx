// Reusable run UI (Agent A): run rows, status cells, labels, creator avatars, agent icons and the run hover card.
// Other pages (Inbox, Blueprint, Scorers, Benchmarks) import these so runs look the same everywhere.
import { ChevronDown, ChevronRight, CirclePlay, ClipboardList, Code2, Copy, Eye, Flag, GitPullRequest, ListTodo, Package, ScanSearch, ScrollText, Stethoscope, type LucideIcon } from 'lucide-react'
import { useState, type MouseEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { MediaBadge, PRBadge, SourceMark, StateBox, StatePill, sourceLabel } from '@/components/run'
import { Skeleton } from '@/components/ui'
import { agent } from '@/data/factory'
import { me, person } from '@/data/people'
import { childrenOf } from '@/data/runs'
import { totalCost, type AgentId, type PullRequest, type Run } from '@/data/types'
import { useNow } from '@/lib/clock'
import { cn } from '@/lib/cn'
import { duration, relativeTime, shortAgo, usd } from '@/lib/format'
import { paths } from '@/shell/paths'

// ---------- People and agents ----------

export const creatorName = (c: Run['creator']) => (c === 'foreman' ? 'Foreman' : person(c).name)

export function CreatorAvatar({ creator, size = 20, className }: { creator: Run['creator']; size?: number; className?: string }) {
  if (creator === 'foreman') return <AgentIcon id="foreman" size={size} className={cn('rounded-full', className)} />
  const p = person(creator)
  return (
    <span aria-label={p.name} title={p.name} style={{ width: size, height: size, background: p.color, fontSize: Math.max(9, size * 0.45) }}
      className={cn('inline-grid shrink-0 place-items-center rounded-full font-semibold text-white', className)}>{p.initials}</span>
  )
}

const agentGlyph: Record<AgentId, (cls: string) => ReactNode> = {
  foreman: (cls) => <svg viewBox="0 0 24 24" className={cls} aria-hidden><path d="M12 4 20 19H4z" fill="currentColor" /></svg>,
  triage: (cls) => <Stethoscope className={cls} />,
  planner: (cls) => <ClipboardList className={cls} />,
  implementer: (cls) => <Code2 className={cls} />,
  reviewer: (cls) => <Eye className={cls} />,
}

// Coloured square with the agent's glyph (Workers cards use 40 px, rows use 16–24 px).
export function AgentIcon({ id, size = 20, className }: { id: AgentId; size?: number; className?: string }) {
  const a = agent(id)
  return (
    <span role="img" aria-label={a.name} style={{ width: size, height: size, background: a.color }}
      className={cn('inline-grid shrink-0 place-items-center rounded text-white', id === 'foreman' && 'dark:bg-neutral-50! dark:text-neutral-950', className)}>
      {agentGlyph[id](cn(size <= 16 ? 'size-2.5' : size <= 24 ? 'size-3' : 'size-5'))}
    </span>
  )
}

// Stage icons, shared by run logs and the Blueprint diagram. Accepts a stage name or a key like "delivery.triage".
const stageIcons: Record<string, LucideIcon> = { start: CirclePlay, delivery: Package, triage: ScanSearch, plan: ListTodo, implement: Code2, review: GitPullRequest, end: Flag, recap: ScrollText }
export const stageIconFor = (name: string): LucideIcon => stageIcons[name.split('.').pop() ?? name] ?? CirclePlay
export function StageIcon({ name, className }: { name: string; className?: string }) {
  const Icon = stageIconFor(name)
  return <Icon aria-hidden className={cn('size-4 shrink-0', className)} />
}

// ---------- Small helpers ----------

export function copyText(text: string, what = 'Copied') {
  void navigator.clipboard?.writeText(text).catch(() => undefined)
  toast.success(`${what} to clipboard`, { position: 'bottom-right', duration: 1800 })
}
export function CopyButton({ text, label }: { text: string; label: string }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={(e) => { e.stopPropagation(); copyText(text) }}
      className="inline-grid size-5 shrink-0 place-items-center rounded text-fg-muted hover:bg-surface-2 hover:text-fg">
      <Copy className="size-3" />
    </button>
  )
}

const stop = (e: MouseEvent) => e.stopPropagation()

// PR badge that opens the demo destination page in a new tab.
export function PRLink({ pr, compact }: { pr: PullRequest; compact?: boolean }) {
  return (
    <a href={paths.destination(`pr-${pr.number}`)} target="_blank" rel="noreferrer" onClick={stop} aria-label={`Pull request #${pr.number} (${pr.status})`} className="relative z-10 rounded-full hover:ring-1 hover:ring-line-field">
      <PRBadge pr={pr} compact={compact} />
    </a>
  )
}

export function SourcePill({ run }: { run: Run }) {
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-line bg-page px-1.5 text-xs font-medium text-fg-2">
      <SourceMark source={run.source} />{sourceLabel[run.source]}
    </span>
  )
}

// Labels on the right of a row. In a narrow row they overlap and spread out on hover.
export function RunLabels({ run, className }: { run: Run; className?: string }) {
  return (
    <span className={cn('flex shrink-0 items-center gap-1 @max-[720px]:gap-0 @max-[720px]:-space-x-3 @max-[720px]:group-hover/row:space-x-1 [&>*]:transition-[margin] [&>*]:duration-150', className)}>
      {run.artifacts.prs.map((pr) => <PRLink key={pr.number} pr={pr} compact />)}
      <MediaBadge run={run} />
      <SourcePill run={run} />
    </span>
  )
}

// 24 px status box. With sub-runs it carries a black count; on hover it turns into an expand arrow.
export function RunStatusCell({ run, childCount = 0, expanded, onToggle }: { run: Run; childCount?: number; expanded?: boolean; onToggle?: () => void }) {
  if (!childCount || !onToggle) return <StateBox state={run.state} />
  return (
    <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggle() }} aria-expanded={expanded} aria-label={expanded ? 'Hide sub-runs' : `Show ${childCount} sub-runs`}
      className="group/status relative z-10 grid size-6 shrink-0 place-items-center rounded-md">
      <span className={cn(expanded ? 'hidden' : 'group-hover/status:hidden group-focus-visible/status:hidden')}><StateBox state={run.state} count={childCount} /></span>
      <span className={cn('size-6 place-items-center rounded-md bg-surface-2 text-fg-2', expanded ? 'grid' : 'hidden group-hover/status:grid group-focus-visible/status:grid')}>
        {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
      </span>
    </button>
  )
}

// ---------- Rows ----------

export function RunTitle({ run }: { run: Run }) {
  const mine = run.creator === me.id
  return (
    <span className="group/title relative min-w-0 truncate font-semibold">
      {run.title}
      {!mine && (
        <span role="tooltip" className="pointer-events-none absolute top-full left-0 z-30 mt-1 hidden w-max max-w-64 rounded-md bg-neutral-950 px-2 py-1 text-xs font-normal whitespace-normal text-white shadow-menu group-hover/title:block dark:bg-black">
          Only {creatorName(run.creator)} can rename this run. You can rename runs you started.
        </span>
      )}
    </span>
  )
}

export function RunRow({ run, to, onOpen, active, expandable = true, className, trailing }: {
  run: Run
  to?: string
  onOpen?: (run: Run) => void
  active?: boolean
  expandable?: boolean
  className?: string
  trailing?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const now = useNow(30_000)
  const kids = expandable ? run.children.length : 0
  const href = to ?? paths.run(run.run_id)
  return (
    <div className={className}>
      <div className={cn('group/row @container relative flex h-12 items-center gap-3 rounded-lg px-2 py-3 hover:bg-surface', active && 'bg-surface-2')}>
        {onOpen
          ? <button type="button" onClick={() => onOpen(run)} aria-label={run.title} className="absolute inset-0 rounded-lg" />
          : <Link to={href} aria-label={run.title} className="absolute inset-0 rounded-lg" />}
        <RunStatusCell run={run} childCount={kids} expanded={open} onToggle={() => setOpen(!open)} />
        <span className="pointer-events-none flex min-w-0 flex-1 items-center gap-3">
          <span className="pointer-events-auto min-w-0 truncate"><RunTitle run={run} /></span>
          <span className="flex-1" />
          <span className="pointer-events-auto"><RunLabels run={run} /></span>
          <CreatorAvatar creator={run.creator} />
          <span className="w-24 shrink-0 text-right text-xs text-fg-muted" title={new Date(run.updated_at).toLocaleString()}>{relativeTime(run.updated_at, now)}</span>
          {trailing}
        </span>
      </div>
      {open && <SubRunRows run={run} />}
    </div>
  )
}

export function SubRunRows({ run }: { run: Run }) {
  const navigate = useNavigate()
  const kids = childrenOf(run)
  return (
    <div role="group" aria-label={`Sub-runs of ${run.title}`} className="ml-9 border-l border-line pl-3">
      {kids.map((c) => (
        <button key={c.run_id} type="button" onClick={() => navigate(paths.run(c.run_id))}
          className="flex h-10 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-surface">
          <StateBox state={c.state} />
          <span className="font-medium">{c.title}</span>
          <span className="flex items-center gap-1.5 text-xs text-fg-2"><AgentIcon id={c.executor} size={16} />{agent(c.executor).name}</span>
          <span className="flex-1" />
          <span className="text-xs text-fg-muted">{c.state === 'INPROGRESS' ? 'Running' : duration(c.duration_s)}</span>
        </button>
      ))}
    </div>
  )
}

export function RunRowSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div aria-busy aria-label="Loading runs" className="space-y-0">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex h-12 items-center gap-3 px-2">
          <Skeleton className="size-6 rounded-md" />
          <Skeleton className="h-4" style={{ width: `${30 + ((i * 17) % 35)}%` }} />
          <span className="flex-1" />
          <Skeleton className="h-5 w-16 rounded-full" />
          <Skeleton className="size-5 rounded-full" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  )
}

// Card shown when hovering a run (Blueprint squares): status pill, title, creator and cost.
export function RunHoverCard({ run }: { run: Run }) {
  const now = useNow(30_000)
  return (
    <div className="w-72 space-y-2 text-left">
      <div className="flex items-center gap-2"><StatePill state={run.state} /><span className="text-xs text-fg-muted">{shortAgo(run.updated_at, now)} ago</span></div>
      <p className="text-sm font-semibold text-fg">{run.title}</p>
      <div className="flex items-center justify-between text-xs text-fg-2">
        <span className="flex items-center gap-1.5"><CreatorAvatar creator={run.creator} size={16} />{creatorName(run.creator)}</span>
        <span>{usd(totalCost(run))}</span>
      </div>
    </div>
  )
}
