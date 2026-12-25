import { ArrowUpRight, Menu, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Brand } from './Brand'
import { ThemeToggle } from './ThemeToggle'

const links = [
  { label: 'The experience', href: '#experience' },
  { label: 'Why Talvy', href: '#why-talvy' },
  { label: 'How it works', href: '#how-it-works' },
]

export function Navigation() {
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        document.getElementById('menu-toggle')?.focus()
      }
    }
    if (menuOpen) window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])

  return (
    <header className="site-header">
      <nav className="navigation shell" aria-label="Main navigation">
        <Brand />
        <div className="desktop-links">
          {links.map((link) => <a key={link.href} href={link.href}>{link.label}</a>)}
        </div>
        <div className="navigation-actions"><ThemeToggle /><a className="button button-primary nav-cta" href="/practice">Practise English <ArrowUpRight size={16} /></a></div>
        <button
          id="menu-toggle"
          className="menu-toggle"
          type="button"
          aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menuOpen}
          aria-controls="mobile-navigation"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <X size={23} /> : <Menu size={23} />}
        </button>
        {menuOpen && (
          <div className="mobile-links" id="mobile-navigation">
            {links.map((link) => (
              <a key={link.href} href={link.href} onClick={() => setMenuOpen(false)}>{link.label}<ArrowUpRight size={17} /></a>
            ))}
            <a href="/practice" onClick={() => setMenuOpen(false)}>Practise English <ArrowUpRight size={17} /></a>
          </div>
        )}
      </nav>
    </header>
  )
}
