import { Moon, Sun } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { IconButton } from './IconButton'

type Theme = 'light' | 'dark'
function savedTheme(): Theme | null {
  try { const value = localStorage.getItem('talvy-theme'); return value === 'light' || value === 'dark' ? value : null } catch { return null }
}
const systemTheme = (): Theme => window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
  const chosen = useRef(savedTheme() !== null)
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
  }, [theme])
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    const followSystem = () => { if (!chosen.current) setTheme(systemTheme()) }
    const syncTabs = (event: StorageEvent) => {
      if (event.key !== 'talvy-theme' && event.key !== null) return
      const saved = savedTheme(); chosen.current = saved !== null; setTheme(saved ?? systemTheme())
    }
    media?.addEventListener('change', followSystem)
    window.addEventListener('storage', syncTabs)
    return () => { media?.removeEventListener('change', followSystem); window.removeEventListener('storage', syncTabs) }
  }, [])
  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark'
    chosen.current = true
    try { localStorage.setItem('talvy-theme', next) } catch { /* The current session still works. */ }
    setTheme(next)
  }
  return <IconButton label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={toggle}>{theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}</IconButton>
}
