interface BrandProps {
  light?: boolean
  monochrome?: boolean
}

export function Brand({ light = false, monochrome = false }: BrandProps) {
  return (
    <a className={`brand${light ? ' brand-light' : ''}${monochrome ? ' brand-monochrome' : ''}`} href="/" aria-label="TALVY home">
      <span className="brand-symbol" aria-hidden="true">
        <svg viewBox="0 0 32 32" fill="none" focusable="false">
          <path d="M4 6h20v5h-8v16h-5V11H4Z" fill="currentColor" />
          <path d="M22 16c3 2 3 6 0 8m4-11c5 4 5 10 0 14" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" />
        </svg>
      </span>
      <span>talvy<span className="brand-period">.</span></span>
    </a>
  )
}
