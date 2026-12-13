import type { DnsFullReport as Report, DnsRecordType, DnsTypeResult } from '@shared/types'
import { Badge } from '@renderer/components/ui/Badge'

/** Une phrase par type : ce que l'enregistrement dit, en langage simple. */
export const TYPE_HELP: Record<DnsRecordType, string> = {
  A: "Adresse IPv4 : à quelle machine envoyer la requête.",
  AAAA: 'Adresse IPv6, la version moderne des adresses IP.',
  CNAME: "Alias : ce nom n'est qu'un autre nom pour une machine qui existe déjà sous un autre nom.",
  MX: 'Serveurs de messagerie du domaine, classés par priorité (le plus petit nombre est essayé en premier).',
  NS: 'Serveurs DNS qui font autorité : ce sont eux qui détiennent la vérité sur ce domaine.',
  TXT: "Texte libre : preuves de propriété du domaine, et règles SPF/DKIM/DMARC contre l'usurpation d'e-mail.",
  SOA: "Fiche d'identité de la zone : serveur primaire, e-mail de l'administrateur, numéro de série, délais de synchronisation.",
  CAA: 'Autorités de certification autorisées à émettre un certificat TLS pour ce domaine.',
  PTR: "Résolution inverse : à partir d'une adresse IP, retrouve le nom de machine associé."
}

const EMPTY_HELP: Partial<Record<DnsRecordType, string>> = {
  CNAME: "Normal : ce nom n'est pas un alias, il pointe directement vers une adresse.",
  MX: 'Ce domaine ne déclare aucun serveur de messagerie.',
  CAA: "Aucune restriction : n'importe quelle autorité de certification peut émettre un certificat.",
  AAAA: "Pas d'adresse IPv6 publiée : ce service n'est joignable qu'en IPv4.",
  TXT: 'Aucun texte publié pour ce nom.',
  PTR: "Aucun nom inverse déclaré pour cette adresse (fréquent pour les IP privées ou non gérées).",
  SOA: "Pas de fiche SOA à ce nom : elle n'existe qu'à la racine d'une zone (essaie le domaine principal)."
}


/**
 * Schéma du chemin de résolution, dans l'ORDRE où un navigateur utilise réellement les
 * enregistrements pour joindre un site : cache → alias (CNAME) → A / AAAA → connexion.
 * Les autres types (NS, SOA, MX, TXT, CAA) ne servent pas à ouvrir la page : ils sont résumés à part.
 */
function DnsPathSchema({ report }: { report: Report }): JSX.Element {
  const get = (t: DnsRecordType): DnsTypeResult | undefined => report.types.find((x) => x.type === t)
  const a = get('A')
  const aaaa = get('AAAA')
  const cname = get('CNAME')
  const vals = (r?: DnsTypeResult): string[] => (r && !r.empty && !r.error ? r.records.map((x) => x.value) : [])
  const ipv4 = vals(a)
  const ipv6 = vals(aaaa)
  const aliases = vals(cname)

  type Step = { title: string; why: string; result: JSX.Element; tone: string }
  const chip = (text: string, key: string): JSX.Element => (
    <span key={key} className="rounded-md bg-bg-elevated px-2 py-0.5 font-mono text-[11px]">
      {text}
    </span>
  )
  const none = (text: string): JSX.Element => <span className="text-[11px] text-text-subtle">{text}</span>

  const steps: Step[] = [
    {
      title: '1. Cache DNS local',
      why: "Avant tout appel réseau, on regarde si ce nom a déjà été résolu récemment (tant que son TTL n'est pas écoulé).",
      result: a ? (
        a.fromCache ? <span className="text-[11px] text-accent-secondary">trouvé en cache ({a.resolutionMs} ms) : aucune requête réseau</span> : <span className="text-[11px] text-warning">absent du cache : il faut interroger le serveur DNS</span>
      ) : none('—'),
      tone: 'var(--accent-secondary)'
    },
    {
      title: '2. CNAME — le nom est-il un alias ?',
      why: "Le serveur DNS répond d'abord s'il existe un alias : ce nom n'est alors qu'un autre nom pour une machine, et on repart résoudre ce nouveau nom.",
      result: aliases.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {chip(report.target, 'from')}
          <span className="text-text-subtle">→</span>
          {aliases.map((v) => chip(v, v))}
        </div>
      ) : none("pas d'alias : le nom pointe directement vers des adresses"),
      tone: 'var(--warning)'
    },
    {
      title: '3. A — adresse IPv4',
      why: 'Les adresses IPv4 de la machine finale. Plusieurs adresses = répartition de charge : le navigateur en choisit une.',
      result: ipv4.length ? <div className="flex flex-wrap gap-1.5">{ipv4.map((v) => chip(v, v))}</div> : none('aucune adresse IPv4'),
      tone: 'var(--accent)'
    },
    {
      title: '4. AAAA — adresse IPv6',
      why: "Posée en parallèle de A. Si une adresse IPv6 existe, le navigateur l'essaie en priorité (algorithme « Happy Eyeballs ») puis retombe sur IPv4.",
      result: ipv6.length ? <div className="flex flex-wrap gap-1.5">{ipv6.map((v) => chip(v, v))}</div> : none("pas d'IPv6 publiée : on utilisera IPv4"),
      tone: 'var(--accent)'
    },
    {
      title: '5. Connexion TCP / TLS',
      why: "Le navigateur ouvre la connexion vers l'adresse retenue, port 443 pour HTTPS. Le DNS a fini son travail ici.",
      result: ipv6[0] || ipv4[0] ? <div className="flex flex-wrap items-center gap-1.5">{chip(ipv6[0] ?? ipv4[0], 'ip')}<span className="text-[11px] text-text-subtle">{ipv6[0] ? '(IPv6 essayée en premier)' : '(IPv4)'}</span></div> : none('aucune adresse : le site est injoignable'),
      tone: 'var(--success)'
    }
  ]
  const others = (['NS', 'SOA', 'MX', 'TXT', 'CAA'] as DnsRecordType[]).map((t) => {
    const r = get(t)
    return `${t} ${r && !r.empty && !r.error ? r.records.length : 0}`
  })

  return (
    <div className="rounded-lg border border-border bg-bg-surface p-4">
      <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-muted">Chemin de résolution (dans l'ordre)</h4>
      <ol className="space-y-0">
        {steps.map((st, i) => (
          <li key={st.title} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && <span className="absolute left-[11px] top-6 h-[calc(100%-18px)] w-px bg-border" />}
            <span className="z-10 mt-0.5 h-6 w-6 shrink-0 rounded-full" style={{ background: st.tone, opacity: 0.9 }} />
            <div className="min-w-0 space-y-1">
              <div className="text-sm font-semibold">{st.title}</div>
              <p className="text-xs leading-snug text-text-muted">{st.why}</p>
              {st.result}
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-3 border-t border-border pt-3 text-[11.5px] leading-snug text-text-subtle">
        Hors chemin web : <span className="font-mono">{others.join(' · ')}</span> — NS (qui fait autorité), SOA (fiche de la zone), MX et TXT (courrier), CAA (qui peut émettre un certificat) ne servent
        pas à ouvrir la page, mais décrivent le domaine.
      </p>
    </div>
  )
}

/**
 * Rapport DNS complet : une carte par type d'enregistrement avec sa
 * signification. Distinction clé : « pas d'enregistrement » (le serveur a
 * répondu, ce domaine n'en déclare pas) n'est PAS une erreur.
 */
export function DnsFullReport({ report }: { report: Report }): JSX.Element {
  const answered = report.types.filter((t) => !t.empty && !t.error).length
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-text-muted">
        <span>
          Cible : <span className="font-mono text-text">{report.target}</span>
        </span>
        <span>
          Serveur : <span className="font-mono text-text">{report.server}</span>
        </span>
        <span>
          {answered} type(s) avec réponse sur {report.types.length}
        </span>
        {report.isIp && <Badge tone="secondary">résolution inverse (PTR)</Badge>}
      </div>

      {!report.isIp && <DnsPathSchema report={report} />}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {report.types.map((t) => (
          <div key={t.type} className="rounded-lg border border-border bg-bg-surface p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge tone={t.error ? 'danger' : t.empty ? 'neutral' : 'accent'}>{t.type}</Badge>
                {t.error ? (
                  <span className="text-xs text-danger">erreur</span>
                ) : t.empty ? (
                  <span className="text-xs text-text-subtle">aucun enregistrement</span>
                ) : (
                  <span className="text-xs text-text-muted">
                    {t.records.length} enregistrement{t.records.length > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-text-subtle">
                <span className={t.fromCache ? 'text-accent-secondary' : 'text-warning'}>{t.fromCache ? 'cache' : 'réseau'}</span>
                <span className="font-mono">{t.resolutionMs} ms</span>
              </div>
            </div>

            <p className="mt-1.5 text-[11.5px] leading-snug text-text-subtle">{TYPE_HELP[t.type]}</p>

            {t.error && <p className="mt-2 text-xs text-danger">{t.error}</p>}
            {t.empty && !t.error && (
              <p className="mt-2 rounded-md bg-bg-elevated px-3 py-2 text-xs text-text-muted">
                {EMPTY_HELP[t.type] ?? 'Le serveur a répondu mais ce domaine ne déclare pas d\'enregistrement de ce type.'}{' '}
                <span className="text-text-subtle">(Ce n'est pas une erreur.)</span>
              </p>
            )}
            {t.records.length > 0 && (
              <ul className="mt-2 space-y-1">
                {t.records.map((r, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 rounded-md bg-bg-elevated px-3 py-1.5 font-mono text-xs">
                    <span className="min-w-0 break-all">
                      {r.priority !== undefined && <span className="mr-2 text-text-subtle">prio {r.priority}</span>}
                      {r.value === '.' && r.type === 'MX' ? (
                        <>
                          . <span className="font-sans text-text-subtle">(MX nul : ce domaine n'accepte aucun courrier)</span>
                        </>
                      ) : (
                        r.value
                      )}
                    </span>
                    {typeof r.ttl === 'number' && <span className="shrink-0 text-text-subtle">TTL {r.ttl}s</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
