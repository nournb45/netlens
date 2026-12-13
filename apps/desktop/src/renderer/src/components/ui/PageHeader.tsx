import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/**
 * En-tête commun à toutes les pages : une icône colorée, un titre, UNE phrase
 * qui explique à quoi sert la page, et (optionnel) des actions rapides.
 * Le but : qu'on comprenne la fonction de chaque onglet au premier regard.
 */
export function PageHeader({
  icon: Icon,
  title,
  subtitle,
  actions
}: {
  icon: LucideIcon
  title: string
  subtitle: string
  actions?: ReactNode
}): JSX.Element {
  return (
    <header className="flex items-start justify-between gap-4">
      <div className="flex items-start gap-3.5">
        <div className="nl-gradient-bg flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white shadow-float">
          <Icon size={21} />
        </div>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-text-muted">{subtitle}</p>
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  )
}

/** Bandeau "Essayer" : suggestions cliquables pour lancer une démo en un clic. */
export function TryBar({ label = 'Essayer', children }: { label?: string; children: ReactNode }): JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-accent/25 bg-accent/5 px-4 py-3">
      <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-accent">{label}</span>
      {children}
    </div>
  )
}
