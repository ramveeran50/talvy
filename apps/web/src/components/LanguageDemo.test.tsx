import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LanguageMarquee } from './LanguageMarquee'
import { ProductPreview } from './ProductPreview'
import { demoLanguages } from './demoLanguages'
import { useDemoLanguage } from './useDemoLanguage'

function Demo() {
  const demo = useDemoLanguage()
  return <><ProductPreview demo={demo} /><LanguageMarquee demo={demo} /></>
}
function activeExplanation() { return document.querySelector('.demo-explanation-layer.is-current')! }
function languageButton(name: string) { return within(screen.getByRole('group', { name: 'Choose an example language' })).getByRole('button', { name }) }
function advance(ms: number) { act(() => vi.advanceTimersByTime(ms)) }

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('fetch', vi.fn()) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

it('starts with the unchanged Tamil example and labels it as prewritten', () => {
  render(<Demo />)
  expect(screen.getByText('Prewritten example')).toBeTruthy()
  expect(activeExplanation().textContent).toContain(demoLanguages.ta.explanations[0])
  expect(screen.getByText('Yesterday I go to the market.')).toBeTruthy()
  expect(screen.getByText('Yesterday, I went to the market.')).toBeTruthy()
  expect(languageButton('Tamil').getAttribute('aria-pressed')).toBe('true')
  expect(activeExplanation().parentElement?.getAttribute('aria-live')).toBe('polite')
})

it('cycles every four seconds without changing English text or its note', () => {
  render(<Demo />)
  advance(3999)
  expect(languageButton('Tamil').getAttribute('aria-pressed')).toBe('true')
  advance(1)
  expect(languageButton('Hindi').getAttribute('aria-pressed')).toBe('true')
  expect(activeExplanation().textContent).toContain(demoLanguages.hi.explanations[0])
  expect(document.querySelector('.demo-explanation-layer.is-leaving')?.textContent).toContain(demoLanguages.ta.explanations[0])
  expect(screen.getByText('Yesterday I go to the market.')).toBeTruthy()
  expect(screen.getByText('Yesterday, I went to the market.')).toBeTruthy()
  expect(screen.getByText('A small change in tense. The same story, a little clearer.')).toBeTruthy()
  advance(36000)
  expect(languageButton('Tamil').getAttribute('aria-pressed')).toBe('true')
  expect(fetch).not.toHaveBeenCalled()
})

it.each(Object.entries(demoLanguages))('selects %s with its own script and permanently stops automatic cycling', (id, language) => {
  render(<Demo />)
  fireEvent.click(languageButton(language.name))
  expect(languageButton(language.name).getAttribute('aria-pressed')).toBe('true')
  expect(activeExplanation().querySelector('.native-explanation')?.getAttribute('lang')).toBe(id)
  expect(activeExplanation().textContent).toContain(language.explanations[0])
  advance(20000)
  expect(languageButton(language.name).getAttribute('aria-pressed')).toBe('true')
  expect(fetch).not.toHaveBeenCalled()
})

it('pauses on hover and focus independently and resumes after both leave', () => {
  render(<Demo />)
  const preview = document.getElementById('experience')!
  const reset = screen.getByRole('button', { name: 'Reset sample' })
  fireEvent.mouseEnter(preview)
  fireEvent.focus(reset)
  advance(8000)
  expect(languageButton('Tamil').getAttribute('aria-pressed')).toBe('true')
  fireEvent.mouseLeave(preview)
  advance(8000)
  expect(languageButton('Tamil').getAttribute('aria-pressed')).toBe('true')
  fireEvent.blur(reset, { relatedTarget: document.body })
  advance(4000)
  expect(languageButton('Hindi').getAttribute('aria-pressed')).toBe('true')
})

it('resets to Tamil and restarts cycling while preserving the chosen English sample', () => {
  render(<Demo />)
  fireEvent.click(screen.getByRole('button', { name: 'At work' }))
  fireEvent.click(languageButton('Gujarati'))
  fireEvent.click(screen.getByRole('button', { name: 'Reset sample' }))
  expect(languageButton('Tamil').getAttribute('aria-pressed')).toBe('true')
  expect(activeExplanation().textContent).toContain(demoLanguages.ta.explanations[1])
  expect(screen.getByText('I have been working here for two years.')).toBeTruthy()
  advance(4000)
  expect(languageButton('Hindi').getAttribute('aria-pressed')).toBe('true')
})

it('duplicates only the visual marquee and pauses it for three seconds after each click', () => {
  render(<Demo />)
  const groups = document.querySelectorAll('.language-marquee-list')
  expect(groups).toHaveLength(2)
  expect(groups[1]?.getAttribute('aria-hidden')).toBe('true')
  expect(groups[1]?.querySelectorAll('button[tabindex="-1"]')).toHaveLength(10)
  expect(screen.getAllByRole('button', { name: 'Punjabi' })).toHaveLength(1)
  fireEvent.click(languageButton('Punjabi'))
  const marquee = document.querySelector('.language-marquee')!
  expect(marquee.getAttribute('data-paused')).toBe('true')
  advance(2500)
  fireEvent.click(languageButton('Odia'))
  advance(2999)
  expect(marquee.getAttribute('data-paused')).toBe('true')
  advance(1)
  expect(marquee.getAttribute('data-paused')).toBe('false')
  expect(languageButton('Odia').getAttribute('aria-pressed')).toBe('true')
})

it('permits pointer selection on the visible duplicate without adding duplicate tab stops', () => {
  render(<Demo />)
  const copy = document.querySelector('.language-marquee-duplicate')!
  fireEvent.click(copy.querySelector('button[lang="pa"]')!)
  expect(languageButton('Punjabi').getAttribute('aria-pressed')).toBe('true')
})

it('disables automatic cycling for reduced motion and keeps manual selection working', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  render(<Demo />)
  advance(12000)
  expect(languageButton('Tamil').getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(languageButton('Odia'))
  expect(languageButton('Odia').getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: 'Reset sample' }))
  advance(12000)
  expect(languageButton('Tamil').getAttribute('aria-pressed')).toBe('true')
})

it('cleans up animation and marquee timers on unmount', () => {
  const view = render(<Demo />)
  fireEvent.click(languageButton('Hindi'))
  view.unmount()
  expect(vi.getTimerCount()).toBe(0)
})
