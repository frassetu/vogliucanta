import { FilePenLine } from 'lucide-react'
import { CREDITS_COLOR } from '@/lib/credits'

// Petit symbole mauve « Fonti » (chanson avec crédits)
export default function CreditsMark({ className = 'w-3.5 h-3.5 flex-shrink-0' }: { className?: string }) {
  return <FilePenLine className={className} style={{ color: CREDITS_COLOR }} aria-label="Fonti" />
}
