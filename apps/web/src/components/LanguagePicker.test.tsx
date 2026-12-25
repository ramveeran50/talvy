import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it } from 'vitest'
import { LanguagePicker } from './LanguagePicker'
import type { Language } from '../features/practice/types'

const languages: Language[] = [
  { id: 'ta', english_name: 'Tamil', native_name: 'தமிழ்', script: 'Taml', supported_capabilities: [] },
  { id: 'hi', english_name: 'Hindi', native_name: 'हिन्दी', script: 'Deva', supported_capabilities: [] },
  { id: 'pa', english_name: 'Punjabi', native_name: 'ਪੰਜਾਬੀ', script: 'Guru', supported_capabilities: [] },
  { id: 'te', english_name: 'Telugu', native_name: 'తెలుగు', script: 'Telu', supported_capabilities: [] },
  { id: 'gu', english_name: 'Gujarati', native_name: 'ગુજરાતી', script: 'Gujr', supported_capabilities: [] },
]
function Picker({ disabled = false }: { disabled?: boolean }) {
  const [value, setValue] = useState('ta')
  return <LanguagePicker languages={languages} value={value} onChange={setValue} disabled={disabled} />
}
afterEach(cleanup)

it('searches native names and selects the real option with Enter', () => {
  const { container } = render(<Picker />)
  const input = screen.getByRole('combobox', { name: 'Explain in' }) as HTMLInputElement
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: 'ਪੰਜਾਬੀ' } })
  expect(screen.getAllByRole('option')).toHaveLength(1)
  expect(screen.getByText('ਪੰਜਾਬੀ').getAttribute('lang')).toBe('pa')
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(input.value).toBe('Punjabi · ਪੰਜਾਬੀ')
  expect(input.getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(container.querySelector('select')).toBeNull()
})

it('navigates options with arrows, announces the active option and preserves selection on Escape', () => {
  render(<Picker />)
  const input = screen.getByRole('combobox') as HTMLInputElement
  fireEvent.focus(input)
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  expect(input.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Hindi · हिन्दी' }).id)
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(input.value).toBe('Hindi · हिन्दी')
  fireEvent.keyDown(input, { key: 'ArrowUp' })
  fireEvent.keyDown(input, { key: 'ArrowUp' })
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(input.value).toBe('Hindi · हिन्दी')
  expect(screen.queryByRole('listbox')).toBeNull()
})

it('supports pointer selection and outside-click dismissal without changing the language', () => {
  render(<Picker />)
  const input = screen.getByRole('combobox') as HTMLInputElement
  fireEvent.focus(input)
  fireEvent.click(screen.getByRole('option', { name: 'Hindi · हिन्दी' }))
  expect(input.value).toBe('Hindi · हिन्दी')
  fireEvent.click(input)
  fireEvent.change(input, { target: { value: 'Tamil' } })
  fireEvent.pointerDown(document.body)
  expect(input.value).toBe('Hindi · हिन्दी')
  expect(screen.queryByRole('listbox')).toBeNull()
})

it('handles no matches and Tab without selecting a nonexistent option', () => {
  render(<Picker />)
  const input = screen.getByRole('combobox') as HTMLInputElement
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: 'not-a-language' } })
  expect(screen.getByRole('status').textContent).toContain('No languages found')
  expect(input.hasAttribute('aria-activedescendant')).toBe(false)
  fireEvent.keyDown(input, { key: 'Enter' })
  fireEvent.keyDown(input, { key: 'Tab' })
  expect(input.value).toBe('Tamil · தமிழ்')
})

it('does not open while disabled during a tutor request', () => {
  render(<Picker disabled />)
  const input = screen.getByRole('combobox') as HTMLInputElement
  expect(input.disabled).toBe(true)
  fireEvent.focus(input)
  expect(screen.queryByRole('listbox')).toBeNull()
})

it('prefers an exact language ID over a substring in another language name', () => {
  render(<Picker />)
  const input = screen.getByRole('combobox') as HTMLInputElement
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: 'gu' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(input.value).toBe('Gujarati · ગુજરાતી')
})
