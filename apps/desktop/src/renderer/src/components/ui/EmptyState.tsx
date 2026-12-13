import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/** État vide "utile" : explique pourquoi c'est vide et propose quoi faire. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  children
}: {
  icon: LucideIcon
  title: string
  description: ReactNode
  children?: ReactNode
}): JSX.Element {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent/10 text-accent">
        <Icon size={22} />
      </div>
      <h4 className="text-sm font-semibold">{title}</h4>
      <p className="max-w-md text-xs leading-relaxed text-text-muted">{description}</p>
      {children && <div className="mt-1 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  )
}
