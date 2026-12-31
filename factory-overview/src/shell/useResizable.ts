// Draggable panel width. The handle is an invisible vertical divider used as the grab area.
import { useCallback, useRef, useState, type PointerEvent } from 'react'

export function useResizable({ initial, min, max, side, storageKey }: { initial: number; min: number; max: number; side: 'left' | 'right'; storageKey?: string }) {
  const [width, setWidth] = useState(() => {
    const saved = storageKey ? Number(localStorage.getItem(storageKey)) : 0
    return saved >= min && saved <= max ? saved : initial
  })
  const start = useRef<{ x: number; w: number } | null>(null)
  const onPointerDown = useCallback((e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { x: e.clientX, w: width }
  }, [width])
  const onPointerMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return
    const dx = e.clientX - start.current.x
    const next = Math.min(max, Math.max(min, start.current.w + (side === 'left' ? dx : -dx)))
    setWidth(next)
  }, [min, max, side])
  const onPointerUp = useCallback(() => {
    start.current = null
    if (storageKey) localStorage.setItem(storageKey, String(width))
  }, [storageKey, width])
  const handleProps = {
    onPointerDown, onPointerMove, onPointerUp,
    role: 'separator' as const,
    'aria-orientation': 'vertical' as const,
    'aria-valuenow': width,
    className: `absolute top-0 ${side === 'left' ? '-right-1' : '-left-1'} z-20 h-full w-2 cursor-col-resize touch-none hover:bg-accent-500/20`,
  }
  return { width, handleProps }
}
