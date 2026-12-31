// Run status icons, pills, pull request and source badges. Shared by Inbox, Runs, Blueprint, Scorers and the sidebar.
import { Bot, Calendar, CircleDot, GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft, Globe, Image, Link2, Terminal, Video, Webhook, Zap } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import type { PullRequest, Run, RunSource, RunState } from '@/data/types'
import { PRODUCT } from '@/data/factory'
import { Pill } from './ui'

export const stateLabel: Record<RunState, string> = { INPROGRESS: 'Running', SUCCEEDED: 'Complete', FAILED: 'Failed', BLOCKED: 'Blocked', CANCELLED: 'Cancelled' }
export const stateColor: Record<RunState, string> = { INPROGRESS: '#e100a8', SUCCEEDED: '#45bb00', FAILED: '#ff5233', BLOCKED: '#f2541b', CANCELLED: '#a3a3a3' }

// Running: circle with a pie slice · Complete: check · Failed: triangle · Blocked: square · Cancelled: grey square.
export function StateGlyph({ state, className }: { state: RunState; className?: string }) {
  const c = stateColor[state]
  const props = { viewBox: '0 0 16 16', className: cn('size-4 shrink-0', className), 'aria-label': stateLabel[state], role: 'img' as const }
  switch (state) {
    case 'INPROGRESS':
      return <svg {...props}><circle cx="8" cy="8" r="6" fill="none" stroke={c} strokeWidth="1.6" /><path d="M8 8V3.2A4.8 4.8 0 0 1 12.8 8Z" fill={c} /></svg>
    case 'SUCCEEDED':
      return <svg {...props}><circle cx="8" cy="8" r="6.5" fill={c} /><path d="m5 8.2 2 2 4-4.2" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
    case 'FAILED':
      return <svg {...props}><path d="M8 2 14.5 13.5h-13Z" fill={c} /><path d="M8 6.5v3.2M8 11.4v.1" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" /></svg>
    case 'BLOCKED':
    case 'CANCELLED':
      return <svg {...props}><rect x="3" y="3" width="10" height="10" rx="2" fill={c} /></svg>
  }
}

// 24 px square with the coloured icon on a light tone of the same colour (Runs rows).
export function StateBox({ state, count, className }: { state: RunState; count?: number; className?: string }) {
  return (
    <span className={cn('relative inline-grid size-6 shrink-0 place-items-center rounded-md', className)} style={{ background: `${stateColor[state]}1a` }}>
      <StateGlyph state={state} />
      {count ? <span className="absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-neutral-950 px-1 text-3xs font-semibold text-white">{count}</span> : null}
    </span>
  )
}

export function StatePill({ state }: { state: RunState }) {
  if (state === 'INPROGRESS') return <Pill tone="running">Running</Pill>
  if (state === 'SUCCEEDED') return <Pill tone="green">Complete</Pill>
  if (state === 'FAILED') return <Pill tone="red">Failed</Pill>
  if (state === 'BLOCKED') return <Pill tone="yellow">Blocked</Pill>
  return <Pill>Cancelled</Pill>
}

const prIcon = { draft: GitPullRequestDraft, open: GitPullRequest, merged: GitMerge, closed: GitPullRequestClosed }
const prColor = { draft: '#737373', open: '#1a7f37', merged: '#8250df', closed: '#cf222e' }
export function PRBadge({ pr, compact }: { pr: PullRequest; compact?: boolean }) {
  const Icon = prIcon[pr.status]
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-line bg-page px-1.5 text-xs font-medium text-fg-2">
      <Icon className="size-3.5" style={{ color: prColor[pr.status] }} />#{pr.number}{!compact && pr.status === 'draft' ? ' draft' : ''}
    </span>
  )
}
export const MergedPill = () => <Pill tone="purple"><GitMerge className="size-3" />Merged</Pill>

// ---------- Sources ----------

// The 20 sources in the Runs source filter, in menu order.
export const sourceFilterList = [
  'Linear', 'Slack', 'Teams', 'API', 'Factory MCP', `${PRODUCT} (local agent)`, 'Scheduled', `${PRODUCT} Web`, 'GitHub Action', 'GitHub', 'GitLab',
  'Azure DevOps', `${PRODUCT} (cloud agent)`, 'CLI', 'Jira', 'Scorer', 'Benchmark', 'Self-improvement', 'Orchestration', 'Webhook',
] as const
export const sourceLabel: Record<RunSource, string> = {
  SLACK: 'Slack', LINEAR: 'Linear', WEB_APP: `${PRODUCT} Web`, GITHUB_WEBHOOK: 'GitHub', ORCHESTRATION: 'Orchestration', RUN_SCORER: 'Scorer',
  BENCHMARK_TRIAL: 'Benchmark', SELF_IMPROVEMENT: 'Self-improvement', SCHEDULED: 'Scheduled', WEBHOOK: 'Webhook',
}
export const labelToSource = Object.fromEntries(Object.entries(sourceLabel).map(([k, v]) => [v, k])) as Record<string, RunSource>

// Simple brand-neutral marks for the integrations (not the real logos).
export function SourceMark({ source, className }: { source: RunSource | 'linear' | 'slack' | 'github'; className?: string }) {
  const cls = cn('size-3.5 shrink-0', className)
  const s = typeof source === 'string' ? source.toUpperCase() : source
  if (s === 'SLACK') return <svg viewBox="0 0 16 16" className={cls} aria-label="Slack"><rect x="2" y="6.5" width="12" height="3" rx="1.5" fill="#36c5f0" /><rect x="6.5" y="2" width="3" height="12" rx="1.5" fill="#e01e5a" opacity=".85" /></svg>
  if (s === 'LINEAR') return <svg viewBox="0 0 16 16" className={cls} aria-label="Linear"><circle cx="8" cy="8" r="6.5" fill="#5e6ad2" /><path d="M4 9.5 6.5 12M4 7l5 5M5.2 4.6l6.2 6.2" stroke="#fff" strokeWidth="1.1" /></svg>
  if (s === 'GITHUB' || s === 'GITHUB_WEBHOOK') return <svg viewBox="0 0 16 16" className={cls} aria-label="GitHub"><circle cx="8" cy="8" r="6.5" className="fill-fg" /><path d="M5.5 11.5v-1.6c-1.4.3-1.7-.6-1.7-.6M10.5 11.5V9.8c0-.5-.2-.8-.4-1 1.3-.1 2.2-.6 2.2-2.3 0-.5-.2-.9-.5-1.2.1-.3.1-.8-.1-1.2 0 0-.4-.1-1.3.5a4.4 4.4 0 0 0-2.4 0c-.9-.6-1.3-.5-1.3-.5-.2.4-.2.9-.1 1.2-.3.3-.5.7-.5 1.2 0 1.7.9 2.2 2.2 2.3" fill="none" className="stroke-page" strokeWidth=".9" /></svg>
  const icons: Partial<Record<RunSource, ReactNode>> = {
    WEB_APP: <Globe className={cls} />, ORCHESTRATION: <Bot className={cls} />, RUN_SCORER: <CircleDot className={cls} />, BENCHMARK_TRIAL: <Zap className={cls} />,
    SELF_IMPROVEMENT: <Zap className={cls} />, SCHEDULED: <Calendar className={cls} />, WEBHOOK: <Webhook className={cls} />,
  }
  return <>{icons[s as RunSource] ?? <Terminal className={cls} />}</>
}

export function SourceBadge({ source }: { source: RunSource }) {
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-line bg-page px-1.5 text-xs font-medium text-fg-2">
      <SourceMark source={source} />{sourceLabel[source]}
    </span>
  )
}

export function MediaBadge({ run }: { run: Run }) {
  const images = run.artifacts.media.filter((m) => m.kind === 'image').length
  const videos = run.artifacts.media.length - images
  if (!run.artifacts.media.length) return null
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-line bg-page px-1.5 text-xs font-medium text-fg-2">
      {images > 0 && <><Image className="size-3.5" />{images}</>}{videos > 0 && <><Video className="size-3.5" />{videos}</>}
    </span>
  )
}

export const ExternalMark = () => <Link2 className="size-3.5" />
