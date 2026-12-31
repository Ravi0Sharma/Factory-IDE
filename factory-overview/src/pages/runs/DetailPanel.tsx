// The run's 408 px floating detail card (spec: Körningsdetalj → Detaljpanel): Artifacts (PRs, screencaptures with
// list/grid view and a lightbox) or Scores on a scored sub-run, then Metadata with copy buttons.
import { CircleCheck, CircleX, GitBranch, Grid2x2, Image as ImageIcon, List, PlayCircle, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Dialog, Modal, ModalOverlay } from 'react-aria-components'
import { Link } from 'react-router'
import { sourceLabel } from '@/components/run'
import { IconButton } from '@/components/ui'
import { agent, automations, runners } from '@/data/factory'
import { scoresForRun, type Score } from '@/data/a-runExtras'
import { totalCost, type Media, type Run } from '@/data/types'
import { cn } from '@/lib/cn'
import { duration, formatDateTime, num, relativeTime, usd } from '@/lib/format'
import { paths } from '@/shell/paths'
import { AgentIcon, CopyButton, PRLink } from './components'

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-3 last:border-b-0">
      <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-semibold text-fg-muted">{title}</h3>{action}</div>
      {children}
    </section>
  )
}

// Placeholder capture art: a tiny mock of the changed screen, tinted per item.
function Capture({ media, i, large }: { media: Media; i: number; large?: boolean }) {
  const hues = [215, 160, 280, 25]
  const h = hues[i % hues.length]
  return (
    <div className={cn('relative grid place-items-center overflow-hidden rounded-md', large ? 'aspect-video w-full' : 'aspect-video')} style={{ background: `linear-gradient(135deg, hsl(${h} 60% 92%), hsl(${h} 50% 80%))` }}>
      <div className="absolute inset-x-[12%] top-[14%] h-[10%] rounded bg-white/80" />
      <div className="absolute top-[32%] left-[12%] h-[40%] w-[46%] rounded bg-white/70" />
      <div className="absolute top-[32%] right-[12%] h-[18%] w-[22%] rounded bg-white/60" />
      {media.kind === 'video' ? <PlayCircle className={cn('relative text-neutral-800/70', large ? 'size-14' : 'size-6')} /> : <ImageIcon className={cn('relative text-neutral-800/40', large ? 'size-10' : 'size-4')} />}
    </div>
  )
}

function Lightbox({ media, index, onClose }: { media: Media | null; index: number; onClose: () => void }) {
  return (
    <ModalOverlay isOpen={!!media} onOpenChange={(o) => !o && onClose()} isDismissable className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-8 backdrop-blur-sm">
      <Modal className="w-full max-w-4xl outline-none">
        <Dialog aria-label={media?.caption ?? 'Screencapture'} className="relative outline-none">
          {media && (
            <>
              <IconButton label="Close" onPress={onClose} className="absolute -top-10 right-0 text-white hover:bg-white/10 hover:text-white"><X className="size-5" /></IconButton>
              <Capture media={media} i={index} large />
              <p className="mt-3 text-center text-sm text-white/80">{media.caption}</p>
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}

function ScoreCard({ s }: { s: Score }) {
  return (
    <div className="rounded-lg border border-line p-3 text-sm">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="font-semibold">{s.scorer.name}</span>
        <span className="flex items-center gap-1 text-xs text-fg-muted"><AgentIcon id={s.scorer.agent} size={16} />{agent(s.scorer.agent).name}</span>
        <span className="flex-1" />
        <span className={cn('inline-flex h-5 items-center gap-1 rounded-full px-2 text-xs font-semibold', s.pass ? 'bg-[#45bb00]/10 text-[#235e00] dark:text-[#7fdc4a]' : 'bg-red-500/10 text-red-700 dark:text-red-400')}>
          {s.pass ? <CircleCheck className="size-3" /> : <CircleX className="size-3" />}{s.pass ? 'PASS' : 'FAIL'}
        </span>
      </div>
      <p className="text-xs text-fg-muted">{relativeTime(s.judgeRun.updated_at)} · <span className="font-mono">{s.classification}</span></p>
      <p className="mt-1.5 text-fg-2">{s.rationale}</p>
      <Link to={paths.run(s.judgeRun.run_id)} className="mt-2 inline-block text-xs font-medium text-accent-600 hover:underline">View judge run</Link>
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[112px_1fr] items-start gap-2 py-1 text-xs">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1 text-fg-2">{children}</dd>
    </div>
  )
}

export function RunDetailPanel({ run, className }: { run: Run; className?: string }) {
  const [view, setView] = useState<'list' | 'grid'>('list')
  const [open, setOpen] = useState<number | null>(null)
  const scores = scoresForRun(run)
  const runner = runners.find((r) => r.id === run.agent_config.runner_id)
  const automation = automations.find((a) => a.id === run.metadata.automation_id)
  const a = agent(run.executor)
  const media = run.artifacts.media
  return (
    <aside aria-label="Run details" className={cn('w-[408px] shrink-0 overflow-y-auto rounded-xl border border-line bg-page shadow-menu', className)}>
      {scores.length > 0 ? (
        <Section title="Scores">
          <div className="space-y-2">{scores.map((s) => <ScoreCard key={s.judgeRun.run_id} s={s} />)}</div>
        </Section>
      ) : (
        <>
          <Section title="Artifacts">
            <p className="mb-1 text-xs font-medium text-fg-2">PRs</p>
            {run.artifacts.prs.length ? run.artifacts.prs.map((pr) => (
              <div key={pr.number} className="mb-1 flex items-center gap-2 rounded-lg border border-line px-2 py-1.5 text-xs">
                <PRLink pr={pr} />
                <span className="flex min-w-0 flex-1 items-center gap-1 font-mono text-fg-2"><GitBranch className="size-3 shrink-0" /><span className="truncate">{pr.branch}</span></span>
                <span className="capitalize text-fg-muted">{pr.status}</span>
              </div>
            )) : <p className="text-xs text-fg-muted">No pull requests yet.</p>}
            <div className="mt-3 mb-1 flex items-center justify-between">
              <p className="text-xs font-medium text-fg-2">Screencaptures {media.length > 0 && <span className="text-fg-muted">{media.length}</span>}</p>
              {media.length > 0 && (
                <span className="flex gap-0.5" role="group" aria-label="Screencapture view">
                  <IconButton label="List view" active={view === 'list'} className="size-6" onPress={() => setView('list')}><List className="size-3.5" /></IconButton>
                  <IconButton label="Grid view" active={view === 'grid'} className="size-6" onPress={() => setView('grid')}><Grid2x2 className="size-3.5" /></IconButton>
                </span>
              )}
            </div>
            {media.length === 0 && <p className="text-xs text-fg-muted">No screencaptures.</p>}
            {view === 'list' ? (
              <ul className="space-y-1">
                {media.map((m, i) => (
                  <li key={i}><button type="button" onClick={() => setOpen(i)} className="flex w-full items-center gap-2 rounded-md p-1 text-left text-xs hover:bg-surface-2">
                    <span className="w-16 shrink-0"><Capture media={m} i={i} /></span><span className="min-w-0 flex-1 truncate">{m.caption}</span><span className="text-fg-muted capitalize">{m.kind}</span>
                  </button></li>
                ))}
              </ul>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {media.map((m, i) => <button key={i} type="button" aria-label={m.caption} onClick={() => setOpen(i)} className="rounded-md outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent-500"><Capture media={m} i={i} /></button>)}
              </div>
            )}
          </Section>
        </>
      )}
      <Section title="Metadata">
        <dl>
          <Row label="Env details">{run.agent_config.environment_id}<CopyButton text={run.agent_config.environment_id} label="Copy environment ID" /></Row>
          <Row label="Runner details">{runner?.name ?? run.agent_config.runner_id} <span className="text-fg-muted">{runner?.shape}</span></Row>
          <Row label="Host">{run.agent_config.worker_host === 'cloud' ? 'Cloud' : run.agent_config.worker_host}</Row>
          <Row label="ID"><span className="truncate font-mono">{run.run_id}</span><CopyButton text={run.run_id} label="Copy run ID" /></Row>
          <Row label="Automation">{automation ? <><Link to={paths.automation(automation.id)} className="truncate hover:text-fg hover:underline">{automation.name}</Link><CopyButton text={automation.name} label="Copy automation name" /></> : <span className="text-fg-muted">None</span>}</Row>
          <Row label="Run time">{run.state === 'INPROGRESS' ? 'Running' : duration(run.duration_s)}</Row>
          <Row label="Created">{formatDateTime(run.created_at)}</Row>
          <Row label="Source">{sourceLabel[run.source]}</Row>
          <Row label="Harness">{a.harness}</Row>
          <Row label="Model">{run.agent_config.model_id}</Row>
          <Row label="Usage">{usd(totalCost(run))} · {num(run.request_usage.total_tokens)} tokens</Row>
        </dl>
      </Section>
      <Lightbox media={open === null ? null : media[open]} index={open ?? 0} onClose={() => setOpen(null)} />
    </aside>
  )
}
