// One thing an agent said: a question with options, something to do by hand, or a reply to read.
import { useState } from 'react'
import { host } from '@/api/host'
import { useAnswerReply } from '@/api/hooks'
import type { Reply } from '@/api/types'
import { shortAgo } from '@/lib/format'
import { useAnswerKeys } from '@/lib/keys'
import { agentName } from '@/lib/stations'
import { AnswerBox, Markdown } from './answer'
import { Button, Card, Kbd } from './ui'

const heading: Record<Reply['kind'], string> = { ask: '', todo: 'Needs your hands', reply: 'New reply', error: 'The agent stopped with an error' }

type Props = { reply: Reply; busy: boolean; onLater?: () => void }

export function ReplyCard({ reply, busy, onLater }: Props) {
  const answer = useAnswerReply()
  const [draft, setDraft] = useState<string | null>(null)
  const question = reply.kind === 'ask' || reply.kind === 'todo'
  const cannotSend = busy || answer.isPending

  const send = (text: string) => { if (text.trim() && !cannotSend) answer.mutate({ reply, text: text.trim() }) }
  const read = () => { if (!answer.isPending) answer.mutate({ reply }) }
  const write = () => setDraft((d) => d ?? '')
  const open = () => host().openChat(reply.chatId)
  const pick = reply.options.map((option) => () => send(option))

  useAnswerKeys({
    ...Object.fromEntries(pick.map((act, i) => [String(i + 1), act])),
    y: reply.kind === 'todo' ? () => send('Done.') : question ? undefined : read,
    r: write, o: open, l: onLater,
  })

  return (
    <Card className="p-5">
      <p className="truncate text-xs text-fg-3">{reply.title} · {agentName[reply.agent] ?? reply.agent} · {shortAgo(reply.at)}</p>
      {heading[reply.kind] && <h3 className="mt-1 text-lg font-semibold">{heading[reply.kind]}</h3>}
      {question && <div className={reply.kind === 'ask' ? 'mt-1 text-lg font-semibold' : 'mt-1'}><Markdown text={reply.question ?? ''} /></div>}
      {reply.text && (question
        ? <details className="mt-3"><summary className="cursor-pointer text-fg-3">What led to this</summary><Markdown text={reply.text} className="mt-2 max-h-80 overflow-y-auto text-fg-2" /></details>
        : <Markdown text={reply.text} className="mt-2 max-h-96 overflow-y-auto text-fg-2" />)}
      {draft !== null ? (
        <>
          <AnswerBox label="Your answer" value={draft} onChange={setDraft} onSend={() => send(draft)} onCancel={() => setDraft(null)} />
          <div className="mt-4 flex items-center gap-2">
            <Button variant="primary" isDisabled={cannotSend || !draft.trim()} onPress={() => send(draft)}>Send</Button>
            <Button variant="ghost" onPress={() => setDraft(null)}>Cancel</Button>
          </div>
        </>
      ) : (
        <>
          {reply.options.length > 0 && (
            <ul className="mt-4 space-y-2">{reply.options.map((option, i) => (
              <li key={i}><button disabled={cannotSend} onClick={pick[i]} className="flex w-full items-start gap-3 rounded border border-line-field px-3 py-2 text-left hover:bg-surface-2 disabled:opacity-45"><Kbd>{i + 1}</Kbd><span className="min-w-0 break-words">{option}</span></button></li>
            ))}</ul>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {reply.kind === 'todo' && <Button variant="primary" isDisabled={cannotSend} onPress={() => send('Done.')}>Done <Kbd>Y</Kbd></Button>}
            {!question && <Button variant="primary" isDisabled={answer.isPending} onPress={read}>Got it <Kbd>Y</Kbd></Button>}
            <Button onPress={write}>{question ? 'Other answer' : 'Reply'} <Kbd>R</Kbd></Button>
            {onLater && <Button variant="ghost" onPress={onLater}>Later <Kbd>L</Kbd></Button>}
            <span className="ml-auto flex items-center gap-2">
              {question && <Button variant="ghost" isDisabled={answer.isPending} onPress={read}>Dismiss</Button>}
              <Button variant="ghost" onPress={open}>Open chat <Kbd>O</Kbd></Button>
            </span>
          </div>
        </>
      )}
      {busy && <p className="mt-3 text-xs text-fg-3">Other runs are working in this project. You can answer when one of them stops.</p>}
    </Card>
  )
}

// A reply further down the queue.
export function ReplyRow({ reply, now }: { reply: Reply; now: number }) {
  const label = { ask: 'Question', todo: 'By hand', reply: 'Reply', error: 'Error' }[reply.kind]
  return (
    <li>
      <button onClick={() => host().openChat(reply.chatId)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2.5 text-left hover:bg-surface md:grid-cols-[minmax(0,1fr)_110px_100px_100px_64px_44px]">
        <span className="min-w-0">
          <span className="block truncate font-medium">{reply.title}</span>
          <span className="block truncate text-xs text-fg-3">{reply.question || reply.text}</span>
        </span>
        <span className="text-xs text-fg-2">{label}</span>
        <span className="hidden md:block" />
        <span className="hidden truncate text-xs text-fg-3 md:block">{agentName[reply.agent] ?? reply.agent}</span>
        <span className="hidden md:block" />
        <span className="hidden text-right text-xs tabular-nums text-fg-3 md:block">{shortAgo(reply.at, now)}</span>
      </button>
    </li>
  )
}
