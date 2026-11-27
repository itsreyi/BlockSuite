import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState } from 'react'
import type { JSX, ReactNode } from 'react'

export type Theme = 'dark' | 'light'
const STORAGE_KEY = 'bs2-theme'

function readStored(): Theme | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === 'dark' || v === 'light' ? v : null
  } catch {
    return null
  }
}
function persist(theme: Theme): void {
  try { localStorage.setItem(STORAGE_KEY, theme) } catch { /* private mode / blocked */ }
}

type ThemeCtx = { theme: Theme; setTheme: (t: Theme) => void; toggle: () => void }
const ThemeContext = createContext<ThemeCtx | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }): JSX.Element {
  const [theme, setThemeState] = useState<Theme>(() => readStored() ?? 'dark')
  useLayoutEffect(() => { document.documentElement.setAttribute('data-theme', theme) }, [theme])
  const setTheme = useCallback((t: Theme) => { setThemeState(t); persist(t) }, [])
  const toggle = useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [theme, setTheme])
  return <ThemeContext.Provider value={{ theme, setTheme, toggle }}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeCtx {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within a ThemeProvider')
  return ctx
}
