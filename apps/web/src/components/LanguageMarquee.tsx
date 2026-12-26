import { useEffect, useRef, useState } from 'react'
import { demoLanguageIds, demoLanguages } from './demoLanguages'
import type { DemoLanguageId } from './demoLanguages'
import type { DemoLanguageController } from './useDemoLanguage'
import './language-demo.css'

export function LanguageMarquee({ demo }: { demo: DemoLanguageController }) {
  const [temporarilyPaused, setTemporarilyPaused] = useState(false)
  const resumeTimer = useRef<number | null>(null)
  const interaction = demo.interactionProps('marquee')
  useEffect(() => () => { if (resumeTimer.current !== null) window.clearTimeout(resumeTimer.current) }, [])

  function select(id: DemoLanguageId) {
    demo.select(id)
    setTemporarilyPaused(true)
    if (resumeTimer.current !== null) window.clearTimeout(resumeTimer.current)
    resumeTimer.current = window.setTimeout(() => { setTemporarilyPaused(false); resumeTimer.current = null }, 3000)
  }

  return <div className="language-marquee" aria-label="Example explanation languages" data-paused={temporarilyPaused} {...interaction}
    onBlurCapture={event => { interaction.onBlurCapture(event); if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.scrollLeft = 0 }}>
    <div className="language-marquee-track">
      {[false, true].map(duplicate => <div className={`language-marquee-list${duplicate ? ' language-marquee-duplicate' : ''}`} key={String(duplicate)} role={duplicate ? undefined : 'group'} aria-label={duplicate ? undefined : 'Choose an example language'} aria-hidden={duplicate ? true : undefined}>
        {demoLanguageIds.map(id => <button key={id} type="button" lang={id} aria-label={demoLanguages[id].name} aria-pressed={demo.id === id} tabIndex={duplicate ? -1 : undefined}
          onPointerDown={event => event.preventDefault()} onClick={() => select(id)}>{demoLanguages[id].nativeName}</button>)}
      </div>)}
    </div>
  </div>
}
