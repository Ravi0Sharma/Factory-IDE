// Factory: the project's one pipeline (.agentide/factory.json), shown as a diagram and edited here.
import { CircleHelp, Maximize, Minus, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { host } from '@/api/host'
import { useFactory, useProject, useRuns, useSaveFactory } from '@/api/hooks'
import type { Config, Factory, Run, Simulation, Station } from '@/api/types'
import { Button, IconButton, LoadingState, Pill, Segmented, Skeleton, errorToast } from '@/components/ui'
import { cn } from '@/lib/cn'
import { stations } from '@/lib/stations'
import { Page } from '@/shell/Page'
import { Activate } from './Activate'
import { Definition } from './Definition'
import { Diagram } from './Diagram'
import { canvasSize } from './layout'
import { Rules } from './Rules'
import { StationPanel } from './StationPanel'
import { useViewport } from './useViewport'

type View = 'diagram' | 'definition'
type Panel = 'station' | 'rules' | 'activate'

export default function Blueprint() {
  const { data, isLoading, error } = useFactory()
  return data ? <Editor factory={data} /> : (
    <Page title="Factory"><LoadingState loading={isLoading} error={error} skeleton={<div className="p-6"><Skeleton className="h-96 w-full" /></div>}>{null}</LoadingState></Page>
  )
}

// Unsaved edits per project, kept while you visit another page.
const drafts = new Map<string, { config: Config; base: Config }>()

function Editor({ factory }: { factory: Factory }) {
  const project = useProject()!
  const [params, setParams] = useSearchParams()
  const [config, setConfig] = useState(drafts.get(project)?.config ?? factory.config)
  const [base, setBase] = useState(drafts.get(project)?.base ?? factory.config)
  const [simulation, setSimulation] = useState<Simulation | null>(null)
  const save = useSaveFactory()
  const runs = useRuns().data?.runs ?? []
  const dirty = JSON.stringify(config) !== JSON.stringify(base)

  useEffect(() => { if (dirty) drafts.set(project, { config, base }); else drafts.delete(project) }, [project, config, base, dirty])
  // Take over a newer saved version, unless there are edits here that it would throw away.
  useEffect(() => {
    if (!dirty && JSON.stringify(factory.config) !== JSON.stringify(base)) { setBase(factory.config); setConfig(factory.config) }
  }, [factory.config, dirty, base])

  const view: View = params.get('view') === 'definition' ? 'definition' : 'diagram'
  const station = stations.find((s) => s === params.get('station')) ?? null
  const panel = (['station', 'rules', 'activate'] as const).find((p) => p === params.get('panel')) ?? 'station'
  const go = (next: Record<string, string | null>) => setParams((p) => { for (const [k, v] of Object.entries(next)) { if (v) p.set(k, v); else p.delete(k) } return p }, { replace: true })

  const update = (next: Config) => { setConfig(next); setSimulation(null) }
  const persist = (activate: boolean) => save.mutate({ config, activate }, {
    onSuccess: (f) => { setBase(f.config); setConfig(f.config); setSimulation(null); toast.success(f.active ? 'Approved. Runs can use these rules.' : 'Rules saved. Approve them to let runs use them.') },
    onError: (e) => errorToast(activate ? 'Not activated' : 'Could not save', e.message),
  })

  return (
    <Page title="Factory" scroll={false} actions={
      <>
        <Pill tone={dirty ? 'yellow' : factory.active ? 'green' : 'neutral'}>{dirty ? 'Unsaved changes' : factory.active ? 'Approved' : 'Not approved'}</Pill>
        <Segmented<View> label="View" value={view} onChange={(v) => go({ view: v === 'diagram' ? null : v })} options={[{ value: 'diagram', label: 'Blueprint' }, { value: 'definition', label: 'Definition' }]} />
        <IconButton label="Ask about the factory" onPress={() => host().askAbout('About this project\'s factory (.agentide/factory.json): ')}><CircleHelp className="size-4" /></IconButton>
        {dirty && <Button variant="ghost" onPress={() => { setConfig(base); setSimulation(null) }}>Discard</Button>}
        {dirty && <Button variant="primary" isDisabled={save.isPending} onPress={() => persist(false)}>Save rules</Button>}
      </>
    }>
      <div className="flex h-full flex-col">
        {dirty && factory.active && <p className="border-b border-line bg-surface px-4 py-2 text-sm text-fg-2">Saving ends the current approval. Runs pause until you approve the new rules.</p>}
        <div className="flex min-h-0 flex-1 max-md:flex-col">
          <div className="relative min-h-0 min-w-0 flex-1 bg-bp-canvas">
            {view === 'definition' ? <Definition config={config} onChange={update} />
              : <Canvas config={config} runs={runs} selected={station} route={simulation?.route ?? []} onSelect={(s) => go({ station: s, panel: null })}
                  onMove={(id, at) => setConfig((c) => ({ ...c, workflow: { ...c.workflow, nodes: c.workflow.nodes.map((n) => (n.id === id ? { ...n, ...at } : n)) } }))} />}
          </div>
          <aside aria-label="Factory settings" className="flex w-[380px] shrink-0 flex-col border-l border-line max-md:h-1/2 max-md:w-full max-md:border-t max-md:border-l-0">
            <div className="border-b border-line p-2"><Segmented<Panel> label="Panel" value={panel} onChange={(p) => go({ panel: p === 'station' ? null : p })}
              options={[{ value: 'station', label: 'Stations' }, { value: 'rules', label: 'Rules' }, { value: 'activate', label: 'Approve' }]} /></div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {panel === 'rules' ? <Rules config={config} templates={factory.templates} onChange={update} />
                : panel === 'activate' ? <Activate config={config} active={factory.active && !dirty} saving={save.isPending} result={simulation} onResult={setSimulation} onActivate={() => persist(true)} />
                : <StationPanel config={config} station={station} onSelect={(s) => go({ station: s })} onChange={update} />}
            </div>
          </aside>
        </div>
      </div>
    </Page>
  )
}

function Canvas(p: { config: Config; runs: Run[]; selected: Station | null; route: Station[]; onSelect: (s: Station) => void; onMove: (id: Station, at: { x: number; y: number }) => void }) {
  // The size is fixed while editing, so dragging a station does not re-fit the view under the pointer.
  const [size] = useState(() => canvasSize(p.config.workflow.nodes))
  const vp = useViewport(size)
  return (
    <>
      <div ref={vp.ref} {...vp.handlers} tabIndex={0} role="application" aria-label="Pipeline diagram. Arrow keys pan, plus and minus zoom."
        className={cn('absolute inset-0 cursor-grab touch-none overflow-hidden outline-none select-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-inset')}>
        <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${vp.view.x}px, ${vp.view.y}px) scale(${vp.view.k})` }}>
          <Diagram {...p} zoom={vp.view.k} />
        </div>
      </div>
      <div className="absolute right-3 bottom-3 flex items-center rounded-md border border-line bg-page p-0.5">
        <IconButton label="Zoom out" onPress={() => vp.zoomBy(1 / 1.25)}><Minus className="size-4" /></IconButton>
        <IconButton label="Zoom in" onPress={() => vp.zoomBy(1.25)}><Plus className="size-4" /></IconButton>
        <IconButton label="Fit to view" onPress={vp.fit}><Maximize className="size-4" /></IconButton>
      </div>
    </>
  )
}
