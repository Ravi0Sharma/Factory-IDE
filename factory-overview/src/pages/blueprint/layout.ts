// Where stations and connections go on the canvas. factory.json stores x and y in its own small units; the canvas draws them larger.
import type { FlowEdge, FlowNode, Station } from '@/api/types'

export const NODE = { w: 200, h: 62 }
const SCALE = { x: 1.7, y: 1.25 }
const PAD = 48

const defaults: Record<Station, [number, number]> = {
  triage: [70, 0], plan: [70, 85], build: [70, 170], risk: [70, 255], verify: [70, 340], review: [235, 425], human: [235, 510], ready: [70, 595],
}

export type Point = { x: number; y: number }
export const nodePoint = (n: FlowNode): Point => ({ x: (n.x ?? defaults[n.id][0]) * SCALE.x + PAD, y: (n.y ?? defaults[n.id][1]) * SCALE.y + PAD })
// Back to the units factory.json allows (whole numbers, 0 to 2000).
export const toConfig = (p: Point): Point => ({
  x: Math.round(Math.min(2000, Math.max(0, (p.x - PAD) / SCALE.x))), y: Math.round(Math.min(2000, Math.max(0, (p.y - PAD) / SCALE.y))),
})

export function canvasSize(nodes: FlowNode[]) {
  const points = nodes.map(nodePoint)
  return { w: Math.max(...points.map((p) => p.x)) + NODE.w + PAD, h: Math.max(...points.map((p) => p.y)) + NODE.h + PAD }
}

export const edgeLabel = (e: FlowEdge) => (e.when === 'repair' ? `Repair, up to ${e.limit ?? 1}` : { pass: '', review: 'Review required', high: 'High risk', notHigh: 'Not high risk' }[e.when])

export function edgePath(from: Point, to: Point, repair: boolean): { d: string; label: Point } {
  const { w, h } = NODE
  const mid = (a: Point, b: Point, bend: number): Point => ({ x: (a.x + b.x) / 2 + bend, y: (a.y + b.y) / 2 })
  if (repair) {
    // Back up along the outside: left for stations in the same column, right for the others.
    const left = Math.abs(from.x - to.x) < w / 2
    const a = { x: from.x + (left ? 0 : w), y: from.y + h / 2 }, b = { x: to.x + (left ? 0 : w), y: to.y + h / 2 }
    const out = left ? Math.min(a.x, b.x) - 64 : Math.max(a.x, b.x) + 48
    return { d: `M${a.x} ${a.y} C${out} ${a.y}, ${out} ${b.y}, ${b.x} ${b.y}`, label: { x: (a.x + 3 * out * 2 + b.x) / 8, y: (a.y + b.y) / 2 } }
  }
  if (Math.abs(to.y - from.y) < h) {
    const right = to.x > from.x
    const a = { x: from.x + (right ? w : 0), y: from.y + h / 2 }, b = { x: to.x + (right ? 0 : w), y: to.y + h / 2 }
    return { d: `M${a.x} ${a.y} L${b.x} ${b.y}`, label: mid(a, b, 0) }
  }
  const down = to.y > from.y
  const a = { x: from.x + w / 2, y: from.y + (down ? h : 0) }, b = { x: to.x + w / 2, y: to.y + (down ? 0 : h) }
  const reach = Math.max(18, Math.abs(b.y - a.y) / 2)
  const s = down ? reach : -reach
  return { d: `M${a.x} ${a.y} C${a.x} ${a.y + s}, ${b.x} ${b.y - s}, ${b.x} ${b.y}`, label: mid(a, b, 0) }
}
