import { useMemo, useState } from 'react'
import { Check, Copy, Send, Server } from 'lucide-react'
import type { HttpMethod, ManualResponse } from '@shared/types'
import { Panel } from '@renderer/components/ui/Panel'
import { Button } from '@renderer/components/ui/Button'
import { Badge, statusTone } from '@renderer/components/ui/Badge'
import { TryBar } from '@renderer/components/ui/PageHeader'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import { useActiveSite } from '@renderer/lib/useActiveSite'

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

const METHOD_HELP: Record<HttpMethod, string> = {
  GET: 'Lire une ressource. Sans effet de bord : peut être mis en cache.',
  POST: 'Envoyer des données pour créer ou déclencher quelque chose. Jamais mis en cache.',
  PUT: 'Remplacer entièrement une ressource.',
  PATCH: 'Modifier une partie d\'une ressource.',
  DELETE: 'Supprimer une ressource.',
  HEAD: 'Comme GET mais SANS corps : on ne récupère que les en-têtes (utile pour tester sans télécharger).',
  OPTIONS: 'Demander au serveur ce qu\'il autorise (méthodes, CORS).'
}

/** Une ligne d'explication par code de statut (le premier chiffre donne la famille). */
const STATUS_HELP: Record<number, string> = {
  200: 'OK : la requête a réussi et la réponse contient la ressource.',
  201: 'Created : la ressource a été créée.',
  204: 'No Content : réussi, mais volontairement sans corps.',
  301: 'Moved Permanently : la ressource a changé d\'adresse pour de bon (voir Location). Les caches retiennent ce changement.',
  302: 'Found : redirection temporaire (voir Location).',
  303: 'See Other : aller chercher le résultat ailleurs avec un GET.',
  304: 'Not Modified : la copie en cache est toujours valable, le serveur n\'envoie pas le corps.',
  307: 'Temporary Redirect : redirection temporaire, la méthode est conservée.',
  308: 'Permanent Redirect : redirection définitive, la méthode est conservée.',
  400: 'Bad Request : le serveur n\'a pas compris la requête (syntaxe, paramètres).',
  401: 'Unauthorized : authentification requise ou refusée.',
  403: 'Forbidden : le serveur a compris mais refuse l\'accès.',
  404: 'Not Found : cette adresse n\'existe pas sur le serveur.',
  405: 'Method Not Allowed : cette méthode n\'est pas permise sur cette ressource.',
  429: 'Too Many Requests : trop de requêtes, limitation de débit (rate limiting).',
  500: 'Internal Server Error : le serveur a planté en traitant la requête.',
  502: 'Bad Gateway : un intermédiaire (reverse proxy) n\'a pas obtenu de réponse valable du serveur derrière lui.',
  503: 'Service Unavailable : serveur surchargé ou en maintenance.',
  504: 'Gateway Timeout : un intermédiaire a attendu trop longtemps le serveur derrière lui.'
}

function explainStatus(status: number): string {
  if (STATUS_HELP[status]) return STATUS_HELP[status]
  const family = Math.floor(status / 100)
  return (
    { 1: 'Information provisoire.', 2: 'Succès.', 3: 'Redirection : voir l\'en-tête Location.', 4: 'Erreur côté client (requête incorrecte).', 5: 'Erreur côté serveur.' }[family] ??
    'Code inhabituel.'
  )
}

const HEADER_HELP: Record<string, string> = {
  'set-cookie': 'Le serveur dépose un cookie dans le navigateur',
  'cache-control': 'Règles de mise en cache (durée, partage…)',
  etag: 'Empreinte de la version : sert à la revalidation (If-None-Match)',
  'last-modified': 'Date de dernière modification (If-Modified-Since)',
  expires: 'Date d\'expiration (ancienne méthode de cache)',
  age: 'Âge de la réponse dans un cache intermédiaire',
  location: 'Nouvelle adresse (redirection)',
  server: 'Logiciel du serveur',
  vary: 'En-têtes de requête qui changent la réponse (cache)',
  'content-type': 'Format du corps',
  'x-cache-status': 'Verdict du cache du reverse proxy (HIT / MISS)',
  'x-served-by': 'Quel serveur derrière le proxy a répondu',
  'www-authenticate': 'Méthode d\'authentification attendue',
  'access-control-allow-origin': 'Origines autorisées (CORS)',
  allow: 'Méthodes autorisées'
}

interface Template {
  label: string
  method: HttpMethod
  headers: string
  body: string
  help: string
}

const TEMPLATES: Template[] = [
  { label: 'GET simple', method: 'GET', headers: 'Accept: */*', body: '', help: 'Lecture basique.' },
  {
    label: 'POST JSON',
    method: 'POST',
    headers: 'Accept: application/json\nContent-Type: application/json',
    body: '{\n  "nom": "NetLens",\n  "message": "bonjour"\n}',
    help: 'Envoi de données au format JSON.'
  },
  {
    label: 'POST formulaire',
    method: 'POST',
    headers: 'Content-Type: application/x-www-form-urlencoded',
    body: 'utilisateur=etudiant&motdepasse=netlens',
    help: 'Même format qu\'un formulaire HTML classique.'
  },
  {
    label: 'PUT JSON',
    method: 'PUT',
    headers: 'Content-Type: application/json',
    body: '{\n  "id": 1,\n  "nom": "modifié"\n}',
    help: 'Remplacement complet d\'une ressource.'
  },
  { label: 'DELETE', method: 'DELETE', headers: 'Accept: */*', body: '', help: 'Suppression.' },
  { label: 'HEAD (en-têtes seuls)', method: 'HEAD', headers: 'Accept: */*', body: '', help: 'Pas de corps dans la réponse.' },
  {
    label: 'OPTIONS (CORS preflight)',
    method: 'OPTIONS',
    headers: 'Origin: http://exemple.lab\nAccess-Control-Request-Method: POST\nAccess-Control-Request-Headers: content-type',
    body: '',
    help: 'Ce que fait un navigateur avant une requête inter-origines.'
  }
]

const PRESETS: { label: string; method: HttpMethod; url: string; template: string }[] = [
  { label: 'Nginx → Apache (cache + load balancing)', method: 'GET', url: 'http://nginx.lab:8082/apache/', template: 'GET simple' },
  { label: 'Boutique : panier JSON', method: 'GET', url: 'http://shop.lab:8083/api/panier', template: 'GET simple' },
  { label: 'Boutique : page inexistante (404)', method: 'GET', url: 'http://shop.lab:8083/cart', template: 'GET simple' },
  { label: 'POST sur la boutique', method: 'POST', url: 'http://shop.lab:8083/api/panier', template: 'POST JSON' },
  { label: 'HEAD sur Apache', method: 'HEAD', url: 'http://localhost:8081/', template: 'HEAD (en-têtes seuls)' }
]

function parseHeaders(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const idx = line.indexOf(':')
    if (idx <= 0) continue
    out[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
  }
  return out
}

function CopyButton({ text, label }: { text: string; label: string }): JSX.Element {
  const [done, setDone] = useState(false)
  return (
    <button
      onClick={() => {
        void navigator.clipboard.writeText(text)
        setDone(true)
        setTimeout(() => setDone(false), 1400)
      }}
      className="nl-focus-ring inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-text-muted hover:text-text"
    >
      {done ? <Check size={12} className="text-success" /> : <Copy size={12} />}
      {done ? 'Copié' : label}
    </button>
  )
}

type BodyView = 'raw' | 'json' | 'html'

/** Outil B : requête HTTP composée à la main, réponse lisible et expliquée. */
export function HttpTool(): JSX.Element {
  const { site } = useActiveSite()
  const [method, setMethod] = useState<HttpMethod>('GET')
  const [url, setUrl] = useState('http://nginx.lab:8082/apache/')
  const [headers, setHeaders] = useState('Accept: */*')
  const [body, setBody] = useState('')
  const [viaProxy, setViaProxy] = useState(true)
  const [loading, setLoading] = useState(false)
  const [res, setRes] = useState<ManualResponse | null>(null)
  const [view, setView] = useState<BodyView>('raw')

  const hasBody = method !== 'GET' && method !== 'HEAD'

  function applyTemplate(name: string): void {
    const t = TEMPLATES.find((x) => x.label === name)
    if (!t) return
    setMethod(t.method)
    setHeaders(t.headers)
    setBody(t.body)
  }

  async function send(over?: { method: HttpMethod; url: string; headers: string; body: string }): Promise<void> {
    const m = over?.method ?? method
    setLoading(true)
    try {
      const r = await window.api.network.sendManual({
        method: m,
        url: (over?.url ?? url).trim(),
        headers: parseHeaders(over?.headers ?? headers),
        body: m === 'GET' || m === 'HEAD' ? '' : (over?.body ?? body),
        viaProxy
      })
      setRes(r)
      const ct = (r.headers['content-type'] ?? '').toLowerCase()
      setView(ct.includes('json') ? 'json' : 'raw')
    } catch (e) {
      setRes({ status: 0, statusText: '', headers: {}, body: '', durationMs: 0, error: e instanceof Error ? e.message : String(e) })
    } finally {
      setLoading(false)
    }
  }

  function runPreset(p: (typeof PRESETS)[number]): void {
    const t = TEMPLATES.find((x) => x.label === p.template) ?? TEMPLATES[0]
    setMethod(p.method)
    setUrl(p.url)
    setHeaders(t.headers)
    setBody(t.body)
    void send({ method: p.method, url: p.url, headers: t.headers, body: t.body })
  }

  const contentType = (res?.headers['content-type'] ?? '').toLowerCase()
  const isHtml = contentType.includes('html')
  const prettyJson = useMemo(() => {
    if (!res?.body) return null
    try {
      return JSON.stringify(JSON.parse(res.body), null, 2)
    } catch {
      return null
    }
  }, [res?.body])

  const headerEntries = Object.entries(res?.headers ?? {})

  return (
    <div className="space-y-4">
      <TryBar label="Essayer en 1 clic">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            onClick={() => runPreset(p)}
            className="nl-focus-ring rounded-md border border-border bg-bg-surface px-3 py-1.5 text-xs font-medium hover:border-accent"
          >
            <span className="mr-1.5 font-mono text-accent">{p.method}</span>
            {p.label}
          </button>
        ))}
        {site && (
          <button
            onClick={() => setUrl(site.url)}
            className="nl-focus-ring rounded-md border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/20"
          >
            Utiliser le site actif
          </button>
        )}
      </TryBar>

      <Panel title="Composer la requête">
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap gap-2">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as HttpMethod)}
              className="h-9 rounded-md border border-border bg-bg-elevated px-2 font-mono text-sm font-semibold"
            >
              {METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void send()}
              placeholder="http://nginx.lab:8082/apache/"
              className="h-9 min-w-[280px] flex-1 rounded-md border border-border bg-bg-elevated px-3 font-mono text-sm outline-none focus:border-accent"
            />
            <select
              value=""
              onChange={(e) => applyTemplate(e.target.value)}
              className="h-9 rounded-md border border-border bg-bg-elevated px-2 text-xs text-text-muted"
              title="Modèles prêts à l'emploi"
            >
              <option value="">Modèles…</option>
              {TEMPLATES.map((t) => (
                <option key={t.label} value={t.label}>
                  {t.label}
                </option>
              ))}
            </select>
            <Button variant="primary" icon={<Send size={14} />} onClick={() => void send()} disabled={loading}>
              {loading ? 'Envoi…' : 'Envoyer'}
            </Button>
          </div>

          <p className="text-xs text-text-muted">
            <b className="text-text">{method}</b> — {METHOD_HELP[method]}
          </p>

          <div className={`grid gap-3 ${hasBody ? 'md:grid-cols-2' : 'grid-cols-1'}`}>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-text-muted">En-têtes (un par ligne, « Nom: valeur »)</span>
              <textarea
                value={headers}
                onChange={(e) => setHeaders(e.target.value)}
                rows={4}
                spellCheck={false}
                className="w-full rounded-md border border-border bg-bg-elevated p-2.5 font-mono text-xs outline-none focus:border-accent"
              />
            </label>
            {hasBody && (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-text-muted">Corps de la requête</span>
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={4}
                  spellCheck={false}
                  className="w-full rounded-md border border-border bg-bg-elevated p-2.5 font-mono text-xs outline-none focus:border-accent"
                />
              </label>
            )}
          </div>

          <label className="flex items-start gap-2 text-xs text-text-muted">
            <input type="checkbox" checked={viaProxy} onChange={(e) => setViaProxy(e.target.checked)} className="mt-0.5" />
            <span>
              <b className="text-text">Passer par le proxy NetLens</b> — la requête apparaît alors aussi dans le panneau Réseau et peut être servie par le cache.
              Pour le HTTPS, la requête part toujours en direct (un proxy ne verrait qu'un tunnel chiffré).
            </span>
          </label>
        </div>
      </Panel>

      {!res && (
        <Panel>
          <EmptyState
            icon={Server}
            title="Aucune réponse pour l'instant"
            description="Choisis un exemple ci-dessus ou compose ta requête, puis clique sur Envoyer. La réponse s'affichera en trois zones : statut, en-têtes annotés et corps."
          />
        </Panel>
      )}

      {res && (
        <Panel
          title="Réponse"
          actions={
            <div className="flex gap-2">
              <CopyButton text={headerEntries.map(([k, v]) => `${k}: ${v}`).join('\n')} label="Copier les en-têtes" />
              <CopyButton text={res.body} label="Copier le corps" />
            </div>
          }
        >
          <div className="space-y-4 p-4">
            {/* Zone 1 : statut + durée */}
            {res.error ? (
              <div className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger">
                <b>Échec :</b> {res.error}
                {res.proxyNote && <p className="mt-1 text-xs text-text-muted">{res.proxyNote}</p>}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <Badge tone={statusTone(res.status)}>
                    {res.status} {res.statusText}
                  </Badge>
                  <span className="font-mono text-sm">{res.durationMs} ms</span>
                  <Badge tone={res.viaProxy ? 'accent' : 'neutral'}>{res.viaProxy ? 'via proxy NetLens' : 'direct'}</Badge>
                  {res.remoteAddress && <span className="font-mono text-xs text-text-subtle">serveur {res.remoteAddress}</span>}
                  {res.tls && (
                    <Badge tone={res.tls.authorized ? 'success' : 'warning'}>
                      {res.tls.protocol ?? 'TLS'} · {res.tls.issuer ?? 'émetteur inconnu'}
                    </Badge>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-text-muted">{explainStatus(res.status)}</p>
                {res.proxyNote && <p className="text-xs leading-relaxed text-text-subtle">ℹ {res.proxyNote}</p>}
              </div>
            )}

            {/* Zone 2 : en-têtes annotés */}
            {headerEntries.length > 0 && (
              <div>
                <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">En-têtes de réponse</h4>
                <div className="overflow-hidden rounded-md border border-border">
                  <table className="w-full text-left text-xs">
                    <tbody>
                      {headerEntries.map(([k, v]) => {
                        const help = HEADER_HELP[k.toLowerCase()]
                        return (
                          <tr key={k} className={`border-t border-border/60 first:border-t-0 ${help ? 'bg-accent/5' : ''}`}>
                            <td className="w-48 whitespace-nowrap px-3 py-1.5 align-top font-mono font-semibold">{k}</td>
                            <td className="px-3 py-1.5 align-top">
                              <div className="whitespace-pre-wrap break-all font-mono">{v}</div>
                              {help && <div className="mt-0.5 text-[11px] text-accent-secondary">↳ {help}</div>}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Zone 3 : corps */}
            {!res.error && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Corps</h4>
                  <div className="flex gap-1 text-xs">
                    {(
                      [
                        ['raw', 'Brut'],
                        ['json', 'JSON formaté'],
                        ['html', 'Aperçu HTML']
                      ] as [BodyView, string][]
                    ).map(([id, label]) => {
                      const disabled = (id === 'json' && !prettyJson) || (id === 'html' && !isHtml)
                      return (
                        <button
                          key={id}
                          disabled={disabled}
                          onClick={() => setView(id)}
                          className={`rounded-md px-2.5 py-1 ${
                            view === id ? 'bg-accent/15 text-accent' : 'text-text-muted hover:text-text'
                          } disabled:cursor-not-allowed disabled:opacity-30`}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </div>
                {res.body === '' ? (
                  <p className="rounded-md bg-bg-elevated px-3 py-2.5 text-xs text-text-muted">
                    Corps vide{res.status === 204 || res.status === 304 ? ' (normal pour ce code)' : ''}
                    {method === 'HEAD' ? ' (normal : HEAD ne renvoie jamais de corps)' : ''}.
                  </p>
                ) : view === 'html' && isHtml ? (
                  <iframe
                    title="Aperçu HTML"
                    sandbox=""
                    srcDoc={res.body}
                    className="h-72 w-full rounded-md border border-border bg-white"
                  />
                ) : (
                  <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md bg-bg-elevated p-3 font-mono text-xs">
                    {view === 'json' && prettyJson ? prettyJson : res.body}
                  </pre>
                )}
                {view === 'html' && (
                  <p className="mt-1 text-[11px] text-text-subtle">Aperçu isolé (sandbox) : scripts et ressources externes désactivés.</p>
                )}
              </div>
            )}
          </div>
        </Panel>
      )}
    </div>
  )
}
