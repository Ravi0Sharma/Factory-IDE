// Zoomable, pannable canvas. Scroll or drag pans; pinch, Cmd/Ctrl/Shift + scroll or double click zooms;
// arrow keys pan while the canvas has focus. The content is scaled with a CSS transform.
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'

export const MIN_ZOOM = 0.25
export const MAX_ZOOM = 2.5
const clamp = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))

export type View = { x: number; y: number; k: number }

export function fitView(content: { w: number; h: number }, box: { w: number; h: number }, pad = 32): View {
  const k = clamp(Math.min((box.w - pad * 2) / content.w, (box.h - pad * 2) / content.h, 1))
  return { k, x: (box.w - content.w * k) / 2, y: (box.h - content.h * k) / 2 }
}

// Zoom around a point (in container coordinates) so that point stays under the cursor.
export function zoomAt(v: View, factor: number, px: number, py: number): View {
  const k = clamp(v.k * factor)
  const r = k / v.k
  return { k, x: px - (px - v.x) * r, y: py - (py - v.y) * r }
}

// `inset` is the width covered by the floating detail panel on the right; fitting keeps the diagram clear of it.
export function useViewport(content: { w: number; h: number }, inset = 0) {
  const ref = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 })
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null)

  const box = () => {
    const el = ref.current
    return el ? { w: Math.max(200, el.clientWidth - inset), h: el.clientHeight } : { w: 800, h: 600 }
  }
  const fit = useCallback(() => setView(fitView(content, box())), [content.w, content.h, inset]) // eslint-disable-line react-hooks/exhaustive-deps
  const zoomBy = useCallback((factor: number) => setView((v) => { const b = box(); return zoomAt(v, factor, b.w / 2, b.h / 2) }), [])

  useLayoutEffect(() => {
    fit()
    const el = ref.current
    if (!el) return
    // Wheel must be non-passive to stop the page from scrolling or zooming.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        const factor = Math.exp(-(e.deltaY || e.deltaX) * (e.ctrlKey ? 0.01 : 0.002))
        setView((v) => zoomAt(v, factor, e.clientX - rect.left, e.clientY - rect.top))
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [fit])

  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || (e.target as Element).closest('[data-interactive]')) return
      drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = drag.current
      if (!d) return
      const dx = e.clientX - d.x, dy = e.clientY - d.y
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true
      setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }))
    },
    onPointerUp: () => { drag.current = null },
    onDoubleClick: (e: MouseEvent<HTMLDivElement>) => {
      if ((e.target as Element).closest('[data-interactive]')) return
      const rect = e.currentTarget.getBoundingClientRect()
      setView((v) => zoomAt(v, 1.5, e.clientX - rect.left, e.clientY - rect.top))
    },
    onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.target !== e.currentTarget) return
      const step = 40
      const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
      const m = moves[e.key]
      if (m) { e.preventDefault(); setView((v) => ({ ...v, x: v.x + m[0], y: v.y + m[1] })) }
      else if (e.key === '+' || e.key === '=') zoomBy(1.2)
      else if (e.key === '-') zoomBy(1 / 1.2)
    },
  }
  return { ref, view, fit, zoomBy, handlers, wasDrag: () => drag.current?.moved ?? false }
}
