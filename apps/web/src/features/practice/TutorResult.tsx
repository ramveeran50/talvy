import { Check, MessageCircle } from 'lucide-react'
import type { Language, TutorFeedback } from './types'

interface TutorResultProps {
  feedback: TutorFeedback
  language: Language
}

export function TutorResult({ feedback, language }: TutorResultProps) {
  return (
    <section className="practice-result" aria-labelledby="feedback-heading">
      <div className="practice-result-status"><Check size={17} /><h2 id="feedback-heading">{feedback.is_correct ? 'No grammar changes needed' : 'Your feedback is ready'}</h2></div>
      <div className="practice-correction"><h3>{feedback.is_correct ? 'Your English' : 'Corrected English'}</h3><p lang="en">{feedback.corrected_english}</p></div>
      {feedback.mistakes.length > 0 && <div className="practice-result-block"><h3>What changed</h3><ol className="practice-mistakes">{feedback.mistakes.map((mistake, index) => (
        <li key={index}><p className="practice-change" lang="en"><span>{mistake.original || '(missing word)'}</span><span aria-label="changed to"> → </span><strong>{mistake.corrected}</strong></p><p className="native-explanation" lang={language.id}>{mistake.explanation}</p></li>
      ))}</ol></div>}
      <div className="practice-result-block explanation-block"><h3>Explanation · {language.english_name}</h3><p className="native-explanation" lang={language.id}>{feedback.explanation}</p></div>
      <details className="practice-original"><summary>Your original text</summary><p lang="en">{feedback.original_text}</p></details>
      <div className="practice-result-block"><h3>Another natural way · optional</h3><p lang="en">{feedback.natural_english}</p></div>
      <div className="practice-tutor-reply"><MessageCircle size={18} /><div><h3>From your tutor</h3><p lang="en">{feedback.tutor_reply_english}</p></div></div>
      <p className="practice-ai-note">AI feedback can be imperfect. An optional rewrite does not mean your original sentence was wrong.</p>
    </section>
  )
}
