import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getLanguages, reviewText } from '../../lib/api'
import PracticePage from './PracticePage'
import { TutorResult } from './TutorResult'
import type { TutorFeedback } from './types'

vi.mock('../../lib/api', async importOriginal => ({ ...await importOriginal<typeof import('../../lib/api')>(), getLanguages: vi.fn(), reviewText: vi.fn() }))
const languages = [
  ['ta', 'Tamil', 'தமிழ்'], ['hi', 'Hindi', 'हिन्दी'], ['te', 'Telugu', 'తెలుగు'], ['kn', 'Kannada', 'ಕನ್ನಡ'], ['ml', 'Malayalam', 'മലയാളം'],
  ['bn', 'Bengali', 'বাংলা'], ['mr', 'Marathi', 'मराठी'], ['gu', 'Gujarati', 'ગુજરાતી'], ['pa', 'Punjabi', 'ਪੰਜਾਬੀ'], ['or', 'Odia', 'ଓଡ଼ିଆ'],
].map(([id, english_name, native_name]) => ({ id: id!, english_name: english_name!, native_name: native_name!, script: '', supported_capabilities: [] }))
const feedback: TutorFeedback = { original_text: 'He go to school yesterday.', corrected_english: 'He went to school yesterday.', is_correct: false,
  mistakes: [{ original: 'invented model label', corrected: 'another invented label', explanation: 'இது இறந்த கால வாக்கியம்.' }],
  explanation: 'இறந்த காலத்தில் நடந்த செயலைக் குறிப்பிட went பயன்படுத்துகிறோம்.'.repeat(30), explanation_language: 'ta', natural_english: 'He attended school yesterday.', tutor_reply_english: 'Keep practising.' }
beforeEach(() => {
  vi.mocked(getLanguages).mockResolvedValue(languages)
  vi.mocked(reviewText).mockReset().mockResolvedValue(feedback)
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute('open', '') } })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute('open') } })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('renders only actual sentence changes and collapses all optional feedback by default', () => {
  const { container } = render(<TutorResult feedback={feedback} language={languages[0]!} />)
  expect(container.querySelector('del')?.textContent).toBe('go')
  expect(screen.getByText('went')).toBeTruthy()
  expect(screen.queryByText('invented model label')).toBeNull()
  expect([...container.querySelectorAll('details')].map(item => item.open)).toEqual([false, false, false])
  expect(screen.getByText(feedback.explanation).getAttribute('lang')).toBe('ta')
})

it('avoids repeating identical native explanations without removing unique teaching notes', () => {
  const explanation = 'கடந்த கால வடிவத்தைப் பயன்படுத்த வேண்டும்.'
  render(<TutorResult feedback={{ ...feedback, explanation, mistakes: [
    { original: 'go', corrected: 'went', explanation },
    { original: 'go', corrected: 'went', explanation: 'இது தனியான கற்றல் குறிப்பு.' },
    { original: 'go', corrected: 'went', explanation: 'இது தனியான கற்றல் குறிப்பு.' },
  ] }} language={languages[0]!} />)
  expect(screen.getAllByText(explanation)).toHaveLength(1)
  expect(screen.getAllByText('இது தனியான கற்றல் குறிப்பு.')).toHaveLength(1)
})

it('opens a modal sheet with all ten languages, selects Hindi and restores focus', async () => {
  render(<PracticePage />)
  await screen.findByDisplayValue('Tamil · தமிழ்')
  const trigger = screen.getByRole('button', { name: 'Choose explanation language: Tamil' })
  fireEvent.click(trigger)
  expect(screen.getByRole('dialog').getAttribute('open')).not.toBeNull()
  expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(9)
  fireEvent.click(screen.getByRole('button', { name: 'Hindi हिन्दी' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByDisplayValue('Hindi · हिन्दी')).toBeTruthy()
  expect(document.activeElement).toBe(trigger)
  expect(document.body.style.overflow).toBe('')
})

it('focuses ready feedback and keeps the draft when practising again', async () => {
  render(<PracticePage />)
  await screen.findByDisplayValue('Tamil · தமிழ்')
  const input = screen.getByLabelText<HTMLTextAreaElement>('Write a sentence or a short paragraph')
  fireEvent.change(input, { target: { value: feedback.original_text } })
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  await screen.findByText(feedback.explanation)
  expect(document.activeElement?.textContent).toBe('Your feedback is ready')
  fireEvent.click(screen.getByRole('button', { name: 'Practise again' }))
  expect(document.activeElement).toBe(input)
  expect(input.value).toBe(feedback.original_text)
})

it('shows skeletons while loading, then retries an inline error without losing input', async () => {
  let reject!: (error: Error) => void
  vi.mocked(reviewText).mockReturnValueOnce(new Promise((_resolve, fail) => { reject = fail }))
  const { container } = render(<PracticePage />)
  await screen.findByDisplayValue('Tamil · தமிழ்')
  const input = screen.getByLabelText<HTMLTextAreaElement>('Write a sentence or a short paragraph')
  fireEvent.change(input, { target: { value: feedback.original_text } })
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  expect(container.querySelectorAll('.practice-skeleton')).toHaveLength(4)
  await act(async () => reject(new Error('Please retry.')))
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findByText(feedback.explanation)
  expect(input.value).toBe(feedback.original_text)
})

it('tracks visual viewport keyboard resizing and removes listeners on unmount', () => {
  const viewport = Object.assign(new EventTarget(), { height: 400, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', viewport)
  const remove = vi.spyOn(viewport, 'removeEventListener')
  const { container, unmount } = render(<PracticePage />)
  const page = container.querySelector<HTMLElement>('.practice-page')!
  expect(page.style.getPropertyValue('--practice-keyboard-inset')).toBe(`${Math.max(0, innerHeight - 400)}px`)
  viewport.height = innerHeight
  act(() => viewport.dispatchEvent(new Event('resize')))
  expect(page.style.getPropertyValue('--practice-keyboard-inset')).toBe('0px')
  viewport.scale = 2; viewport.height = 200
  act(() => viewport.dispatchEvent(new Event('resize')))
  expect(page.style.getPropertyValue('--practice-keyboard-inset')).toBe('0px')
  unmount()
  expect(remove).toHaveBeenCalledWith('resize', expect.any(Function))
  expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function))
})
