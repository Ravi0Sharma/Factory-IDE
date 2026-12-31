// Blueprint detail panel (398 px, floating 12 px from the edge). Nothing selected: Overview and Runs.
// A stage: Config and Runs. A transition: both stages, the rule and the priority list. Spec: Blueprint → Detaljpanel.
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { StatePill } from '@/components/run'
import { Avatar, IconButton, Pill, Segmented } from '@/components/ui'
import { agent, agents, transitions } from '@/data/factory'
import { blueprintRuns } from '@/data/runs'
import { displayName, incoming, isNested, nestedOf, outgoing, parentOf, qualifiedName, stageByKey, stageKeys, stagePrompts, touching, transitionById, transitionRules } from '@/data/a-blueprint'
import type { Run } from '@/data/types'
import { cn } from '@/lib/cn'
import { shortAgo } from '@/lib/format'
import { Markdown } from '@/pages/definition/Markdown'
import { AgentIcon } from '@/pages/workers/AgentIcon'
import { paths } from '@/shell/paths'
import { StageIcon } from './Diagram'
import { creatorOf, squareColour, squaresFor } from './model'

type Props = {
  stage: string | null
  transition: string | null
  tab: string
  setTab: (t: string) => void
  onStage: (key: string | null) => void
  onTransition: (id: string) => void
  onClose: () => void
  label?: string
}

export function DetailPanel(p: Props) {
  return (
    <aside aria-label={p.label ?? 'Blueprint details'} className="absolute top-3 right-3 bottom-3 z-10 flex w-[398px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-xl border border-line bg-page shadow-menu">
      {p.transition ? <TransitionView {...p} id={p.transition} /> : p.stage ? <StageView {...p} stageKey={p.stage} /> : <OverviewView {...p} />}
    </aside>
  )
}

function PanelTop({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="flex items-center gap-2 border-b border-line px-3 py-2">
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      <IconButton label="Hide details" onPress={onClose}><X className="size-4" /></IconButton>
    </div>
  )
}

function Tabs({ tab, setTab, options }: { tab: string; setTab: (t: string) => void; options: string[] }) {
  return <Segmented label="Panel view" value={tab} onChange={setTab} options={options.map((o) => ({ value: o.toLowerCase(), label: o }))} />
}

// ---------- Nothing selected ----------

function OverviewView(p: Props) {
  const tab = p.tab === 'runs' ? 'runs' : 'overview'
  return (
    <>
      <PanelTop onClose={p.onClose}><Tabs tab={tab} setTab={p.setTab} options={['Overview', 'Runs']} /></PanelTop>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === 'runs' ? <RunList runs={blueprintRuns} stageKey={null} /> : (
          <div className="space-y-1">
            <Section title="Stages" count={stageKeys.length} defaultOpen>
              {stageKeys.map((k) => (
                <RowButton key={k} onPress={() => p.onStage(k)} indent={isNested(k)}>
                  <StageIcon stageKey={k} className="size-4 text-fg-3" /><span className="flex-1 truncate">{displayName(k)}</span>
                  <span className="text-xs text-fg-3">{squaresFor(k).all.length || ''}</span>
                </RowButton>
              ))}
            </Section>
            <Section title="Transitions" count={transitions.length}>
              {transitions.map((t) => (
                <RowButton key={t.id} onPress={() => p.onTransition(t.id)}>
                  <span className="truncate">{qualifiedName(t.from)}</span><ArrowRight className="size-3 shrink-0 text-fg-3" /><span className="truncate">{qualifiedName(t.to)}</span>
                </RowButton>
              ))}
            </Section>
            <Section title="Workers" count={agents.length}>
              {agents.map((a) => (
                <Link key={a.id} to={paths.worker(a.id)} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-surface-2">
                  <AgentIcon id={a.id} size={20} /><span className="flex-1">{a.name}</span><span className="text-xs text-fg-3">{a.model}</span>
                </Link>
              ))}
            </Section>
          </div>
        )}
      </div>
    </>
  )
}

// ---------- A stage ----------

function StageView(p: Props & { stageKey: string }) {
  const s = stageByKey(p.stageKey)
  const [source, setSource] = useState(false)
  if (!s) return null
  const parent = parentOf(p.stageKey)
  const tab = p.tab === 'runs' ? 'runs' : 'config'
  const nested = nestedOf(p.stageKey)
  const prompt = stagePrompts[p.stageKey] ?? ''
  const w = agent(s.worker)
  return (
    <>
      <PanelTop onClose={p.onClose}>
        <button onClick={() => p.onStage(parent)} className="flex items-center gap-1 rounded px-1 py-0.5 text-sm text-fg-3 hover:bg-surface-2 hover:text-fg">
          <ArrowLeft className="size-4" />{parent ? displayName(parent) : 'Factory'}
        </button>
      </PanelTop>
      <div className="flex items-center gap-3 px-4 pt-4">
        <span className="grid size-10 place-items-center rounded-lg bg-surface-2"><StageIcon stageKey={p.stageKey} className="size-5" /></span>
        <h2 className="text-lg font-semibold">{s.display_name}</h2>
      </div>
      <div className="px-4 pt-3"><Tabs tab={tab} setTab={p.setTab} options={['Config', 'Runs']} /></div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === 'runs' ? <RunList runs={squaresFor(p.stageKey).all} stageKey={p.stageKey} /> : (
          <div className="space-y-1">
            <Section title="Worker" defaultOpen>
              <Link to={paths.worker(w.id)} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-surface-2">
                <AgentIcon id={w.id} size={24} /><span className="flex-1 font-medium">{w.name}</span><span className="text-xs text-fg-3">{w.model}</span>
              </Link>
            </Section>
            {prompt && (
              <Section title="Prompt" defaultOpen action={<Segmented label="Prompt view" style="soft" value={source ? 'source' : 'read'} onChange={(v) => setSource(v === 'source')} options={[{ value: 'read', label: 'Read' }, { value: 'source', label: 'Source' }]} />}>
                {source
                  ? <pre className="overflow-x-auto rounded-md bg-surface-2 p-3 font-mono text-xs whitespace-pre-wrap">{prompt}</pre>
                  : <Markdown source={prompt} className="px-2 text-sm" />}
              </Section>
            )}
            {s.inputs && <Section title="Inputs" count={s.inputs.length}>{s.inputs.map((x) => <Item key={x}>{x}</Item>)}</Section>}
            {s.outputs && p.stageKey === 'delivery' && <Section title="Outputs" count={s.outputs.length}>{s.outputs.map((x) => <Item key={x}>{x}</Item>)}</Section>}
            <Section title="Transitions" count={touching(p.stageKey).length}>
              {touching(p.stageKey).map((t) => (
                <RowButton key={t.id} onPress={() => p.onTransition(t.id)}>
                  <span className="truncate">{displayName(t.from)}</span><ArrowRight className="size-3 shrink-0 text-fg-3" /><span className="truncate">{displayName(t.to)}</span>
                  <span className="ml-auto truncate text-xs text-fg-3">{t.label}</span>
                </RowButton>
              ))}
            </Section>
            <Section title="Nested stages" count={nested.length}>
              {nested.length ? nested.map((k) => <RowButton key={k} onPress={() => p.onStage(k)}><StageIcon stageKey={k} className="size-4 text-fg-3" />{displayName(k)}</RowButton>) : <None />}
            </Section>
            <Section title="Human gates" count={s.humanGates?.length ?? 0}>
              {s.humanGates?.length ? s.humanGates.map((g) => <Item key={g}>{g}</Item>) : <None />}
            </Section>
            <Section title="Entry conditions" count={incoming(p.stageKey).length}>
              {incoming(p.stageKey).length ? incoming(p.stageKey).map((t) => <Condition key={t.id} id={t.id} label={t.label} other={`From ${qualifiedName(t.from)}`} />) : <None />}
            </Section>
            <Section title="Exit conditions" count={outgoing(p.stageKey).length}>
              {outgoing(p.stageKey).length ? outgoing(p.stageKey).map((t) => <Condition key={t.id} id={t.id} label={t.label} other={`To ${qualifiedName(t.to)}`} />) : <None />}
            </Section>
          </div>
        )}
      </div>
    </>
  )
}

function Condition({ id, label, other }: { id: string; label: string; other: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-md">
      <button aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2">
        {open ? <ChevronDown className="size-3.5 text-fg-3" /> : <ChevronRight className="size-3.5 text-fg-3" />}<span className="flex-1">{label}</span>
      </button>
      {open && (
        <div className="mx-2 mb-2 space-y-1 rounded-md bg-surface-2 p-2 text-xs">
          <code className="block font-mono">{transitionRules[id]}</code>
          <p className="text-fg-3">{other}</p>
        </div>
      )}
    </div>
  )
}

// ---------- A transition ----------

function TransitionView(p: Props & { id: string }) {
  const t = transitionById(p.id)
  if (!t) return null
  const siblings = outgoing(t.from)
  return (
    <>
      <PanelTop onClose={p.onClose}>
        <button onClick={() => p.onStage(null)} className="flex items-center gap-1 rounded px-1 py-0.5 text-sm text-fg-3 hover:bg-surface-2 hover:text-fg"><ArrowLeft className="size-4" />Factory</button>
      </PanelTop>
      <div className="space-y-4 overflow-y-auto p-4">
        <div className="flex items-center gap-2">
          <StageChip stageKey={t.from} onPress={() => p.onStage(t.from)} />
          <ArrowRight className="size-4 shrink-0 text-fg-3" aria-label="to" />
          <StageChip stageKey={t.to} onPress={() => p.onStage(t.to)} />
        </div>
        <div>
          <h3 className="mb-1 text-xs font-medium text-fg-3 uppercase">Rule</h3>
          <p className="text-sm font-medium">{t.label}</p>
          <code className="mt-1 block rounded-md bg-surface-2 p-2 font-mono text-xs">{transitionRules[t.id]}</code>
        </div>
        <div>
          <h3 className="mb-1 text-xs font-medium text-fg-3 uppercase">Priority from {qualifiedName(t.from)}</h3>
          <ol className="space-y-1">
            {siblings.map((s, i) => (
              <li key={s.id}>
                <button onClick={() => p.onTransition(s.id)} aria-current={s.id === t.id}
                  className={cn('flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-sm', s.id === t.id ? 'border-blue-500 bg-blue-500/5' : 'border-line hover:bg-surface-2')}>
                  <span className="w-4 text-xs text-fg-3 tabular-nums">{s.priority ?? i + 1}</span>
                  <span className="flex-1 truncate">{s.label}</span>
                  <span className="text-xs text-fg-3">→ {displayName(s.to)}</span>
                  {s.id === t.id && <Pill tone="blue">Viewing</Pill>}
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  )
}

function StageChip({ stageKey, onPress }: { stageKey: string; onPress: () => void }) {
  return (
    <button onClick={onPress} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-line px-2.5 py-2 text-sm font-medium hover:bg-surface-2">
      <StageIcon stageKey={stageKey} className="size-4 shrink-0 text-fg-3" /><span className="truncate">{qualifiedName(stageKey)}</span>
    </button>
  )
}

// ---------- Shared pieces ----------

export function RunList({ runs, stageKey }: { runs: Run[]; stageKey: string | null }) {
  const [all, setAll] = useState(false)
  const navigate = useNavigate()
  const list = all ? runs : runs.slice(0, 5)
  if (!runs.length) return <p className="px-2 py-6 text-center text-sm text-fg-3">No runs in this stage right now.</p>
  return (
    <div>
      <ul className="space-y-0.5">
        {list.map((r) => {
          const who = creatorOf(r)
          return (
            <li key={r.run_id}>
              <button onClick={() => navigate(paths.run(r.run_id))} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2">
                <span aria-hidden className="size-3 shrink-0 rounded-[2px]" style={{ background: squareColour(r, stageKey ?? `delivery.${r.stage}`) }} />
                <span className="min-w-0 flex-1 truncate">{r.title}</span>
                <StatePill state={r.state} />
                <span className="w-8 text-right text-xs text-fg-3 tabular-nums">{shortAgo(r.updated_at)}</span>
                <Avatar name={who.name} color={who.color} size={18} />
              </button>
            </li>
          )
        })}
      </ul>
      {runs.length > 5 && (
        <button onClick={() => setAll(!all)} className="mt-2 w-full rounded-md px-2 py-1.5 text-sm text-fg-3 hover:bg-surface-2 hover:text-fg">
          {all ? 'Show less' : `Show ${runs.length - 5} more`}
        </button>
      )}
    </div>
  )
}

function Section({ title, count, children, defaultOpen = false, action }: { title: string; count?: number; children: ReactNode; defaultOpen?: boolean; action?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="rounded-lg">
      <div className="flex items-center gap-2">
        <button aria-expanded={open} onClick={() => setOpen(!open)} className="flex flex-1 items-center gap-1.5 rounded-md px-1 py-1.5 text-left text-sm font-medium hover:bg-surface-2">
          {open ? <ChevronDown className="size-4 text-fg-3" /> : <ChevronRight className="size-4 text-fg-3" />}
          {title}{count !== undefined && <span className="text-xs font-normal text-fg-3">{count}</span>}
        </button>
        {open && action}
      </div>
      {open && <div className="pb-2 pl-4">{children}</div>}
    </section>
  )
}

function RowButton({ children, onPress, indent }: { children: ReactNode; onPress: () => void; indent?: boolean }) {
  return <button onClick={onPress} className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2', indent && 'pl-6')}>{children}</button>
}
const Item = ({ children }: { children: ReactNode }) => <p className="px-2 py-1 text-sm">{children}</p>
const None = () => <p className="px-2 py-1 text-sm text-fg-3">None</p>
