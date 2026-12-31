// Self-improvement (/factory/:alias/self-improvement): suggestions the factory made from failed scores.
import { Check, ChevronDown, ChevronRight, GitBranch, ListFilter, Play, Search, Settings2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { Link, useNavigate } from 'react-router'
import { useFake } from '@/api/client'
import { Menu, MenuItem, MenuSection, MenuSeparator, Submenu } from '@/components/menu'
import { Button, Empty, HelpTip, IconButton, LoadingState, Pill, Segmented, Skeleton } from '@/components/ui'
import { improvementRun, improvements, totalImprovementCost, type Improvement } from '@/data/improvements'
import { addDays, clockToday } from '@/data/metrics'
import { relativeTime, usd } from '@/lib/format'
import { cn } from '@/lib/cn'
import { useListParam, useQueryParam } from '@/lib/url'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { MetricChart, chartColors } from '@/pages/metrics/Chart'
import { AgentIcon } from '@/pages/workers/AgentIcon'

const statusTone = { Open: 'blue', Approved: 'purple', 'No Change': 'neutral' } as const

function Overview() {
  const [view, setView] = useQueryParam('overview', 'approval')
  const proposals = improvements.filter((i) => i.status !== 'No Change')
  const approved = proposals.filter((i) => i.status === 'Approved').length
  const pending = proposals.filter((i) => i.status === 'Open').length
  const rejected = proposals.length - approved - pending
  const costData = useMemo(() => {
    const today = clockToday()
    return Array.from({ length: 30 }, (_, k) => {
      const date = addDays(today, k - 29)
      const day = improvements.filter((i) => i.createdAt.slice(0, 10) === date).reduce((a, i) => a + i.cost, 0)
      return { date, inference: day * 0.82, compute: day * 0.18 }
    })
  }, [])
  const parts = [
    { label: 'Approved', n: approved, cls: 'bg-lila-600' },
    { label: 'Rejected', n: rejected, cls: 'bg-red-200 dark:bg-red-900' },
    { label: 'Pending review', n: pending, cls: 'bg-surface-3' },
  ]
  return (
    <div className="rounded-lg border border-line p-4">
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-md font-semibold">Overview</h2>
        <Segmented label="Overview" style="soft" value={view === 'cost' ? 'cost' : 'approval'} onChange={setView} options={[{ value: 'approval', label: 'Approval' }, { value: 'cost', label: 'Cost' }]} />
      </div>
      {view === 'cost' ? (
        <>
          <p className="text-display-xs font-semibold tabular-nums">{usd(totalImprovementCost)}</p>
          <p className="mb-3 text-xs text-fg-muted">Spent on analysis. Chart shows the last 30 days.</p>
          <MetricChart kind="area" height={160} data={costData} format={(v) => usd(v)} series={[{ key: 'inference', label: 'Inference', color: chartColors.first }, { key: 'compute', label: 'Compute', color: chartColors.second }]} />
        </>
      ) : (
        <>
          <p className="flex items-baseline gap-2"><span className="text-display-xs font-semibold tabular-nums">{approved}/{proposals.length}</span><span className="text-sm text-fg-2">{Math.round((approved / proposals.length) * 100)}% approved</span></p>
          <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${p.n}`).join(', ')}>
            {parts.filter((p) => p.n).map((p) => <span key={p.label} className={p.cls} style={{ flex: p.n }} />)}
          </div>
          <div className="mt-2 flex gap-4 text-xs text-fg-2">
            {parts.map((p) => <span key={p.label} className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-full', p.cls)} />{p.label} {p.n}</span>)}
          </div>
        </>
      )}
    </div>
  )
}

function Row({ i }: { i: Improvement }) {
  const [open, setOpen] = useState(false)
  const run = improvementRun(i)
  return (
    <li className="border-b border-line">
      <div className="group flex items-center gap-3 px-2 py-3 hover:bg-surface">
        <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Collapse' : 'Expand'} className="grid size-6 place-items-center rounded text-fg-muted hover:bg-surface-2 hover:text-fg">
          {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        </button>
        <AgentIcon id={i.target.agent} size={24} />
        <button onClick={() => setOpen(!open)} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-sm font-medium">{i.title}</span>
          <span className="block truncate text-xs text-fg-2 italic">{i.problem}</span>
        </button>
        <Pill tone={statusTone[i.status]}>{i.status}</Pill>
        {i.status === 'Open' ? <IconButton label="Dismiss suggestion" viewOnly className="size-7"><X className="size-4" /></IconButton> : <span className="w-7" />}
        <span className="w-20 shrink-0 text-right text-xs text-fg-muted">{relativeTime(i.createdAt)}</span>
      </div>
      {open && (
        <div className="mb-3 ml-11 rounded-lg border border-line bg-surface p-4 text-sm">
          <div className="grid grid-cols-2 gap-6">
            <div><p className="text-xs font-semibold tracking-wide text-fg-muted">PROBLEM</p><p className="mt-1">{i.problem}</p></div>
            <div><p className="text-xs font-semibold tracking-wide text-fg-muted">SOLUTION</p><p className="mt-1">{i.solution}</p></div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-3 text-xs text-fg-2">
            {i.branch && <Link to={paths.review(i.branch)} className="inline-flex items-center gap-1 font-mono text-accent-600 hover:underline"><GitBranch className="size-3.5" />{i.branch}</Link>}
            <span>Stage: {i.stage}</span>
            <span>{i.failedTasks} failed tasks</span>
            {run && <Link to={paths.run(run.run_id)} className="text-accent-600 hover:underline">Self-improvement run</Link>}
          </div>
        </div>
      )}
    </li>
  )
}

function RunNowDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const steps = [
    ['Gather failures', 'Collect runs that failed a scorer with self-improvement turned on.'],
    ['Check every two hours', 'Look for a target that has failed at least the threshold number of times.'],
    ['Analyze', 'Read the failed runs side by side and look for a shared cause in the prompt or setup.'],
    ['Review the suggestion', 'Open a branch with the change and ask a team admin to approve it.'],
  ]
  return (
    <ModalOverlay isOpen={open} onOpenChange={(o) => !o && onClose()} isDismissable className="fixed inset-0 z-50 grid place-items-center bg-black/30 backdrop-blur-sm">
      <Modal className="w-[480px] rounded-xl border border-line bg-page p-5 shadow-menu outline-none">
        <Dialog className="outline-none">
          <Heading slot="title" className="text-lg font-semibold">Run self-improvement now</Heading>
          <p className="mt-1 text-sm text-fg-2">This runs the same analysis that normally happens on its own.</p>
          <ol className="mt-4 space-y-3">
            {steps.map(([t, d], k) => (
              <li key={t} className="flex gap-3"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-semibold">{k + 1}</span><span><span className="block text-sm font-medium">{t}</span><span className="block text-sm text-fg-2">{d}</span></span></li>
            ))}
          </ol>
          <div className="mt-5 flex justify-end gap-2"><Button onPress={onClose}>Close</Button><Button viewOnly variant="primary">Run now</Button></div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}

export default function SelfImprovement() {
  const navigate = useNavigate()
  const [tab, setTab] = useQueryParam('tab', 'review')
  const [q, setQ] = useQueryParam('q', '')
  const [targets, setTargets] = useListParam('target')
  const [reviewers, setReviewers] = useListParam('reviewer')
  const [created, setCreated] = useQueryParam('created', 'any')
  const [dialog, setDialog] = useState(false)
  const { data, isLoading, error } = useFake(['improvements'], () => improvements)
  const list = data ?? []
  const counts = { review: list.filter((i) => i.status === 'Open').length, approved: list.filter((i) => i.status === 'Approved').length, all: list.length }
  const since = created === '7d' ? addDays(clockToday(), -7) : created === '30d' ? addDays(clockToday(), -30) : ''
  const visible = list.filter((i) =>
    (tab === 'all' || (tab === 'approved' ? i.status === 'Approved' : i.status === 'Open'))
    && (!q || `${i.title} ${i.problem} ${i.solution}`.toLowerCase().includes(q.toLowerCase()))
    && (!targets.length || targets.includes(i.target.label))
    && (!reviewers.length || reviewers.includes('admins'))
    && (!since || i.createdAt.slice(0, 10) >= since))
  const toggle = (l: string[], v: string) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v])
  const filterCount = targets.length + reviewers.length + (created !== 'any' ? 1 : 0)
  return (
    <Page title="Self-improvement" actions={
      <>
        <HelpTip title="Self-improvement">When scorers keep failing runs for the same reason, the factory works out why and proposes a change to itself. Nothing changes until a person approves it.</HelpTip>
        <Button icon={<Settings2 className="size-4" />} onPress={() => navigate(paths.selfImprovementConfig)}>Configure</Button>
        <Button variant="primary" icon={<Play className="size-4" />} onPress={() => setDialog(true)}>Run now</Button>
      </>
    }>
      <div className="mx-auto max-w-5xl space-y-6 px-6 pt-2 pb-10">
        <Overview />
        <section>
          <div className="flex items-center gap-2 border-b border-line">
            {([['review', 'In review'], ['approved', 'Approved'], ['all', 'All runs']] as const).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={cn('-mb-px border-b-2 px-1 pb-2 text-sm font-medium', tab === id ? 'border-fg text-fg' : 'border-transparent text-fg-2 hover:text-fg')}>
                {label} <span className="text-fg-muted">({counts[id]})</span>
              </button>
            ))}
            <span className="flex-1" />
            <label className="mb-1.5 flex h-8 w-56 items-center gap-1.5 rounded border border-line-field px-2 focus-within:ring-2 focus-within:ring-accent-500">
              <Search className="size-4 text-fg-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search suggestions" aria-label="Search suggestions" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted" />
            </label>
            <span className="mb-1.5">
              <Menu label="Filter suggestions" placement="bottom end" trigger={<IconButton label={filterCount ? `Filter (${filterCount})` : 'Filter'} active={filterCount > 0}><ListFilter className="size-4" /></IconButton>}>
                <Submenu label="Reviewer">
                  <MenuItem onAction={() => setReviewers(toggle(reviewers, 'admins'))} icon={reviewers.includes('admins') ? <Check /> : <span />}>Team admins</MenuItem>
                </Submenu>
                <Submenu label="Target">
                  {['triage', 'Implementer'].map((t) => <MenuItem key={t} onAction={() => setTargets(toggle(targets, t))} icon={targets.includes(t) ? <Check /> : <span />}>{t}</MenuItem>)}
                </Submenu>
                <Submenu label="Created">
                  {[['any', 'Any time'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days']].map(([id, label]) => <MenuItem key={id} onAction={() => setCreated(id)} icon={created === id ? <Check /> : <span />}>{label}</MenuItem>)}
                </Submenu>
                {filterCount > 0 && <><MenuSeparator /><MenuSection><MenuItem onAction={() => { setTargets([]); setReviewers([]); setCreated(null) }}>Clear filters</MenuItem></MenuSection></>}
              </Menu>
            </span>
          </div>
          <LoadingState loading={isLoading} error={error} skeleton={<div className="space-y-2 pt-3">{Array.from({ length: 3 }, (_, k) => <Skeleton key={k} className="h-14" />)}</div>}>
            {visible.length ? <ul>{visible.map((i) => <Row key={i.id} i={i} />)}</ul>
              : <Empty className="mt-4" title="No suggestions" text="Nothing matches this view. Try another tab, search or filter." />}
          </LoadingState>
        </section>
      </div>
      <RunNowDialog open={dialog} onClose={() => setDialog(false)} />
    </Page>
  )
}
