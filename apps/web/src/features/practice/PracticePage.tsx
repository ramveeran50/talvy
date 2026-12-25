import { ArrowUpRight, Check, LoaderCircle, MessageSquareText, PenLine, RefreshCw, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { getLanguages, PracticeInputError, reviewText } from '../../lib/api'
import { Brand } from '../../components/Brand'
import { Button } from '../../components/Button'
import { LanguagePicker } from '../../components/LanguagePicker'
import { ThemeToggle } from '../../components/ThemeToggle'
import { TutorResult } from './TutorResult'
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
    if (activeRequest.current || loading) return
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
    <div className="practice-page">
      <a className="skip-link" href="#practice-main">Skip to practice</a>
      <header className="practice-header">
        <nav className="practice-navigation" aria-label="Main navigation"><Brand /><a className="practice-nav-active" href="/practice" aria-current="page"><PenLine size={16} aria-hidden="true" /> Practice</a></nav>
        <div className="practice-tools"><ThemeToggle /><LanguagePicker languages={languages} value={languageId} loading={loadingLanguages} disabled={loadingLanguages || !!languageError || loading} onChange={id => { setLanguageId(id); setState({ kind: 'idle' }) }} /></div>
      </header>
      <main className="practice-main" id="practice-main">
        <div className="practice-intro"><div><p className="eyebrow">ENGLISH PRACTICE</p><h1>Your thoughts. <span>Clearer English.</span></h1><p>Write it your way. Understand every correction in your language.</p></div><span className="workspace-mode"><PenLine size={15} aria-hidden="true" /> Text practice</span></div>
        {languageError && <div className="practice-error" role="alert"><p>{languageError}</p><button type="button" onClick={() => setLanguageAttempt(value => value + 1)}><RefreshCw size={16} /> Retry languages</button></div>}
        <div className="practice-grid">
          <section className="practice-input-panel" aria-labelledby="practice-input-heading">
            <div className="workspace-panel-heading"><h2 id="practice-input-heading"><PenLine size={18} aria-hidden="true" /> Your sentence</h2><span className="field-badge">English</span></div>
            <form onSubmit={submit} noValidate>
              <label htmlFor="learner-text">Write a sentence or a short paragraph</label>
              <textarea id="learner-text" lang="en" rows={7} maxLength={MAX_TEXT} value={text} disabled={loading} placeholder="Tell us about your day, share an idea, or write something you want to say…" aria-describedby="text-help text-count" onChange={event => { setText(event.target.value); setState({ kind: 'idle' }) }} />
              <div className="practice-input-help"><p id="text-help">{text.trim() ? 'Your meaning stays yours. No perfect words required.' : 'Enter an English word or sentence to get feedback.'}</p><span id="text-count">{text.length}/{MAX_TEXT}</span></div>
              <div className="practice-submit-row"><Button type="submit" disabled={loading || loadingLanguages || !!languageError || !text.trim() || !selectedLanguage}>{loading ? <><LoaderCircle className="practice-spinner" size={17} /> Reviewing…</> : <>Get feedback <ArrowUpRight size={17} /></>}</Button>{loading && <Button variant="tertiary" onClick={cancel}><X size={15} /> Cancel</Button>}</div>
              <p className="practice-privacy">Your text is sent to Sarvam AI for feedback. TALVY does not save practice history in this version. Avoid sensitive personal information.</p>
            </form>
          </section>
          <div className="practice-output" aria-live="polite" aria-busy={loading}>
            <div className="workspace-panel-heading"><h2><MessageSquareText size={18} aria-hidden="true" /> Your feedback</h2>{state.kind === 'success' && <span className="feedback-ready"><Check size={13} /> Ready</span>}</div>
            {state.kind === 'idle' && <div className="practice-empty"><span className="practice-empty-mark" aria-hidden="true"><MessageSquareText size={30} strokeWidth={1.4} /></span><h2>A little clarity starts here.</h2><p>Your real tutor feedback will appear after you submit your English text.</p><div className="feedback-steps" aria-hidden="true"><span>Correct</span><span>Understand</span><span>Express</span></div></div>}
            {state.kind === 'loading' && <div className="practice-empty" role="status"><LoaderCircle className="practice-spinner" size={27} /><h2>Taking a thoughtful look…</h2><p>Checking your English and preparing your explanation.</p></div>}
            {state.kind === 'error' && <div className="practice-error practice-review-error" role="alert"><h2>Let’s try that again.</h2><p>{state.message}</p>{state.localizedMessage && <p className="native-explanation" lang={state.language}>{state.localizedMessage}</p>}<p>Your text and language selection have been kept.</p></div>}
            {state.kind === 'success' && selectedLanguage && <TutorResult feedback={state.feedback} language={selectedLanguage} />}
          </div>
        </div>
      </main>
    </div>
  )
}
