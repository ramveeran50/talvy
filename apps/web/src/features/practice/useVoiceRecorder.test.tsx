import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { transcribeAudio } from '../../lib/api'
import { MAX_RECORDING_BYTES, useVoiceRecorder } from './useVoiceRecorder'
import { installRecordingBrowser, TestRecorder } from './voiceRecorder.test-utils'

vi.mock('../../lib/api', () => ({ transcribeAudio: vi.fn() }))
let browser: ReturnType<typeof installRecordingBrowser>
beforeEach(() => {
  browser = installRecordingBrowser()
  vi.mocked(transcribeAudio).mockReset().mockResolvedValue({ transcript: 'I enjoy learning English.' })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

describe('voice recorder lifecycle', () => {
  it('starts only one session and uploads final data after stopping and releasing the microphone', async () => {
    const { result } = renderHook(useVoiceRecorder)
    await act(async () => { await Promise.all([result.current.start(), result.current.start()]) })
    expect(browser.getUserMedia).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('recording')
    expect(browser.recorder().start).toHaveBeenCalledWith(250)
    act(() => result.current.stop())
    expect(browser.track.stop).toHaveBeenCalledTimes(1)
    expect(transcribeAudio).not.toHaveBeenCalled()
    await act(async () => {})
    expect(result.current.status).toBe('ready')
    expect(result.current.transcript).toBe('I enjoy learning English.')
    expect(transcribeAudio).toHaveBeenCalledWith(expect.any(Blob), 'recording.webm', expect.any(AbortSignal))
    expect(browser.recorder().onstop).toBeNull()
    expect(browser.recorder().ondataavailable).toBeNull()
  })

  it('reports permission denial safely', async () => {
    browser.getUserMedia.mockRejectedValue(new DOMException('private browser details', 'NotAllowedError'))
    const { result } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    expect(result.current.status).toBe('error')
    expect(result.current.message).toContain('denied')
    expect(result.current.message).not.toContain('private')
    expect(transcribeAudio).not.toHaveBeenCalled()
  })

  it('handles unsupported MediaRecorder without asking for permission', async () => {
    vi.stubGlobal('MediaRecorder', undefined)
    const { result } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    expect(result.current.message).toContain('not supported')
    expect(browser.getUserMedia).not.toHaveBeenCalled()
  })

  it('selects MP4 and a matching m4a filename when WebM is unsupported', async () => {
    TestRecorder.isTypeSupported.mockImplementation(type => type === 'audio/mp4')
    const { result } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    await act(async () => result.current.stop())
    expect(transcribeAudio).toHaveBeenCalledWith(expect.objectContaining({ type: 'audio/mp4' }), 'recording.m4a', expect.any(AbortSignal))
  })

  it('rejects an empty recording without uploading', async () => {
    const { result } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    browser.recorder().finalData = new Blob([])
    await act(async () => result.current.stop())
    expect(result.current.message).toContain('empty')
    expect(transcribeAudio).not.toHaveBeenCalled()
  })

  it('automatically stops within 30 seconds and uploads only once', async () => {
    vi.useFakeTimers()
    const { result } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    await act(async () => { await vi.advanceTimersByTimeAsync(30000) })
    expect(browser.recorder().stop).toHaveBeenCalledTimes(1)
    expect(browser.track.stop).toHaveBeenCalledTimes(1)
    expect(result.current.elapsedSeconds).toBe(30)
    expect(transcribeAudio).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('rejects an overlong recording after timer suspension', async () => {
    vi.useFakeTimers()
    const { result } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    vi.setSystemTime(Date.now() + 31000)
    await act(async () => result.current.stop())
    expect(result.current.message).toContain('exceeded 30 seconds')
    expect(transcribeAudio).not.toHaveBeenCalled()
  })

  it('stops and rejects recordings over 10 MB before upload', async () => {
    const { result } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    act(() => browser.recorder().emit(new Blob([new Uint8Array(MAX_RECORDING_BYTES + 1)])))
    await act(async () => {})
    expect(result.current.message).toContain('10 MB')
    expect(browser.track.stop).toHaveBeenCalledTimes(1)
    expect(transcribeAudio).not.toHaveBeenCalled()
  })

  it('cancels recording without uploading or accepting final events', async () => {
    const { result } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    await act(async () => result.current.cancel())
    expect(result.current.status).toBe('cancelled')
    expect(browser.track.stop).toHaveBeenCalledTimes(1)
    expect(browser.recorder().onstop).toBeNull()
    expect(transcribeAudio).not.toHaveBeenCalled()
  })

  it('aborts transcription and ignores a late response', async () => {
    let complete!: (value: { transcript: string }) => void
    vi.mocked(transcribeAudio).mockReturnValue(new Promise(resolve => { complete = resolve }))
    const { result } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    await act(async () => result.current.stop())
    expect(result.current.status).toBe('transcribing')
    const signal = vi.mocked(transcribeAudio).mock.calls[0]![2]!
    act(() => result.current.cancel())
    expect(signal.aborted).toBe(true)
    await act(async () => complete({ transcript: 'Late response' }))
    expect(result.current.status).toBe('cancelled')
    expect(result.current.transcript).toBe('')
  })

  it('reports provider failures and allows a fresh recording', async () => {
    vi.mocked(transcribeAudio).mockRejectedValueOnce(new Error('Transcription took too long.'))
    const { result } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    await act(async () => result.current.stop())
    expect(result.current.status).toBe('error')
    expect(result.current.message).toContain('too long')
    await act(() => result.current.start())
    expect(result.current.status).toBe('recording')
  })

  it('releases a permission result arriving after cancellation and prevents duplicate prompts', async () => {
    let allow!: (value: MediaStream) => void
    browser.getUserMedia.mockReturnValue(new Promise(resolve => { allow = resolve }))
    const { result } = renderHook(useVoiceRecorder)
    let pending!: Promise<void>
    act(() => { pending = result.current.start() })
    expect(result.current.status).toBe('requesting')
    act(() => result.current.cancel())
    await act(() => result.current.start())
    expect(browser.getUserMedia).toHaveBeenCalledTimes(1)
    await act(async () => { allow(browser.stream); await pending })
    expect(browser.track.stop).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('cancelled')
  })

  it('cleans up recording tracks, timers and handlers on unmount', async () => {
    vi.useFakeTimers()
    const { result, unmount } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    unmount()
    expect(browser.track.stop).toHaveBeenCalledTimes(1)
    expect(browser.recorder().onerror).toBeNull()
    expect(browser.recorder().onstop).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('aborts transcription on unmount', async () => {
    vi.mocked(transcribeAudio).mockReturnValue(new Promise(() => {}))
    const { result, unmount } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    await act(async () => result.current.stop())
    const signal = vi.mocked(transcribeAudio).mock.calls[0]![2]!
    unmount()
    expect(signal.aborted).toBe(true)
  })

  it('releases a permission result arriving after unmount', async () => {
    let allow!: (value: MediaStream) => void
    browser.getUserMedia.mockReturnValue(new Promise(resolve => { allow = resolve }))
    const { result, unmount } = renderHook(useVoiceRecorder)
    let pending!: Promise<void>
    act(() => { pending = result.current.start() })
    unmount()
    await act(async () => { allow(browser.stream); await pending })
    expect(browser.track.stop).toHaveBeenCalledTimes(1)
    expect(TestRecorder.instances).toHaveLength(0)
  })

  it('cleans up after microphone disconnection', async () => {
    const { result } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    act(() => browser.track.dispatchEvent(new Event('ended')))
    expect(result.current.message).toContain('disconnected')
    expect(browser.track.stop).toHaveBeenCalledTimes(1)
    expect(transcribeAudio).not.toHaveBeenCalled()
  })

  it('releases the microphone after an encoder failure', async () => {
    const { result } = renderHook(useVoiceRecorder)
    await act(() => result.current.start())
    act(() => browser.recorder().onerror?.())
    expect(result.current.status).toBe('error')
    expect(browser.track.stop).toHaveBeenCalledTimes(1)
    expect(browser.recorder().ondataavailable).toBeNull()
    expect(transcribeAudio).not.toHaveBeenCalled()
  })
})
