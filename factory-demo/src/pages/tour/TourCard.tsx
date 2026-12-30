// The 10-step product tour. A 402 px card bottom right that fades up; each step opens its own page.
// Driven by useTour() from the shell context (Banner "take a tour" and the account menu start it).
import { Minus, Search } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import { findRunByTitle } from '@/api/client'
import { PRODUCT } from '@/data/factory'
import { cn } from '@/lib/cn'
import { useTour } from '@/shell/context'
import { paths } from '@/shell/paths'

type Step = { path: () => string; title: string; text: string; closer: string }

export const tourSteps: Step[] = [
  {
    path: () => paths.metrics,
    title: 'All the work in one place',
    text: 'This dashboard rolls up every run the factory has done: what it cost, how many pull requests it shipped and how often people had to step in.',
    closer: 'Switch between Spend, Efficiency and Productivity in the top right, then try a Custom… date range to see every card recalculate.',
  },
  {
    path: () => paths.blueprint,
    title: 'How work moves between stages',
    text: 'The blueprint is the factory’s workflow. Requests enter at Start, pass through Delivery and end with a recap. Each square is a live run.',
    closer: 'Hover a coloured square to see which run it is. Yellow squares are waiting for a person.',
  },
  {
    path: () => paths.workers,
    title: 'Every agent has a job',
    text: 'Workers are the agents that do the stages: one triages, one plans, one writes code and one reviews. Foreman routes work between them.',
    closer: 'Open Implementer and look at its Prompt tab. That text is all the instructions it gets.',
  },
  {
    path: () => paths.automations,
    title: 'What starts the work',
    text: 'Automations decide when the factory wakes up: a mention in Slack, a label in Linear, a review request on GitHub or a weekly schedule.',
    closer: 'Open Slack intake to see its trigger written as a sentence you can read out loud.',
  },
  {
    path: () => { const run = findRunByTitle('Redact search queries from storefront API logs'); return run ? paths.run(run.run_id) : paths.runs() },
    title: 'See what the agents did',
    text: 'Every run keeps a full log: the request, what Foreman decided, which workers it launched and every command and edit they made along the way.',
    closer: 'Expand “Worked for” to see each command and file change behind the pull request.',
  },
  {
    path: () => paths.scorers,
    title: 'Quality bars, written down',
    text: 'Scorers are AI judges that grade finished runs against criteria you write, such as “the pull request is small and has tests”.',
    closer: 'Open pr-quality and switch to Config to read the exact pass and fail criteria.',
  },
  {
    path: () => paths.benchmarks,
    title: 'Compare on the same tasks',
    text: 'Benchmarks replay saved tasks with different models and harnesses, so you can pick a setup based on results instead of guesses.',
    closer: 'Open Checkout regressions and its newest run to see which setup scored highest for the money.',
  },
  {
    path: () => paths.selfImprovement,
    title: 'Review suggested fixes',
    text: 'When scorers keep failing the same way, the factory studies the failures and proposes a change to its own prompts. A person decides.',
    closer: 'Expand an open suggestion to read the problem and the proposed solution side by side.',
  },
  {
    path: () => paths.definition,
    title: 'The factory lives in version control',
    text: 'Agents, automations, scorers and the blueprint are plain files. Changes go through review like any other code.',
    closer: 'Open factory.yaml, then a Markdown file, and flip between Source and Preview.',
  },
  {
    path: () => paths.factorySettings('integrations'),
    title: 'Connect your tools',
    text: `${PRODUCT} plugs into the places your team already works: GitHub for code, Slack for chat, Linear for tasks and your cloud accounts.`,
    closer: 'Open Slack to choose how the factory replies in threads and which emoji it reacts with.',
  },
]

export function TourCard() {
  const tour = useTour()
  const navigate = useNavigate()
  const shown = useRef<number | null>(null)
  const step = tourSteps[tour.step]
  const last = tour.step === tourSteps.length - 1

  // Open the page for the current step whenever the step changes (not when minimizing).
  useEffect(() => {
    if (!tour.active) { shown.current = null; return }
    if (shown.current === tour.step) return
    shown.current = tour.step
    navigate(tourSteps[tour.step].path())
  }, [tour.active, tour.step, navigate])

  if (!tour.active || !step) return null

  if (tour.minimized) {
    return (
      <div role="region" aria-label="Product tour" className="fixed right-6 bottom-6 z-50 flex w-[402px] animate-fade-up items-center gap-3 rounded-xl border border-line bg-page px-4 py-3 shadow-menu">
        <button onClick={() => tour.minimize(false)} className="text-sm font-semibold text-brand hover:underline">Resume tour</button>
        <span className="flex-1 text-xs text-fg-muted">Step {tour.step + 1} of {tourSteps.length}</span>
        <button onClick={tour.end} className="text-sm text-fg-2 hover:text-fg">End tour</button>
      </div>
    )
  }

  return (
    <div role="dialog" aria-label="Product tour" aria-modal={false} key={tour.step}
      className="fixed right-6 bottom-6 z-50 w-[402px] animate-fade-up rounded-xl border border-line bg-page p-5 shadow-menu">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium tracking-wide text-fg-muted uppercase">{PRODUCT} tour</p>
        <button onClick={() => tour.minimize(true)} aria-label="Minimize" className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-fg-2 hover:bg-surface-2 hover:text-fg">
          <Minus className="size-3.5" />Minimize
        </button>
      </div>
      <div className="mt-3 flex gap-1" aria-hidden>
        {tourSteps.map((_, i) => <span key={i} className={cn('h-1 flex-1 rounded-full', i <= tour.step ? 'bg-brand' : 'bg-surface-3')} />)}
      </div>
      <p className="mt-3 text-xs text-fg-muted">Step {tour.step + 1} of {tourSteps.length}</p>
      <h2 className="mt-1 text-lg font-semibold">{step.title}</h2>
      <p className="mt-1 text-sm text-fg-2">{step.text}</p>
      <div className="mt-3 rounded-lg bg-surface-2 p-3 text-sm">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-fg"><Search className="size-3.5" />Look closer</p>
        <p className="mt-1 text-fg-2">{step.closer}</p>
      </div>
      <div className="mt-4 flex items-center gap-2">
        <button onClick={tour.end} className="text-sm text-fg-2 hover:text-fg">End tour</button>
        <span className="flex-1" />
        {tour.step > 0 && (
          <button onClick={() => tour.go(tour.step - 1)} className="h-8 rounded border border-line-field px-3 text-sm font-semibold hover:bg-surface-2">Back</button>
        )}
        {last ? (
          <button onClick={tour.end} className="h-8 rounded bg-brand px-3 text-sm font-semibold text-white hover:opacity-90">Explore on your own</button>
        ) : (
          <button onClick={() => tour.go(tour.step + 1)} className="h-8 rounded bg-brand px-3 text-sm font-semibold text-white hover:opacity-90">Next</button>
        )}
      </div>
    </div>
  )
}
