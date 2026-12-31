// Run page preferences that carry over to the next run (timeline, detail panel, thinking, tool calls).
import { useState } from 'react'

const read = (key: string, fallback: boolean) => {
  const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(key)
  return v === null ? fallback : v === '1'
}

export function useStoredFlag(key: string, fallback: boolean): [boolean, (v: boolean) => void] {
  const [value, setValue] = useState(() => read(key, fallback))
  return [value, (v) => { localStorage.setItem(key, v ? '1' : '0'); setValue(v) }]
}
