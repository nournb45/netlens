import { Link2, Link2Off, Lock, Globe2, Radar } from 'lucide-react'
import { useAppStore } from '@renderer/store/useAppStore'
import { useActiveSite } from '@renderer/lib/useActiveSite'
import { Badge } from '@renderer/components/ui/Badge'
import { Button } from '@renderer/components/ui/Button'
import { openInTab } from '@renderer/lib/openInTab'

/**
 * Bandeau « Site actif » affiché en haut de chaque panneau d'analyse. Il dit
 * clairement SUR QUOI les données affichées sont calées, et permet de
 * détacher / rattacher ce suivi automatique.
 */
export function SiteBanner(): JSX.Element {
  const { site, follow } = useActiveSite()
  const setFollowActive = useAppStore((s) => s.setFollowActive)

  if (!site) {
    return (
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-bg-surface px-4 py-2.5 text-sm text-text-muted">
        <Radar size={16} className="text-text-subtle" />
        <span>
          Aucun site ouvert. Navigue vers une page : les panneaux se rempliront <b className="text-text">automatiquement</b> pour son hôte.
        </span>
        <Button size="sm" variant="primary" onClick={() => void openInTab('http://nginx.lab:8082/apache/', { inspector: true })}>
          Ouvrir une page du lab
        </Button>
      </div>
    )
  }

  return (
    <div
      className={`mb-5 rounded-lg border px-4 py-2.5 text-sm ${
        follow ? 'border-accent/30 bg-accent/5' : 'border-border bg-bg-surface'
      }`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Radar size={16} className={follow ? 'text-accent' : 'text-text-subtle'} />
        <span className="text-text-muted">Site actif :</span>
        <span className="font-mono font-semibold">{site.host}</span>
        {site.isHttps ? (
          <Badge tone="success">
            <Lock size={10} /> HTTPS
          </Badge>
        ) : (
          <Badge tone="warning">
            <Globe2 size={10} /> HTTP
          </Badge>
        )}
        <span className="text-xs text-text-subtle">
          {follow ? 'Les panneaux suivent ce site automatiquement.' : 'Suivi détaché : les panneaux ne se mettent plus à jour.'}
        </span>
        <div className="grow" />
        <Button
          size="sm"
          variant={follow ? 'secondary' : 'primary'}
          icon={follow ? <Link2Off size={13} /> : <Link2 size={13} />}
          onClick={() => setFollowActive(!follow)}
        >
          {follow ? 'Détacher' : 'Rattacher'}
        </Button>
      </div>
      {follow && site.isHttps && (
        <p className="mt-2 text-xs leading-relaxed text-text-muted">
          <b className="text-text">Site HTTPS :</b> le contenu passe dans un tunnel chiffré (CONNECT) que NetLens ne peut pas lire. Tu ne verras donc que
          des métadonnées (hôte, durée, volume). Pour lire les en-têtes d'un site HTTPS, utilise <b className="text-text">Test manuel → Test du cache</b> (MISS / HIT / EXPIRED, Nginx, Redis, fichiers statiques) ou <b className="text-text">Tracé de route</b>.
        </p>
      )}
    </div>
  )
}
