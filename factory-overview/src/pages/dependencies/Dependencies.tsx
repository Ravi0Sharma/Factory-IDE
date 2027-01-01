// Dependencies: which files use which, read from the project's Graphify graph. The graph follows the code by itself.
import { ChevronRight, CircleHelp, Maximize, Minus, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { host } from '@/api/host'
import { useCodeGraph } from '@/api/hooks'
import type { CodeGraph } from '@/api/types'
import { Empty, IconButton, Pill, ReloadMessage, Spinner, Tip, useSlow } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useViewport } from '@/pages/blueprint/useViewport'
import { Page } from '@/shell/Page'
import { areaGraph, areaOf, BOX, byWeight, fileGraph, fileRows, folderGraph, folderOf, linkPath, nameOf, place, type Box, type FileRow, type Graph } from './graph'

export default function Dependencies() {
  const { data, isLoading, error } = useCodeGraph()
  const slow = useSlow(isLoading, 1000)
  if (data?.files.length) return <Explorer data={data} />
  return (
    <Page title="Dependencies">
      <div className="p-4 sm:p-6">
        {error ? <ReloadMessage title="Could not read the code graph" text={error.message} />
          : isLoading ? slow && <p role="status" className="flex items-center gap-2 text-sm text-fg-2"><Spinner />Reading the code. The first time can take a few minutes in a large project.</p>
          : data?.state === 'none' ? <Empty title="Graphify is not installed" text="Install it with: uv tool install graphifyy. This page then fills in by itself." />
          : <Empty title="No code to show" text={data?.note || 'The graph appears when the project has code.'} />}
      </div>
    </Page>
  )
}

function Explorer({ data }: { data: CodeGraph }) {
  const [params, setParams] = useSearchParams()
  const go = (next: Record<string, string | null>) => setParams((p) => { for (const [k, v] of Object.entries(next)) { if (v === null) p.delete(k); else p.set(k, v) } return p }, { replace: true })
  const rows = useMemo(() => fileRows(data), [data])
  const area = useMemo(() => areaOf([...rows.keys()]), [rows])
  const file = rows.get(params.get('file') ?? '') ?? null
  const wanted = file ? area(file.path) : params.get('area')
  const folder = wanted !== null && [...rows.keys()].some((p) => area(p) === wanted) ? wanted : null
  const graph = useMemo(() => (file ? fileGraph(data, rows, file.path) : folder !== null ? folderGraph(data, rows, folder) : areaGraph(data, rows)), [data, rows, file, folder])
  const changed = [...rows.values()].filter((r) => r.changed).length

  return (
    <Page title="Dependencies" scroll={false} actions={
      <>
        {data.note ? <Tip content={data.note}><span tabIndex={0} className="inline-flex"><Pill tone="yellow">Not up to date</Pill></span></Tip>
          : data.state === 'built' ? <Pill tone="yellow">Graphify is not installed</Pill> : <Pill tone="green">Up to date</Pill>}
        <IconButton label="Ask about these dependencies" onPress={() => host().askAbout(`About ${file?.path ?? (folder || 'this project')} and what depends on it: `)}><CircleHelp className="size-4" /></IconButton>
      </>
    }>
      <div className="flex h-full max-md:flex-col">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <nav aria-label="Level" className="flex h-10 shrink-0 items-center gap-1 border-b border-line px-4 text-sm">
            <Crumb current={folder === null} onClick={() => go({ area: null, file: null })}>All folders</Crumb>
            {folder !== null && <><Divider /><Crumb current={!file} onClick={() => go({ area: folder, file: null })}>{folder || 'Project root'}</Crumb></>}
            {file && <><Divider /><Crumb current>{nameOf(file.path)}</Crumb></>}
          </nav>
          <div className="relative min-h-0 flex-1 bg-bp-canvas">
            <Canvas key={file?.path ?? `area ${folder}`} graph={graph} center={file?.path ?? null} onOpen={(b) => go(b.kind === 'area' ? { area: b.id, file: null } : { file: b.id })} />
          </div>
        </div>
        <aside aria-label="Files" className="flex w-[320px] shrink-0 flex-col border-l border-line max-md:h-1/2 max-md:w-full max-md:border-t max-md:border-l-0">
          <FileList rows={[...rows.values()].filter((r) => folder === null || area(r.path) === folder)} changed={changed} selected={file} onSelect={(path) => go({ file: path })} />
        </aside>
      </div>
    </Page>
  )
}

const Divider = () => <ChevronRight className="size-3.5 shrink-0 text-fg-muted" aria-hidden />
function Crumb({ children, current, onClick }: { children: string; current: boolean; onClick?: () => void }) {
  return current ? <span aria-current="true" className="truncate font-medium">{children}</span>
    : <button onClick={onClick} className="truncate text-fg-3 hover:text-fg">{children}</button>
}

function Legend({ hidden }: { hidden: number }) {
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-line bg-page px-3 py-1.5 text-xs text-fg-2">
      <span>Arrows point to what is used</span>
      <span className="flex items-center gap-1.5"><Mark changed />Changed since the last commit</span>
      <span className="flex items-center gap-1.5"><Mark />Uses a changed file</span>
      {hidden > 0 && <span>{hidden} more in the list</span>}
    </div>
  )
}
const Mark = ({ changed = false }) => <span aria-hidden className={cn('size-2 shrink-0 rounded-full', changed ? 'bg-[#ffbf51]' : 'border border-[#ffbf51]')} />

function FileList({ rows, changed, selected, onSelect }: { rows: FileRow[]; changed: number; selected: FileRow | null; onSelect: (path: string) => void }) {
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const q = search.trim().toLowerCase()
  const list = byWeight(rows.filter((r) => r.path.toLowerCase().includes(q)))
  return (
    <>
      <div className="border-b border-line p-2">
        <label className="flex h-8 items-center gap-2 rounded border border-line-field px-2 focus-within:ring-2 focus-within:ring-accent-500">
          <Search className="size-4 text-fg-muted" aria-hidden />
          <input type="search" aria-label="Search files" placeholder="Search files" value={search} onChange={(e) => setParams((p) => { if (e.target.value) p.set('q', e.target.value); else p.delete('q'); return p }, { replace: true })}
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-muted" />
        </label>
        <p className="px-1 pt-2 text-xs text-fg-3">{rows.length} {rows.length === 1 ? 'file' : 'files'} here, {changed} changed in the project</p>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto py-1">
        {list.slice(0, 300).map((r) => (
          <li key={r.path}>
            <button aria-pressed={selected?.path === r.path} onClick={() => onSelect(r.path)} title={r.path}
              className={cn('flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-surface-2', selected?.path === r.path && 'bg-surface-2')}>
              <span className="flex w-2 shrink-0">{(r.changed || r.affected) && <Mark changed={r.changed} />}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm">{nameOf(r.path)}</span><span className="block truncate text-xs text-fg-3">{folderOf(r.path) || 'Project root'}</span></span>
              <span className="shrink-0 text-xs tabular-nums text-fg-3">{r.usedBy.length ? `used by ${r.usedBy.length}` : 'no use found'}</span>
            </button>
          </li>
        ))}
        {!list.length && <li className="px-3 py-2 text-sm text-fg-2">No files match.</li>}
        {list.length > 300 && <li className="px-3 py-2 text-xs text-fg-3">{list.length - 300} more. Search to narrow the list.</li>}
      </ul>
    </>
  )
}

function Canvas({ graph, center, onOpen }: { graph: Graph; center: string | null; onOpen: (box: Box) => void }) {
  const placed = useMemo(() => place(graph), [graph])
  const vp = useViewport(placed)
  const [over, setOver] = useState<string | null>(null) // its links stand out while the pointer or focus is on it
  return (
    <>
      <div ref={vp.ref} {...vp.handlers} tabIndex={0} role="application" aria-label="Dependency graph. Arrow keys pan, plus and minus zoom."
        className="absolute inset-0 cursor-grab touch-none overflow-hidden outline-none select-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-inset">
        <div className="absolute top-0 left-0 origin-top-left" style={{ width: placed.w, height: placed.h, transform: `translate(${vp.view.x}px, ${vp.view.y}px) scale(${vp.view.k})` }}>
          <svg className="pointer-events-none absolute inset-0 overflow-visible" width={placed.w} height={placed.h} aria-hidden>
            <defs>{(['var(--bp-line)', '#387aff'] as const).map((fill, i) => (
              <marker key={fill} id={`dep-arrow-${i}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 10 5 0 10z" fill={fill} /></marker>
            ))}</defs>
            {graph.links.map((l) => {
              const on = over !== null && (l.from === over || l.to === over)
              return <path key={`${l.from} ${l.to}`} d={linkPath(placed.at.get(l.from)!, placed.at.get(l.to)!, placed.down)} fill="none" stroke={on ? '#387aff' : 'var(--bp-line)'} strokeOpacity={on ? 1 : over === null ? 0.55 : 0.15} strokeWidth={Math.min(3, 1 + Math.log2(l.count) / 3)} markerEnd={`url(#dep-arrow-${on ? 1 : 0})`} />
            })}
          </svg>
          {graph.boxes.map((b) => {
            const p = placed.at.get(b.id)!
            return (
              <button key={b.id} data-interactive data-box={b.id} title={b.id || 'Project root'} aria-current={b.id === center || undefined} onClick={() => onOpen(b)}
                onPointerEnter={() => setOver(b.id)} onPointerLeave={() => setOver(null)} onFocus={() => setOver(b.id)} onBlur={() => setOver(null)}
                className={cn('absolute flex flex-col justify-center rounded-lg border-2 bg-surface px-3 text-left', b.id === center ? 'border-accent-500' : 'border-line-field hover:border-fg-muted')}
                style={{ left: p.x, top: p.y, width: BOX.w, height: BOX.h }}>
                <span className="flex w-full items-center gap-2 text-sm font-medium"><span className="truncate">{b.label}</span>{(b.changed || b.affected) && <Mark changed={b.changed} />}</span>
                <span className="w-full truncate text-xs text-fg-3">{b.detail}</span>
              </button>
            )
          })}
        </div>
      </div>
      <Legend hidden={graph.hidden} />
      <div className="absolute right-3 bottom-3 flex items-center rounded-md border border-line bg-page p-0.5">
        <IconButton label="Zoom out" onPress={() => vp.zoomBy(1 / 1.25)}><Minus className="size-4" /></IconButton>
        <IconButton label="Zoom in" onPress={() => vp.zoomBy(1.25)}><Plus className="size-4" /></IconButton>
        <IconButton label="Fit to view" onPress={vp.fit}><Maximize className="size-4" /></IconButton>
      </div>
    </>
  )
}
