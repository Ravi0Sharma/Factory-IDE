// The rules in factory.json that are not about a single station: preset, run mode, paths with risk, checks and budgets.
import { Plus, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Config, Line, Risk } from '@/api/types'
import { Button, IconButton } from '@/components/ui'
import { Area, Check, Field, Num, Select, Text, splitList, useListText } from './fields'

const modes: Record<Config['mode'], string> = {
  Assisted: 'Waits for your approval before each station.', Factory: 'Continues one approved task until a decision or a stop.', Autonomous: 'Picks approved tasks while the queue is running.',
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

export function Rules({ config, templates, onChange }: { config: Config; templates: Record<string, Config>; onChange: (c: Config) => void }) {
  const set = (change: Partial<Config>) => onChange({ ...config, ...change })
  const [preset, setPreset] = useState<string | null>(null)
  const setLine = (i: number, line: Line) => set({ lines: config.lines.map((l, j) => (j === i ? line : l)) })
  return (
    <div className="space-y-6">
      <Section title="How runs move">
        <Field label="Run mode" hint={modes[config.mode]}><Select value={config.mode} options={(Object.keys(modes) as Config['mode'][]).map((m) => [m, m])} onChange={(mode) => set({ mode })} /></Field>
        <Field label="Review from"><Select value={config.review} options={[['always', 'Always'], ['medium', 'Medium risk'], ['high', 'High risk'], ['never', 'Never']]} onChange={(review) => set({ review })} /></Field>
        <Field label="Runs at the same time (1 to 3)" hint="Each run works in its own copy of the project."><Num value={config.parallel ?? 1} onChange={(parallel) => set({ parallel })} /></Field>
        {config.mode === 'Autonomous' && <Check checked={!!config.autoStart} onChange={(autoStart) => set({ autoStart })}>Start approved tasks without pressing Start queue</Check>}
        <Check checked={config.commit !== false} onChange={(commit) => set({ commit })}>Commit a change when I say yes to it. Nothing is pushed.</Check>
      </Section>
      <Section title="Paths and risk" note="Files that match no line always count as high risk.">
        {config.lines.map((l, i) => (
          <details key={i} className="rounded-lg border border-line px-3 py-2">
            <summary className="cursor-pointer"><span className="font-medium">{l.name}</span><span className="ml-2 text-xs text-fg-3">{cap(l.risk)}{l.enabled === false ? ', off' : ''}</span></summary>
            <div className="mt-3 space-y-3">
              <Field label="Name"><Text value={l.name} onChange={(name) => setLine(i, { ...l, name })} /></Field>
              <ListField label="Paths" value={l.paths} onChange={(paths) => setLine(i, { ...l, paths })} area />
              <Field label="Risk"><Select value={l.risk} options={(['low', 'medium', 'high'] as Risk[]).map((r) => [r, cap(r)])} onChange={(risk) => setLine(i, { ...l, risk })} /></Field>
              <ListField label="Extra checks" value={l.required ?? []} onChange={(required) => setLine(i, { ...l, required })} />
              <Check checked={l.enabled !== false} onChange={(enabled) => setLine(i, { ...l, enabled })}>Use this line</Check>
              <Check checked={!!l.review} onChange={(review) => setLine(i, { ...l, review })}>Always review</Check>
              <Button variant="ghost" className="-ml-2" icon={<Trash2 className="size-4" />} onPress={() => set({ lines: config.lines.filter((_, j) => j !== i) })}>Remove line</Button>
            </div>
          </details>
        ))}
        <Button icon={<Plus className="size-4" />} onPress={() => set({ lines: [...config.lines, { name: `New line ${config.lines.length + 1}`, paths: [], risk: 'high' }] })}>Add line</Button>
      </Section>
      <Checks config={config} set={set} />
      <Section title="Limits for one task">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Minutes of work" hint="Waiting for you does not count."><Num value={config.taskBudget.maxMinutes} onChange={(maxMinutes) => set({ taskBudget: { ...config.taskBudget, maxMinutes } })} /></Field>
          <Field label="Tokens"><Num value={config.taskBudget.maxTokens} onChange={(maxTokens) => set({ taskBudget: { ...config.taskBudget, maxTokens } })} /></Field>
          <Field label="Tokens for reviews" hint="Shared by all roles in a run."><Num value={config.taskBudget.maxReviewTokens ?? config.taskBudget.maxTokens} onChange={(maxReviewTokens) => set({ taskBudget: { ...config.taskBudget, maxReviewTokens } })} /></Field>
          <Field label="Repairs (0 to 3)"><Num value={config.maxRepairAttempts} onChange={(maxRepairAttempts) => set({ maxRepairAttempts })} /></Field>
          <Field label="Seconds per check"><Num value={config.timeoutSeconds} onChange={(timeoutSeconds) => set({ timeoutSeconds })} /></Field>
        </div>
      </Section>
      <Section title="Start over from a preset" note={`Checks run in ${config.cwd === '.' ? 'the project folder' : config.cwd}.`}>
        <Field label="Preset"><Select value={preset ?? config.template} options={Object.keys(templates).map((t) => [t, cap(t)])} onChange={setPreset} /></Field>
        {preset && preset !== config.template && <Button onPress={() => { onChange(structuredClone(templates[preset])); setPreset(null) }}>Replace all rules with {cap(preset)}</Button>}
      </Section>
    </div>
  )
}

function Checks({ config, set }: { config: Config; set: (c: Partial<Config>) => void }) {
  const [id, setId] = useState('')
  const valid = /^[a-zA-Z][\w-]{0,63}$/.test(id) && !(id in config.checks)
  const fixed = (name: string) => (config.template === 'electron' || config.cwd === 'desktop') && ['unit', 'smoke'].includes(name)
  return (
    <Section title="Checks" note="A check runs npm test or npm run with a script name.">
      {Object.entries(config.checks).map(([name, args]) => (
        <div key={name} className="grid grid-cols-[1fr_auto] items-end gap-2">
          <Field label={fixed(name) ? `${name} (required by this preset)` : name}><CommandText disabled={fixed(name)} value={args} onChange={(a) => set({ checks: { ...config.checks, [name]: a } })} /></Field>
          {!fixed(name) && <IconButton label={`Remove ${name}`} onPress={() => set({ checks: Object.fromEntries(Object.entries(config.checks).filter(([k]) => k !== name)) })}><Trash2 className="size-4" /></IconButton>}
        </div>
      ))}
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <Field label="New check"><Text value={id} placeholder="lint" onChange={setId} /></Field>
        <Button isDisabled={!valid} onPress={() => { set({ checks: { ...config.checks, [id]: ['npm', 'run', id] } }); setId('') }}>Add</Button>
      </div>
      <ListField label="Run on every change" value={config.required} onChange={(required) => set({ required })} />
      <ListField label="Also run from medium risk" value={config.fromMedium} onChange={(fromMedium) => set({ fromMedium })} />
    </Section>
  )
}

const words = (v: string) => v.trim().split(/\s+/)
const Section = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => (
  <section className="space-y-3"><div><h2 className="font-semibold">{title}</h2>{note && <p className="text-xs text-fg-3">{note}</p>}</div>{children}</section>
)
function ListField({ label, value, onChange, area }: { label: string; value: string[]; onChange: (v: string[]) => void; area?: boolean }) {
  const [text, change] = useListText(value, splitList, area ? '\n' : ', ', onChange)
  return <Field label={`${label}, ${area ? 'one per line' : 'separated by commas'}`}>{area ? <Area mono value={text} onChange={change} /> : <Text value={text} onChange={change} />}</Field>
}
function CommandText({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const [text, change] = useListText(value, words, ' ', onChange)
  return <Text mono disabled={disabled} value={text} onChange={change} />
}
