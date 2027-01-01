// Blueprint (/factory/:alias/blueprint): zoomable workflow diagram with live run status, a detail panel,
// the Delivery sub-stage (?scope=delivery) and the factory.yaml definition (?view=definition). Spec: Blueprint.
import { ArrowLeft, ChevronDown, ChevronUp, History, Map as MapIcon, Maximize, Minus, PanelRight, Pencil, Plus, Sparkles, X } from 'lucide-react'
import { lazy, Suspense, useState, type CSSProperties } from 'react'
import { Dialog, DialogTrigger, Popover } from 'react-aria-components'
import { useNavigate, useSearchParams } from 'react-router'
import { Avatar, Button, IconButton, Segmented, Spinner } from '@/components/ui'
import { popoverClass } from '@/components/menu'
import { blueprintVersions, canvasSize } from '@/data/factory'
import { deliveryCanvas } from '@/data/delivery'
import { fileByPath } from '@/data/definitionFiles'
import { displayName, humanReviewGroups, isNested, transitionById } from '@/data/a-blueprint'
import { blueprintRuns } from '@/data/runs'
import { person } from '@/data/people'
import { cn } from '@/lib/cn'
import { formatDate, shortAgo } from '@/lib/format'
import { useSetParams } from '@/pages/runs/useSetParams'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { DetailPanel } from './DetailPanel'
import { Diagram, StageIcon } from './Diagram'
import { creatorOf, humanReason, navTree, validStage, type NavNode } from './model'
import { useViewport } from './useViewport'

const CodeViewer = lazy(() => import('@/pages/definition/CodeViewer').then((m) => ({ default: m.CodeViewer })))

export default function Blueprint() {
  const [params] = useSearchParams()
  const set = useSetParams()
  const view = params.get('view') ?? ''
  const scope = params.get('scope') ?? ''
  const tab = params.get('tab') ?? ''
  const [history, setHistory] = useState(false)

  const inDelivery = scope === 'delivery'
  const stage = validStage(params.get('stage') ?? '') ? params.get('stage') : null
  const transition = transitionById(params.get('transition') ?? '') ? params.get('transition') : null
  const panelOpen = params.get('panel') !== 'hidden'

  // One selection at a time, written in a single URL update; the tab resets because stage and overview tabs differ.
  const selectStage = (key: string | null, extra: Record<string, string | null> = {}) => set({ stage: key, transition: null, tab: null, panel: null, ...extra })
  const selectTransition = (id: string) => set({ stage: null, transition: id, tab: null, panel: null })
  const openDelivery = () => selectStage('delivery', { scope: 'delivery' })
  const setTab = (t: string) => set({ tab: t })
  const setPanel = (v: string | null) => set({ panel: v })
  const setView = (v: string | null) => set({ view: v })

  const crumbs = [
    { label: 'Blueprint', to: paths.blueprint },
    ...(inDelivery ? [{ label: 'Delivery' }] : []),
  ]

  return (
    <Page title="Blueprint" crumbs={crumbs} scroll={false}
      actions={
        <>
          <CustomBlueprint onHistory={() => setHistory(true)} />
          {view !== 'definition' && (
            <IconButton label={panelOpen ? 'Hide details' : 'Show details'} active={panelOpen} onPress={() => setPanel(panelOpen ? 'hidden' : null)}><PanelRight className="size-4" /></IconButton>
          )}
        </>
      }>
      <div className="relative h-full overflow-hidden bg-bp-canvas" style={{ '--bp-panel': view !== 'definition' && panelOpen ? '410px' : '0px' } as CSSProperties}>
        {view === 'definition' ? (
          <div className="h-full p-3 pt-16">
            <Suspense fallback={<div className="grid h-full place-items-center"><Spinner /></div>}>
              <CodeViewer value={fileByPath('factory.yaml')?.content ?? ''} language="yaml" className="h-full rounded-xl border border-line" />
            </Suspense>
          </div>
        ) : (
          <Canvas key={inDelivery ? 'delivery' : 'factory'} inset={panelOpen ? 410 : 0} inDelivery={inDelivery} stage={stage} transition={transition}
            onStage={selectStage} onTransition={selectTransition} onOpenDelivery={openDelivery} />
        )}

        {/* Top left: map. Top centre: diagram/definition. */}
        <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
          {view !== 'definition' && <NavigationMap current={stage} onPick={(k) => (k === 'factory' ? selectStage(null) : selectStage(k, inDelivery && !isNested(k) ? { scope: null } : {}))} />}
        </div>
        <div className="absolute top-3 z-10 -translate-x-1/2" style={{ left: 'calc((100% - var(--bp-panel)) / 2)' }}>
          <Segmented label="Blueprint view" value={view === 'definition' ? 'definition' : 'diagram'} onChange={(v) => setView(v === 'definition' ? 'definition' : null)}
            options={[{ value: 'diagram', label: 'Diagram' }, { value: 'definition', label: 'Definition' }]} />
        </div>

        {view !== 'definition' && !inDelivery && <HumanReview />}
        {view !== 'definition' && inDelivery && (
          <div className="absolute bottom-3 left-3 z-10">
            <Button icon={<ArrowLeft className="size-4" />} className="shadow-button" onPress={() => selectStage('delivery', { scope: null })}>Back to parent stage</Button>
          </div>
        )}
        {view !== 'definition' && panelOpen && (
          <DetailPanel stage={stage} transition={transition} tab={tab} setTab={setTab} label={inDelivery ? 'Delivery' : undefined}
            onStage={selectStage} onTransition={selectTransition} onClose={() => setPanel('hidden')} />
        )}
        {history && <VersionHistory onClose={() => setHistory(false)} />}
      </div>
    </Page>
  )
}

function Canvas({ inset, inDelivery, stage, transition, onStage, onTransition, onOpenDelivery }: {
  inset: number; inDelivery: boolean; stage: string | null; transition: string | null
  onStage: (k: string | null) => void; onTransition: (id: string) => void; onOpenDelivery: () => void
}) {
  const size = inDelivery ? deliveryCanvas : canvasSize
  const vp = useViewport(size, inset)
  return (
    <>
      <div ref={vp.ref} {...vp.handlers} tabIndex={0} role="application" aria-roledescription="diagram"
        aria-label={`${inDelivery ? 'Delivery sub-stage' : 'Blueprint'} diagram. Arrow keys pan, plus and minus zoom, Tab moves between stages and transitions.`}
        className="absolute inset-0 cursor-grab touch-none outline-none select-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset"
        onClick={(e) => { if (e.target === e.currentTarget && !vp.wasDrag()) onStage(null) }}>
        <div className="absolute top-0 left-0 origin-top-left" style={{ width: size.w, height: size.h, transform: `translate(${vp.view.x}px, ${vp.view.y}px) scale(${vp.view.k})` }}>
          <Diagram scope={inDelivery ? 'delivery' : 'factory'} stage={stage} transition={transition} onStage={onStage} onTransition={onTransition} onOpenDelivery={onOpenDelivery} />
        </div>
      </div>
      <div className="absolute right-3 bottom-3 z-20 flex h-9 w-[100px] items-center justify-between rounded-md border border-line bg-page px-1 shadow-button" style={{ right: 'calc(var(--bp-panel, 0px) + 12px)' }}>
        <IconButton label="Zoom out" onPress={() => vp.zoomBy(1 / 1.25)}><Minus className="size-4" /></IconButton>
        <IconButton label="Zoom in" onPress={() => vp.zoomBy(1.25)}><Plus className="size-4" /></IconButton>
        <IconButton label="Fit to view" onPress={vp.fit}><Maximize className="size-4" /></IconButton>
      </div>
    </>
  )
}

// Top left: Navigation tree (Factory › Start, Delivery with its stages, Recap, End).
function NavigationMap({ current, onPick }: { current: string | null; onPick: (key: string) => void }) {
  const tree = navTree()
  const Row = ({ n, depth }: { n: NavNode; depth: number }) => (
    <li>
      <button onClick={() => onPick(n.key)} aria-current={current === n.key || (n.key === 'factory' && !current)}
        className={cn('flex w-full items-center gap-2 rounded-md py-1 pr-2 text-left text-sm hover:bg-surface-2', (current === n.key || (n.key === 'factory' && !current)) && 'bg-surface-2 font-medium')}
        style={{ paddingLeft: 8 + depth * 16 }}>
        {n.key === 'factory' ? <MapIcon className="size-4 text-fg-3" aria-hidden /> : <StageIcon stageKey={n.key} className="size-4 text-fg-3" />}{n.label}
      </button>
      {n.children.length > 0 && <ul>{n.children.map((c) => <Row key={c.key} n={c} depth={depth + 1} />)}</ul>}
    </li>
  )
  return (
    <DialogTrigger>
      <IconButton label="Navigation" className="border border-line bg-page shadow-button"><MapIcon className="size-4" /></IconButton>
      <Popover placement="bottom start" offset={6} className={cn(popoverClass, 'w-60')}>
        <Dialog aria-label="Navigation" className="p-1 outline-none">
          {({ close }) => (
            <>
              <p className="px-2 pt-1 pb-1.5 text-xs font-medium text-fg-3">Navigation</p>
              <ul onClick={(e) => { if ((e.target as Element).closest('button')) close() }}><Row n={tree} depth={0} /></ul>
            </>
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}

// Bottom left: "7 require human review", expandable and closable, grouped by stage.
function HumanReview() {
  const groups = humanReviewGroups(blueprintRuns)
  const total = groups.reduce((n, g) => n + g.runs.length, 0)
  const [open, setOpen] = useState(false)
  const [closed, setClosed] = useState(false)
  const navigate = useNavigate()
  if (closed || total === 0) return null
  return (
    <div className="absolute bottom-3 left-3 z-10 w-[360px] max-w-[calc(100%-24px)] overflow-hidden rounded-lg border border-line bg-page shadow-menu">
      {open && (
        <div className="max-h-[50vh] overflow-y-auto border-b border-line p-2">
          {groups.map((g) => (
            <div key={g.key} className="mb-2 last:mb-0">
              <p className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-fg-3"><StageIcon stageKey={g.key} className="size-3.5" />{displayName(g.key)} <span>{g.runs.length}</span></p>
              {g.runs.map((r) => {
                const who = creatorOf(r)
                return (
                  <button key={r.run_id} onClick={() => navigate(paths.run(r.run_id))} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-surface-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{r.title}</span>
                      <span className="block truncate text-xs text-fg-3">{humanReason(r)}</span>
                    </span>
                    <span className="text-xs text-fg-3 tabular-nums">{shortAgo(r.updated_at)}</span>
                    <Avatar name={who.name} color={who.color} size={18} />
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
      <div className="flex h-[46px] items-center gap-2 px-3">
        <span aria-hidden className="size-3 rounded-[2px] bg-yellow-400" />
        <button aria-expanded={open} onClick={() => setOpen(!open)} className="flex flex-1 items-center gap-1 text-left text-sm font-medium">
          {total} require human review{open ? <ChevronDown className="size-4 text-fg-3" /> : <ChevronUp className="size-4 text-fg-3" />}
        </button>
        <IconButton label="Close human review list" onPress={() => setClosed(true)}><X className="size-4" /></IconButton>
      </div>
    </div>
  )
}

// Header: "Custom blueprint" card with an explanation, Version history and Edit (view only).
function CustomBlueprint({ onHistory }: { onHistory: () => void }) {
  return (
    <DialogTrigger>
      <Button icon={<Sparkles className="size-4" />}>Custom blueprint</Button>
      <Popover placement="bottom end" offset={6} className={cn(popoverClass, 'w-80')}>
        <Dialog aria-label="Custom blueprint" className="space-y-3 p-4 outline-none">
          {({ close }) => (
            <>
              <h2 className="text-sm font-semibold">Custom blueprint</h2>
              <p className="text-sm text-fg-2">This factory follows its own workflow instead of the default one. Each stage, rule and gate lives in factory.yaml, and every change is saved as a new version you can look back on.</p>
              <div className="flex gap-2">
                <Button icon={<History className="size-4" />} onPress={() => { close(); onHistory() }}>Version history</Button>
                <Button icon={<Pencil className="size-4" />} viewOnly>Edit</Button>
              </div>
            </>
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}

// 320 px right panel: Current version, then five versions on a vertical line.
function VersionHistory({ onClose }: { onClose: () => void }) {
  return (
    <aside aria-label="Version history" className="absolute top-0 right-0 bottom-0 z-30 flex w-[320px] flex-col border-l border-line bg-page shadow-menu">
      <div className="flex h-12 items-center justify-between border-b border-line px-4">
        <h2 className="text-sm font-semibold">Version history</h2>
        <IconButton label="Close version history" onPress={onClose}><X className="size-4" /></IconButton>
      </div>
      <ol className="flex-1 overflow-y-auto p-4">
        <li className="relative pb-5 pl-6">
          <span aria-hidden className="absolute top-1.5 left-1 size-2.5 rounded-full bg-blue-500" />
          <span aria-hidden className="absolute top-4 bottom-0 left-[8.5px] w-px bg-line" />
          <p className="text-sm font-medium">Current version</p>
          <p className="text-xs text-fg-3">{blueprintVersions[0].hash} · live</p>
        </li>
        {blueprintVersions.map((v, i) => {
          const who = person(v.author)
          return (
            <li key={v.hash} className="relative pb-5 pl-6">
              <span aria-hidden className="absolute top-1.5 left-1 size-2.5 rounded-full border-2 border-fg-muted bg-page" />
              {i < blueprintVersions.length - 1 && <span aria-hidden className="absolute top-4 bottom-0 left-[8.5px] w-px bg-line" />}
              <p className="flex items-center gap-2 text-xs text-fg-3"><code className="font-mono text-fg-2">{v.hash}</code>{formatDate(v.date)}</p>
              <p className="mt-0.5 text-sm">{v.message}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-fg-3"><Avatar name={who.name} color={who.color} size={16} />{who.name}</p>
            </li>
          )
        })}
      </ol>
    </aside>
  )
}
