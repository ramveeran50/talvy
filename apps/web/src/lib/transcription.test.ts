import { afterEach, expect, it, vi } from 'vitest'
import { transcribeAudio } from './api'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('uploads multipart audio using the backend file field and returns only the transcript', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ transcript: 'Hello there.', request_id: 'not-for-ui' })))
  vi.stubGlobal('fetch', fetcher)
  expect(await transcribeAudio(new Blob(['audio'], { type: 'audio/webm' }), 'recording.webm')).toEqual({ transcript: 'Hello there.' })
  const [url, options] = fetcher.mock.calls[0]!
  expect(url).toMatch(/\/api\/transcriptions$/)
  expect(options.method).toBe('POST')
  expect(options.headers).toBeUndefined()
  const file = options.body.get('file') as File
  expect(file.name).toBe('recording.webm')
  expect(file.type).toBe('audio/webm')
  expect(file.size).toBe(5)
})

it.each([{}, { transcript: '' }, { transcript: '  ' }, { transcript: 123 }])('rejects invalid or empty transcripts: %j', async data => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(data))))
  await expect(transcribeAudio(new Blob(['audio']), 'recording.webm')).rejects.toThrow('No speech was recognised')
})

it.each([400, 413, 415, 422, 429, 502, 503, 504])('handles %s without exposing provider response bodies', async status => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('private provider response', { status })))
  await expect(transcribeAudio(new Blob(['audio']), 'recording.webm')).rejects.not.toThrow('private')
})

it.each([0, 10 * 1024 * 1024 + 1])('rejects invalid upload size %s without requesting the backend', async size => {
  const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher)
  await expect(transcribeAudio(new Blob([new Uint8Array(size)]), 'recording.webm')).rejects.toThrow()
  expect(fetcher).not.toHaveBeenCalled()
})

it('propagates cancellation to the upload request', async () => {
  const fetcher = vi.fn((_url: string, options: RequestInit) => new Promise((_resolve, reject) => {
    options.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
  }))
  vi.stubGlobal('fetch', fetcher)
  const controller = new AbortController()
  const pending = transcribeAudio(new Blob(['audio']), 'recording.webm', controller.signal)
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(fetcher.mock.calls[0]![1].signal!.aborted).toBe(true)
})

it('bounds a stalled upload with the existing API timeout', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn((_url: string, options: RequestInit) => new Promise((_resolve, reject) => {
    options.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
  })))
  const pending = transcribeAudio(new Blob(['audio']), 'recording.webm')
  const assertion = expect(pending).rejects.toThrow('timed out')
  await vi.advanceTimersByTimeAsync(60000)
  await assertion
  expect(vi.getTimerCount()).toBe(0)
})
