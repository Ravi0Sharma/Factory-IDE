// One decision: the question, the evidence worth a glance, and yes, no or later. Answers by button or by Y, N and L. A asks a suggested role to look first.
import { useState } from 'react'
import { Link } from 'react-router'
import { host } from '@/api/host'
import { useAnswer, useAskRole, useReport } from '@/api/hooks'
import type { Run, RunAsk } from '@/api/types'
import { evidence, question, verdicts } from '@/lib/decisions'
import { useAnswerKeys } from '@/lib/keys'
import { roleName } from '@/lib/stations'
import { AnswerBox } from './answer'
import { ProofList } from './proof'
import { Button, Card, Kbd } from './ui'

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
  const askRole = useAskRole()
  const [feedback, setFeedback] = useState<string | null>(null)
  const version = report.data?.run?.version
  const said = verdicts(report.data)
  const suggested = ask.kind === 'change' ? run.suggested : []
  const aboutChange = ask.kind === 'change' || ask.kind === 'land'
  const needsVersion = aboutChange || ask.kind === 'risk'
  const proof = report.data?.proof ?? []
  const waiting = busy && run.managed
  const blocked = waiting || answer.isPending || askRole.isPending || (needsVersion && !version)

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

  const look = (role = suggested[0]) => {
    if (role && !blocked) askRole.mutate({ ask, role: role.id, version })
  }

  useAnswerKeys({ y: yes, n: no, l: onLater, a: suggested.length ? () => look() : undefined })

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
      {aboutChange && proof.length > 0 && <div className="mt-4"><ProofList chatId={ask.chatId} proof={proof} /></div>}
      {aboutChange && said.map((v) => v.feedback && (
        <details key={v.id} className="mt-3 text-sm"><summary className="cursor-pointer text-fg-3">{roleName[v.id]} said</summary><p className="mt-1 whitespace-pre-wrap break-words text-fg-2">{v.feedback}</p></details>
      ))}
      {suggested.length > 0 && feedback === null && (
        <ul className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
          {suggested.map((role, i) => (
            <li key={role.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-0 flex-1 break-words text-fg-2">{role.why}</span>
              <Button isDisabled={blocked} onPress={() => look(role)}>Ask {roleName[role.id]} first {i === 0 && <Kbd>A</Kbd>}</Button>
            </li>
          ))}
        </ul>
      )}
      {feedback !== null && (
        <AnswerBox label="What should change?" maxLength={1000} value={feedback} onChange={setFeedback} onSend={send} onCancel={() => setFeedback(null)} />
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
      {waiting && <p className="mt-3 text-xs text-fg-3">Other runs are working in this project. You can answer when one of them stops.</p>}
      {needsVersion && report.error && <p className="mt-3 text-xs text-fg-3">{report.error.message}</p>}
    </Card>
  )
}
