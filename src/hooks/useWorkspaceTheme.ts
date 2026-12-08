import { useState, useEffect, useCallback } from 'react'

export type WorkspaceTheme = 'light' | 'dark'

const THEME_KEY = 'crm_workspace_theme'
const THEME_EVENT = 'crm:workspace_theme_change'

export function getStoredWorkspaceTheme(): WorkspaceTheme {
  try {
    const val = localStorage.getItem(THEME_KEY)
    return val === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function useWorkspaceTheme() {
  const [theme, setThemeState] = useState<WorkspaceTheme>(getStoredWorkspaceTheme)

  useEffect(() => {
    const onThemeChange = () => {
      setThemeState(getStoredWorkspaceTheme())
    }
    window.addEventListener(THEME_EVENT, onThemeChange)
    window.addEventListener('storage', onThemeChange)
    return () => {
      window.removeEventListener(THEME_EVENT, onThemeChange)
      window.removeEventListener('storage', onThemeChange)
    }
  }, [])

  const setTheme = useCallback((next: WorkspaceTheme) => {
    try {
      localStorage.setItem(THEME_KEY, next)
    } catch {}
    setThemeState(next)
    window.dispatchEvent(new CustomEvent(THEME_EVENT))
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'light' ? 'dark' : 'light')
  }, [theme, setTheme])

  return {
    theme,
    isDark: theme === 'dark',
    setTheme,
    toggleTheme,
  }
}
