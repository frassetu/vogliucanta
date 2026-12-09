// Badge bleu « vérifié » (style Instagram), visible de tous.
export default function VerifiedBadge({ className = 'w-4 h-4', color = '#1d9bf0' }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`inline-block flex-shrink-0 ${className}`} role="img" aria-label="Verificata">
      <g fill={color}>
        <rect x="4" y="4" width="16" height="16" rx="4.5" />
        <rect x="4" y="4" width="16" height="16" rx="4.5" transform="rotate(45 12 12)" />
      </g>
      <path fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M8 12.4l2.8 2.8 5.4-5.6" />
    </svg>
  )
}
