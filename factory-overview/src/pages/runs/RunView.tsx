// The scrollable run conversation used by the run page, the Inbox side panel and the sub-run panel.
// Opens at the bottom, shows a round "scroll down" button when scrolled up and reports which time is in view.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowDown } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { questionsForRun } from '@/data/inbox'
import { buildRunLog } from '@/data/runLogs'
import type { Run } from '@/data/types'
import { useNow } from '@/lib/clock'
import { cn } from '@/lib/cn'
import { RunLogView } from './RunLog'
import { Composer, RunFailedCard, RunningRow, WorkerQuestions } from './RunStateCards'

export function useRunLog(run: Run) {
  const live = run.state === 'INPROGRESS'
  const now = useNow(live ? 5000 : 600_000)
  return useQuery({ queryKey: ['run-log', run.run_id, now], queryFn: () => buildRunLog(run, now), placeholderData: keepPreviousData }).data
}

export function RunView({ run, width = 740, showThinking = true, showToolCalls = true, onOpenSubRun, onMarker, allowSkip, className }: {
  run: Run
  width?: number
  showThinking?: boolean
  showToolCalls?: boolean
  onOpenSubRun: (runId: string) => void
  onMarker?: (time: number) => void
  allowSkip?: boolean
  className?: string
}) {
  const log = useRunLog(run)
  const scroller = useRef<HTMLDivElement>(null)
  const [atBottom, setAtBottom] = useState(true)
  const questions = run.state === 'BLOCKED' && !run.root_run_id ? questionsForRun(run) : []
  const running = run.state === 'INPROGRESS'

  // Open at the bottom of the log, once it has loaded.
  const loaded = !!log
  useLayoutEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [run.run_id, loaded])

  const onScroll = () => {
    const el = scroller.current
    if (!el) return
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80)
    if (onMarker) {
      const top = el.getBoundingClientRect().top
      const blocks = [...el.querySelectorAll<HTMLElement>('[data-at]')]
      const first = blocks.find((b) => b.getBoundingClientRect().bottom > top + 24) ?? blocks[blocks.length - 1]
      if (first) onMarker(Number(first.dataset.at))
    }
  }
  useEffect(() => { onScroll() }, [log]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={cn('relative flex min-h-0 flex-1 flex-col', className)}>
      <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto px-6 pt-6 pb-8 transition-[max-width] duration-150" style={{ maxWidth: width }}>
          {log && <RunLogView run={run} log={log} showThinking={showThinking} showToolCalls={showToolCalls} onOpenSubRun={onOpenSubRun} />}
          <div className="mt-5 space-y-4">
            {questions.length > 0 && <WorkerQuestions questions={questions} run={run} allowSkip={allowSkip} />}
            {run.state === 'FAILED' && <RunFailedCard run={run} />}
            {run.state === 'CANCELLED' && <p className="rounded-lg bg-surface px-4 py-3 text-sm text-fg-2">This run was cancelled before it finished.</p>}
          </div>
        </div>
      </div>
      {!atBottom && (
        <button type="button" aria-label="Scroll to the bottom" onClick={() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })}
          className="absolute bottom-28 left-1/2 grid size-9 -translate-x-1/2 place-items-center rounded-full bg-primary text-primary-fg shadow-menu hover:opacity-90">
          <ArrowDown className="size-4" />
        </button>
      )}
      <div className="mx-auto w-full px-6 pb-4" style={{ maxWidth: width }}>
        {running && <RunningRow run={run} active={log?.active ?? undefined} />}
        <Composer running={running} />
      </div>
    </div>
  )
}
