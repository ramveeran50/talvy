import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getLanguages, reviewText, transcribeAudio } from '../../lib/api'
import PracticePage from './PracticePage'
import { installRecordingBrowser } from './voiceRecorder.test-utils'

vi.mock('../../lib/api', async importOriginal => ({ ...await importOriginal<typeof import('../../lib/api')>(), getLanguages: vi.fn(), reviewText: vi.fn(), transcribeAudio: vi.fn() }))
let browser: ReturnType<typeof installRecordingBrowser>
beforeEach(() => {
  browser = installRecordingBrowser()
  vi.mocked(getLanguages).mockResolvedValue([{ id: 'ta', english_name: 'Tamil', native_name: 'தமிழ்', script: 'Taml', supported_capabilities: [] }])
  vi.mocked(transcribeAudio).mockReset().mockResolvedValue({ transcript: 'I went to school yesterday.' })
  vi.mocked(reviewText).mockReset()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
async function ready(text = '') {
  render(<PracticePage />)
  await screen.findByDisplayValue('Tamil · தமிழ்')
  const input = screen.getByLabelText<HTMLTextAreaElement>('Write a sentence or a short paragraph')
  if (text) fireEvent.change(input, { target: { value: text } })
  return input
}
async function start() {
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Record English with microphone' })))
}
async function stop() {
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Stop recording' })))
}

it('preserves existing text, permits preview editing, and requires explicit replacement without tutor submission', async () => {
  const input = await ready('My existing draft.')
  await start()
  expect((screen.getByRole('button', { name: 'Get feedback' }) as HTMLButtonElement).disabled).toBe(true)
  expect(input.disabled).toBe(false)
  await stop()
  const preview = screen.getByLabelText<HTMLTextAreaElement>('Review your transcript')
  expect(input.value).toBe('My existing draft.')
  expect(preview.value).toBe('I went to school yesterday.')
  fireEvent.change(preview, { target: { value: 'I went to college yesterday.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Replace existing text with transcript' }))
  expect(input.value).toBe('I went to college yesterday.')
  expect(screen.queryByLabelText('Review your transcript')).toBeNull()
  expect(reviewText).not.toHaveBeenCalled()
})

it('uses a transcript in an empty textarea only after confirmation', async () => {
  const input = await ready()
  await start(); await stop()
  expect(input.value).toBe('')
  fireEvent.click(screen.getByRole('button', { name: 'Use transcript' }))
  expect(input.value).toBe('I went to school yesterday.')
  expect(reviewText).not.toHaveBeenCalled()
})

it('discards the transcript while preserving typed text', async () => {
  const input = await ready('Keep this draft.')
  await start(); await stop()
  fireEvent.click(screen.getByRole('button', { name: 'Discard transcript' }))
  expect(input.value).toBe('Keep this draft.')
  expect(screen.queryByLabelText('Review your transcript')).toBeNull()
})

it('keeps typed text after a transcription error and allows retry', async () => {
  vi.mocked(transcribeAudio).mockRejectedValueOnce(new Error('Transcription is unavailable right now.'))
  const input = await ready('Keep this draft.')
  await start(); await stop()
  expect(screen.getByRole('alert').textContent).toContain('Transcription is unavailable')
  expect(input.value).toBe('Keep this draft.')
  await start()
  expect(screen.getByRole('button', { name: 'Stop recording' })).toBeTruthy()
})

it('preserves text on recording cancellation', async () => {
  const input = await ready('Keep this draft.')
  await start()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel recording' }))
  expect(input.value).toBe('Keep this draft.')
  expect(screen.getByText(/Recording cancelled/)).toBeTruthy()
  expect(transcribeAudio).not.toHaveBeenCalled()
})

it('disables confirmation for blank and overlong transcripts without truncating them', async () => {
  vi.mocked(transcribeAudio).mockResolvedValueOnce({ transcript: 'a'.repeat(2001) })
  await ready(); await start(); await stop()
  const preview = screen.getByLabelText<HTMLTextAreaElement>('Review your transcript')
  expect(preview.value.length).toBe(2001)
  expect((screen.getByRole('button', { name: 'Use transcript' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.change(preview, { target: { value: ' ' } })
  expect((screen.getByRole('button', { name: 'Use transcript' }) as HTMLButtonElement).disabled).toBe(true)
})

it('keeps cancellation available while requesting microphone permission', async () => {
  browser.getUserMedia.mockReturnValue(new Promise(() => {}))
  const input = await ready('Keep this draft.')
  await start()
  expect(screen.getByText('Waiting for microphone permission…')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel recording' }))
  expect(input.value).toBe('Keep this draft.')
  expect((screen.getByRole('button', { name: 'Record English with microphone' }) as HTMLButtonElement).disabled).toBe(true)
})
