import { ArrowUpRight, Check, Info, LoaderCircle, MessageSquareText, PenLine, RefreshCw, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { getLanguages, PracticeInputError, reviewText } from '../../lib/api'
import { Brand } from '../../components/Brand'
import { Button } from '../../components/Button'
import { PracticeLanguagePicker } from './PracticeLanguagePicker'
import { ThemeToggle } from '../../components/ThemeToggle'
import { TutorResult } from './TutorResult'
import { VoiceOrb } from './VoiceOrb'
import { DocumentUpload } from './DocumentUpload'
import { useVoiceRecorder } from './useVoiceRecorder'
import { useDocumentUpload } from './useDocumentUpload'
import { usePracticeViewport } from './usePracticeViewport'
import type { Language, TutorFeedback } from './types'
import './practice.css'

type ReviewState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'error'; message: string; localizedMessage?: string; language?: string } | { kind: 'success'; feedback: TutorFeedback }
const MAX_TEXT = 2000

export default function PracticePage() {
  const [languages, setLanguages] = useState<Language[]>([])
  const [languageId, setLanguageId] = useState('')
  const [languageError, setLanguageError] = useState('')
  const [languageAttempt, setLanguageAttempt] = useState(0)
  const [loadingLanguages, setLoadingLanguages] = useState(true)
  const [text, setText] = useState('')
  const [state, setState] = useState<ReviewState>({ kind: 'idle' })
  const activeRequest = useRef<AbortController | null>(null)
  const selectedLanguage = languages.find(language => language.id === languageId)
  const loading = state.kind === 'loading'
  const voice = useVoiceRecorder()
  const doc = useDocumentUpload()
  const root = useRef<HTMLDivElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const feedbackHeading = useRef<HTMLHeadingElement>(null)
  usePracticeViewport(root)

  useLayoutEffect(() => {
    function grow() {
      if (!textarea.current) return
      textarea.current.style.height = 'auto'
      textarea.current.style.height = `${textarea.current.scrollHeight}px`
    }
    grow(); window.addEventListener('resize', grow)
    return () => window.removeEventListener('resize', grow)
  }, [text])

  useEffect(() => {
    if (state.kind !== 'success') return
    textarea.current?.blur()
    feedbackHeading.current?.focus({ preventScroll: true })
    feedbackHeading.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' })
  }, [state.kind])

  useEffect(() => {
    const controller = new AbortController()
    setLoadingLanguages(true)
    setLanguageError('')
    getLanguages(controller.signal).then(data => {
      if (!controller.signal.aborted) { setLanguages(data); setLanguageId(data[0]!.id) }
    }).catch(error => {
      if (!controller.signal.aborted) setLanguageError(error instanceof Error ? error.message : 'Could not load languages.')
    }).finally(() => {
      if (!controller.signal.aborted) setLoadingLanguages(false)
    })
    return () => controller.abort()
  }, [languageAttempt])

  useEffect(() => () => activeRequest.current?.abort(), [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // The ref changes synchronously; state alone allows two submits before React renders.
    if (activeRequest.current || loading || voice.isBusy() || doc.busy) return
    if (!text.trim() || text.length > MAX_TEXT || !selectedLanguage) {
      setState({ kind: 'error', message: 'Enter an English word or sentence and select an available language.' })
      return
    }
    const controller = new AbortController()
    activeRequest.current = controller
    setState({ kind: 'loading' })
    try {
      const feedback = await reviewText(text, languageId, controller.signal)
      if (!controller.signal.aborted) setState({ kind: 'success', feedback })
    } catch (error) {
      if (!controller.signal.aborted) setState({ kind: 'error', message: error instanceof Error ? error.message : 'Something went wrong. Please try again.', ...(error instanceof PracticeInputError ? { localizedMessage: error.localizedMessage, language: error.language } : {}) })
    } finally {
      if (activeRequest.current === controller) activeRequest.current = null
    }
  }

  function cancel() {
    activeRequest.current?.abort()
    activeRequest.current = null
    setState({ kind: 'idle' })
  }

  return (
    <div className="practice-page" ref={root} data-action-busy={voice.busy || doc.busy || loading}>
      <a className="skip-link" href="#practice-main">Skip to practice</a>
      <header className="practice-header">
        <nav className="practice-navigation" aria-label="Main navigation"><Brand /><a className="practice-nav-active" href="/practice" aria-current="page"><PenLine size={16} aria-hidden="true" /> Practice</a></nav>
        <div className="practice-tools"><PracticeLanguagePicker languages={languages} value={languageId} loading={loadingLanguages} disabled={loadingLanguages || !!languageError || loading} onChange={id => { setLanguageId(id); setState({ kind: 'idle' }) }} /><ThemeToggle /></div>
      </header>
      <main className="practice-main" id="practice-main">
        <div className="practice-intro"><div><p className="eyebrow">ENGLISH PRACTICE</p><h1>Your thoughts. <span>Clearer English.</span></h1><p>Write it your way. Understand every correction in your language.</p></div><span className="workspace-mode"><PenLine size={15} aria-hidden="true" /> Text practice</span></div>
        {languageError && <div className="practice-error" role="alert"><p>{languageError}</p><button type="button" onClick={() => setLanguageAttempt(value => value + 1)}><RefreshCw size={16} /> Retry languages</button></div>}
        <div className="practice-grid">
          <section className="practice-input-panel" aria-labelledby="practice-input-heading">
            <div className="workspace-panel-heading"><h2 id="practice-input-heading"><PenLine size={18} aria-hidden="true" /> Your sentence</h2><span className="field-badge">English</span></div>
            <form ref={form} onSubmit={submit} noValidate>
              <label htmlFor="learner-text">Write a sentence or a short paragraph</label>
              <textarea ref={textarea} id="learner-text" lang="en" rows={7} maxLength={MAX_TEXT} value={text} disabled={loading} placeholder="Tell us about your day, share an idea, or write something you want to say…" aria-describedby="text-help text-count" onChange={event => { setText(event.target.value); setState({ kind: 'idle' }) }} />
              <div className="practice-input-help"><p id="text-help">{text.trim() ? 'Your meaning stays yours. No perfect words required.' : 'Enter an English word or sentence to get feedback.'}</p><span id="text-count">{text.length}/{MAX_TEXT}</span></div>
              <details className="practice-privacy"><summary><Info size={16} aria-hidden="true" /> Your privacy</summary><p>Your text is sent to Sarvam AI for feedback. TALVY does not save practice history in this version. Avoid sensitive personal information.</p><p>Record up to 30 seconds. Pause audio playback before recording. Audio is sent to Sarvam AI for transcription.</p></details>
              <div className="practice-submit-row practice-writing-actions"><Button className="practice-feedback-submit" type="submit" disabled={loading || voice.busy || doc.busy || loadingLanguages || !!languageError || !text.trim() || !selectedLanguage} aria-describedby="text-help practice-submit-reason">{loading ? <><LoaderCircle className="practice-spinner" size={17} /> Reviewing…</> : <>Get feedback <ArrowUpRight size={17} /></>}</Button>{loading && <Button className="practice-tutor-cancel" variant="tertiary" onClick={cancel}><X size={15} /> Cancel</Button>}<VoiceOrb voice={voice} disabled={loading || doc.busy} hasExistingText={!!text.trim()} onConfirm={() => {
                if (activeRequest.current || !voice.transcript.trim() || voice.transcript.length > MAX_TEXT) return
                setText(voice.transcript); setState({ kind: 'idle' }); voice.reset()
              }} /><DocumentUpload doc={doc} disabled={loading || voice.busy} hasExistingText={!!text.trim()} onConfirm={() => {
                if (activeRequest.current || !doc.draftText.trim() || doc.draftText.length > MAX_TEXT) return
                setText(doc.draftText); setState({ kind: 'idle' }); doc.reset()
              }} /></div>
              <p id="practice-submit-reason" className="practice-action-reason">{loading ? 'Checking your English and preparing your explanation.' : voice.busy ? 'Finish or cancel your recording first.' : doc.busy ? 'Wait for or cancel the document upload first.' : loadingLanguages ? 'Loading languages…' : languageError ? 'Retry languages before requesting feedback.' : ''}</p>
            </form>
          </section>
          <div className="practice-output" aria-busy={loading}>
            <div className="workspace-panel-heading"><h2 ref={feedbackHeading} tabIndex={-1} aria-live="polite"><MessageSquareText size={18} aria-hidden="true" />{state.kind === 'success' ? 'Your feedback is ready' : 'Your feedback'}</h2>{state.kind === 'success' && <span className="feedback-ready"><Check size={13} /> Ready</span>}</div>
            {state.kind === 'idle' && <div className="practice-empty"><p>Your real tutor feedback will appear after you submit your English text.</p></div>}
            {state.kind === 'loading' && <div className="practice-loading" role="status"><p>Taking a thoughtful look…</p><span className="practice-skeleton practice-skeleton-correction" aria-hidden="true" /><span className="practice-skeleton" aria-hidden="true" /><span className="practice-skeleton" aria-hidden="true" /><span className="practice-skeleton practice-skeleton-short" aria-hidden="true" /></div>}
            {state.kind === 'error' && <div className="practice-error practice-review-error" role="alert"><h2>Let’s try that again.</h2><p>{state.message}</p>{state.localizedMessage && <p className="native-explanation" lang={state.language}>{state.localizedMessage}</p>}<p>Your text and language selection have been kept.</p><Button variant="secondary" onClick={() => form.current?.requestSubmit()} disabled={voice.busy || !!languageError}>Try again</Button></div>}
            {state.kind === 'success' && selectedLanguage && <TutorResult feedback={state.feedback} language={selectedLanguage} onPractiseAgain={() => { setState({ kind: 'idle' }); textarea.current?.focus(); textarea.current?.scrollIntoView?.({ block: 'center', behavior: 'instant' }) }} />}
          </div>
        </div>
      </main>
    </div>
  )
}
