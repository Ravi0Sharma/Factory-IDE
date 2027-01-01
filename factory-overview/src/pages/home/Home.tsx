// Home: one thing at a time that needs a person, then what is moving and what finished.
import { Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { host } from '@/api/host'
import { useReplies, useRuns } from '@/api/hooks'
import type { Run } from '@/api/types'
import { Decision } from '@/components/decision'
import { GuardCard, GuardRow } from '@/components/guard'
import { ReplyCard, ReplyRow } from '@/components/reply'
import { RowsSkeleton, RunRow, RunRows } from '@/components/run'
import { Button, Empty, LoadingState } from '@/components/ui'
import { useNow } from '@/lib/clock'
import { inbox } from '@/lib/decisions'
import { Page } from '@/shell/Page'

const DAY = 86_400_000

export default function Home() {
  const { data, isLoading, error } = useRuns()
  const replies = useReplies()
  const now = useNow()
  const runs = data?.runs ?? []
  const [later, setLater] = useState<string[]>([])
  const [next, ...waiting] = inbox(runs, replies.data?.replies ?? [], later, data?.guards)
  const sections: [string, Run[]][] = [
    ['Paused', runs.filter((r) => r.state === 'paused' || (r.state === 'needs_you' && !r.ask))],
    ['Running', runs.filter((r) => r.state === 'running' || r.state === 'queued')],
    ['Ready this week', runs.filter((r) => r.state === 'ready' && now - (r.readyAt ?? r.updatedAt) < 7 * DAY)],
  ]
  const shown = sections.filter(([, list]) => list.length)
  const busy = !!data?.busy
  const onLater = waiting.length ? () => setLater((ids) => [...ids.filter((id) => id !== next.id), next.id]) : undefined
  return (
    <Page title="Home" actions={<Button icon={<Plus className="size-4" />} onPress={() => host().newTask()}>New task</Button>}>
      <LoadingState loading={isLoading || replies.isLoading} error={error ?? replies.error} skeleton={<RowsSkeleton />}>
        <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
          {next && (
            <Section title="Needs you" count={waiting.length + 1}>
              {next.run ? <Decision run={next.run} busy={busy} details onLater={onLater} />
                : next.reply ? <ReplyCard key={next.id} reply={next.reply} busy={busy} onLater={onLater} />
                  : <GuardCard key={next.id} guard={next.guard} onLater={onLater} />}
            </Section>
          )}
          {waiting.length > 0 && (
            <Section title="Up next" count={waiting.length}>
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
                {waiting.map((item) => (item.run ? <RunRow key={item.id} run={item.run} now={now} />
                  : item.reply ? <ReplyRow key={item.id} reply={item.reply} now={now} /> : <GuardRow key={item.id} guard={item.guard} />))}
              </ul>
            </Section>
          )}
          {!next && !shown.length && (runs.length
            ? <Empty title="Nothing is waiting for you" text="Decisions, questions and new replies show up here." />
            : <Empty title="No runs yet" text="Add a task and start a chat on it. That makes it a run." />)}
          {shown.map(([title, list]) => (
            <Section key={title} title={title} count={list.length}>
              <div className="overflow-hidden rounded-lg border border-line"><RunRows runs={list} now={now} /></div>
            </Section>
          ))}
        </div>
      </LoadingState>
    </Page>
  )
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2 flex items-baseline gap-2 text-md font-semibold">{title}<span className="text-sm font-normal tabular-nums text-fg-3">{count}</span></h2>
      {children}
    </section>
  )
}
