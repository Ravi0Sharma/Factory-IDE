// Sets several URL params at once (null or '' removes a param). Used by the Runs list and Blueprint.
import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

export type SetParams = (changes: Record<string, string | null>) => void

export function useSetParams(): SetParams {
  const [, setParams] = useSearchParams()
  return useCallback((changes) => {
    setParams((prev) => {
      const p = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(changes)) {
        if (v === null || v === '') p.delete(k)
        else p.set(k, v)
      }
      return p
    }, { replace: true })
  }, [setParams])
}
