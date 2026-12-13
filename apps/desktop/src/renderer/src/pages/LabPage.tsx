import { useEffect, useState } from 'react'
import { Boxes, ExternalLink, RefreshCw, Copy, Check, Feather, Layers, ShoppingBag, Globe2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Panel } from '@renderer/components/ui/Panel'
import { Button } from '@renderer/components/ui/Button'
import { Badge } from '@renderer/components/ui/Badge'
import { PageHeader } from '@renderer/components/ui/PageHeader'
import { openInTab } from '@renderer/lib/openInTab'

interface Service {
  name: string
  icon: LucideIcon
  url: string
  learn: string
  observe: string
}

const SERVICES: Service[] = [
  {
    name: 'Apache',
    icon: Feather,
    url: 'http://localhost:8081/',
    learn: 'Serveur web classique : VirtualHosts, mod_headers, mod_expires, authentification Basic.',
    observe: "L'en-tête Server et les Cache-Control des fichiers CSS/JS."
  },
  {
    name: 'Nginx (reverse proxy)',
    icon: Layers,
    url: 'http://localhost:8082/apache/',
    learn: 'Se place devant deux Apache : répartit la charge et garde sa propre copie en cache.',
    observe: 'X-Cache-Status (MISS puis HIT) et X-Served-By (apache1 ↔ apache2).'
  },
  {
    name: 'Boutique shop.lab',
    icon: ShoppingBag,
    url: 'http://shop.lab:8083/',
    learn: "Petite API qui pose un cookie de session (HttpOnly) et un cookie de panier.",
    observe: "L'en-tête Set-Cookie, puis le panneau Cookies."
  }
]

type Status = 'unknown' | 'checking' | 'up' | 'down'

const START_CMD = `cd "<dossier du projet>"
for s in apache1 apache2 cookie-api dns; do
  docker compose -f lab/docker-compose.yml up -d --no-deps $s
done
docker compose -f lab/docker-compose.yml up -d --no-deps nginx`

export function LabPage(): JSX.Element {
  const [status, setStatus] = useState<Record<string, Status>>({})
  const [copied, setCopied] = useState(false)

  async function checkAll(): Promise<void> {
    for (const s of SERVICES) {
      setStatus((prev) => ({ ...prev, [s.url]: 'checking' }))
      const res = await window.api.network.sendManual({ method: 'GET', url: s.url, headers: {}, body: '' })
      setStatus((prev) => ({ ...prev, [s.url]: res.status > 0 ? 'up' : 'down' }))
    }
  }

  // Vérification automatique à l'ouverture de la page : plus besoin de cliquer pour savoir si le lab tourne.
  useEffect(() => {
    void checkAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const allUp = SERVICES.every((s) => status[s.url] === 'up')
  const anyDown = SERVICES.some((s) => status[s.url] === 'down')

  async function copyCmd(): Promise<void> {
    await navigator.clipboard.writeText(START_CMD)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="nl-page space-y-5">
      <PageHeader
        icon={Boxes}
        title="Lab Docker — des serveurs pour s'entraîner"
        subtitle="NetLens a besoin de vrais serveurs HTTP à observer. Le lab en fournit cinq, dans Docker : deux Apache, un Nginx, un DNS et une API de cookies."
        actions={
          <Button size="sm" variant="secondary" icon={<RefreshCw size={13} />} onClick={() => void checkAll()}>
            Revérifier
          </Button>
        }
      />

      <div
        className={`flex items-center gap-3 rounded-lg border px-4 py-3 text-sm ${
          allUp
            ? 'border-success/30 bg-success/10 text-success'
            : anyDown
              ? 'border-warning/30 bg-warning/10 text-warning'
              : 'border-border bg-bg-surface text-text-muted'
        }`}
      >
        <span className={`h-2.5 w-2.5 rounded-full ${allUp ? 'nl-dot-live bg-success' : anyDown ? 'bg-warning' : 'bg-text-subtle'}`} />
        {allUp
          ? 'Le lab tourne : les 3 services répondent.'
          : anyDown
            ? "Certains services ne répondent pas — lance (ou relance) le lab avec les commandes ci-dessous."
            : 'Vérification en cours…'}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {SERVICES.map((s) => {
          const st = status[s.url] ?? 'unknown'
          return (
            <div key={s.url} className="nl-card-hover flex flex-col gap-3 rounded-lg border border-border bg-bg-surface p-4 shadow-subtle">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="nl-gradient-bg flex h-9 w-9 items-center justify-center rounded-md text-white">
                    <s.icon size={17} />
                  </div>
                  <h3 className="text-sm font-semibold">{s.name}</h3>
                </div>
                {st === 'up' && <Badge tone="success">en ligne</Badge>}
                {st === 'down' && <Badge tone="danger">hors ligne</Badge>}
                {st === 'checking' && <Badge tone="neutral">test…</Badge>}
              </div>
              <p className="text-xs leading-relaxed text-text-muted">{s.learn}</p>
              <p className="text-xs leading-relaxed">
                <span className="font-semibold text-accent-secondary">À observer : </span>
                <span className="text-text-muted">{s.observe}</span>
              </p>
              <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                <code className="truncate font-mono text-[11px] text-text-subtle">{s.url}</code>
                <Button size="sm" variant="primary" icon={<ExternalLink size={13} />} onClick={() => void openInTab(s.url, { inspector: true })}>
                  Ouvrir
                </Button>
              </div>
            </div>
          )
        })}
      </div>

      <Panel title="Démarrer le lab">
        <div className="space-y-3 p-4 text-sm text-text-muted">
          <p>
            Docker Desktop doit être lancé. Colle ces commandes dans un terminal (elles démarrent les services en arrière-plan, dans le
            bon ordre : Nginx a besoin d'Apache).
          </p>
          <div className="relative">
            <pre className="overflow-x-auto rounded-md bg-bg-elevated p-3 pr-12 font-mono text-xs text-text">{START_CMD}</pre>
            <button
              onClick={() => void copyCmd()}
              className="nl-focus-ring absolute right-2 top-2 rounded-md border border-border bg-bg-surface p-1.5 text-text-muted hover:text-text"
              title="Copier"
            >
              {copied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
            </button>
          </div>
          <p className="flex items-center gap-2 text-xs">
            <Globe2 size={13} className="text-accent-secondary" />
            Les noms <code className="text-accent-secondary">apache.lab</code>, <code className="text-accent-secondary">nginx.lab</code> et{' '}
            <code className="text-accent-secondary">shop.lab</code> sont résolus par le DNS du lab (port 5300).
          </p>
        </div>
      </Panel>
    </div>
  )
}
