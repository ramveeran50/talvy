import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Gauge, Languages, LoaderCircle, Pause, Play } from 'lucide-react'
import { Button } from '../../components/Button'
import { createSpeech, translateSentence } from '../../lib/api'
import type { Language } from './types'

const PLAYBACK_ERROR = 'Audio playback failed. Please try again.'

/** Mounted per feedback result: cancellation/unmount cannot publish stale data. */
export function LearningActions({ text, language }: { text: string; language: Language }) {
  const id = useId()
  const [translation, setTranslation] = useState('')
  const [audioError, setAudioError] = useState('')
  const [translationError, setTranslationError] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [translating, setTranslating] = useState(false)
  const speechRequest = useRef<AbortController | null>(null)
  const meaningRequest = useRef<AbortController | null>(null)
  const audioUrl = useRef('')
  const audioElement = useRef<HTMLAudioElement | null>(null)
  const lastRate = useRef<number>(1)
  const mounted = useRef(true)

  const cleanupAudio = useCallback(() => {
    speechRequest.current?.abort()
    speechRequest.current = null
    const current = audioElement.current
    if (current) {
      audioElement.current = null
      current.onplay = null
      current.onpause = null
      current.onended = null
      current.onerror = null
      current.pause()
      current.currentTime = 0
      current.removeAttribute('src')
      current.load?.()
    }
    if (audioUrl.current) {
      URL.revokeObjectURL(audioUrl.current)
      audioUrl.current = ''
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      cleanupAudio()
      meaningRequest.current?.abort()
      meaningRequest.current = null
    }
  }, [cleanupAudio])

  // Stop previous audio and reset playback state if feedback text or language changes.
  useEffect(() => {
    return () => {
      cleanupAudio()
      meaningRequest.current?.abort()
      meaningRequest.current = null
    }
  }, [text, language.id, cleanupAudio])

  useEffect(() => {
    setSpeaking(false)
    setPlaying(false)
    setAudioError('')
    setTranslation('')
    setTranslationError('')
    setTranslating(false)
    lastRate.current = 1
  }, [text, language.id])

  function cancel() {
    speechRequest.current?.abort()
    speechRequest.current = null
    meaningRequest.current?.abort()
    meaningRequest.current = null
    setSpeaking(false)
    setTranslating(false)
  }

  function handlePlaybackFailure(el: HTMLAudioElement) {
    if (audioElement.current !== el) return
    cleanupAudio()
    if (mounted.current) {
      setPlaying(false)
      setAudioError(PLAYBACK_ERROR)
    }
  }

  function attachAudio(url: string): HTMLAudioElement {
    const el = new Audio(url)
    el.onplay = () => {
      if (audioElement.current === el && mounted.current) {
        setPlaying(true)
        setAudioError('')
      }
    }
    el.onpause = () => {
      if (audioElement.current === el && mounted.current) setPlaying(false)
    }
    el.onended = () => {
      if (audioElement.current === el && mounted.current) {
        el.currentTime = 0
        setPlaying(false)
      }
    }
    el.onerror = () => handlePlaybackFailure(el)
    audioElement.current = el
    audioUrl.current = url
    return el
  }

  async function startPlayback(el: HTMLAudioElement, rate: number, restart: boolean) {
    if (audioElement.current !== el) return
    try {
      if (restart || el.ended) el.currentTime = 0
      el.playbackRate = rate
      setAudioError('')
      const promise = el.play()
      if (promise !== undefined) await promise
    } catch (error) {
      if (audioElement.current !== el) return
      if (error instanceof DOMException && error.name === 'AbortError') {
        if (mounted.current) setPlaying(false)
        return
      }
      handlePlaybackFailure(el)
    }
  }

  async function generateAndPlay(rate: number, restart: boolean) {
    if (speechRequest.current || text.length > 2500) return
    lastRate.current = rate
    if (audioElement.current) {
      await startPlayback(audioElement.current, rate, restart)
      return
    }
    const controller = new AbortController()
    speechRequest.current = controller
    setSpeaking(true)
    setAudioError('')
    try {
      const blob = await createSpeech(text, controller.signal)
      if (controller.signal.aborted || !mounted.current) return
      const url = URL.createObjectURL(blob)
      const el = attachAudio(url)
      await startPlayback(el, rate, true)
    } catch (error) {
      if (!controller.signal.aborted && mounted.current) {
        setAudioError(error instanceof Error ? error.message : 'Audio is unavailable. Please try again.')
      }
    } finally {
      if (speechRequest.current === controller) {
        speechRequest.current = null
        if (mounted.current) setSpeaking(false)
      }
    }
  }

  async function onListen() {
    if (playing && audioElement.current) {
      audioElement.current.pause()
      return
    }
    await generateAndPlay(1, false)
  }

  async function onSlow() {
    await generateAndPlay(0.75, true)
  }

  async function onRetry() {
    cleanupAudio()
    setPlaying(false)
    setAudioError('')
    await generateAndPlay(lastRate.current, true)
  }

  async function meaning() {
    if (meaningRequest.current) return
    const controller = new AbortController()
    meaningRequest.current = controller
    setTranslating(true)
    setTranslationError('')
    try {
      const result = await translateSentence(text, language.id, controller.signal)
      if (!controller.signal.aborted && mounted.current) setTranslation(result.translated_text)
    } catch (error) {
      if (!controller.signal.aborted && mounted.current) {
        setTranslationError(error instanceof Error ? error.message : 'Translation is unavailable. Please try again.')
      }
    } finally {
      if (meaningRequest.current === controller) {
        meaningRequest.current = null
        if (mounted.current) setTranslating(false)
      }
    }
  }

  const audioOverLimit = text.length > 2500
  return <div className="practice-result-block practice-learning-actions">
    <h3>Listen and understand</h3>
    <div className="practice-learning-buttons" role="group" aria-label="Listen and understand">
      <Button
        variant="secondary"
        aria-label={speaking ? 'Preparing audio…' : playing ? 'Pause' : 'Listen'}
        aria-pressed={playing}
        onClick={onListen}
        disabled={speaking || audioOverLimit}
        aria-describedby={audioOverLimit ? `${id}-audio-reason` : undefined}
      >
        {speaking ? <LoaderCircle className="practice-spinner" size={16} aria-hidden="true" /> : playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
        <span>{speaking ? 'Preparing…' : playing ? 'Pause' : 'Listen'}</span>
      </Button>{' '}
      <Button
        variant="secondary"
        aria-label="Play at 0.75x speed"
        onClick={onSlow}
        disabled={speaking || audioOverLimit}
      >
        <Gauge size={16} aria-hidden="true" />
        <span>Slow</span>
      </Button>{' '}
      <Button
        variant="secondary"
        onClick={meaning}
        disabled={translating || !!translation || text.length > 1000}
        aria-describedby={`${id}-meaning-reason`}
      >
        <Languages size={16} aria-hidden="true" />
        <span>{translating ? 'Translating…' : `Meaning in ${language.english_name}`}</span>
      </Button>
      {(speaking || translating) && <>{' '}<Button variant="tertiary" onClick={cancel}>Cancel learning tools</Button></>}
    </div>
    {audioOverLimit && <p id={`${id}-audio-reason`} className="practice-action-reason">Audio supports up to 2,500 characters.</p>}
    <p id={`${id}-meaning-reason`} className="practice-action-reason">{translating ? 'Preparing your sentence meaning.' : translation ? 'Meaning is ready below.' : text.length > 1000 ? 'Meaning supports up to 1,000 characters.' : ''}</p>
    {text.length > 1000 && <p className="practice-ai-note">Meaning is available for sentences up to 1,000 characters. English audio supports up to 2,500 characters.</p>}
    {audioError && <div className="practice-audio-error" role="alert"><p>{audioError}</p><Button variant="secondary" onClick={onRetry} disabled={speaking || audioOverLimit}>Retry</Button></div>}
    {translation && <div className="practice-result-block"><h3>Sentence meaning · {language.english_name}</h3><p lang={language.id} className="native-explanation">{translation}</p><p className="practice-ai-note">A translation of your corrected sentence, separate from the grammar explanation.</p></div>}
    {translationError && <p role="alert">{translationError}</p>}
  </div>
}
