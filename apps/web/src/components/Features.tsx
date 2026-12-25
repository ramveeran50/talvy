import { Check, Languages, MessageSquareText, PenLine } from 'lucide-react'
import { Reveal } from './Reveal'

const features = [
  { icon: PenLine, number: '01', title: 'Find the right words.', description: 'Get focused grammar and spelling corrections that keep your original meaning intact.' },
  { icon: Languages, number: '02', title: 'Understand the why.', description: 'Read explanations in your mother tongue. Choose from ten Indian languages, in their own scripts.' },
  { icon: MessageSquareText, number: '03', title: 'Make it sound like you.', description: 'Explore a more natural expression, clearly separated from the changes your sentence actually needs.' },
]
export function Features() {
  return <section className="features-section section-space" id="why-talvy" aria-labelledby="features-heading"><div className="shell feature-layout">
    <Reveal className="section-heading"><p className="eyebrow">BUILT FOR UNDERSTANDING</p><h2 id="features-heading">More than a correction.<br /><span>A connection.</span></h2><p className="section-description">You already have the thought. TALVY helps you express it in English, with the language you know by your side.</p><div className="language-specimen" aria-hidden="true"><span lang="ta">அ</span><span lang="hi">अ</span><span lang="te">అ</span><span lang="bn">অ</span><span lang="gu">અ</span></div></Reveal>
    <div className="feature-list">{features.map(({icon:Icon,number,title,description},index)=><Reveal key={number} className="feature-item" delay={index*.05}><span className="feature-icon"><Icon size={21} strokeWidth={1.6}/></span><div><span className="feature-number">{number} / THE LITTLE THINGS THAT HELP</span><h3>{title}</h3><p>{description}</p></div></Reveal>)}</div>
    <div className="principles-strip"><span><Check size={15}/> Meaning comes first</span><span><Check size={15}/> Encouragement over judgement</span><span><Check size={15}/> Your language, your pace</span></div>
  </div></section>
}
