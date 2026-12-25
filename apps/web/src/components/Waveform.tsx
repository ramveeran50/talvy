const heights = [14, 22, 12, 32, 42, 23, 52, 35, 62, 44, 30, 56, 72, 42, 63, 82, 53, 35, 67, 47, 75, 54, 36, 60, 44, 24, 48, 32, 19, 28, 16]

interface WaveformProps {
  compact?: boolean
}

export function Waveform({ compact = false }: WaveformProps) {
  return (
    <div className={`waveform${compact ? ' waveform-compact' : ''}`} aria-hidden="true">
      {heights.map((height, index) => (
        <span key={index} style={{ height: `${height}%`, opacity: 0.35 + (height / 82) * 0.65 }} />
      ))}
    </div>
  )
}
