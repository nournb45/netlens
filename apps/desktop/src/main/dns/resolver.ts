import { Resolver, lookup as systemLookup } from 'node:dns'
import type { DnsRecord, DnsRecordType, DnsServerOption } from '@shared/types'

/**
 * Résolveur DNS "brut" : s'appuie sur le module natif node:dns (comme demandé
 * dans le cahier des charges), mais PAS sur le cache système — on utilise
 * une instance dns.Resolver dédiée dont on choisit nous-mêmes les serveurs,
 * pour pouvoir comparer "DNS système" vs "8.8.8.8" vs "1.1.1.1" vs le DNS
 * du lab Docker. Le cache applicatif (TTL, hits/misses) est géré séparément
 * dans cache.ts : ici on fait un aller-retour réseau à chaque appel.
 */

const DNS_SERVERS: Record<DnsServerOption, string[] | null> = {
  // null = on garde les serveurs système (ceux de la carte réseau active)
  system: null,
  google: ['8.8.8.8', '8.8.4.4'],
  cloudflare: ['1.1.1.1', '1.0.0.1'],
  // DNS du laboratoire Docker (CoreDNS), résout les domaines *.lab.
  // Port 5300 (et non 53) pour éviter tout conflit avec un résolveur
  // système déjà présent sur la machine hôte.
  lab: ['127.0.0.1:5300']
}

let currentServerOption: DnsServerOption = 'system'

export function setDnsServer(option: DnsServerOption): void {
  currentServerOption = option
}

export function getDnsServer(): DnsServerOption {
  return currentServerOption
}

function createResolver(): Resolver {
  const resolver = new Resolver()
  const servers = DNS_SERVERS[currentServerOption]
  if (servers) resolver.setServers(servers)
  return resolver
}

/** Nom lisible du serveur DNS effectivement utilisé (pour affichage dans l'UI). */
export function describeCurrentServer(): string {
  const servers = DNS_SERVERS[currentServerOption]
  if (!servers) return 'Système (DHCP)'
  return `${currentServerOption} (${servers.join(', ')})`
}

/**
 * Interroge un type d'enregistrement DNS précis. On isole chaque type dans
 * sa propre promesse car l'API node:dns a une méthode différente par type
 * (resolve4, resolve6, resolveCname, resolveMx, resolveNs, resolveTxt) —
 * contrairement à un simple `dig ANY` qui n'existe plus dans les résolveurs
 * modernes pour des raisons de sécurité (amplification DNS).
 */
export function queryRecordType(hostname: string, type: DnsRecordType): Promise<DnsRecord[]> {
  const resolver = createResolver()

  return new Promise((resolve) => {
    const done = (records: DnsRecord[]): void => resolve(records)

    switch (type) {
      case 'A':
        resolver.resolve4(hostname, { ttl: true }, (err, addresses) => {
          if (err || !addresses) return done([])
          done(addresses.map((a) => ({ type: 'A', value: a.address, ttl: a.ttl })))
        })
        break
      case 'AAAA':
        resolver.resolve6(hostname, { ttl: true }, (err, addresses) => {
          if (err || !addresses) return done([])
          done(addresses.map((a) => ({ type: 'AAAA', value: a.address, ttl: a.ttl })))
        })
        break
      case 'CNAME':
        resolver.resolveCname(hostname, (err, names) => {
          if (err || !names) return done([])
          done(names.map((n) => ({ type: 'CNAME', value: n })))
        })
        break
      case 'MX':
        resolver.resolveMx(hostname, (err, records) => {
          if (err || !records) return done([])
          done(records.map((r) => ({ type: 'MX', value: r.exchange, priority: r.priority })))
        })
        break
      case 'NS':
        resolver.resolveNs(hostname, (err, names) => {
          if (err || !names) return done([])
          done(names.map((n) => ({ type: 'NS', value: n })))
        })
        break
      case 'TXT':
        resolver.resolveTxt(hostname, (err, records) => {
          if (err || !records) return done([])
          done(records.map((r) => ({ type: 'TXT', value: r.join('') })))
        })
        break
      default:
        done([])
    }
  })
}

/**
 * Résolution "simple" utilisée par le proxy avant d'ouvrir une connexion TCP :
 * on ne demande qu'une adresse A (IPv4) pour rester rapide et prévisible.
 * Retourne null si le nom ne résout à rien (NXDOMAIN, timeout...).
 */
export async function resolveIpv4(hostname: string): Promise<string | null> {
  const records = await queryRecordType(hostname, 'A')
  return records[0]?.value ?? null
}

/**
 * Résolution "système" (dns.lookup), à ne pas confondre avec la résolution
 * DNS pure (dns.resolve) utilisée plus haut — c'est une distinction
 * importante du cours :
 *
 *  - dns.resolve4() envoie une VRAIE requête DNS sur le réseau, à un
 *    serveur DNS précis. Il ignore totalement le fichier hosts du système.
 *  - dns.lookup() reproduit ce que fait n'importe quelle application
 *    (navigateur, curl...) : il interroge le résolveur du système
 *    d'exploitation, qui consulte D'ABORD le fichier hosts, puis le DNS.
 *
 * Conséquence concrète : des noms comme « localhost » n'existent dans
 * AUCUN serveur DNS — ils ne vivent que dans le fichier hosts de l'OS.
 * Sans ce repli, toute navigation vers http://localhost:8081 échouerait.
 */
export function lookupViaSystem(hostname: string): Promise<string | null> {
  return new Promise((resolve) => {
    systemLookup(hostname, { family: 4 }, (err, address) => {
      resolve(err ? null : address)
    })
  })
}
