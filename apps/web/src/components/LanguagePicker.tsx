import { Check, ChevronDown, Languages, Search } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Language } from '../features/practice/types'

interface LanguagePickerProps {
  languages: Language[]
  value: string
  onChange: (id: string) => void
  disabled?: boolean
  loading?: boolean
}

/** Editable ARIA combobox: focus stays in the input while options are navigated. */
export function LanguagePicker({ languages, value, onChange, disabled = false, loading = false }: LanguagePickerProps) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const selected = languages.find(language => language.id === value)
  const normalized = query.normalize('NFC').toLocaleLowerCase().trim()
  const filtered = languages.filter(language => `${language.english_name} ${language.native_name} ${language.id}`.normalize('NFC').toLocaleLowerCase().includes(normalized))
    .sort((a, b) => Number(b.id === normalized) - Number(a.id === normalized))
  const expanded = open && !disabled
  const activeLanguage = filtered[active]

  function close() { setOpen(false); setQuery('') }
  function show() {
    if (disabled || expanded) return
    setQuery(''); setActive(Math.max(0, languages.findIndex(language => language.id === value))); setOpen(true)
  }
  function choose(language: Language) { onChange(language.id); close() }
  useEffect(() => {
    if (!expanded) return
    function outside(event: PointerEvent) { if (event.target instanceof Node && !root.current?.contains(event.target)) close() }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [expanded])
  useEffect(() => { if (expanded && activeLanguage) document.getElementById(`${id}-${activeLanguage.id}`)?.scrollIntoView?.({ block: 'nearest' }) }, [activeLanguage, expanded, id])
  useEffect(() => { if (disabled) close() }, [disabled])

  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && expanded) { event.preventDefault(); event.stopPropagation(); close() }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!expanded) { show(); return }
      if (filtered.length) setActive(index => (index + (event.key === 'ArrowDown' ? 1 : -1) + filtered.length) % filtered.length)
    }
    if (event.key === 'Enter') { event.preventDefault(); if (expanded && activeLanguage) choose(activeLanguage); else show() }
    if (event.key === 'Tab') close()
  }

  return <div className="language-picker" ref={root} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close() }}>
    <label className="language-picker-label" htmlFor={id}><Languages size={15} aria-hidden="true" /> Explain in</label>
    <div className={`language-picker-control${expanded ? ' is-open' : ''}`}>
      {expanded && <Search size={16} className="language-search-icon" aria-hidden="true" />}
      <input id={id} ref={input} role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={`${id}-options`} aria-activedescendant={expanded && activeLanguage ? `${id}-${activeLanguage.id}` : undefined} autoComplete="off" spellCheck={false} disabled={disabled} value={expanded ? query : selected ? `${selected.english_name} · ${selected.native_name}` : loading ? 'Loading languages…' : 'Languages unavailable'} placeholder="Search languages…" onFocus={show} onClick={show} onChange={event => { setQuery(event.target.value); setActive(0); setOpen(true) }} onKeyDown={keyboard} />
      <ChevronDown size={16} className="language-chevron" aria-hidden="true" />
    </div>
    {expanded && <div className="language-popover">
      <div className="language-popover-heading">Your explanation language <span>{filtered.length}</span></div>
      <ul id={`${id}-options`} role="listbox" aria-label="Explanation languages">
        {filtered.map((language, index) => <li id={`${id}-${language.id}`} key={language.id} role="option" aria-label={`${language.english_name} · ${language.native_name}`} aria-selected={value === language.id} className={index === active ? 'is-active' : ''} onMouseDown={event => event.preventDefault()} onMouseMove={() => setActive(index)} onClick={() => choose(language)}><span><strong>{language.english_name}</strong><span className="language-native" lang={language.id}>{language.native_name}</span></span>{value === language.id && <Check size={17} aria-hidden="true" />}</li>)}
      </ul>
      {filtered.length === 0 && <p className="language-no-results" role="status">No languages found. Try another name.</p>}
      <p className="language-keyboard-hint">↑ ↓ to move <span>Enter to choose · Esc to close</span></p>
    </div>}
  </div>
}
