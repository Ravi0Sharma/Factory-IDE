// Run detail (spec: Körningsdetalj). Chat log in a 740 px column (450 px with the detail panel), optional timeline
// on top, optional 408 px floating detail card, sub-runs in a draggable side panel.
import { Archive, Brain, ChartGantt, Ellipsis, FlaskConical, ListChecks, PanelRight, Pin, Settings2, Target, Wrench } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { useRun } from '@/api/client'
import { Menu, MenuItem, MenuSeparator } from '@/components/menu'
import { IconButton, LoadingState, Skeleton } from '@/components/ui'
import { getRun } from '@/data/runs'
import type { Run } from '@/data/types'
import { Page, type Crumb } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { RunDetailPanel } from './DetailPanel'
import { AddToBenchmarkDialog, ScoreRunDialog } from './dialogs'
import { useStoredFlag } from './prefs'
import { useRunLog, RunView } from './RunView'
import { SubRunPanel } from './SubRunPanel'
import { Timeline } from './Timeline'

function RunSkeleton() {
  return (
    <div aria-busy aria-label="Loading run" className="mx-auto w-full max-w-[740px] space-y-5 px-6 pt-6">
      <div className="flex justify-end"><Skeleton className="h-16 w-2/3 rounded-2xl" /></div>
      <Skeleton className="h-4 w-3/4" /><Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-20 w-full rounded-lg" /><Skeleton className="h-4 w-40" /><Skeleton className="h-20 w-full rounded-lg" />
    </div>
  )
}

export function runCrumbs(run: Run, inFactory: boolean): Crumb[] {
  const parent = run.root_run_id ? getRun(run.root_run_id) : undefined
  return [
    { label: 'Runs', to: paths.runs(inFactory) },
    ...(parent ? [{ label: parent.title, to: inFactory ? paths.run(parent.run_id) : `/runs/${parent.run_id}` }] : []),
    { label: run.title },
  ]
}

function RunBody({ run, inFactory }: { run: Run; inFactory: boolean }) {
  const navigate = useNavigate()
  const [timeline, setTimeline] = useStoredFlag('fl-run-timeline', false)
  const [panel, setPanel] = useStoredFlag('fl-run-panel', true)
  const [thinking, setThinking] = useStoredFlag('fl-run-thinking', true)
  const [tools, setTools] = useStoredFlag('fl-run-tools', true)
  const [follow, setFollow] = useState(true)
  const [marker, setMarker] = useState<number | null>(null)
  const [subRun, setSubRun] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'score' | 'benchmark' | null>(null)
  const log = useRunLog(run)
  const openSub = (id: string) => (id === run.run_id ? undefined : setSubRun(id))

  const actions = (
    <>
      <IconButton label={timeline ? 'Hide timeline' : 'Show timeline'} active={timeline} onPress={() => setTimeline(!timeline)}><ChartGantt className="size-4" /></IconButton>
      <IconButton label={panel ? 'Hide detail panel' : 'Show detail panel'} active={panel} onPress={() => setPanel(!panel)}><PanelRight className="size-4" /></IconButton>
      <Menu label="More" placement="bottom end" trigger={<IconButton label="More"><Ellipsis className="size-4" /></IconButton>}>
        <MenuItem icon={<Pin />} viewOnly>{run.preferences.pinned ? 'Unpin' : 'Pin'}</MenuItem>
        <MenuItem icon={<Archive />} isDisabled>Archive</MenuItem>
        <MenuSeparator />
        <MenuItem icon={<Brain />} onAction={() => setThinking(!thinking)} shortcut={thinking ? '✓' : undefined}>Show thinking</MenuItem>
        <MenuItem icon={<Wrench />} onAction={() => setTools(!tools)} shortcut={tools ? '✓' : undefined}>Show tool calls</MenuItem>
        <MenuSeparator />
        <MenuItem icon={<Target />} onAction={() => setDialog('score')}>Score run</MenuItem>
        <MenuItem icon={<FlaskConical />} onAction={() => setDialog('benchmark')}>Add to benchmark</MenuItem>
        <MenuSeparator />
        <MenuItem icon={<ListChecks />} onAction={() => navigate(paths.runs(true))}>My runs from this factory</MenuItem>
        <MenuItem icon={<Settings2 />} onAction={() => navigate(paths.factorySettings())}>Factory settings</MenuItem>
      </Menu>
    </>
  )

  return (
    <Page title={run.title} factoryCrumb={inFactory} crumbs={runCrumbs(run, inFactory)} actions={actions} scroll={false}>
      <div className="flex h-full min-h-0">
        <div className="flex min-w-0 flex-1 flex-col">
          {timeline && log && <Timeline timeline={log.timeline} marker={marker ?? log.timeline.end} follow={follow} onFollow={setFollow} onBarClick={openSub} />}
          <div className="relative flex min-h-0 flex-1">
            <RunView run={run} width={panel ? 450 + 48 : 740} showThinking={thinking} showToolCalls={tools} onOpenSubRun={openSub}
              onMarker={(t) => follow && setMarker(t)} className={panel ? 'pr-[420px]' : ''} />
            {panel && <RunDetailPanel run={run} className="absolute top-3 right-3 bottom-3" />}
          </div>
        </div>
        {subRun && <SubRunPanel runId={subRun} inFactory={inFactory} onClose={() => setSubRun(null)} showThinking={thinking} showToolCalls={tools} />}
      </div>
      <ScoreRunDialog key={`s-${run.run_id}`} run={run} open={dialog === 'score'} onClose={() => setDialog(null)} />
      <AddToBenchmarkDialog open={dialog === 'benchmark'} onClose={() => setDialog(null)} />
    </Page>
  )
}

export default function RunDetail() {
  const { runId } = useParams()
  const [sp] = useSearchParams()
  const inFactory = !!sp.get('factory_uid')
  const { data: run, isLoading, error } = useRun(runId)
  if (!run) {
    return (
      <Page title="Run" factoryCrumb={inFactory} crumbs={[{ label: 'Runs', to: paths.runs(inFactory) }, { label: isLoading ? '…' : 'Run not found' }]} scroll={false}>
        <LoadingState loading={isLoading} error={error} skeleton={<RunSkeleton />}><RunSkeleton /></LoadingState>
      </Page>
    )
  }
  return <RunBody key={run.run_id} run={run} inFactory={inFactory} />
}

