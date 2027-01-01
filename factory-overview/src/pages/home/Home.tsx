// Home: what is waiting for a person in this project, then what is moving and what finished.
import { Plus } from 'lucide-react'
import { host } from '@/api/host'
import { useRuns } from '@/api/hooks'
import type { Run } from '@/api/types'
import { RowsSkeleton, RunRows } from '@/components/run'
import { Button, Empty, LoadingState } from '@/components/ui'
import { useNow } from '@/lib/clock'
import { Page } from '@/shell/Page'

const DAY = 86_400_000

export default function Home() {
  const { data, isLoading, error } = useRuns()
  const now = useNow()
  const runs = data?.runs ?? []
  const sections: [string, Run[]][] = [
    ['Needs you', runs.filter((r) => r.state === 'needs_you')],
    ['Paused', runs.filter((r) => r.state === 'paused')],
    ['Running', runs.filter((r) => r.state === 'running' || r.state === 'queued')],
    ['Ready this week', runs.filter((r) => r.state === 'ready' && now - (r.readyAt ?? r.updatedAt) < 7 * DAY)],
  ]
  const shown = sections.filter(([, list]) => list.length)
  return (
    <Page title="Home" actions={<Button icon={<Plus className="size-4" />} onPress={() => host().newTask()}>New task</Button>}>
      <LoadingState loading={isLoading} error={error} skeleton={<RowsSkeleton />}>
        <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
          {!shown.length && (runs.length
            ? <Empty title="Nothing is waiting for you" text="Runs that need a decision, stop or finish show up here." />
            : <Empty title="No runs yet" text="Add a task and start a chat on it. That makes it a run." />)}
          {shown.map(([title, list]) => (
            <section key={title} aria-label={title}>
              <h2 className="mb-2 flex items-baseline gap-2 text-md font-semibold">{title}<span className="text-sm font-normal tabular-nums text-fg-3">{list.length}</span></h2>
              <div className="overflow-hidden rounded-lg border border-line"><RunRows runs={list} now={now} /></div>
            </section>
          ))}
        </div>
      </LoadingState>
    </Page>
  )
}
