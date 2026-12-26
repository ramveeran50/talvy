import { Check, ChevronDown, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { LanguagePicker } from '../../components/LanguagePicker'
import type { Language } from './types'

interface Props { languages: Language[]; value: string; loading: boolean; disabled: boolean; onChange: (id: string) => void }

export function PracticeLanguagePicker(props: Props) {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const title = useId()
  const selected = props.languages.find(language => language.id === props.value)
  useEffect(() => {
    if (!open) return
    const sheet = dialog.current!
    sheet.showModal()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { sheet.close(); document.body.style.overflow = overflow; trigger.current?.focus() }
  }, [open])
  useEffect(() => { if (props.disabled) setOpen(false) }, [props.disabled])
  return <>
    <div className="practice-language-desktop"><LanguagePicker {...props} /></div>
    <button ref={trigger} type="button" className="practice-language-chip" disabled={props.disabled} aria-label={`Choose explanation language: ${selected?.english_name ?? 'unavailable'}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <span lang={selected?.id}>{selected?.native_name ?? (props.loading ? 'Loading languages…' : 'Languages unavailable')}</span><ChevronDown size={16} aria-hidden="true" />
    </button>
    {open && <dialog ref={dialog} className="practice-language-sheet" aria-labelledby={title} onCancel={() => setOpen(false)} onClick={event => { if (event.target === event.currentTarget) setOpen(false) }}>
      <div className="practice-sheet-heading"><h2 id={title}>Your explanation language</h2><button type="button" className="icon-button" aria-label="Close languages" onClick={() => setOpen(false)}><X size={20} /></button></div>
      <div className="practice-sheet-options">{props.languages.map(language => <button type="button" key={language.id} aria-label={`${language.english_name} ${language.native_name}`} aria-pressed={props.value === language.id} onClick={() => { props.onChange(language.id); setOpen(false) }}><span>{language.english_name}{' '}<span lang={language.id}>{language.native_name}</span></span>{props.value === language.id && <Check size={18} aria-hidden="true" />}</button>)}</div>
    </dialog>}
  </>
}
