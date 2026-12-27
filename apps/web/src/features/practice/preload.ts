import type { ComponentType } from 'react'

let practicePagePromise: Promise<{ default: ComponentType }> | null = null

export function loadPracticePage(): Promise<{ default: ComponentType }> {
  if (!practicePagePromise) {
    practicePagePromise = import('./PracticePage')
  }
  return practicePagePromise
}

export function preloadPracticePage(): void {
  void loadPracticePage()
}
