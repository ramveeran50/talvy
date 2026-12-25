import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { afterEach, expect, it, vi } from 'vitest'
import { ThemeToggle } from './ThemeToggle'

afterEach(() => { cleanup(); localStorage.clear(); delete document.documentElement.dataset.theme; vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('bootstraps before React using the saved preference or system, even with blocked storage', () => {
  const script = readFileSync(resolve(process.cwd(), 'public/theme.js'), 'utf8')
  for (const [saved, systemDark, blocked, expected] of [['light', true, false, 'light'], ['dark', false, false, 'dark'], [null, true, false, 'dark'], ['invalid', false, false, 'light'], [null, true, true, 'dark']] as const) {
    const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> }
    runInNewContext(script, { document: { documentElement: root }, localStorage: { getItem: () => { if (blocked) throw Error('blocked'); return saved } }, window: { matchMedia: () => ({ matches: systemDark }) } })
    expect(root.dataset.theme).toBe(expected)
    expect(root.style.colorScheme).toBe(expected)
  }
})

it('switches the entire document and persists a preference across mounts', () => {
  document.documentElement.dataset.theme = 'light'
  const view = render(<ThemeToggle />)
  fireEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(localStorage.getItem('talvy-theme')).toBe('dark')
  view.unmount()
  render(<ThemeToggle />)
  fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }))
  expect(document.documentElement.dataset.theme).toBe('light')
  expect(localStorage.getItem('talvy-theme')).toBe('light')
})

it('follows system changes until the user chooses a theme', () => {
  let systemDark = false
  let changed = () => {}
  const removeEventListener = vi.fn()
  vi.stubGlobal('matchMedia', () => ({ get matches() { return systemDark }, addEventListener: (_event: string, listener: () => void) => { changed = listener }, removeEventListener }))
  const view = render(<ThemeToggle />)
  act(() => { systemDark = true; changed() })
  expect(document.documentElement.dataset.theme).toBe('dark')
  fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }))
  act(() => changed())
  expect(document.documentElement.dataset.theme).toBe('light')
  view.unmount()
  expect(removeEventListener).toHaveBeenCalledWith('change', changed)
})

it('still changes theme if saving is blocked, and tooltip dismisses with Escape', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('blocked') })
  render(<ThemeToggle />)
  const button = screen.getByRole('button', { name: 'Switch to dark theme' })
  fireEvent.keyDown(button, { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).toBeNull()
  fireEvent.click(button)
  expect(document.documentElement.dataset.theme).toBe('dark')
})
