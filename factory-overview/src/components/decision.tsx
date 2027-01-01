// One decision: the question, the evidence worth a glance, and yes, no or later. Answers by button or by Y, N and L.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { host } from '@/api/host'
import { useAnswer, useReport } from '@/api/hooks'
import type { Run, RunAsk } from '@/api/types'
import { evidence, question } from '@/lib/decisions'
import { Button, Card, Kbd } from './ui'

const SETTLE_MS = 400 // a second press meant for the previous decision must not answer this one

type Props = { run: Run; busy: boolean; onLater?: () => void; details?: boolean }

// Starts over for each question, so no half-written answer carries into the next one.
export function Decision(props: Props) {
  const { ask, id, stage } = props.run
  return ask ? <Ask key={`${id} ${stage} ${ask.kind}`} {...props} ask={ask} /> : null
}

function Ask({ run, ask, busy, onLater, details }: Props & { ask: RunAsk }) {
  const q = question(run, ask.kind)
  const report = useReport(run.managed ? run.chatId : null)
  const answer = useAnswer()
  const [feedback, setFeedback] = useState<string | null>(null)
  const version = report.data?.run?.version
  const review = report.data?.run?.review
  const needsVersion = ask.kind === 'change' || ask.kind === 'risk'
  const waiting = busy && run.managed
  const blocked = waiting || answer.isPending || (needsVersion && !version)

  const yes = () => {
    if (!q.yes) host().openChat(ask.chatId)
    else if (!blocked) answer.mutate({ run, ask, yes: true, version })
  }
  const no = () => {
    if (!q.no || blocked) return
    if (q.feedback) setFeedback((f) => f ?? '')
    else answer.mutate({ run, ask, yes: false })
  }
  const send = () => {
    if (feedback?.trim() && !blocked) answer.mutate({ run, ask, yes: false, version, feedback: feedback.trim() })
  }

  const keys = useRef<Record<string, (() => void) | undefined>>({})
  useEffect(() => { keys.current = { y: yes, n: no, l: onLater } })
  useEffect(() => {
    const shown = performance.now()
    const press = (e: KeyboardEvent) => {
      const typing = e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')
      const act = keys.current[e.key.toLowerCase()]
      if (!act || typing || e.repeat || e.metaKey || e.ctrlKey || e.altKey || performance.now() - shown < SETTLE_MS) return
      e.preventDefault()
      act()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [])

  return (
    <Card className="p-5">
      <p className="truncate text-xs text-fg-3">{run.title}</p>
      <h3 className="mt-1 text-lg font-semibold">{q.title}</h3>
      {run.goal && run.goal !== run.title && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-fg-2">{run.goal}</p>}
      {run.reason && <p className="mt-2 whitespace-pre-wrap break-words text-fg-2">{run.reason}</p>}
      {evidence(run, report.data).length > 0 && (
        <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
          {evidence(run, report.data).map(([k, v]) => <div key={k}><dt className="text-xs text-fg-3">{k}</dt><dd className="font-medium">{v}</dd></div>)}
        </dl>
      )}
      {ask.kind === 'change' && review?.feedback && (
        <details className="mt-3 text-sm"><summary className="cursor-pointer text-fg-3">What the reviewer said</summary><p className="mt-1 whitespace-pre-wrap break-words text-fg-2">{review.feedback}</p></details>
      )}
      {feedback !== null && (
        <label className="mt-4 block">
          <span className="mb-1 block text-xs text-fg-3">What should change?</span>
          <textarea autoFocus rows={3} maxLength={1000} value={feedback} onChange={(e) => setFeedback(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setFeedback(null)
              else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() }
            }}
            className="block w-full resize-y rounded border border-line-field bg-page px-2 py-1.5 text-sm text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent-500" />
        </label>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {feedback !== null ? (
          <>
            <Button variant="primary" isDisabled={blocked || !feedback.trim()} onPress={send}>Send back to Build</Button>
            <Button variant="ghost" onPress={() => setFeedback(null)}>Cancel</Button>
          </>
        ) : (
          <>
            <Button variant="primary" isDisabled={!!q.yes && blocked} onPress={yes}>{q.yes ?? 'Open chat'} <Kbd>Y</Kbd></Button>
            {q.no && <Button isDisabled={blocked} onPress={no}>{q.no} <Kbd>N</Kbd></Button>}
            {onLater && <Button variant="ghost" onPress={onLater}>Later <Kbd>L</Kbd></Button>}
          </>
        )}
        {details && <Link to={`/runs/${encodeURIComponent(run.id)}`} className="ml-auto text-sm text-fg-3 hover:text-fg">Details</Link>}
      </div>
      {waiting && <p className="mt-3 text-xs text-fg-3">Another run is working in this project. You can answer when it stops.</p>}
      {needsVersion && report.error && <p className="mt-3 text-xs text-fg-3">{report.error.message}</p>}
    </Card>
  )
}
