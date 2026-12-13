import { useState } from 'react'
import { Database, FlaskConical, Globe2, Route as RouteIcon, Send } from 'lucide-react'
import { PageHeader } from '@renderer/components/ui/PageHeader'
import { DnsTool } from '@renderer/components/manual/DnsTool'
import { HttpTool } from '@renderer/components/manual/HttpTool'
import { CacheProbeTool } from '@renderer/components/manual/CacheProbeTool'
import { RouteTool } from '@renderer/components/manual/RouteTool'

type Tab = 'dns' | 'http' | 'route' | 'cache'

const TABS: { id: Tab; label: string; hint: string; icon: typeof Globe2 }[] = [
  { id: 'dns', label: 'DNS complet', hint: 'Tous les types d\'enregistrements', icon: Globe2 },
  { id: 'http', label: 'Requêtes HTTP', hint: 'GET, POST, PUT… et réponse annotée', icon: Send },
  { id: 'route', label: 'Tracé de route', hint: 'Le chemin complet d\'une URL', icon: RouteIcon },
  { id: 'cache', label: 'Test du cache', hint: 'MISS / HIT / EXPIRED, même en HTTPS', icon: Database }
]

/** Page « Test manuel » : trois outils pour expérimenter à la main, indépendamment de la navigation. */
export function ManualTestPage(): JSX.Element {
  const [tab, setTab] = useState<Tab>('route')

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        icon={FlaskConical}
        title="Test manuel"
        subtitle="Trois outils pour expérimenter à la main : interroger le DNS pour tous les types d'enregistrements, composer une requête HTTP et lire la réponse, ou tracer le chemin complet d'une URL."
      />

      <div className="flex gap-2 border-b border-border">
        {TABS.map(({ id, label, hint, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            title={hint}
            className={`nl-focus-ring -mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === id ? 'border-accent text-accent' : 'border-transparent text-text-muted hover:text-text'
            }`}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>
      <p className="text-xs text-text-muted">{TABS.find((t) => t.id === tab)?.hint}</p>

      {tab === 'dns' && <DnsTool />}
      {tab === 'http' && <HttpTool />}
      {tab === 'route' && <RouteTool />}
      {tab === 'cache' && <CacheProbeTool />}
    </div>
  )
}
