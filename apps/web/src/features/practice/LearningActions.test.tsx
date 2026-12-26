import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createSpeech, translateSentence } from '../../lib/api'
import { LearningActions } from './LearningActions'

vi.mock('../../lib/api', () => ({ createSpeech: vi.fn(), translateSentence: vi.fn() }))

const text = 'I enjoy learning English.'
const language = { id: 'ta', english_name: 'Tamil', native_name: 'தமிழ்', script: 'Taml', supported_capabilities: [] }
const names = ['Tamil', 'Hindi', 'Telugu', 'Kannada', 'Malayalam', 'Bengali', 'Marathi', 'Gujarati', 'Punjabi', 'Odia']
const ids = ['ta', 'hi', 'te', 'kn', 'ml', 'bn', 'mr', 'gu', 'pa', 'or']

class FakeAudio {
  src: string
  currentTime = 0
  playbackRate = 1
  ended = false
  paused = true
  onplay: (() => void) | null = null
  onpause: (() => void) | null = null
  onended: (() => void) | null = null
  onerror: (() => void) | null = null
  playImpl: () => Promise<void>
  play = vi.fn(() => this.playImpl())
  pause = vi.fn(() => {
    this.paused = true
    this.onpause?.()
  })
  removeAttribute = vi.fn(() => { this.src = '' })
  load = vi.fn()

  constructor(src = '') {
    this.src = src
    this.playImpl = () => {
      this.paused = false
      this.ended = false
      this.onplay?.()
      return Promise.resolve()
    }
    audioInstances.push(this)
  }
}

const revoke = vi.fn()
let audioInstances: FakeAudio[] = []
let urlCounter = 0

beforeEach(() => {
  vi.mocked(createSpeech).mockReset()
  vi.mocked(translateSentence).mockReset()
  revoke.mockReset()
  audioInstances = []
  urlCounter = 0
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => `blob:test-audio-${++urlCounter}`),
    revokeObjectURL: revoke,
  })
  vi.stubGlobal('Audio', FakeAudio)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it.each(ids)('uses the actual corrected sentence and selected %s language for meaning', async id => {
  vi.mocked(translateSentence).mockResolvedValue({ original_text: text, translated_text: 'Native fixture', explanation_language: id })
  const english_name = names[ids.indexOf(id)]!
  render(<LearningActions text={text} language={{ ...language, id, english_name }} />)
  fireEvent.click(screen.getByRole('button', { name: `Meaning in ${english_name}` }))
  expect((await screen.findByText('Native fixture')).getAttribute('lang')).toBe(id)
  expect(translateSentence).toHaveBeenCalledWith(text, id, expect.any(AbortSignal))
})

it('replaces native audio controls with custom Listen/Pause controls and cleans up on unmount', async () => {
  vi.mocked(createSpeech).mockResolvedValue(new Blob(['audio'], { type: 'audio/wav' }))
  const view = render(<LearningActions text={text} language={language} />)

  expect(document.querySelector('audio')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Listen' }))
  const pauseBtn = await screen.findByRole('button', { name: 'Pause' })
  expect(pauseBtn.getAttribute('aria-pressed')).toBe('true')
  expect(document.querySelector('audio')).toBeNull()
  expect(screen.queryByText('Audio is ready below.')).toBeNull()
  expect(screen.queryByText('Press play to hear the corrected English sentence.')).toBeNull()
  expect(createSpeech).toHaveBeenCalledWith(text, expect.any(AbortSignal))
  expect(audioInstances).toHaveLength(1)
  expect(audioInstances[0]!.playbackRate).toBe(1)

  fireEvent.click(pauseBtn)
  expect(audioInstances[0]!.pause).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: 'Listen' })).toBeTruthy()

  // Resume reuses the same Audio instance instead of creating a duplicate or regenerating speech.
  fireEvent.click(screen.getByRole('button', { name: 'Listen' }))
  await screen.findByRole('button', { name: 'Pause' })
  expect(audioInstances).toHaveLength(1)
  expect(createSpeech).toHaveBeenCalledTimes(1)

  // Ending playback resets the button back to Listen.
  await act(async () => {
    audioInstances[0]!.ended = true
    audioInstances[0]!.onended?.()
  })
  expect(screen.getByRole('button', { name: 'Listen' })).toBeTruthy()
  expect(audioInstances[0]!.currentTime).toBe(0)

  view.unmount()
  expect(audioInstances[0]!.pause).toHaveBeenCalled()
  expect(audioInstances[0]!.removeAttribute).toHaveBeenCalledWith('src')
  expect(revoke).toHaveBeenCalledWith('blob:test-audio-1')
})

it('plays from the beginning at 0.75x speed when Slow is clicked', async () => {
  vi.mocked(createSpeech).mockResolvedValue(new Blob(['audio'], { type: 'audio/wav' }))
  render(<LearningActions text={text} language={language} />)

  fireEvent.click(screen.getByRole('button', { name: 'Listen' }))
  await screen.findByRole('button', { name: 'Pause' })
  audioInstances[0]!.currentTime = 2.4

  fireEvent.click(screen.getByRole('button', { name: 'Play at 0.75x speed' }))
  await act(async () => {})
  expect(audioInstances).toHaveLength(1)
  expect(audioInstances[0]!.currentTime).toBe(0)
  expect(audioInstances[0]!.playbackRate).toBe(0.75)
  expect(audioInstances[0]!.play).toHaveBeenCalledTimes(2)
})

it('shows loading state and disables Listen and Slow while generating audio', async () => {
  let finish!: (blob: Blob) => void
  vi.mocked(createSpeech).mockReturnValue(new Promise(resolve => { finish = resolve }))
  render(<LearningActions text={text} language={language} />)

  fireEvent.click(screen.getByRole('button', { name: 'Listen' }))
  const preparing = screen.getByRole('button', { name: 'Preparing audio…' }) as HTMLButtonElement
  const slow = screen.getByRole('button', { name: 'Play at 0.75x speed' }) as HTMLButtonElement
  expect(preparing.disabled).toBe(true)
  expect(slow.disabled).toBe(true)

  await act(async () => finish(new Blob(['audio'], { type: 'audio/wav' })))
  expect((await screen.findByRole('button', { name: 'Pause' }) as HTMLButtonElement).disabled).toBe(false)
  expect((screen.getByRole('button', { name: 'Play at 0.75x speed' }) as HTMLButtonElement).disabled).toBe(false)
})

it('shows error and Retry when audio generation or playback fails', async () => {
  vi.mocked(createSpeech)
    .mockRejectedValueOnce(Error('Speech service busy.'))
    .mockResolvedValueOnce(new Blob(['audio'], { type: 'audio/wav' }))
    .mockResolvedValueOnce(new Blob(['audio'], { type: 'audio/wav' }))
  render(<LearningActions text={text} language={language} />)

  fireEvent.click(screen.getByRole('button', { name: 'Listen' }))
  expect((await screen.findByRole('alert')).textContent).toContain('Speech service busy.')

  // Retry succeeds, then simulate a play() promise rejection.
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await screen.findByRole('button', { name: 'Pause' })
  audioInstances[0]!.playImpl = () => Promise.reject(Error('Blocked'))
  fireEvent.click(screen.getByRole('button', { name: 'Play at 0.75x speed' }))
  expect((await screen.findByRole('alert')).textContent).toContain('Audio playback failed.')
  expect(revoke).toHaveBeenCalledWith('blob:test-audio-1')

  // Retry regenerates audio and plays cleanly at the previously requested 0.75x speed.
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await screen.findByRole('button', { name: 'Pause' })
  expect(createSpeech).toHaveBeenCalledTimes(3)
  expect(audioInstances[1]!.playbackRate).toBe(0.75)
  expect(screen.queryByRole('alert')).toBeNull()
})

it('stops previous audio, resets state, and revokes URL when new feedback arrives', async () => {
  vi.mocked(createSpeech).mockResolvedValue(new Blob(['audio'], { type: 'audio/wav' }))
  const view = render(<LearningActions text={text} language={language} />)

  fireEvent.click(screen.getByRole('button', { name: 'Listen' }))
  await screen.findByRole('button', { name: 'Pause' })
  const firstAudio = audioInstances[0]!

  view.rerender(<LearningActions text="She went to the market yesterday." language={language} />)
  expect(firstAudio.pause).toHaveBeenCalled()
  expect(firstAudio.removeAttribute).toHaveBeenCalledWith('src')
  expect(revoke).toHaveBeenCalledWith('blob:test-audio-1')
  expect(screen.getByRole('button', { name: 'Listen' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
})

it('keeps feedback intact on translation failures and allows a manual retry', async () => {
  vi.mocked(translateSentence)
    .mockRejectedValueOnce(Error('Translation is busy.'))
    .mockResolvedValueOnce({ original_text: text, translated_text: 'Native fixture', explanation_language: 'ta' })
  render(<LearningActions text={text} language={language} />)
  fireEvent.click(screen.getByRole('button', { name: 'Meaning in Tamil' }))
  expect((await screen.findByRole('alert')).textContent).toContain('busy')
  fireEvent.click(screen.getByRole('button', { name: 'Meaning in Tamil' }))
  await screen.findByText('Native fixture')
  expect(screen.queryByRole('alert')).toBeNull()
})

it('ignores a cancelled late result and permits a new request', async () => {
  let finish!: (result: Awaited<ReturnType<typeof translateSentence>>) => void
  vi.mocked(translateSentence).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  vi.mocked(translateSentence).mockResolvedValueOnce({ original_text: text, translated_text: 'New result', explanation_language: 'ta' })
  render(<LearningActions text={text} language={language} />)
  fireEvent.click(screen.getByRole('button', { name: 'Meaning in Tamil' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel learning tools' }))
  fireEvent.click(screen.getByRole('button', { name: 'Meaning in Tamil' }))
  await screen.findByText('New result')
  await act(async () => finish({ original_text: text, translated_text: 'Old result', explanation_language: 'ta' }))
  expect(screen.queryByText('Old result')).toBeNull()
  expect(screen.getByText('New result')).toBeTruthy()
})

it('separates Listen, Slow, and Meaning labels cleanly in the DOM', () => {
  render(<LearningActions text={text} language={language} />)
  const group = screen.getByRole('group', { name: 'Listen and understand' })
  expect(group.textContent).not.toContain('ListenSlow')
  expect(group.textContent).not.toContain('SlowMeaning')
  expect(group.textContent?.trim()).toBe('Listen Slow Meaning in Tamil')
})

it('does not silently truncate text beyond provider limits', () => {
  render(<LearningActions text={'A'.repeat(2501)} language={language} />)
  expect((screen.getByRole('button', { name: 'Meaning in Tamil' }) as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByRole('button', { name: 'Listen' }) as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByRole('button', { name: 'Play at 0.75x speed' }) as HTMLButtonElement).disabled).toBe(true)
})
