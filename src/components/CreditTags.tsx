import { Credit, CREDIT_ROLES, sortCredits } from '@/lib/credits'

// Bloc « Fonti » en bas de la page des paroles : un tag par personne, avec ses rôles (ou aucun).
export default function CreditTags({ credits }: { credits: Credit[] }) {
  if (!credits.length) return null
  return (
    <section className="mt-4 pt-5 border-t border-border" aria-label="Fonti">
      <p className="text-xs text-muted font-medium mb-3">Fonti</p>
      <div className="flex flex-wrap gap-2">
        {sortCredits(credits).map(c => {
          const roles = CREDIT_ROLES.filter(r => c.roles.includes(r.id))
          return (
            <div key={c.nom} className="flex flex-col gap-0.5 px-3 py-2 rounded-2xl bg-card border border-border">
              <span className="text-sm text-text font-medium">{c.nom}</span>
              {roles.length > 0 && (
                <span className="text-[10px] uppercase tracking-wide">
                  {roles.map((r, i) => (
                    <span key={r.id}>{i > 0 && <span className="text-muted"> · </span>}<span style={{ color: r.color }}>{r.label}</span></span>
                  ))}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}