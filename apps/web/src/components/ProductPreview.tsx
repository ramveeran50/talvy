import { ArrowDown, ArrowRight, Check, ChevronRight, Languages, RotateCcw } from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { useState } from 'react'
import { Waveform } from './Waveform'

interface Sample {
  label: string
  prompt: string
  original: string
  corrected: string
  explanation: string
  note: string
}

const samples: Sample[] = [
  {
    label: 'Everyday life',
    prompt: 'Tell us about your day.',
    original: 'Yesterday I go to the market.',
    corrected: 'Yesterday, I went to the market.',
    explanation: 'நேற்று நடந்த விஷயம் என்பதால், “go” என்பதற்குப் பதிலாக “went” என்று சொல்லலாம்.',
    note: 'A small change in tense. The same story, a little clearer.',
  },
  {
    label: 'At work',
    prompt: 'Introduce yourself to a new teammate.',
    original: 'I am working here since two years.',
    corrected: 'I have been working here for two years.',
    explanation: 'இரண்டு வருடங்களாகத் தொடர்ந்து நடப்பதால் “have been working” என்று சொல்லலாம். கால அளவுக்கு “for” பயன்படுத்தலாம்.',
    note: 'An ongoing experience. A more natural way to share it.',
  },
]


export function ProductPreview() {
  const [sampleIndex, setSampleIndex] = useState(0)
  const [showFeedback, setShowFeedback] = useState(true)
  const sample = samples[sampleIndex]!
  function selectSample(index: number) { setSampleIndex(index); setShowFeedback(true) }
  return (
    <div className="signal-preview" id="experience">
      <div className="preview-topline"><span className="preview-signal"><Waveform compact /> The language signal</span><span className="sample-badge">Prewritten example</span></div>
      <div className="sample-tabs segmented-control" role="group" aria-label="Choose a sample conversation">
        {samples.map((item, index) => <button key={item.label} type="button" className={index === sampleIndex ? 'sample-tab active' : 'sample-tab'} aria-pressed={index === sampleIndex} onClick={() => selectSample(index)}>{item.label}</button>)}
      </div>
      <div className="sample-content" id="sample-feedback" aria-live="polite" aria-atomic="true">
        <p className="sample-prompt">{sample.prompt}</p>
        <div className="sample-original"><p className="field-label">Your sentence</p><p lang="en">{sample.original}</p></div>
        <div className="transformation-rule" aria-hidden="true"><ArrowDown size={17} /><span>A little clarity</span></div>
        <div className="sample-corrected"><p className="field-label"><Check size={14} /> Corrected English</p><p lang="en">{sample.corrected}</p></div>
        <AnimatePresence initial={false} mode="wait">
          {showFeedback ? <m.div key={sampleIndex} className="sample-feedback" initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            <p className="field-label"><Languages size={15} /> The why, in Tamil</p>
            <p className="native-explanation" lang="ta">{sample.explanation}</p><p className="feedback-note">{sample.note}</p>
          </m.div> : <m.p key="hint" className="sample-hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>A familiar language makes the little changes easier to understand.</m.p>}
        </AnimatePresence>
      </div>
      <div className="preview-bottom"><span className="language-pair">English <ArrowRight size={13} /> <span lang="ta">தமிழ்</span></span><button type="button" className="preview-action" onClick={() => setShowFeedback(!showFeedback)} aria-expanded={showFeedback} aria-controls="sample-feedback">{showFeedback ? <>Reset sample <RotateCcw size={14} /></> : <>Reveal the explanation <ChevronRight size={15} /></>}</button></div>
      <p className="preview-disclaimer">An interactive example, not a live AI response.</p>
    </div>
  )
}
