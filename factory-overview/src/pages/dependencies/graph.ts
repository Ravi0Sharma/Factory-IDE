// Turns the project's files and links into the small graphs the Dependencies page draws: areas, one area, or one file.
import type { CodeGraph } from '@/api/types'

export const BOX = { w: 200, h: 48 }
const PAD = 48
const MAX_AREAS = 30
const MAX_FILES = 60
const MAX_SIDE = 24

export type Box = { id: string; label: string; detail: string; kind: 'area' | 'file'; changed: boolean; affected: boolean }
export type Link = { from: string; to: string; count: number }
export type Graph = { boxes: Box[]; links: Link[]; hidden: number }
export type FileRow = { path: string; changed: boolean; affected: boolean; uses: string[]; usedBy: string[] }

export const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
export const folderOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

// Map.groupBy needs a newer WebKit than the oldest macOS AgentIde runs on.
function group<T>(list: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>()
  for (const item of list) groups.set(key(item), [...(groups.get(key(item)) ?? []), item])
  return groups
}

// Every file with what it uses and what uses it. "Affected" means it uses a changed file directly.
export function fileRows({ files, links }: CodeGraph): Map<string, FileRow> {
  const rows = files.map((f) => ({ ...f, affected: false, uses: [] as string[], usedBy: [] as string[] }))
  for (const [a, b] of links) {
    const from = rows[a], to = rows[b]
    from.uses.push(to.path)
    to.usedBy.push(from.path)
    if (to.changed && !from.changed) from.affected = true
  }
  return new Map(rows.map((r) => [r.path, r]))
}

// Folders, or their parents when there are too many to read at once.
export function areaOf(paths: string[]): (path: string) => string {
  const at = (depth: number) => (path: string) => folderOf(path).split('/').slice(0, depth).join('/')
  let depth = Math.max(1, ...paths.map((p) => p.split('/').length - 1))
  while (depth > 1 && new Set(paths.map(at(depth))).size > MAX_AREAS) depth--
  return at(depth)
}

function fileBox(r: FileRow): Box {
  return { id: r.path, label: nameOf(r.path), detail: folderOf(r.path) || 'Project root', kind: 'file', changed: r.changed, affected: r.affected }
}

function linksBetween({ files, links }: CodeGraph, key: (path: string) => string | null): Link[] {
  const sums = new Map<string, Link>()
  for (const [a, b, n] of links) {
    const from = key(files[a].path), to = key(files[b].path)
    if (from === null || to === null || from === to) continue
    const id = `${from}\n${to}`
    const link = sums.get(id)
    if (link) link.count += n
    else sums.set(id, { from, to, count: n })
  }
  return [...sums.values()]
}

export function areaGraph(data: CodeGraph, rows: Map<string, FileRow>): Graph {
  const area = areaOf([...rows.keys()])
  const groups = group([...rows.values()], (r) => area(r.path))
  const boxes = [...groups].map(([id, list]): Box => {
    const changed = list.filter((r) => r.changed).length
    return { id, label: nameOf(id) || 'Project root', detail: [folderOf(id), changed ? `${changed} of ${count(list.length, 'file')} changed` : count(list.length, 'file')].filter(Boolean).join(' · '),
      kind: 'area', changed: changed > 0, affected: list.some((r) => r.affected) }
  })
  return { boxes, links: linksBetween(data, area), hidden: 0 }
}

// The files in one area and the links between them. The most connected ones are kept when there are many.
export function folderGraph(data: CodeGraph, rows: Map<string, FileRow>, id: string): Graph {
  const area = areaOf([...rows.keys()])
  const all = [...rows.values()].filter((r) => area(r.path) === id)
  const shown = byWeight(all).slice(0, MAX_FILES)
  const keep = new Set(shown.map((r) => r.path))
  return { boxes: shown.map(fileBox), links: linksBetween(data, (p) => (keep.has(p) ? p : null)), hidden: all.length - shown.length }
}

// One file in the middle: what uses it on the left, what it uses on the right.
export function fileGraph(data: CodeGraph, rows: Map<string, FileRow>, path: string): Graph {
  const row = rows.get(path)
  if (!row) return { boxes: [], links: [], hidden: 0 }
  const pick = (list: string[]) => byWeight(list.map((p) => rows.get(p)!)).slice(0, MAX_SIDE).map((r) => r.path)
  const keep = new Set([path, ...pick(row.usedBy), ...pick(row.uses)])
  const around = new Set([path, ...row.usedBy, ...row.uses])
  return {
    boxes: [...keep].map((p) => fileBox(rows.get(p)!)),
    links: linksBetween(data, (p) => (keep.has(p) ? p : null)).filter((l) => l.from === path || l.to === path),
    hidden: around.size - keep.size,
  }
}

// Changed files first, then those they reach, then the most used.
export const byWeight = (list: FileRow[]) =>
  [...list].sort((a, b) => Number(b.changed) - Number(a.changed) || Number(b.affected) - Number(a.affected) || b.usedBy.length - a.usedBy.length || a.path.localeCompare(b.path))

// `down` means the layers go from top to bottom instead of left to right.
export type Placed = { at: Map<string, { x: number; y: number }>; w: number; h: number; down: boolean }

// Layers of boxes, so a box comes before what it uses. Loops are cut at the link that closes them.
export function place({ boxes, links }: Graph): Placed {
  const out = group(links, (l) => l.from)
  const linked = new Set(links.flatMap((l) => [l.from, l.to]))
  const order: string[] = []
  const state = new Map<string, 'open' | 'done'>()
  const loops = new Set<Link>()
  const visit = (id: string) => {
    state.set(id, 'open')
    for (const l of out.get(id) ?? []) {
      if (state.get(l.to) === 'open') loops.add(l)
      else if (!state.has(l.to)) visit(l.to)
    }
    state.set(id, 'done')
    order.unshift(id)
  }
  // Starting from the boxes few others use keeps the cut links few.
  const used = (id: string) => links.reduce((n, l) => n + Number(l.to === id), 0)
  for (const b of [...boxes].sort((a, b) => used(a.id) - used(b.id))) if (linked.has(b.id) && !state.has(b.id)) visit(b.id)

  const column = new Map<string, number>()
  for (const id of order) {
    const c = column.get(id) ?? 0
    column.set(id, c)
    for (const l of out.get(id) ?? []) if (!loops.has(l)) column.set(l.to, Math.max(column.get(l.to) ?? 0, c + 1))
  }
  const columns: string[][] = []
  for (const id of order) (columns[column.get(id)!] ??= []).push(id)

  // Put each box near the ones it is linked to, a few times over, which untangles most crossings.
  const near = new Map<string, string[]>()
  for (const l of links) { near.set(l.from, [...(near.get(l.from) ?? []), l.to]); near.set(l.to, [...(near.get(l.to) ?? []), l.from]) }
  const row = new Map<string, number>()
  const number = () => columns.forEach((c) => c.forEach((id, i) => row.set(id, i - (c.length - 1) / 2)))
  number()
  for (let i = 0; i < 6; i++) {
    for (const c of columns) {
      const mean = new Map(c.map((id) => { const n = near.get(id)!; return [id, n.reduce((s, x) => s + row.get(x)!, 0) / n.length] }))
      c.sort((a, b) => mean.get(a)! - mean.get(b)!)
    }
    number()
  }

  const loose = boxes.filter((b) => !linked.has(b.id)).map((b) => b.id)
  const across = layOut(columns, loose, false), down = layOut(columns, loose, true)
  return roomy(down) > roomy(across) ? down : across
}

// How large the boxes get when the whole graph is fitted to a typical window.
const roomy = (p: Placed) => Math.min(980 / p.w, 640 / p.h, 1)

function layOut(layers: string[][], loose: string[], down: boolean): Placed {
  const step = down ? { x: BOX.w + 24, y: BOX.h + 64 } : { x: BOX.w + 90, y: BOX.h + 16 }
  const widest = Math.max(0, ...layers.map((l) => l.length))
  const at = new Map<string, { x: number; y: number }>()
  layers.forEach((ids, layer) => ids.forEach((id, i) => {
    const along = i + (widest - ids.length) / 2
    at.set(id, { x: PAD + (down ? along : layer) * step.x, y: PAD + (down ? layer : along) * step.y })
  }))
  // Boxes without links go in rows underneath.
  const perRow = Math.max(down ? widest : layers.length, 3)
  const top = PAD + (down ? layers.length : widest) * step.y
  loose.forEach((id, i) => at.set(id, { x: PAD + (i % perRow) * step.x, y: top + Math.floor(i / perRow) * (BOX.h + 16) }))
  const points = [...at.values()]
  return { at, down, w: Math.max(0, ...points.map((p) => p.x)) + BOX.w + PAD, h: Math.max(0, ...points.map((p) => p.y)) + BOX.h + PAD }
}

// From the side facing the other box. Links that close a loop point back the other way.
export function linkPath(a: { x: number; y: number }, b: { x: number; y: number }, down: boolean): string {
  const { w, h } = BOX
  if (down) {
    const s = b.y > a.y ? 1 : -1
    const x1 = a.x + w / 2, y1 = a.y + (s > 0 ? h : 0), x2 = b.x + w / 2, y2 = b.y + (s > 0 ? 0 : h), c = (y2 - y1) / 2
    return `M${x1} ${y1} C${x1} ${y1 + c}, ${x2} ${y2 - c}, ${x2} ${y2}`
  }
  const s = b.x > a.x ? 1 : -1
  const x1 = a.x + (s > 0 ? w : 0), y1 = a.y + h / 2, x2 = b.x + (s > 0 ? 0 : w), y2 = b.y + h / 2, c = (x2 - x1) / 2
  return `M${x1} ${y1} C${x1 + c} ${y1}, ${x2 - c} ${y2}, ${x2} ${y2}`
}
