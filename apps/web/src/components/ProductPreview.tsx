import { ArrowDown, ArrowRight, Check, Languages, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Waveform } from './Waveform'
import { demoLanguageIds, demoLanguages } from './demoLanguages'
import type { DemoLanguageController } from './useDemoLanguage'
import './language-demo.css'

interface Sample {
  label: string
  prompt: string
  original: string
  corrected: string
  note: string
}

const samples: Sample[] = [
  {
    label: 'Everyday life',
    prompt: 'Tell us about your day.',
    original: 'Yesterday I go to the market.',
    corrected: 'Yesterday, I went to the market.',
    note: 'A small change in tense. The same story, a little clearer.',
  },
  {
    label: 'At work',
    prompt: 'Introduce yourself to a new teammate.',
    original: 'I am working here since two years.',
    corrected: 'I have been working here for two years.',
    note: 'An ongoing experience. A more natural way to share it.',
  },
]


export function ProductPreview({ demo }: { demo: DemoLanguageController }) {
  const [sampleIndex, setSampleIndex] = useState(0)
  const sample = samples[sampleIndex]!
  const language = demoLanguages[demo.id]
  function selectSample(index: number) { setSampleIndex(index) }
  return (
    <div className="signal-preview" id="experience" {...demo.interactionProps('preview')}>
      <div className="preview-topline"><span className="preview-signal"><Waveform compact /> The language signal</span><span className="sample-badge">Prewritten example</span></div>
      <div className="sample-tabs segmented-control" role="group" aria-label="Choose a sample conversation">
        {samples.map((item, index) => <button key={item.label} type="button" className={index === sampleIndex ? 'sample-tab active' : 'sample-tab'} aria-pressed={index === sampleIndex} onClick={() => selectSample(index)}>{item.label}</button>)}
      </div>
      <div className="sample-content" id="sample-feedback">
        <p className="sample-prompt">{sample.prompt}</p>
        <div className="sample-original"><p className="field-label">Your sentence</p><p lang="en">{sample.original}</p></div>
        <div className="transformation-rule" aria-hidden="true"><ArrowDown size={17} /><span>A little clarity</span></div>
        <div className="sample-corrected"><p className="field-label"><Check size={14} /> Corrected English</p><p lang="en">{sample.corrected}</p></div>
        <div className="sample-feedback">
          <div className="demo-feedback-stack" aria-live="polite" aria-atomic="true">
            {demoLanguageIds.map(id => <div key={id} className={`demo-explanation-layer${demo.id === id ? ' is-current' : demo.previous === id ? ' is-leaving' : ''}`} aria-hidden={demo.id !== id}>
              <p className="field-label"><Languages size={15} /> The why, in {demoLanguages[id].name}</p>
              <p className="native-explanation" lang={id}>{demoLanguages[id].explanations[sampleIndex]}</p>
            </div>)}
          </div>
          <p className="feedback-note">{sample.note}</p>
        </div>
      </div>
      <div className="preview-bottom"><span className="language-pair">English <ArrowRight size={13} /> <span lang={demo.id}>{language.nativeName}</span></span><button type="button" className="preview-action" onClick={demo.reset} aria-controls="sample-feedback">Reset sample <RotateCcw size={14} /></button></div>
      <p className="preview-disclaimer">An interactive example, not a live AI response.</p>
    </div>
  )
}
