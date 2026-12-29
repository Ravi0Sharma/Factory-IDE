// Page state lives in the URL (tab, date range, filters, search mode, selected sub-stage).
import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

export function useQueryParam(key: string, fallback = ''): [string, (value: string | null) => void] {
  const [params, setParams] = useSearchParams()
  const value = params.get(key) ?? fallback
  const set = useCallback(
    (next: string | null) => {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev)
          if (next === null || next === '' || next === fallback) p.delete(key)
          else p.set(key, next)
          return p
        },
        { replace: true },
      )
    },
    [key, fallback, setParams],
  )
  return [value, set]
}

// Comma-separated list parameter, e.g. ?status=running,failed
export function useListParam(key: string, fallback: string[] = []): [string[], (value: string[]) => void] {
  const [raw, set] = useQueryParam(key, fallback.join(','))
  const list = raw ? raw.split(',').filter(Boolean) : []
  return [list, (v) => set(v.join(','))]
}
