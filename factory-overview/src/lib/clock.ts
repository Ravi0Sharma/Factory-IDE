// Factory clock: every page load starts at 1 November 2026 12:00 UTC and then ticks in real time.
// All relative times ("5 minutes ago") are computed from this clock, never from Date.now().
import { useEffect, useState } from 'react'

export const CLOCK_START = Date.UTC(2026, 10, 1, 12, 0, 0)
const loadedAt = Date.now()

export const clockNow = () => CLOCK_START + (Date.now() - loadedAt)

// Re-renders every `intervalMs` with the current factory time.
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(clockNow)
  useEffect(() => {
    const id = setInterval(() => setNow(clockNow()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}
