// The selected station: its agent, skills, connections and instructions. Without a selection, all stations and the custom chat steps.
import { ArrowLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useSteps } from '@/api/hooks'
import type { AgentId, Condition, Config, FlowEdge, Station } from '@/api/types'
import { Button, IconButton } from '@/components/ui'
import { agentName, stationName, stations } from '@/lib/stations'
import { Field, Num, Select, Text, splitList, useListText } from './fields'
import { StationIcon } from './Diagram'
import { StepEditor } from './StepEditor'

const about: Record<Station, string> = {
  triage: 'Sets the goal, the allowed files and how to verify.', plan: 'Splits the work into milestones.', build: 'Makes the change, one milestone at a time.',
  risk: 'Finds what the change affects and sets its risk. Runs without an agent.', verify: 'Runs the required checks in a temporary copy. Runs without an agent.',
  review: 'A separate agent reviews the verified change when the rules ask for it, and always before you have to approve. At high risk, Security or Tests can join.', human: 'You approve the verified change. Always required at high risk.', ready: 'All requirements are met.',
}
const agentStations: Station[] = ['triage', 'plan', 'build', 'review']
const conditions: [Condition, string][] = [['pass', 'Passed'], ['review', 'Review required'], ['high', 'High risk'], ['notHigh', 'Not high risk'], ['repair', 'Repair needed']]

export function StationPanel({ config, station, onSelect, onChange }: { config: Config; station: Station | null; onSelect: (s: Station | null) => void; onChange: (c: Config) => void }) {
  const { data: steps = [] } = useSteps()
  const [editing, setEditing] = useState<string | null>(null)
  if (!station) {
    const custom = steps.filter((s) => !stations.includes(s.id as Station))
    return (
      <div className="space-y-6">
        <ul className="-mx-2">{config.workflow.nodes.map((n) => (
          <li key={n.id}><button onClick={() => onSelect(n.id)} className="flex w-full items-center gap-2 rounded px-2 py-2 text-left hover:bg-surface-2">
            <StationIcon id={n.id} className="size-4 shrink-0 text-fg-3" /><span className="flex-1">{stationName[n.id]}</span>
            <span className="text-xs text-fg-3">{agentStations.includes(n.id) ? (n.agent ? agentName[n.agent] : 'Default agent') : ''}</span><ChevronRight className="size-4 text-fg-muted" aria-hidden />
          </button></li>
        ))}</ul>
        <section>
          <div className="mb-1 flex items-center justify-between"><h2 className="font-semibold">Custom chat steps</h2><Button variant="ghost" icon={<Plus className="size-4" />} onPress={() => setEditing('new')}>Add step</Button></div>
          <p className="mb-3 text-xs text-fg-3">Extra instructions you can pick for a new chat. They are not part of the pipeline.</p>
          {editing === 'new' && <div className="mb-3 rounded-lg border border-line p-3"><StepEditor step={{ name: '', prompt: '', agent: null, skills: [] }} onDone={() => setEditing(null)} /></div>}
          <ul className="space-y-1">{custom.map((s) => (
            <li key={s.id}>{editing === s.id
              ? <div className="rounded-lg border border-line p-3"><StepEditor step={s} onDone={() => setEditing(null)} /></div>
              : <button onClick={() => setEditing(s.id!)} className="-mx-2 flex w-[calc(100%+16px)] items-center rounded px-2 py-2 text-left hover:bg-surface-2"><span className="flex-1">{s.name}</span><ChevronRight className="size-4 text-fg-muted" aria-hidden /></button>}</li>
          ))}</ul>
        </section>
      </div>
    )
  }
  const node = config.workflow.nodes.find((n) => n.id === station)!
  const patch = (change: { agent?: AgentId; skills?: string[] }) => onChange({ ...config, workflow: { ...config.workflow, nodes: config.workflow.nodes.map((n) => (n.id === station ? clean({ ...n, ...change }) : n)) } })
  const setEdges = (edges: FlowEdge[]) => onChange({ ...config, workflow: { ...config.workflow, edges } })
  const edit = (edge: FlowEdge, change: Partial<FlowEdge>) => setEdges(config.workflow.edges.map((e) => {
    if (e !== edge) return e
    const next = { ...e, ...change }
    if (next.when === 'repair') next.limit ??= 3
    else delete next.limit
    return next
  }))
  const outgoing = config.workflow.edges.filter((e) => e.from === station)
  const step = steps.find((s) => s.id === station)
  return (
    <div className="space-y-6">
      <div>
        <button onClick={() => onSelect(null)} className="mb-3 flex items-center gap-1 text-xs text-fg-3 hover:text-fg"><ArrowLeft className="size-3.5" />All stations</button>
        <h2 className="flex items-center gap-2 text-md font-semibold"><StationIcon id={station} className="size-4 text-fg-3" />{stationName[station]}</h2>
        <p className="mt-1 text-fg-2">{about[station]}</p>
      </div>
      {agentStations.includes(station) && (
        <section className="space-y-3">
          <Field label="Agent in the factory"><Select value={node.agent ?? ''} onChange={(v) => patch({ agent: (v || undefined) as AgentId | undefined })} options={[['', 'The step\'s agent'], ...Object.entries(agentName)] as [string, string][]} /></Field>
          <SkillIds key={station} value={node.skills ?? []} onChange={(skills) => patch({ skills: skills.length ? skills : undefined })} />
        </section>
      )}
      {station !== 'ready' && (
        <section>
          <h3 className="mb-2 font-semibold">Next station</h3>
          <div className="space-y-2">{outgoing.map((e, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
              <Field label="When"><Select value={e.when} options={conditions} onChange={(when) => edit(e, { when })} /></Field>
              <Field label="Go to"><Select value={e.to} options={stations.map((s) => [s, stationName[s]])} onChange={(to) => edit(e, { to })} /></Field>
              <IconButton label="Remove connection" onPress={() => setEdges(config.workflow.edges.filter((x) => x !== e))}><Trash2 className="size-4" /></IconButton>
              {e.when === 'repair' && <Field label="At most this many repairs"><Num value={e.limit ?? 3} onChange={(limit) => edit(e, { limit })} /></Field>}
            </div>
          ))}</div>
          <Button variant="ghost" className="mt-2 -ml-2" icon={<Plus className="size-4" />} onPress={() => setEdges([...config.workflow.edges, { from: station, to: 'build', when: 'repair', limit: 3 }])}>Add connection</Button>
        </section>
      )}
      {step && <section><h3 className="mb-2 font-semibold">Instructions</h3><StepEditor key={`${step.id}-${step.prompt.length}-${step.skills.join()}`} step={step} builtIn /></section>}
    </div>
  )
}

const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

function SkillIds({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, change] = useListText(value, splitList, ', ', onChange)
  return <Field label="Extra skill IDs, separated by commas"><Text value={text} onChange={change} /></Field>
}
