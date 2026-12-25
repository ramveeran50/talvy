import { ArrowDown, ArrowUpRight, Check, AudioLines } from 'lucide-react'
import { ProductPreview } from './ProductPreview'
import { Reveal } from './Reveal'

export function Hero() {
  return (
    <section className="hero shell" aria-labelledby="hero-heading">
      <div className="hero-grid">
        <Reveal className="hero-copy">
          <p className="eyebrow"><span className="signal-label"><AudioLines size={17} /> THE LANGUAGE SIGNAL</span></p>
          <h1 id="hero-heading">Your thoughts.<br /><span>Clearly expressed.</span></h1>
          <p className="hero-description">Learn English in your own language. Turn the words you know into the confidence to say what you mean.</p>
          <div className="hero-actions">
            <a className="button button-primary" href="/practice">Start practising <ArrowUpRight size={18} /></a>
            <a className="text-link" href="#experience">Explore a sample <ArrowDown size={16} /></a>
          </div>
          <div className="hero-reassurance">
            <span><Check size={14} /> 10 Indian languages</span>
            <span><Check size={14} /> No sign-up needed</span>
          </div>
        </Reveal>
        <Reveal className="hero-visual" delay={0.12}>
          <ProductPreview />
        </Reveal>
      </div>
      <Reveal className="hero-note">
        <span className="hero-note-label">ONE IDEA. MANY WAYS TO UNDERSTAND.</span>
        <p><span lang="ta">தமிழ்</span><span lang="hi">हिन्दी</span><span lang="te">తెలుగు</span><span lang="kn">ಕನ್ನಡ</span><span lang="ml">മലയാളം</span><span>+ 5 more languages</span></p>
      </Reveal>
    </section>
  )
}
