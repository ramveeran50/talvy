import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getLanguages, PracticeInputError, reviewText } from '../../lib/api'
import PracticePage from './PracticePage'
import type { Language, TutorFeedback } from './types'

vi.mock('../../lib/api', async importOriginal => ({ ...await importOriginal<typeof import('../../lib/api')>(), getLanguages: vi.fn(), reviewText: vi.fn() }))

const languageRows = [
  ['ta', 'Tamil', 'தமிழ்', 'Taml'], ['hi', 'Hindi', 'हिन्दी', 'Deva'],
  ['te', 'Telugu', 'తెలుగు', 'Telu'], ['kn', 'Kannada', 'ಕನ್ನಡ', 'Knda'],
  ['ml', 'Malayalam', 'മലയാളം', 'Mlym'], ['bn', 'Bengali', 'বাংলা', 'Beng'],
  ['mr', 'Marathi', 'मराठी', 'Deva'], ['gu', 'Gujarati', 'ગુજરાતી', 'Gujr'],
  ['pa', 'Punjabi', 'ਪੰਜਾਬੀ', 'Guru'], ['or', 'Odia', 'ଓଡ଼ିଆ', 'Orya'],
] as const
const languages: Language[] = languageRows.map(([id, english_name, native_name, script]) => ({ id, english_name, native_name, script, supported_capabilities: [] }))
const text = 'I enjoy learning English.'
function result(language = 'ta', explanation = 'இந்த வாக்கியம் சரியாக உள்ளது.'): TutorFeedback {
  return { original_text: text, corrected_english: text, is_correct: true, mistakes: [], explanation, explanation_language: language, natural_english: 'I like learning English.', tutor_reply_english: 'Keep practising every day.' }
}
async function ready() {
  render(<PracticePage />)
  await screen.findByDisplayValue('Tamil · தமிழ்')
}
function chooseLanguage(id: string) {
  const picker = screen.getByRole('combobox', { name: 'Explain in' })
  const language = languages.find(item => item.id === id)!
  fireEvent.focus(picker)
  fireEvent.change(picker, { target: { value: language.english_name } })
  fireEvent.click(screen.getByRole('option', { name: `${language.english_name} · ${language.native_name}` }))
}
function enterText(value = text) {
  fireEvent.change(screen.getByLabelText('Write a sentence or a short paragraph'), { target: { value } })
}

beforeEach(() => { vi.mocked(getLanguages).mockReset().mockResolvedValue(languages); vi.mocked(reviewText).mockReset() })
afterEach(cleanup)

describe('language selections', () => {
  it.each(languageRows)('submits %s and renders its native-script explanation', async (id, englishName, nativeName) => {
    vi.mocked(reviewText).mockResolvedValue(result(id, nativeName))
    await ready()
    chooseLanguage(id)
    enterText()
    fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
    await screen.findByRole('heading', { name: 'No grammar changes needed' })
    expect(reviewText).toHaveBeenCalledWith(text, id, expect.any(AbortSignal))
    expect(screen.getByText(nativeName).getAttribute('lang')).toBe(id)
    expect(screen.getByText(`Explanation · ${englishName}`)).toBeTruthy()
    expect(screen.getByText('Another natural way · optional')).toBeTruthy()
  })
})

it('shows the empty state and rejects blank input without a request', async () => {
  await ready()
  expect(screen.getByText('A little clarity starts here.')).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Get feedback' }) as HTMLButtonElement).disabled).toBe(true)
  enterText('   ')
  fireEvent.submit(screen.getByRole('button', { name: 'Get feedback' }).closest('form')!)
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(reviewText).not.toHaveBeenCalled()
})

it('renders actual grammar changes from the returned response', async () => {
  const original = 'Yesterday I go to the market.'
  vi.mocked(reviewText).mockResolvedValue({ ...result(), original_text: original, corrected_english: 'Yesterday, I went to the market.', is_correct: false, mistakes: [{ original: 'go', corrected: 'went', explanation: 'நேற்று நடந்ததால் கடந்த காலம் பயன்படுத்தலாம்.' }] })
  await ready(); enterText(original)
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  await screen.findByText('Yesterday, I went to the market.')
  expect(screen.getByText('What changed')).toBeTruthy()
  expect(screen.getByText('went')).toBeTruthy()
})

it('shows loading, prevents duplicate submission and ignores a cancelled result', async () => {
  let resolve!: (value: TutorFeedback) => void
  vi.mocked(reviewText).mockReturnValue(new Promise(done => { resolve = done }))
  await ready(); enterText()
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  expect(await screen.findByRole('status')).toBeTruthy()
  expect((screen.getByLabelText('Explain in') as HTMLInputElement).disabled).toBe(true)
  expect((screen.getByRole('button', { name: 'Reviewing…' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await act(async () => resolve(result()))
  expect(screen.queryByText('No grammar changes needed')).toBeNull()
  expect(screen.getByText('A little clarity starts here.')).toBeTruthy()
})

it('retains learner input on failure and can retry', async () => {
  vi.mocked(reviewText).mockRejectedValueOnce(new Error('The tutor is busy.')).mockResolvedValue(result())
  await ready(); enterText()
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect((screen.getByLabelText('Write a sentence or a short paragraph') as HTMLTextAreaElement).value).toBe(text)
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  await screen.findByText('No grammar changes needed')
})

it('clears old feedback when the selected language or text changes', async () => {
  vi.mocked(reviewText).mockResolvedValue(result())
  await ready(); enterText()
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  await screen.findByText('No grammar changes needed')
  chooseLanguage('hi')
  expect(screen.queryByText('No grammar changes needed')).toBeNull()
  expect(screen.getByText('A little clarity starts here.')).toBeTruthy()
})

it('offers a retry if languages cannot be fetched', async () => {
  vi.mocked(getLanguages).mockRejectedValueOnce(new Error('Cannot reach the backend.')).mockResolvedValue(languages)
  render(<PracticePage />)
  await screen.findByRole('alert')
  fireEvent.click(screen.getByRole('button', { name: 'Retry languages' }))
  await screen.findByDisplayValue('Tamil · தமிழ்')
  await waitFor(() => expect(getLanguages).toHaveBeenCalledTimes(2))
})

it('starts only one request when the form is submitted twice before a render', async () => {
  vi.mocked(reviewText).mockReturnValue(new Promise(() => {}))
  await ready(); enterText()
  const form = screen.getByRole('button', { name: 'Get feedback' }).closest('form')!
  act(() => { fireEvent.submit(form); fireEvent.submit(form) })
  expect(reviewText).toHaveBeenCalledTimes(1)
})

it('keeps a new request loading when an older cancelled response arrives', async () => {
  let resolveOld!: (value: TutorFeedback) => void
  let resolveNew!: (value: TutorFeedback) => void
  vi.mocked(reviewText)
    .mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve }))
    .mockReturnValueOnce(new Promise(resolve => { resolveNew = resolve }))
  await ready(); enterText()
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  const oldSignal = vi.mocked(reviewText).mock.calls[0]![2]!
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(oldSignal.aborted).toBe(true)
  chooseLanguage('hi')
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  await act(async () => resolveOld(result()))
  expect(screen.getByRole('button', { name: 'Reviewing…' })).toBeTruthy()
  expect(screen.queryByText('No grammar changes needed')).toBeNull()
  await act(async () => resolveNew(result('hi', 'यह वाक्य सही है।')))
  expect(screen.getByText('Explanation · Hindi')).toBeTruthy()
  expect(screen.queryByText('Explanation · Tamil')).toBeNull()
  expect(reviewText).toHaveBeenCalledTimes(2)
})

it.each([
  ['fgheduhed', 'unintelligible_input'],
  ['aaaaaaaa', 'repeated_input'],
  ['12345678', 'numbers_or_symbols_only'],
  ['நான் ஆங்கிலம் கற்கிறேன்.', 'english_input_required'],
] as const)('shows localized validation for %s and keeps the original input editable', async (value, code) => {
  const native = 'நீங்கள் உள்ளிட்டதைப் புரிந்துகொள்ள முடியவில்லை. சரியான ஆங்கில வார்த்தை அல்லது வாக்கியத்தை உள்ளிடுங்கள்.'
  vi.mocked(reviewText).mockRejectedValueOnce(new PracticeInputError(code, native, 'ta')).mockResolvedValueOnce(result())
  await ready(); enterText(value)
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  await screen.findByRole('alert')
  expect(screen.getByText(native).getAttribute('lang')).toBe('ta')
  expect((screen.getByLabelText('Write a sentence or a short paragraph') as HTMLTextAreaElement).value).toBe(value)
  expect((screen.getByLabelText('Explain in') as HTMLInputElement).value).toBe('Tamil · தமிழ்')
  expect(screen.queryByText('Corrected English')).toBeNull()
  enterText()
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  await screen.findByRole('heading', { name: 'No grammar changes needed' })
})

it('ignores a late validation rejection from a cancelled request', async () => {
  let rejectOld!: (error: Error) => void
  vi.mocked(reviewText).mockReturnValueOnce(new Promise((_resolve, reject) => { rejectOld = reject })).mockResolvedValueOnce(result())
  await ready(); enterText('fgheduhed')
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  enterText()
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  await screen.findByRole('heading', { name: 'No grammar changes needed' })
  await act(async () => rejectOld(new PracticeInputError('unintelligible_input', 'புரியவில்லை.', 'ta')))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('heading', { name: 'No grammar changes needed' })).toBeTruthy()
})
