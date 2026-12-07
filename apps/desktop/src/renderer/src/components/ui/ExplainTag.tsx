import { useState } from 'react'
import { GraduationCap, X } from 'lucide-react'
import { EXPLANATIONS } from '@renderer/content/explanations'

/**
 * Bouton "Explique-moi" du mode pédagogique : affiche une fiche courte sur
 * une notion réseau, directement là où elle intervient dans l'interface.
 */
export function ExplainTag({ topic }: { topic: keyof typeof EXPLANATIONS }): JSX.Element {
  const [open, setOpen] = useState(false)
  const explanation = EXPLANATIONS[topic]
  if (!explanation) return <></>

  return (
    <div className="relative inline-block">
      <button
        onClick={() => setOpen((o) => !o)}
        className="nl-focus-ring inline-flex items-center gap-1 rounded-sm border border-accent-secondary/30
          bg-accent-secondary/10 px-2 py-0.5 text-[11px] font-medium text-accent-secondary
          transition-colors duration-150 hover:bg-accent-secondary/20"
        type="button"
      >
        <GraduationCap size={12} />
        Explique-moi
      </button>
      {open && (
        <div className="nl-glass absolute right-0 top-8 z-50 w-80 rounded-lg border border-border p-4 shadow-float">
          <div className="mb-2 flex items-start justify-between gap-2">
            <h4 className="text-sm font-semibold text-text">{explanation.title}</h4>
            <button onClick={() => setOpen(false)} className="text-text-subtle hover:text-text" type="button">
              <X size={14} />
            </button>
          </div>
          <p className="text-xs leading-relaxed text-text-muted">{explanation.body}</p>
        </div>
      )}
    </div>
  )
}
