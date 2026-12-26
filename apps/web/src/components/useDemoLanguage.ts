import { useEffect, useState, useSyncExternalStore } from 'react'
import type { FocusEvent } from 'react'
import { demoLanguageIds } from './demoLanguages'
import type { DemoLanguageId } from './demoLanguages'

const query = '(prefers-reduced-motion: reduce)'
function subscribeToMotion(change: () => void) {
  const media = window.matchMedia?.(query)
  media?.addEventListener('change', change)
  return () => media?.removeEventListener('change', change)
}
const prefersReducedMotion = () => window.matchMedia?.(query).matches ?? false

export function useDemoLanguage() {
  const reducedMotion = useSyncExternalStore(subscribeToMotion, prefersReducedMotion, () => true)
  const [selection, setSelection] = useState<{ id: DemoLanguageId; previous: DemoLanguageId | null }>({ id: 'ta', previous: null })
  const [manual, setManual] = useState(false)
  const [pauseReasons, setPauseReasons] = useState<Record<string, boolean>>({})
  const [resetCount, setResetCount] = useState(0)
  const paused = Object.values(pauseReasons).some(Boolean)

  function change(id: DemoLanguageId) {
    setSelection(current => current.id === id ? current : { id, previous: current.id })
  }
  function select(id: DemoLanguageId) { setManual(true); change(id) }
  function reset() { setManual(false); change('ta'); setResetCount(count => count + 1) }
  function pause(key: string, value: boolean) {
    setPauseReasons(current => current[key] === value ? current : { ...current, [key]: value })
  }
  function interactionProps(region: 'preview' | 'marquee') {
    return {
      onMouseEnter: () => pause(`${region}-hover`, true),
      onMouseLeave: () => pause(`${region}-hover`, false),
      onFocusCapture: () => pause(`${region}-focus`, true),
      onBlurCapture: (event: FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) pause(`${region}-focus`, false)
      },
    }
  }

  useEffect(() => {
    if (manual || paused || reducedMotion) return
    const timer = window.setInterval(() => setSelection(current => ({
      id: demoLanguageIds[(demoLanguageIds.indexOf(current.id) + 1) % demoLanguageIds.length]!,
      previous: current.id,
    })), 4000)
    return () => window.clearInterval(timer)
  }, [manual, paused, reducedMotion, resetCount])

  return { ...selection, select, reset, interactionProps, reducedMotion }
}

export type DemoLanguageController = ReturnType<typeof useDemoLanguage>
