import { useEffect, useRef, useState } from 'react'
import { transcribeAudio } from '../../lib/api'

export const MAX_RECORDING_SECONDS = 30
export const MAX_RECORDING_BYTES = 10 * 1024 * 1024
// Leave room for encoder/timer scheduling while staying inside the backend limit.
const AUTO_STOP_MS = MAX_RECORDING_SECONDS * 1000 - 250
const FORMATS = [
  'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg',
  'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/aac', 'audio/mpeg', 'audio/wav',
]
const EXTENSIONS: Record<string, string> = {
  'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a',
  'audio/aac': 'aac', 'audio/mpeg': 'mp3', 'audio/wav': 'wav',
}

export type VoiceStatus = 'idle' | 'requesting' | 'recording' | 'transcribing' | 'ready' | 'error' | 'cancelled'
interface VoiceState { status: VoiceStatus; elapsedSeconds: number; transcript: string; message: string }
interface Session {
  recorder: MediaRecorder | null
  stream: MediaStream | null
  chunks: Blob[]
  bytes: number
  startedAt: number
  stoppedAt: number
  stopping: boolean
  interval: number | null
  deadline: number | null
  controller: AbortController | null
  removeTrackListeners: (() => void)[]
}
const initialState: VoiceState = { status: 'idle', elapsedSeconds: 0, transcript: '', message: '' }

function clearTimers(session: Session) {
  if (session.interval !== null) window.clearInterval(session.interval)
  if (session.deadline !== null) window.clearTimeout(session.deadline)
  session.interval = null; session.deadline = null
}
function releaseStream(session: Session) {
  session.removeTrackListeners.forEach(remove => remove())
  session.removeTrackListeners = []
  session.stream?.getTracks().forEach(track => { try { track.stop() } catch { /* Continue releasing other tracks. */ } })
  session.stream = null
}
function detachRecorder(session: Session) {
  if (session.recorder) {
    session.recorder.ondataavailable = null
    session.recorder.onstop = null
    session.recorder.onerror = null
  }
}
function dispose(session: Session) {
  clearTimers(session)
  detachRecorder(session)
  try { if (session.recorder?.state !== 'inactive') session.recorder?.stop() } catch { /* Recorder may already be stopped. */ }
  releaseStream(session)
  session.controller?.abort()
  session.chunks = []
}

export function useVoiceRecorder() {
  const [state, setState] = useState<VoiceState>(initialState)
  const [permissionPending, setPermissionPending] = useState(false)
  const pendingPermission = useRef(false)
  const active = useRef<Session | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      const session = active.current; active.current = null
      if (session) dispose(session)
    }
  }, [])

  function fail(session: Session, message: string) {
    if (active.current !== session) return
    active.current = null; dispose(session)
    if (mounted.current) setState(current => ({ ...current, status: 'error', transcript: '', message }))
  }

  async function finish(session: Session, mimeType: string) {
    if (active.current !== session) return
    clearTimers(session); detachRecorder(session); releaseStream(session)
    if (!session.stopping) { fail(session, 'The microphone stopped unexpectedly. Please record again.'); return }
    if (session.stoppedAt - session.startedAt > MAX_RECORDING_SECONDS * 1000) {
      fail(session, 'The recording exceeded 30 seconds. Please try a shorter sentence.'); return
    }
    const audio = new Blob(session.chunks, { type: mimeType })
    session.chunks = []
    if (!audio.size) { fail(session, 'The recording was empty. Please record again.'); return }
    if (audio.size > MAX_RECORDING_BYTES) { fail(session, 'The recording is too large. Keep it under 10 MB.'); return }
    const controller = new AbortController(); session.controller = controller
    try {
      const result = await transcribeAudio(audio, `recording.${EXTENSIONS[mimeType.split(';')[0]!]}`, controller.signal)
      if (active.current !== session || !mounted.current || controller.signal.aborted) return
      active.current = null
      setState(current => ({ ...current, status: 'ready', transcript: result.transcript, message: '' }))
    } catch (error) {
      if (!controller.signal.aborted) fail(session, error instanceof Error ? error.message : 'Transcription failed. Please record again.')
    }
  }

  function stop() {
    const session = active.current
    if (!session?.recorder || session.stopping || session.recorder.state !== 'recording') return
    session.stopping = true; session.stoppedAt = Date.now()
    clearTimers(session)
    if (mounted.current) setState(current => ({ ...current, status: 'transcribing', elapsedSeconds: Math.min(MAX_RECORDING_SECONDS, Math.ceil((session.stoppedAt - session.startedAt) / 1000)) }))
    // MediaRecorder emits its final dataavailable before stop; wait for onstop
    // before creating the upload, but release microphone tracks immediately.
    try { session.recorder.stop() } catch { fail(session, 'The recording could not be stopped. Please try again.') }
    releaseStream(session)
  }

  async function start() {
    if (active.current || pendingPermission.current || !mounted.current) return
    let mimeType: string | undefined
    try {
      if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
        mimeType = FORMATS.find(type => MediaRecorder.isTypeSupported(type))
      }
    } catch { /* Treat unavailable browser recording capabilities as unsupported. */ }
    if (!navigator.mediaDevices?.getUserMedia || !mimeType) {
      setState({ ...initialState, status: 'error', message: 'Voice recording is not supported here. Use HTTPS or localhost with a compatible browser, or keep typing.' }); return
    }
    const session: Session = { recorder: null, stream: null, chunks: [], bytes: 0, startedAt: 0, stoppedAt: 0, stopping: false, interval: null, deadline: null, controller: null, removeTrackListeners: [] }
    active.current = session; pendingPermission.current = true
    setPermissionPending(true); setState({ ...initialState, status: 'requesting' })
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (active.current !== session || !mounted.current) {
        stream.getTracks().forEach(track => { try { track.stop() } catch { /* Release every late track. */ } }); return
      }
      session.stream = stream
      const recorder = new MediaRecorder(stream, { mimeType })
      session.recorder = recorder
      const actualMimeType = (recorder.mimeType || mimeType).toLowerCase()
      if (!EXTENSIONS[actualMimeType.split(';')[0]!]) { fail(session, 'This browser produced an unsupported recording format. Please try another browser.'); return }
      recorder.ondataavailable = event => {
        if (active.current !== session || !event.data.size) return
        session.bytes += event.data.size
        if (session.bytes > MAX_RECORDING_BYTES) { fail(session, 'The recording is too large. Keep it under 10 MB.'); return }
        session.chunks.push(event.data)
      }
      recorder.onerror = () => fail(session, 'Recording failed. Check your microphone and try again.')
      recorder.onstop = () => { void finish(session, actualMimeType) }
      stream.getTracks().forEach(track => {
        const ended = () => fail(session, 'The microphone disconnected. Please record again.')
        track.addEventListener('ended', ended)
        session.removeTrackListeners.push(() => track.removeEventListener('ended', ended))
      })
      recorder.start(250)
      session.startedAt = Date.now()
      setState({ ...initialState, status: 'recording' })
      session.interval = window.setInterval(() => {
        if (active.current === session) setState(current => ({ ...current, elapsedSeconds: Math.min(MAX_RECORDING_SECONDS, Math.floor((Date.now() - session.startedAt) / 1000)) }))
      }, 250)
      session.deadline = window.setTimeout(stop, AUTO_STOP_MS)
    } catch (error) {
      const name = error instanceof DOMException ? error.name : ''
      fail(session, name === 'NotAllowedError' || name === 'SecurityError'
        ? 'Microphone access was denied. Allow microphone access in your browser and try again, or keep typing.'
        : name === 'NotFoundError' ? 'No microphone was found. Connect a microphone or keep typing.'
          : 'The microphone could not be started. Check your device and try again.')
    } finally {
      pendingPermission.current = false
      if (mounted.current) setPermissionPending(false)
    }
  }

  function cancel() {
    const session = active.current; active.current = null
    if (session) dispose(session)
    setState({ ...initialState, status: 'cancelled', message: 'Recording cancelled. Your typed text has been kept.' })
  }
  function reset() { cancel(); setState(initialState) }
  function editTranscript(transcript: string) { setState(current => current.status === 'ready' ? { ...current, transcript } : current) }
  const busy = state.status === 'requesting' || state.status === 'recording' || state.status === 'transcribing'
  return { ...state, busy, permissionPending, start, stop, cancel, reset, editTranscript, isBusy: () => active.current !== null }
}

export type VoiceRecorderController = ReturnType<typeof useVoiceRecorder>
