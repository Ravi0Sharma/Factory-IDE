// Sortable results table. Configuration rows expand to tasks, task rows expand to single trials.
// Sort (?sort=&dir=) and expanded rows (?open=) live in the URL.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Info } from 'lucide-react'
import { Fragment, type ReactNode } from 'react'
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from 'react-aria-components'
import { Link } from 'react-router'
import { type SortKey } from '@/data/b-benchmarks'
import { benchScorers, sortedConfigIds, type ConfigResult, type ResultsView, type Suite, type SuiteRun } from '@/data/benchmarks'
import { agent } from '@/data/factory'
import { cn } from '@/lib/cn'
import { duration, num, usd } from '@/lib/format'
import { useListParam, useQueryParam } from '@/lib/url'
import { paths } from '@/shell/paths'
import { useSetParams } from '@/pages/runs/useSetParams'

const fmt = (v: number | null) => (v === null ? '–' : v.toFixed(2))

// Info icon next to a configuration: cost, time, per-trial averages and turns per agent.
export function ConfigInfo({ r }: { r: ConfigResult }) {
  const rows: [string, string][] = [
    ['Total cost', usd(r.totalCost)],
    ['Total time', duration(r.trials.reduce((a, t) => a + t.timeS, 0))],
    ['Average cost per trial', usd(r.avgCost)],
    ['Average time per trial', duration(r.avgTime)],
    [`Turns per trial · ${agent('implementer').name}`, num(Math.round(r.avgTurns))],
  ]
  return (
    <DialogTrigger>
      <AriaButton aria-label={`About ${r.config.name}`} className="inline-grid size-5 place-items-center rounded text-fg-muted outline-none hover:text-fg data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">
        <Info className="size-3.5" />
      </AriaButton>
      <Popover placement="bottom start" offset={6} className="w-72 rounded-lg border border-line bg-page p-3 text-sm shadow-menu outline-none">
        <Dialog aria-label={r.config.name} className="outline-none">
          <p className="font-semibold">{r.config.name}</p>
          <p className="mb-2 text-xs text-fg-2">{r.config.harness} · {r.config.model}</p>
          <dl className="space-y-1">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-fg-2">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>)}</dl>
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}

const columns: { key: SortKey; label: string; numeric?: boolean }[] = [
  { key: 'name', label: 'Configuration' },
  { key: 'overall', label: 'Overall', numeric: true },
  ...benchScorers.map((s) => ({ key: s.key as SortKey, label: s.label, numeric: true })),
  { key: 'avgCost', label: 'Avg cost', numeric: true },
  { key: 'avgTime', label: 'Avg time', numeric: true },
  { key: 'completed', label: 'Completed', numeric: true },
]

function Toggle({ open, onToggle, label, depth, children }: { open: boolean; onToggle: () => void; label: string; depth: number; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: depth * 24 }}>
      <button onClick={onToggle} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`} className="grid size-6 shrink-0 place-items-center rounded text-fg-muted hover:bg-surface-2 hover:text-fg">
        {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
      </button>
      {children}
    </div>
  )
}

export function ResultsTable({ suite, run, view, tags }: { suite: Suite; run: SuiteRun; view: ResultsView; tags: string[] }) {
  const [sort] = useQueryParam('sort', 'overall')
  const [dir] = useQueryParam('dir', 'desc')
  const setParams = useSetParams()
  const [open, setOpen] = useListParam('open')
  const key = (columns.some((c) => c.key === sort) ? sort : 'overall') as SortKey
  const direction = dir === 'asc' ? 'asc' : 'desc'
  const { data: order } = useQuery({
    queryKey: ['benchmark-sort', suite.id, run.id, tags, key, direction],
    queryFn: () => sortedConfigIds(suite.id, run.id, tags, key, direction),
    placeholderData: keepPreviousData,
  })
  const byId = new Map(view.results.map((r) => [r.config.id, r]))
  const sorted = order ? order.flatMap((id) => byId.get(id) ?? []) : view.results
  const toggle = (id: string) => setOpen(open.includes(id) ? open.filter((x) => x !== id && !x.startsWith(`${id}~`)) : [...open, id])
  const sortBy = (k: SortKey) => {
    const nextDir = k === key ? (direction === 'desc' ? 'asc' : 'desc') : k === 'name' ? 'asc' : 'desc'
    setParams({ sort: k === 'overall' ? null : k, dir: nextDir === 'desc' ? null : nextDir })
  }
  const cell = 'py-2.5 pr-3 tabular-nums whitespace-nowrap'
  return (
    <section aria-label="Results" className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-sm">
        <thead className="bg-surface text-left text-xs text-fg-muted">
          <tr className="border-b border-line">
            {columns.map((c, i) => (
              <th key={c.key} aria-sort={c.key === key ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'} className={cn('py-2 pr-3 font-medium whitespace-nowrap', i === 0 && 'pl-3')}>
                <button onClick={() => sortBy(c.key)} className="inline-flex items-center gap-1 rounded outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-accent-500">
                  {c.label}{c.key === key && (direction === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const isOpen = open.includes(r.config.id)
            return (
              <Fragment key={r.config.id}>
                <tr className="border-b border-line hover:bg-surface">
                  <td className="py-2 pr-3 pl-3">
                    <Toggle open={isOpen} onToggle={() => toggle(r.config.id)} label={r.config.name} depth={0}>
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: r.config.color }} />
                      <span className="min-w-0"><span className="block truncate font-medium">{r.config.name}</span><span className="block truncate text-xs text-fg-muted">{r.config.harness} · {r.config.model}</span></span>
                      <ConfigInfo r={r} />
                    </Toggle>
                  </td>
                  <td className={cn(cell, 'font-semibold')}>{fmt(r.overall)}</td>
                  {benchScorers.map((s) => <td key={s.key} className={cell}>{fmt(r.scorer[s.key])}</td>)}
                  <td className={cell}>{usd(r.avgCost)}</td>
                  <td className={cell}>{duration(r.avgTime)}</td>
                  <td className={cell}>{r.completed}/{r.trials.length}</td>
                </tr>
                {isOpen && (view.taskResults[r.config.id] ?? []).map((tr) => {
                  const tid = `${r.config.id}~${tr.task.id}`
                  const taskOpen = open.includes(tid)
                  return (
                    <Fragment key={tid}>
                      <tr className="border-b border-line bg-surface/50">
                        <td className="py-2 pr-3 pl-3">
                          <Toggle open={taskOpen} onToggle={() => setOpen(taskOpen ? open.filter((x) => x !== tid) : [...open, tid])} label={tr.task.title} depth={1}>
                            <span className="truncate">{tr.task.title}</span>
                          </Toggle>
                        </td>
                        <td className={cell}>{fmt(tr.overall)}</td>
                        {benchScorers.map((s) => <td key={s.key} className={cell}>{fmt(tr.scorer[s.key])}</td>)}
                        <td className={cell} /><td className={cell} />
                        <td className={cell}>{tr.completed}/{tr.trials.length}</td>
                      </tr>
                      {taskOpen && tr.trials.map((t) => {
                        const runId = view.trialRuns[t.id]
                        return (
                          <tr key={t.id} className="border-b border-line bg-surface/50 text-fg-2">
                            <td className="py-2 pr-3 pl-3"><span className="block" style={{ paddingLeft: 78 }}>Trial {t.attempt}{!t.completed && <span className="ml-2 text-xs text-fg-muted">did not finish</span>}</span></td>
                            <td className={cell} />
                            {benchScorers.map((s) => <td key={s.key} className={cell}>{t.scores[s.key] === null ? '–' : t.scores[s.key]}</td>)}
                            <td className={cell}>{t.completed ? usd(t.cost) : '–'}</td>
                            <td className={cell}>{t.completed ? duration(t.timeS) : '–'}</td>
                            <td className="py-2 pr-3 text-xs whitespace-nowrap">
                              {runId && t.completed ? (
                                <span className="flex gap-3">
                                  <Link to={paths.run(runId)} className="text-accent-600 hover:underline">View trial</Link>
                                  <Link to={`${paths.run(runId)}&panel=scores`} className="text-accent-600 hover:underline">View judges</Link>
                                </span>
                              ) : '–'}
                            </td>
                          </tr>
                        )
                      })}
                    </Fragment>
                  )
                })}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
