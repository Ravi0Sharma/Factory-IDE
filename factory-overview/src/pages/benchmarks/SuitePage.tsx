// Benchmark suite (/factory/:alias/benchmarks/:suiteId): tabs Runs and Config. A task opens in a 576 px side panel (?task=).
import { Ellipsis, FolderGit2, Play, Plus, Trash2, X } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useFake } from '@/api/client'
import { useOverview } from '@/api/overview'
import { Menu, MenuItem } from '@/components/menu'
import { Button, Empty, IconButton, LoadingState, Pill, Skeleton, Tip } from '@/components/ui'
import { workerTypeLabel } from '@/data/b-benchmarks'
import { configById, suiteById, type BenchTask, type RunStatus, type Suite } from '@/data/benchmarks'
import { agent } from '@/data/factory'
import { duration, formatDateTime, usd } from '@/lib/format'
import { useQueryParam } from '@/lib/url'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { FakeSelect, Field, PageTabs, SettingsCard } from '@/pages/factorySettings/fields'
import { AgentIcon } from '@/pages/workers/AgentIcon'

function ConfigsCell({ ids }: { ids: string[] }) {
  return (
    <Tip delay={150} content={
      <ul className="space-y-1 py-0.5">
        {ids.map((id) => { const c = configById(id); return <li key={id}><span className="font-semibold">{c.name}</span> <span className="text-white/70">· {c.harness} · {c.model}</span></li> })}
      </ul>
    }>
      <button onClick={(e) => e.stopPropagation()} className="cursor-help tabular-nums underline decoration-dotted underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-accent-500">{ids.length}</button>
    </Tip>
  )
}

function RunsTab({ suite }: { suite: Suite }) {
  const navigate = useNavigate()
  const { data: statuses } = useOverview<Record<string, RunStatus>>('benchmarks.statuses', { suiteId: suite.id })
  if (!suite.runs.length) return <Empty title="No runs yet" text="Start a run to compare setups on these tasks." />
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-fg-muted">
        <tr className="border-b border-line">{['Run', 'Status', 'Started on', 'Tasks', 'Configs', 'Run time', 'Cost'].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}</tr>
      </thead>
      <tbody>
        {[...suite.runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).map((r) => {
          const status = statuses?.[r.id]
          const tasks = new Set(r.trials.map((t) => t.taskId)).size
          const open = () => navigate(paths.suiteRun(suite.id, r.id))
          return (
            <tr key={r.id} tabIndex={0} onClick={open} onKeyDown={(e) => e.key === 'Enter' && open()} className="cursor-pointer border-b border-line outline-none hover:bg-surface focus-visible:bg-surface">
              <td className="max-w-80 py-3 pr-3"><Link to={paths.suiteRun(suite.id, r.id)} tabIndex={-1} className="block truncate font-medium">{r.title}</Link></td>
              <td className="py-3 pr-3">{status && <Pill tone={status.complete ? 'green' : 'yellow'}>{status.label}</Pill>}</td>
              <td className="py-3 pr-3 text-fg-2">{formatDateTime(r.startedAt)}</td>
              <td className="py-3 pr-3 tabular-nums">{tasks}</td>
              <td className="py-3 pr-3"><ConfigsCell ids={r.configIds} /></td>
              <td className="py-3 pr-3 tabular-nums text-fg-2">{duration(r.durationS)}</td>
              <td className="py-3 tabular-nums">{usd(r.cost)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function ConfigTab({ suite, onOpenTask }: { suite: Suite; onOpenTask: (id: string) => void }) {
  const a = agent(suite.agent)
  return (
    <div className="space-y-4">
      <SettingsCard title="Scope" description="The worker whose setups this suite compares. Every configuration replays the tasks as this worker.">
        <Field label="Agent"><FakeSelect icon={<AgentIcon id={a.id} size={18} />} value={`${a.name} · ${workerTypeLabel[a.type]}`} /></Field>
      </SettingsCard>
      <SettingsCard title="Tasks" description="Saved requests with criteria for a correct result." actions={<Button viewOnly icon={<Plus className="size-4" />}>Add task</Button>}>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {suite.tasks.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface">
              <button onClick={() => onOpenTask(t.id)} className="min-w-0 flex-1 text-left outline-none focus-visible:underline">
                <span className="block truncate text-sm font-medium">{t.title}</span>
                <span className="block truncate text-xs text-fg-2">{t.description}</span>
              </button>
              <IconButton label={`Delete ${t.title}`} viewOnly><Trash2 className="size-4" /></IconButton>
            </li>
          ))}
        </ul>
      </SettingsCard>
      <SettingsCard title="Correctness scorer" description="A judge reads each trial and decides whether it met the task’s criteria.">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Judge model"><FakeSelect value={suite.judgeModel} /></Field>
          <Field label="Runner"><FakeSelect value={suite.runner} /></Field>
        </div>
      </SettingsCard>
    </div>
  )
}

function TaskPanel({ task, onClose }: { task: BenchTask; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <aside aria-label={task.title} className="absolute inset-y-0 right-0 z-30 flex w-[576px] max-w-full flex-col border-l border-line bg-page shadow-menu animate-fade-up">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{task.title}</p>
        <IconButton label="Delete task" viewOnly><Trash2 className="size-4" /></IconButton>
        <IconButton label="Close" onPress={onClose}><X className="size-4" /></IconButton>
      </div>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5 text-sm">
        <section><h3 className="mb-1.5 font-semibold">Prompt</h3><p className="rounded-lg border border-line bg-surface p-3 leading-6">{task.prompt}</p></section>
        <section>
          <h3 className="mb-1.5 font-semibold">Correctness criteria</h3>
          <ul className="list-disc space-y-1 pl-5 text-fg-2">{task.criteria.map((c) => <li key={c}>{c}</li>)}</ul>
        </section>
        <section><h3 className="mb-1.5 font-semibold">Tags</h3><div className="flex flex-wrap gap-1.5">{task.tags.map((t) => <Pill key={t}>{t}</Pill>)}</div></section>
        <section>
          <h3 className="mb-1.5 font-semibold">Pinned repositories</h3>
          <ul className="space-y-1">
            {task.repos.map((r) => (
              <li key={r}><a href={paths.destination(`repo-${r.replace('agentide/', '')}`)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-mono text-xs text-accent-600 hover:underline"><FolderGit2 className="size-3.5" />{r}</a></li>
            ))}
          </ul>
        </section>
      </div>
    </aside>
  )
}

export default function SuitePage() {
  const { suiteId } = useParams()
  const [tab, setTab] = useQueryParam('tab', 'runs')
  const [taskId, setTaskId] = useQueryParam('task', '')
  const { data: suite, isLoading, error } = useFake(['suite', suiteId], () => {
    const s = suiteById(suiteId ?? '')
    if (!s) throw new Error(`There is no benchmark called “${suiteId}”.`)
    return s
  })
  const name = suite?.name ?? 'Benchmark'
  const task = suite?.tasks.find((t) => t.id === taskId)
  return (
    <Page title={name} scroll={false} crumbs={[{ label: 'Benchmarks', to: paths.benchmarks }, { label: name }]} actions={
      <>
        <Menu label="Benchmark actions" placement="bottom end" trigger={<IconButton label="More actions"><Ellipsis className="size-4" /></IconButton>}>
          <MenuItem viewOnly>Rename</MenuItem>
          <MenuItem viewOnly>Duplicate</MenuItem>
          <MenuItem viewOnly>Delete</MenuItem>
        </Menu>
        <Button viewOnly variant="primary" icon={<Play className="size-4" />}>Run</Button>
      </>
    }>
      <div className="relative flex h-full">
        <div className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[960px] px-6 pt-4 pb-16">
            <LoadingState loading={isLoading} error={error} skeleton={<div className="space-y-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-64" /></div>}>
              {suite && (
                <>
                  <h1 className="text-xl font-semibold">{suite.name}</h1>
                  <p className="text-sm text-fg-2">{suite.description}</p>
                  <div className="mt-5"><PageTabs label="Benchmark sections" value={tab === 'config' ? 'config' : 'runs'} onChange={setTab} tabs={[{ id: 'runs', label: 'Runs' }, { id: 'config', label: 'Config' }]} /></div>
                  <div className="pt-5">{tab === 'config' ? <ConfigTab suite={suite} onOpenTask={setTaskId} /> : <RunsTab suite={suite} />}</div>
                </>
              )}
            </LoadingState>
          </div>
        </div>
        {task && <TaskPanel task={task} onClose={() => setTaskId(null)} />}
      </div>
    </Page>
  )
}
