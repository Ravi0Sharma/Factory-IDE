// A worker's sub-run in a draggable right panel (spec: Körningsdetalj → Delkörning i sidopanel).
// "Open as page" goes to /runs/:id, which adds the parent run as an extra breadcrumb.
import { Maximize2, X } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useRun } from '@/api/client'
import { StatePill } from '@/components/run'
import { IconButton, LoadingState, Skeleton } from '@/components/ui'
import { agent } from '@/data/factory'
import { paths } from '@/shell/paths'
import { useResizable } from '@/shell/useResizable'
import { AgentIcon } from './components'
import { RunView } from './RunView'

export function SubRunPanel({ runId, inFactory, onClose, showThinking, showToolCalls }: { runId: string; inFactory: boolean; onClose: () => void; showThinking: boolean; showToolCalls: boolean }) {
  const navigate = useNavigate()
  const { width, handleProps } = useResizable({ initial: 520, min: 380, max: 900, side: 'right', storageKey: 'fl-subrun' })
  const { data: run, isLoading, error } = useRun(runId)
  return (
    <aside aria-label="Sub-run" style={{ width }} className="relative flex h-full shrink-0 flex-col border-l border-line bg-page">
      <div {...handleProps} aria-label="Resize sub-run panel" />
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
        {run && <><AgentIcon id={run.executor} size={20} /><span className="text-sm font-semibold">{agent(run.executor).name}</span><span className="text-sm text-fg-2">{run.title}</span><StatePill state={run.state} /></>}
        <span className="flex-1" />
        <IconButton label="Open as page" onPress={() => navigate(inFactory ? paths.run(runId) : `/runs/${runId}`)}><Maximize2 className="size-4" /></IconButton>
        <IconButton label="Close sub-run" onPress={onClose}><X className="size-4" /></IconButton>
      </div>
      <LoadingState loading={isLoading} error={error} skeleton={<div className="space-y-3 p-6"><Skeleton className="h-14 w-2/3 rounded-2xl" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-24 w-full" /></div>}>
        {run && <RunView key={run.run_id} run={run} width={Math.max(380, width)} showThinking={showThinking} showToolCalls={showToolCalls} onOpenSubRun={() => undefined} />}
      </LoadingState>
    </aside>
  )
}
