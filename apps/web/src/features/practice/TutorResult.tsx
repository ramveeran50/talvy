import { Check } from 'lucide-react'
import type { Language, TutorFeedback } from './types'
import { LearningActions } from './LearningActions'
import { sentenceChanges } from './sentenceChanges'

interface TutorResultProps {
  feedback: TutorFeedback
  language: Language
  onPractiseAgain?: () => void
}

function normalizeNote(value: string): string {
  return value.trim().replace(/\s+/g, ' ').replace(/[.!?।॥]+$/u, '')
}

export function TutorResult({ feedback, language, onPractiseAgain }: TutorResultProps) {
  const changes = sentenceChanges(feedback.original_text, feedback.corrected_english)
  const mainNote = normalizeNote(feedback.explanation)
  const seen = new Set([mainNote])
  const teachingNotes: string[] = []
  for (const mistake of feedback.mistakes) {
    const key = normalizeNote(mistake.explanation)
    if (!key || seen.has(key)) continue
    seen.add(key)
    teachingNotes.push(mistake.explanation)
  }
  const hasOptionalRewrite = Boolean(feedback.natural_english.trim()) && feedback.natural_english.trim() !== feedback.corrected_english.trim()
  const hasTutorReply = Boolean(feedback.tutor_reply_english.trim())
  const isIncomplete = feedback.is_correct && /\bincomplete\b/i.test(feedback.tutor_reply_english)
  return (
    <section className="practice-result" aria-labelledby={feedback.is_correct ? 'feedback-heading' : undefined} aria-label={feedback.is_correct ? undefined : 'English feedback'}>
      {feedback.is_correct && <div className="practice-result-status"><Check size={17} /><h2 id="feedback-heading">{isIncomplete ? 'Sentence appears incomplete' : 'No grammar changes needed'}</h2></div>}
      <div className="practice-correction"><h3>{feedback.is_correct ? 'Your English' : 'Corrected English'}</h3><p lang="en">{feedback.corrected_english}</p></div>
      <LearningActions key={`${language.id}:${feedback.corrected_english}`} text={feedback.corrected_english} language={language} />
      {changes.length > 0 && <div className="practice-result-block"><h3>What changed</h3><ol className="practice-mistakes">{changes.map((change, index) => (
        <li key={index}><p className="practice-change" lang="en">{change.original ? <del>{change.original}</del> : <span>(missing word)</span>}<span aria-label="changed to"> → </span>{change.corrected ? <strong>{change.corrected}</strong> : <span>(removed)</span>}</p></li>
      ))}</ol></div>}
      <div className="practice-result-block explanation-block"><h3>Explanation · {language.english_name}</h3><p className="native-explanation" lang={language.id}>{feedback.explanation}</p></div>
      {teachingNotes.length > 0 && <ul className="practice-teaching-notes">{teachingNotes.map(note => <li key={note}><p className="native-explanation" lang={language.id}>{note}</p></li>)}</ul>}
      {hasOptionalRewrite && <details className="practice-disclosure"><summary>Another natural way · optional</summary><p lang="en">{feedback.natural_english}</p></details>}
      {hasTutorReply && <details className="practice-disclosure"><summary>From your tutor</summary><p lang="en">{feedback.tutor_reply_english}</p></details>}
      <details className="practice-disclosure"><summary>Your original text</summary><p lang="en">{feedback.original_text}</p></details>
      <p className="practice-ai-note">AI feedback can be imperfect. An optional rewrite does not mean your original sentence was wrong.</p>
      {onPractiseAgain && <button type="button" className="button button-secondary practice-again" onClick={onPractiseAgain}>Practise again</button>}
    </section>
  )
}
