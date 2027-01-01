// What an agent is told at a station or in a custom chat step. Saved on its own (not in factory.json), so it never needs a new approval.
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { useDeleteStep, useSaveStep, useSkills } from '@/api/hooks'
import type { AgentId, Step } from '@/api/types'
import { Button, errorToast } from '@/components/ui'
import { agentName } from '@/lib/stations'
import { Area, Check, Field, Select, Text } from './fields'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function StepEditor({ step, builtIn, onDone }: { step: Step; builtIn?: boolean; onDone?: () => void }) {
  const [draft, setDraft] = useState(step)
  const save = useSaveStep(), remove = useDeleteStep()
  const [confirming, setConfirming] = useState(false)
  const { data: skills = [] } = useSkills(draft.agent ?? 'claude')
  const dirty = JSON.stringify(draft) !== JSON.stringify(step)
  const submit = () => save.mutate({ ...draft, name: draft.name.trim(), prompt: draft.prompt.trim() }, {
    onSuccess: () => { toast.success(`Saved ${draft.name}`); onDone?.() }, onError: (e) => errorToast('Could not save', message(e)),
  })
  return (
    <div className="space-y-3">
      {!builtIn && <Field label="Name"><Text value={draft.name} onChange={(name) => setDraft({ ...draft, name })} /></Field>}
      <Field label="Instructions"><Area rows={10} value={draft.prompt} onChange={(prompt) => setDraft({ ...draft, prompt })} /></Field>
      <Field label="Agent for chats in this step"><Select value={draft.agent ?? ''} onChange={(v) => setDraft({ ...draft, agent: (v || null) as AgentId | null })} options={[['', 'The default agent'], ...Object.entries(agentName)] as [string, string][]} /></Field>
      {skills.length > 0 && (
        <fieldset><legend className="mb-1 text-xs text-fg-3">Skills always included</legend>
          <div className="max-h-44 space-y-1.5 overflow-y-auto">{skills.map((s) => (
            <Check key={s.id} checked={draft.skills.includes(s.id)} onChange={(on) => setDraft({ ...draft, skills: on ? [...draft.skills, s.id] : draft.skills.filter((x) => x !== s.id) })}>{s.name || s.id}</Check>
          ))}</div></fieldset>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" isDisabled={!dirty || !draft.name.trim() || save.isPending} onPress={submit}>Save instructions</Button>
        {dirty && <Button variant="ghost" onPress={() => (step.id ? setDraft(step) : onDone?.())}>Discard</Button>}
        {!builtIn && step.id && (
          <Button variant="ghost" className="ml-auto" icon={<Trash2 className="size-4" />} onPress={() => (confirming
            ? remove.mutate(step.id!, { onSuccess: onDone, onError: (e) => errorToast('Could not delete', message(e)) }) : setConfirming(true))}>{confirming ? 'Delete this step?' : 'Delete'}</Button>
        )}
      </div>
    </div>
  )
}
