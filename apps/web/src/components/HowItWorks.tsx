import { ArrowUpRight, Languages, MessageSquareText, PenLine } from 'lucide-react'
import { Link } from 'react-router'
import { Reveal } from './Reveal'
import { preloadPracticePage } from '../features/practice/preload'
const steps = [
  { number: '01', icon: PenLine, title: 'Put your thought into words.', description: 'Write a sentence or a short paragraph in English. Start with something you actually want to say.' },
  { number: '02', icon: Languages, title: 'Understand every change.', description: 'Choose your explanation language. See the correction and learn the reason behind it.' },
  { number: '03', icon: MessageSquareText, title: 'Take it into your everyday.', description: 'Try the clearer sentence. Use what you learn in your next introduction, message, or conversation.' },
]
export function HowItWorks() {
  return <section className="how-section section-space shell" id="how-it-works" aria-labelledby="how-heading">
    <Reveal className="section-heading how-heading"><p className="eyebrow">FROM THOUGHT TO EXPRESSION</p><h2 id="how-heading">A clearer sentence.<br/><span>A stronger start.</span></h2></Reveal>
    <div className="steps-grid">{steps.map(({number,icon:Icon,title,description},index)=><Reveal key={number} className="step" delay={index*.05}><div className="step-top"><span>{number}</span><Icon size={22} strokeWidth={1.5}/></div><h3>{title}</h3><p>{description}</p></Reveal>)}</div>
    <Reveal className="closing-note"><div><p className="eyebrow">START WITH ONE SENTENCE.</p><h2>Let your meaning come through.</h2></div><Link className="button button-primary" to="/practice" onMouseEnter={preloadPracticePage} onFocus={preloadPracticePage}>Practise English <ArrowUpRight size={18}/></Link></Reveal>
  </section>
}
