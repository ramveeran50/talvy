import { useId, useState } from 'react'
import type { ComponentProps } from 'react'

type IconButtonProps = ComponentProps<'button'> & { label: string }

export function IconButton({ label, children, className = '', onKeyDown, ...props }: IconButtonProps) {
  const id = useId()
  const [dismissed, setDismissed] = useState(false)
  return <span className="tooltip-wrap" onMouseLeave={() => setDismissed(false)}>
    <button {...props} type="button" className={`icon-button ${className}`} aria-label={label} aria-describedby={dismissed ? undefined : id} onFocus={() => setDismissed(false)} onKeyDown={event => { if (event.key === 'Escape') setDismissed(true); onKeyDown?.(event) }}>{children}</button>
    {!dismissed && <span className="control-tooltip" role="tooltip" id={id}>{label}</span>}
  </span>
}
