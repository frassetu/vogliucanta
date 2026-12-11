import { Languages } from 'lucide-react'

// Petit symbole (jaune) : la chanson a une traduction.
export default function TranslationMark({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <span title="Traduzzioni dispunibili" className="inline-flex flex-shrink-0">
      <Languages className={className} style={{ color: '#facc15' }} aria-label="Traduzzioni dispunibili" />
    </span>
  )
}
