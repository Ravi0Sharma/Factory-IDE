// Shell state shared by the layout and pages: Foreman panel, rail and sidebar, tour, page-specific Foreman suggestions.
import { createContext, useContext, useState, type ReactNode } from 'react'

export type Suggestion = { icon: 'cost' | 'ios' | 'bug' | 'summary' | 'spark' | 'next'; text: string }

type ShellState = {
  foremanOpen: boolean
  setForemanOpen: (v: boolean) => void
  railExpanded: boolean
  setRailExpanded: (v: boolean) => void
  sidebarCollapsed: boolean
  setSidebarCollapsed: (v: boolean) => void
  suggestions: Suggestion[]
  setSuggestions: (s: Suggestion[]) => void
  tour: { active: boolean; step: number; minimized: boolean }
  setTour: (t: { active: boolean; step: number; minimized: boolean }) => void
}

const Ctx = createContext<ShellState | null>(null)

const stored = (key: string, fallback: boolean) => {
  const v = localStorage.getItem(key)
  return v === null ? fallback : v === '1'
}

export function ShellProvider({ children }: { children: ReactNode }) {
  const [foremanOpen, setForemanOpenState] = useState(false)
  const [railExpanded, setRail] = useState(() => stored('fl-rail', false))
  const [sidebarCollapsed, setSidebar] = useState(false)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [tour, setTour] = useState({ active: false, step: 0, minimized: false })
  return (
    <Ctx.Provider value={{
      foremanOpen, setForemanOpen: setForemanOpenState,
      railExpanded, setRailExpanded: (v) => { localStorage.setItem('fl-rail', v ? '1' : '0'); setRail(v) },
      sidebarCollapsed, setSidebarCollapsed: setSidebar,
      suggestions, setSuggestions, tour, setTour,
    }}>
      {children}
    </Ctx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useShell() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useShell outside ShellProvider')
  return ctx
}

// Starts the 10-step product tour (implemented in src/pages/tour).
// eslint-disable-next-line react-refresh/only-export-components
export function useTour() {
  const { tour, setTour } = useShell()
  return {
    ...tour,
    start: () => setTour({ active: true, step: 0, minimized: false }),
    end: () => setTour({ active: false, step: 0, minimized: false }),
    go: (step: number) => setTour({ active: true, step, minimized: false }),
    minimize: (minimized: boolean) => setTour({ ...tour, minimized }),
  }
}
