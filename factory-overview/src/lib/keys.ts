import { useEffect, useRef } from 'react'

const SETTLE_MS = 400 // a double press must not answer twice, or answer the card that comes next

// Answers the card on screen by key. Ignores keys typed in a field, held down, or pressed right after another or as the card appeared.
export function useAnswerKeys(actions: Record<string, (() => void) | undefined>) {
  const current = useRef(actions)
  useEffect(() => { current.current = actions })
  useEffect(() => {
    let last = performance.now()
    const press = (e: KeyboardEvent) => {
      const typing = e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')
      const act = current.current[e.key.toLowerCase()]
      if (!act || typing || e.repeat || e.metaKey || e.ctrlKey || e.altKey || performance.now() - last < SETTLE_MS) return
      last = performance.now()
      e.preventDefault()
      act()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [])
}
