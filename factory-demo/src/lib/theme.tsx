// Light, dark and system theme; dark by default, like AgentIde. Stored in localStorage; applied as the .dark class on <html>.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

export type ThemeChoice = 'light' | 'dark' | 'system'
type Ctx = {
  theme: ThemeChoice
  resolved: 'light' | 'dark'
  setTheme: (t: ThemeChoice) => void
  fullColorIcons: boolean
  setFullColorIcons: (v: boolean) => void
}
const ThemeContext = createContext<Ctx | null>(null)

const media = () => window.matchMedia('(prefers-color-scheme: dark)')

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>(() => (localStorage.getItem('fl-theme') as ThemeChoice | null) ?? 'dark')
  const [systemDark, setSystemDark] = useState(() => media().matches)
  const [fullColorIcons, setFullColorState] = useState(() => localStorage.getItem('fl-full-color-icons') === '1')
  useEffect(() => {
    const m = media()
    const on = () => setSystemDark(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  const resolved = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark')
  }, [resolved])
  const setTheme = (t: ThemeChoice) => {
    localStorage.setItem('fl-theme', t)
    setThemeState(t)
  }
  const setFullColorIcons = (v: boolean) => {
    localStorage.setItem('fl-full-color-icons', v ? '1' : '0')
    setFullColorState(v)
  }
  return <ThemeContext.Provider value={{ theme, resolved, setTheme, fullColorIcons, setFullColorIcons }}>{children}</ThemeContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme outside ThemeProvider')
  return ctx
}
