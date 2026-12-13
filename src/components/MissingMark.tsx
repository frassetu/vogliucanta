import { X } from 'lucide-react'

// Croix « paroles manquantes » : fine et discrète, à la taille des autres symboles (remplace l'emoji ❌).
export default function MissingMark({ label, count, className = '' }: { label: string; count?: number; className?: string }) {
  return (
    <span role="img" aria-label={label} className={`inline-flex items-center gap-0.5 text-xs text-red-400 flex-shrink-0 ${className}`}>
      <X className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
      {count !== undefined && <span>{count}</span>}
    </span>
  )
}
