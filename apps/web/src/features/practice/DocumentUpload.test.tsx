import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getLanguages, parseDocument, reviewText } from '../../lib/api'
import PracticePage from './PracticePage'
import type { DocumentParseResult, Language, TutorFeedback } from './types'

vi.mock('../../lib/api', async importOriginal => ({
  ...await importOriginal<typeof import('../../lib/api')>(),
  getLanguages: vi.fn(),
  parseDocument: vi.fn(),
  reviewText: vi.fn(),
}))

const languages: Language[] = [
  { id: 'ta', english_name: 'Tamil', native_name: 'தமிழ்', script: 'Taml', supported_capabilities: [] },
]

const tutorSuccess: TutorFeedback = {
  original_text: 'Yesterday I go to Chennai.',
  corrected_english: 'Yesterday I went to Chennai.',
  is_correct: false,
  mistakes: [{ original: 'go', corrected: 'went', explanation: 'கடந்த காலத்தில் went பயன்படுத்தவும்.' }],
  explanation: 'கடந்த காலத்திற்கு went பயன்படுத்த வேண்டும்.',
  explanation_language: 'ta',
  natural_english: 'Yesterday I went to Chennai.',
  tutor_reply_english: 'Great practice!',
}

beforeEach(() => {
  vi.mocked(getLanguages).mockReset().mockResolvedValue(languages)
  vi.mocked(parseDocument).mockReset()
  vi.mocked(reviewText).mockReset()
})

afterEach(cleanup)

describe('Document AI integration in PracticePage', () => {
  it('uploads a PDF, selects a passage, loads it into the tutor textarea, and submits for feedback', async () => {
    vi.mocked(parseDocument).mockResolvedValue({
      status: 'completed',
      page_count: 2,
      extracted_text: 'First passage.\n\nYesterday I go to Chennai.',
      segments: ['First passage.', 'Yesterday I go to Chennai.'],
    })
    vi.mocked(reviewText).mockResolvedValue(tutorSuccess)

    render(<PracticePage />)
    await screen.findByDisplayValue('Tamil · தமிழ்')

    const input = screen.getByLabelText('Upload PDF or image') as HTMLInputElement
    const file = new File(['%PDF-1.4'], 'lesson.pdf', { type: 'application/pdf' })
    fireEvent.change(input, { target: { files: [file] } })

    await screen.findByText('2 pages · 2 passages')
    expect(screen.getByDisplayValue('First passage.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Passage 2/ }))
    expect(screen.getByDisplayValue('Yesterday I go to Chennai.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Use passage' }))
    expect((screen.getByLabelText('Write a sentence or a short paragraph') as HTMLTextAreaElement).value).toBe('Yesterday I go to Chennai.')
    expect(reviewText).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
    await screen.findByText('Yesterday I went to Chennai.')
    expect(reviewText).toHaveBeenCalledWith('Yesterday I go to Chennai.', 'ta', expect.any(AbortSignal))
  })

  it('shows loading state, supports cancellation, and keeps existing typed text on error', async () => {
    let rejectUpload!: (err: Error) => void
    vi.mocked(parseDocument)
      .mockReturnValueOnce(new Promise<DocumentParseResult>((_res, rej) => { rejectUpload = rej }))
      .mockRejectedValueOnce(new Error('PDF has 7 pages. Maximum supported is 5 pages.'))

    render(<PracticePage />)
    await screen.findByDisplayValue('Tamil · தமிழ்')

    const textarea = screen.getByLabelText('Write a sentence or a short paragraph') as HTMLTextAreaElement
    fireEvent.change(textarea, { target: { value: 'My existing sentence.' } })

    const input = screen.getByLabelText('Upload PDF or image') as HTMLInputElement
    const file = new File(['%PDF-1.4'], 'notes.pdf', { type: 'application/pdf' })
    fireEvent.change(input, { target: { files: [file] } })

    await screen.findByText('Uploading document…')
    expect((screen.getByRole('button', { name: 'Get feedback' }) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel upload' }))
    await screen.findByText(/Document upload cancelled/)
    expect(textarea.value).toBe('My existing sentence.')

    // Reject late promise after cancel without triggering error UI
    await act(async () => { rejectUpload(new DOMException('Aborted', 'AbortError')) })
    expect(screen.queryByRole('alert')).toBeNull()

    // Now test an actual upload error
    fireEvent.change(input, { target: { files: [file] } })
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Maximum supported is 5 pages')
    expect(alert.textContent).toContain('Your typed text has been kept.')
    expect(textarea.value).toBe('My existing sentence.')
  })
})
