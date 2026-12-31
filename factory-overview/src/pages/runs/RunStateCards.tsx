// State-specific parts of a run (spec: Körningsdetalj → Lägen): worker questions when blocked, the Run failed card,
// the running row above the input and the disabled follow-up input.
import { ArrowUp, CircleAlert, MessageCircleQuestion, Square } from 'lucide-react'
import { useState } from 'react'
import { sourceLabel } from '@/components/run'
import { Button, IconButton, RunningPixels, Tip, ViewOnlyTip, viewOnlyToast } from '@/components/ui'
import { agent } from '@/data/factory'
import type { InboxQuestion } from '@/data/inbox'
import { childrenOf } from '@/data/runs'
import { stageLabel } from '@/data/runLogs'
import { totalCost, type Run } from '@/data/types'
import { useNow } from '@/lib/clock'
import { cn } from '@/lib/cn'
import { duration, formatDateTime, usd } from '@/lib/format'
import { AgentIcon, CopyButton } from './components'

export function WorkerQuestions({ questions, run, allowSkip }: { questions: InboxQuestion[]; run: Run; allowSkip?: boolean }) {
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [other, setOther] = useState<Record<string, string>>({})
  const worker = agent(childrenOf(run).at(-1)?.executor ?? 'foreman')
  return (
    <section aria-label="Worker questions" className="rounded-xl border border-line bg-page shadow-button">
      <header className="flex items-center gap-2 border-b border-line px-4 py-3">
        <MessageCircleQuestion className="size-4 text-fg-muted" />
        <h3 className="text-sm font-semibold">Worker questions</h3>
        <span className="flex items-center gap-1 text-xs text-fg-muted"><AgentIcon id={worker.id} size={16} />{worker.name}</span>
        <span className="flex-1" />
        {allowSkip && <button type="button" onClick={viewOnlyToast} className="text-xs font-medium text-fg-2 underline-offset-2 hover:text-fg hover:underline">Skip questions</button>}
      </header>
      <div className="space-y-5 px-4 py-4">
        {questions.map((q, qi) => (
          <fieldset key={q.id}>
            <legend className="mb-2 text-sm font-medium">{questions.length > 1 && <span className="mr-1 text-fg-muted">{qi + 1}.</span>}{q.text}</legend>
            <div className="space-y-1.5" role="radiogroup">
              {[...q.options.map((o) => o.label), 'Other'].map((label, i) => {
                const opt = q.options[i]
                const checked = answers[q.id] === label
                return (
                  <label key={label} className={cn('flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 text-sm', checked ? 'border-accent-500 bg-accent-50 dark:bg-accent-900/20' : 'border-line hover:bg-surface')}>
                    <input type="radio" name={`${run.run_id}-${q.id}`} checked={checked} onChange={() => setAnswers({ ...answers, [q.id]: label })} className="sr-only" />
                    <span className={cn('mt-px grid size-5 shrink-0 place-items-center rounded text-xs font-semibold', checked ? 'bg-accent-600 text-white' : 'bg-surface-2 text-fg-2')}>{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="font-medium">{label}</span>
                        {opt?.recommended && <span className="rounded-full bg-accent-100 px-1.5 text-3xs font-semibold text-accent-700 dark:bg-accent-900/40 dark:text-accent-300">Recommended</span>}
                      </span>
                      {opt?.detail && <span className="block text-xs text-fg-2">{opt.detail}</span>}
                      {label === 'Other' && checked && (
                        <input autoFocus value={other[q.id] ?? ''} onChange={(e) => setOther({ ...other, [q.id]: e.target.value })} placeholder="Type your answer"
                          className="mt-1.5 h-8 w-full rounded border border-line-field bg-page px-2 text-sm outline-none focus:border-accent-500" />
                      )}
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>
        ))}
      </div>
      <footer className="flex justify-end gap-2 border-t border-line px-4 py-3">
        <Button variant="primary" viewOnly>Submit answers</Button>
      </footer>
    </section>
  )
}

export function RunFailedCard({ run }: { run: Run }) {
  return (
    <section aria-label="Run failed" className="rounded-xl border border-[#dcb9b7] bg-[#f7f0ef] p-4 dark:border-[#5c3b38] dark:bg-[#2a1d1c]">
      <div className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#f3e6e6] text-[#ae756f] dark:bg-[#3a2624]"><CircleAlert className="size-4" /></span>
        <div className="min-w-0 flex-1 space-y-2">
          <h3 className="text-sm font-semibold">Run failed</h3>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-xs">
            <dt className="text-fg-muted">Source</dt><dd>{sourceLabel[run.source]}</dd>
            <dt className="text-fg-muted">Failed at</dt><dd>{formatDateTime(run.updated_at)}</dd>
            <dt className="text-fg-muted">Cost</dt><dd>{usd(totalCost(run))}</dd>
            <dt className="text-fg-muted">Reason</dt><dd>{run.failure?.reason ?? 'The run stopped with an error.'}</dd>
            {run.failure && <><dt className="text-fg-muted">Debug ID</dt><dd className="flex items-center gap-1 font-mono">{run.failure.debug_id}<CopyButton text={run.failure.debug_id} label="Copy debug ID" /></dd></>}
          </dl>
        </div>
      </div>
    </section>
  )
}

export function RunningRow({ run, active }: { run: Run; active?: Run }) {
  const now = useNow(1000)
  const since = Date.parse((active ?? run).created_at)
  const who = active ? agent(active.executor) : agent('foreman')
  return (
    <div className="flex h-9 items-center gap-2 rounded-t-lg border border-b-0 border-line bg-surface px-3 text-xs text-fg-2" role="status">
      <RunningPixels />
      <span className="font-medium text-fg">{stageLabel[active?.stage ?? run.stage]}</span>
      <span className="tabular-nums">{duration(Math.max(0, (now - since) / 1000))}</span>
      <span className="flex-1" />
      <span className="flex items-center gap-1"><AgentIcon id={who.id} size={16} />{who.name}</span>
    </div>
  )
}

// Follow-ups are switched off in the factory overview: the field is disabled and says so.
export function Composer({ running }: { running?: boolean }) {
  return (
    <Tip content={<ViewOnlyTip />}>
      <div tabIndex={0} aria-disabled className={cn('flex items-end gap-2 border border-line bg-surface p-2 opacity-80 outline-none', running ? 'rounded-b-lg' : 'rounded-lg')}>
        <textarea disabled rows={2} aria-label="Follow-up" placeholder="Follow-ups are turned off in this factory." className="flex-1 resize-none bg-transparent px-1 text-sm outline-none placeholder:text-fg-muted" />
        {running
          ? <IconButton label="Stop run" viewOnly className="bg-primary text-primary-fg hover:bg-primary"><Square className="size-3.5 fill-current" /></IconButton>
          : <IconButton label="Send" viewOnly className="bg-primary text-primary-fg hover:bg-primary"><ArrowUp className="size-4" /></IconButton>}
      </div>
    </Tip>
  )
}
