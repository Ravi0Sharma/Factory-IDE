// Where external links land (/demo/destination/:id and /demo/outside/admin): a 448 px white panel slides in from
// the right over the dimmed app and explains what a real factory would open here.
import { ArrowLeft, ExternalLink, FileText, GitBranch, X } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PRBadge, SourceMark, StatePill } from '@/components/run'
import { IconButton, Pill } from '@/components/ui'
import { changedFiles, prSummary, resolveDestination, type Destination as Dest } from '@/data/b-destinations'
import { PRODUCT, factory } from '@/data/factory'
import { relativeTime } from '@/lib/format'
import { useTitle } from '@/shell/Page'
import { paths } from '@/shell/paths'
import type { Run } from '@/data/types'

const prStatus = { draft: 'Draft', open: 'Open', merged: 'Merged', closed: 'Closed' } as const
const prTone = { draft: 'neutral', open: 'green', merged: 'purple', closed: 'red' } as const

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-fg-muted uppercase">{title}</h3>
      {children}
    </section>
  )
}

function RunLinks({ runs }: { runs: Run[] }) {
  if (!runs.length) return <p className="text-sm text-fg-muted">No runs from here yet.</p>
  return (
    <ul className="divide-y divide-line rounded-lg border border-line">
      {runs.map((r) => (
        <li key={r.run_id}>
          <Link to={paths.run(r.run_id)} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-surface">
            <span className="min-w-0 flex-1 truncate">{r.title}</span>
            <StatePill state={r.state} />
          </Link>
        </li>
      ))}
    </ul>
  )
}

function RealNote({ children }: { children: ReactNode }) {
  return <p className="mt-6 rounded-lg bg-surface-2 p-3 text-sm text-fg-2">{children}</p>
}

const marketing = {
  'book-a-demo': { type: 'BOOK A DEMO', title: 'Talk to someone who builds factories', text: `In a live version this opens a calendar where you pick a time with the ${PRODUCT} team. They walk through your repositories and suggest a first blueprint.` },
  'get-started': { type: 'GET STARTED', title: 'Build your own factory', text: `In a live version this signs you up and connects your first repository. You start from a ready-made blueprint and change it as you go.` },
  'contact-sales': { type: 'CONTACT SALES', title: 'Plans for larger teams', text: `In a live version this opens a short form for the sales team: single sign-on, private runners, data residency and volume pricing.` },
}

function Body({ d }: { d: Dest }) {
  switch (d.kind) {
    case 'pr': {
      const files = changedFiles(d.pr)
      return (
        <>
          <p className="text-xs font-semibold tracking-wide text-fg-muted">PULL REQUEST</p>
          <h2 className="mt-1 text-xl font-semibold">{d.pr.title} <span className="font-normal text-fg-muted">#{d.pr.number}</span></h2>
          <div className="mt-2 flex flex-wrap items-center gap-2"><Pill tone={prTone[d.pr.status]}>{prStatus[d.pr.status]}</Pill><PRBadge pr={d.pr} /><span className="text-xs text-fg-muted">{d.pr.repo}</span></div>
          <Section title="Summary"><p className="text-sm text-fg-2">{prSummary(d.run, d.pr)}</p></Section>
          <Section title="Branch"><p className="inline-flex items-center gap-1.5 rounded bg-surface-2 px-2 py-1 font-mono text-xs"><GitBranch className="size-3.5" />{d.pr.branch}</p></Section>
          <Section title={`Changed files (${files.length})`}>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {files.map((f) => (
                <li key={f.path} className="flex items-center gap-2 px-3 py-2 text-xs">
                  <FileText className="size-3.5 shrink-0 text-fg-muted" /><span className="min-w-0 flex-1 truncate font-mono">{f.path}</span>
                  <span className="text-green-600">+{f.additions}</span><span className="text-red-600">−{f.deletions}</span>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Run"><Link to={paths.run(d.run.run_id)} className="inline-flex items-center gap-1.5 text-sm font-medium text-accent-600 hover:underline">{d.run.title}<ExternalLink className="size-3.5" /></Link></Section>
          <RealNote>In a real factory this link opens the pull request on your Git provider, where you review and merge it.</RealNote>
        </>
      )
    }
    case 'linear':
      return (
        <>
          <p className="text-xs font-semibold tracking-wide text-fg-muted">LINEAR ISSUE</p>
          <h2 className="mt-1 flex items-center gap-2 text-xl font-semibold"><SourceMark source="linear" className="size-5" />{d.key}</h2>
          {d.run ? (
            <>
              <p className="mt-1 text-md">{d.run.title}</p>
              <div className="mt-2 flex items-center gap-2"><StatePill state={d.run.state} /><span className="text-xs text-fg-muted">Updated {relativeTime(d.run.updated_at)}</span></div>
              <Section title="Summary"><p className="text-sm text-fg-2">The issue was labelled for the factory, which picked it up, posted progress as comments and linked the resulting pull request back to the issue.</p></Section>
              <Section title="Run"><RunLinks runs={[d.run]} /></Section>
            </>
          ) : <p className="mt-2 text-sm text-fg-2">An issue in the Engineering team.</p>}
          <RealNote>In a real factory this opens the issue in Linear, with the factory’s comments in the activity feed.</RealNote>
        </>
      )
    case 'slack':
      return (
        <>
          <p className="text-xs font-semibold tracking-wide text-fg-muted">SLACK THREAD</p>
          <h2 className="mt-1 flex items-center gap-2 text-xl font-semibold"><SourceMark source="slack" className="size-5" />#{d.channel}</h2>
          <Section title="Summary"><p className="text-sm text-fg-2">People mention the factory in this channel. It answers in the thread, reacts with emoji as the work moves along and posts the pull request when it is ready.</p></Section>
          <Section title="Recent runs from this channel"><RunLinks runs={d.runs} /></Section>
          <RealNote>In a real factory this opens the thread in Slack.</RealNote>
        </>
      )
    case 'repo':
      return (
        <>
          <p className="text-xs font-semibold tracking-wide text-fg-muted">REPOSITORY</p>
          <h2 className="mt-1 flex items-center gap-2 text-xl font-semibold"><SourceMark source="github" className="size-5" />acme-eng/{d.name}</h2>
          {d.repo && <p className="mt-1 text-sm text-fg-2">{d.repo.kind}</p>}
          <Section title="Recent pull requests from the factory"><RunLinks runs={d.runs} /></Section>
          <RealNote>In a real factory this opens the repository on your Git provider.</RealNote>
        </>
      )
    case 'marketing': {
      const m = marketing[d.id]
      return (
        <>
          <p className="text-xs font-semibold tracking-wide text-fg-muted">{m.type}</p>
          <h2 className="mt-1 text-xl font-semibold">{m.title}</h2>
          <p className="mt-2 text-sm text-fg-2">{m.text}</p>
          <RealNote>This demo never leaves the page. Nothing is sent anywhere.</RealNote>
        </>
      )
    }
    case 'admin':
      return (
        <>
          <p className="text-xs font-semibold tracking-wide text-fg-muted">ADMIN PANEL</p>
          <h2 className="mt-1 text-xl font-semibold">Team administration</h2>
          <p className="mt-2 text-sm text-fg-2">Admins manage members, roles, single sign-on and billing for {factory.name} in a separate admin panel. It is not part of this demo.</p>
          <Link to={paths.settings('account')} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent-600 hover:underline"><ArrowLeft className="size-4" />Back to settings</Link>
        </>
      )
    case 'unknown':
      return (
        <>
          <p className="text-xs font-semibold tracking-wide text-fg-muted">EXTERNAL LINK</p>
          <h2 className="mt-1 text-xl font-semibold">{d.id}</h2>
          <RealNote>In a real factory this link opens another app. This demo keeps you here.</RealNote>
        </>
      )
  }
}

export default function Destination() {
  const { destinationId } = useParams()
  const navigate = useNavigate()
  const d = useMemo(() => resolveDestination(destinationId), [destinationId])
  useTitle(d.kind === 'pr' ? `#${d.pr.number} ${d.pr.title}` : d.kind === 'admin' ? 'Admin panel' : 'External link')
  const close = () => navigate(paths.blueprint)
  return (
    <div className="relative h-full">
      <style>{'@keyframes dest-slide{from{transform:translateX(100%)}to{transform:none}}@keyframes dest-dim{from{opacity:0}to{opacity:1}}'}</style>
      <div className="h-full bg-surface" aria-hidden />
      <div className="fixed inset-0 z-40 bg-black/40" style={{ animation: 'dest-dim 200ms ease-out both' }} onClick={close} aria-hidden />
      <aside role="dialog" aria-modal aria-label="External link" className="fixed top-0 right-0 bottom-0 z-50 flex w-[448px] flex-col bg-white text-neutral-900 shadow-menu dark:bg-page dark:text-fg"
        style={{ animation: 'dest-slide 250ms cubic-bezier(0.4,0,0.2,1) both' }}>
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-5">
          <span className="text-sm text-fg-muted">Opened from the {PRODUCT} demo</span>
          <IconButton label="Close" onPress={close}><X className="size-4" /></IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5"><Body d={d} /></div>
      </aside>
    </div>
  )
}
