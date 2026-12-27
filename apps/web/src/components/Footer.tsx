import { ArrowUpRight, Heart } from 'lucide-react'
import { Brand } from './Brand'

export function Footer() {
  return (
    <>
      <div className="footer-divider" aria-hidden="true">
        <span className="footer-divider-line" />
        <span className="footer-divider-mark">
          <svg viewBox="0 0 16 16" fill="none" focusable="false">
            <circle cx="8" cy="8" r="7" fill="currentColor" />
          </svg>
          <svg viewBox="0 0 16 16" fill="none" focusable="false">
            <rect x="0.5" y="0.5" width="15" height="15" fill="currentColor" />
          </svg>
          <svg viewBox="17 0 15 15" fill="none" focusable="false">
            <path d="M17 15A15 15 0 0 1 32 0v15Z" fill="currentColor" />
          </svg>
        </span>
        <span className="footer-divider-line" />
      </div>
      <footer className="site-footer">
        <div className="shell">
          <div className="footer-main">
            <div className="footer-brand"><Brand light monochrome /><p>A little more language.<br />A little more possibility.</p></div>
            <div className="footer-links"><p className="eyebrow">TAKE A LOOK AROUND</p><a href="#experience">The experience <ArrowUpRight size={14} /></a><a href="#why-talvy">Why Talvy <ArrowUpRight size={14} /></a><a href="#how-it-works">How it works <ArrowUpRight size={14} /></a></div>
            <div className="footer-about"><p className="eyebrow">AN IDEA TAKING SHAPE</p><p>Thoughtfully building a more familiar<br />way to practise English.</p><a href="https://github.com/ramveeran50/talvy" target="_blank" rel="noopener noreferrer">Follow the project on GitHub <ArrowUpRight size={14} /><span className="sr-only"> (opens in a new tab)</span></a></div>
          </div>
          <div className="footer-bottom"><p>© {new Date().getFullYear()} TALVY</p><p>Made with intention. And a little <Heart size={12} aria-label="love" /> in India.</p><a href="#">Back to top ↑</a></div>
        </div>
      </footer>
    </>
  )
}
