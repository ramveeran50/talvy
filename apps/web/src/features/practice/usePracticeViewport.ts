import { useEffect } from 'react'
import type { RefObject } from 'react'

/** Keep the existing controls above a keyboard that only resizes the visual viewport. */
export function usePracticeViewport(root: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const element = root.current
    const viewport = window.visualViewport
    function update() {
      const inset = viewport && viewport.scale === 1 ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0
      element?.style.setProperty('--practice-keyboard-inset', `${inset}px`)
      element?.style.setProperty('--practice-visible-height', `${viewport?.height ?? window.innerHeight}px`)
    }
    update()
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      element?.style.removeProperty('--practice-keyboard-inset')
      element?.style.removeProperty('--practice-visible-height')
    }
  }, [root])
}
