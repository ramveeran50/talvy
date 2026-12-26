interface BrandProps {
  light?: boolean
  monochrome?: boolean
}

export function Brand({ light = false, monochrome = false }: BrandProps) {
  return (
    <a className={`brand${light ? ' brand-light' : ''}${monochrome ? ' brand-monochrome' : ''}`} href="/" aria-label="TALVY home">
      <span className="brand-symbol" aria-hidden="true">
        <svg viewBox="0 0 32 32" fill="none" focusable="false">
          <circle cx="8" cy="25" r="7" fill="currentColor" />
          <path d="M17 15A15 15 0 0 1 32 0v15Z" fill="currentColor" />
          <rect x="17" y="17" width="15" height="15" fill="currentColor" />
        </svg>
      </span>
      <span>talvy</span>
    </a>
  )
}
