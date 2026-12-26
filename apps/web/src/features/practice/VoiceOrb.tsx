import { LoaderCircle, Mic, Square, X } from 'lucide-react'
import { useId } from 'react'
import { Button } from '../../components/Button'
import type { VoiceRecorderController } from './useVoiceRecorder'

interface Props { voice: VoiceRecorderController; disabled: boolean; hasExistingText: boolean; onConfirm: () => void }

export function VoiceOrb({ voice, disabled, hasExistingText, onConfirm }: Props) {
  const id = useId()
  const recording = voice.status === 'recording'
  const waiting = voice.status === 'requesting' || voice.status === 'transcribing'
  const status = recording ? `Recording ${voice.elapsedSeconds}s / 30s`
    : voice.status === 'requesting' ? 'Waiting for microphone permission…'
      : voice.status === 'transcribing' ? 'Transcribing your recording…' : ''
  return <>
    <div className="voice-controls">
      <button type="button" className={`voice-orb${recording ? ' voice-orb-recording' : ''}`} disabled={disabled || waiting || voice.permissionPending}
        aria-label={recording ? 'Stop recording' : 'Record English with microphone'} aria-describedby={`${id}-help`}
        onClick={() => recording ? voice.stop() : void voice.start()}>
        {waiting ? <LoaderCircle className="practice-spinner" size={20} aria-hidden="true" /> : recording ? <Square size={17} fill="currentColor" aria-hidden="true" /> : <Mic size={21} aria-hidden="true" />}
      </button>
      {recording && <span className="voice-wave" aria-hidden="true"><i /><i /><i /><i /></span>}
      {voice.busy && <button className="voice-cancel" type="button" onClick={voice.cancel}><X size={16} aria-hidden="true" /> Cancel recording</button>}
    </div>
    <div className="voice-details">
      <p id={`${id}-help`} className="voice-help">Record up to 30 seconds. Pause audio playback before recording. Audio is sent to Sarvam AI for transcription.</p>
      {(status || voice.status === 'ready' || voice.status === 'cancelled') && <p role="status" aria-live="polite" className="voice-status">{status || (voice.status === 'ready' ? 'Transcript ready. Review it before using it.' : voice.message)}</p>}
      {voice.status === 'error' && <p role="alert" className="voice-error">{voice.message} Your typed text has been kept.</p>}
      {voice.permissionPending && voice.status === 'cancelled' && <p className="voice-help">Dismiss the browser permission prompt before recording again.</p>}
      {voice.status === 'ready' && <div className="voice-preview">
        <label htmlFor={`${id}-transcript`}>Review your transcript</label>
        <textarea id={`${id}-transcript`} lang="en" rows={3} value={voice.transcript} onChange={event => voice.editTranscript(event.target.value)} aria-describedby={`${id}-preview-help`} />
        <p id={`${id}-preview-help`} className="voice-help">{voice.transcript.length}/2000 characters. Edit any recognition mistakes. Using this transcript does not submit it for feedback.</p>
        <div className="voice-preview-actions"><Button disabled={disabled || !voice.transcript.trim() || voice.transcript.length > 2000} onClick={onConfirm}>{hasExistingText ? 'Replace existing text with transcript' : 'Use transcript'}</Button><Button variant="tertiary" onClick={voice.reset}>Discard transcript</Button></div>
      </div>}
    </div>
  </>
}
