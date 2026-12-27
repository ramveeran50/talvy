import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSpeech, getLanguages, parseDocument, PracticeInputError, reviewText, translateSentence } from './api'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })
const feedback = { original_text: 'Hello.', corrected_english: 'Hello.', is_correct: true, mistakes: [], explanation: 'வணக்கம்', explanation_language: 'ta', natural_english: 'Hello!', tutor_reply_english: 'Hello there.' }

it('sends only text and language to the backend, without provider credentials', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(feedback)))
  vi.stubGlobal('fetch', fetchMock)
  expect(await reviewText('Hello.', 'ta')).toEqual(feedback)
  const [url, options] = fetchMock.mock.calls[0]!
  expect(url).toMatch(/\/api\/tutor$/)
  expect(options.headers).toEqual({ 'Content-Type': 'application/json' })
  expect(JSON.parse(options.body)).toEqual({ text: 'Hello.', explanation_language: 'ta' })
})

describe('safe HTTP errors', () => {
  it.each([422, 429, 502, 503, 504, 500])('maps %s without displaying the raw response', async status => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('PRIVATE_PROVIDER_BODY', { status })))
    await expect(reviewText('Hello.', 'ta')).rejects.toThrow()
    try { await reviewText('Hello.', 'ta') } catch (error) { expect(String(error)).not.toContain('PRIVATE_PROVIDER_BODY') }
  })
})

it('rejects invalid language metadata', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify([{ id: 'ta' }]))))
  await expect(getLanguages()).rejects.toThrow('language list')
})

it('rejects mismatched or contradictory feedback', async () => {
  for (const changed of [{ explanation_language: 'hi' }, { original_text: 'Different.' }, { corrected_english: 'Different.' }, { is_correct: false }, { mistakes: [{}] }]) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...feedback, ...changed }))))
    await expect(reviewText('Hello.', 'ta')).rejects.toThrow('inconsistent feedback')
  }
})

it('handles a network failure', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network failed')))
  await expect(getLanguages()).rejects.toThrow('Cannot reach the backend')
})

it('aborts a request after the client deadline', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn((_url, options: RequestInit) => new Promise((_resolve, reject) => {
    options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
  })))
  const result = getLanguages()
  const assertion = expect(result).rejects.toThrow('timed out')
  await vi.advanceTimersByTimeAsync(60000)
  await assertion
})

it('reads structured input codes without exposing raw server messages', async () => {
  const native = 'நீங்கள் உள்ளிட்டதைப் புரிந்துகொள்ள முடியவில்லை. சரியான ஆங்கில வார்த்தை அல்லது வாக்கியத்தை உள்ளிடுங்கள்.'
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: [{ code: 'unintelligible_input', msg: 'PRIVATE_SERVER_MESSAGE', localized_message: native, explanation_language: 'ta' }] }), { status: 422 })))
  try {
    await reviewText('fgheduhed', 'ta')
    throw Error('Expected validation failure')
  } catch (error) {
    expect(error).toBeInstanceOf(PracticeInputError)
    const issue = error as PracticeInputError
    expect(issue.code).toBe('unintelligible_input')
    expect(issue.message).toBe("That doesn't look like a meaningful English word or sentence.")
    expect(issue.localizedMessage).toBe(native)
    expect(issue.language).toBe('ta')
    expect(issue.message).not.toContain('PRIVATE_SERVER_MESSAGE')
  }
})

it('does not silently show Tamil guidance for a different selected language', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: [{ code: 'english_input_required', localized_message: 'PRIVATE_WRONG_LANGUAGE', explanation_language: 'ta' }] }), { status: 422 })))
  try { await reviewText('ગુજરાતી', 'gu') } catch (error) {
    expect(error).toBeInstanceOf(PracticeInputError)
    expect((error as PracticeInputError).localizedMessage).toBeUndefined()
    expect((error as PracticeInputError).message).not.toContain('PRIVATE_WRONG_LANGUAGE')
  }
})

it('ignores unknown input codes and arbitrary response fields', async () => {
  for (const code of ['__proto__', 'unknown_private_code']) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: [{ code, msg: 'PRIVATE_BODY', localized_message: 'PRIVATE_BODY', explanation_language: 'ta' }] }), { status: 422 })))
    await expect(reviewText('Hello.', 'ta')).rejects.toThrow('Check your text')
  }
})

it('sends English speech to the backend and requires actual audio', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array([82, 73, 70, 70]), { headers: { 'Content-Type': 'audio/wav' } }))
  vi.stubGlobal('fetch', fetchMock)
  expect((await createSpeech('Hello.')).size).toBe(4)
  expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ text: 'Hello.' })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { headers: { 'Content-Type': 'application/json' } })))
  await expect(createSpeech('Hello.')).rejects.toThrow('Audio could not be read')
})

it.each(['ta', 'hi', 'te', 'kn', 'ml', 'bn', 'mr', 'gu', 'pa', 'or'])('preserves %s in translation requests and responses', async language => {
  const translated = { original_text: 'Hello.', translated_text: 'Mock native content', explanation_language: language }
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(translated)))
  vi.stubGlobal('fetch', fetchMock)
  expect(await translateSentence('Hello.', language)).toEqual(translated)
  expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ text: 'Hello.', explanation_language: language })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...translated, explanation_language: 'unrequested' }))))
  await expect(translateSentence('Hello.', language)).rejects.toThrow('selected language')
})

it.each(['/api/speech', '/api/translations'])('hides provider errors for %s', async path => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('PRIVATE_PROVIDER_BODY', { status: 502 })))
  await expect(path === '/api/speech' ? createSpeech('Hello.') : translateSentence('Hello.', 'ta')).rejects.toThrow('unavailable')
})

describe('parseDocument', () => {
  it('validates file extension, empty files, and 10 MB limit locally before fetching', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(parseDocument(new File(['hi'], 'notes.txt', { type: 'text/plain' }))).rejects.toThrow('Unsupported file type')
    await expect(parseDocument(new File([], 'empty.pdf', { type: 'application/pdf' }))).rejects.toThrow('empty')
    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' })
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 })
    await expect(parseDocument(big)).rejects.toThrow('10 MB')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns completed Document AI extraction without exposing raw job_id', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      job_id: 'opaque_handle_123',
      status: 'completed',
      page_count: 2,
      extracted_text: 'First passage.\n\nSecond passage.',
      segments: ['First passage.', 'Second passage.'],
    }))))
    const result = await parseDocument(new File(['%PDF-1.4'], 'lesson.pdf', { type: 'application/pdf' }))
    expect(result).toEqual({
      status: 'completed',
      page_count: 2,
      extracted_text: 'First passage.\n\nSecond passage.',
      segments: ['First passage.', 'Second passage.'],
    })
    expect('job_id' in result).toBe(false)
  })

  it('polls async pending/running jobs until completed and handles failed jobs', async () => {
    const stages: string[] = []
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ job_id: 'handle_abc', status: 'pending' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ job_id: 'handle_abc', status: 'running', segments: [] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        job_id: 'handle_abc',
        status: 'completed',
        page_count: 1,
        extracted_text: 'Polled English text.',
        segments: ['Polled English text.'],
      })))
    vi.stubGlobal('fetch', fetchMock)

    const result = await parseDocument(
      new File(['%PDF-1.4'], 'scan.pdf', { type: 'application/pdf' }),
      undefined,
      stage => stages.push(stage),
      1,
    )
    expect(stages).toEqual(['uploading', 'polling'])
    expect(result.extracted_text).toBe('Polled English text.')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(fetchMock.mock.calls[1]![0]).toMatch(/\/api\/documents\/handle_abc$/)

    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ job_id: 'handle_fail', status: 'pending' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ job_id: 'handle_fail', status: 'failed', segments: [] }))))
    await expect(parseDocument(new File(['%PDF-1.4'], 'bad.pdf', { type: 'application/pdf' }), undefined, undefined, 1)).rejects.toThrow('could not process')
  })

  it.each([403, 413, 415, 422, 429, 502, 503, 504])('maps %s Document AI errors safely', async status => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('SECRET_PROVIDER_DETAIL', { status })))
    try {
      await parseDocument(new File(['%PDF-1.4'], 'doc.pdf', { type: 'application/pdf' }))
      throw Error('Expected error')
    } catch (error) {
      expect(String(error)).not.toContain('SECRET_PROVIDER_DETAIL')
    }
  })
})
