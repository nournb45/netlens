import { isIP } from 'node:net'
import type { DnsFullReport, DnsRecordType, DnsTypeResult } from '@shared/types'
import { describeServerFor } from './resolver'
import { lookupWithCache } from './cache'
import { isValidDnsTarget } from './target'

export { isValidDnsTarget }

/** Types interrogés pour un nom de domaine, dans l'ordre d'affichage. */
export const DOMAIN_RECORD_TYPES: DnsRecordType[] = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA']

/**
 * Rapport DNS complet : interroge tous les types utiles en parallèle (ou
 * seulement PTR si la cible est une IP). On réutilise lookupWithCache, donc
 * le cache TTL, le fichier hosts et le « split DNS » *.lab s'appliquent.
 *
 * Distinction importante : « le serveur a répondu mais n'a aucun
 * enregistrement de ce type » (empty = true, normal : un domaine n'a pas
 * forcément de MX) n'est PAS une erreur réseau.
 */
export async function lookupAllTypes(target: string): Promise<DnsFullReport> {
  const isIp = isIP(target) !== 0
  const types: DnsRecordType[] = isIp ? ['PTR'] : DOMAIN_RECORD_TYPES

  const results = await Promise.all(
    types.map(async (type): Promise<DnsTypeResult> => {
      const r = await lookupWithCache(target, type)
      const noRecord = r.records.length === 0
      // lookupWithCache met un message générique quand la liste est vide ;
      // on ne garde comme « error » que les vraies exceptions.
      const isNoAnswerMessage = r.error?.startsWith('Aucun enregistrement') ?? false
      return {
        type,
        records: r.records,
        fromCache: r.fromCache,
        resolutionMs: r.resolutionMs,
        empty: noRecord && (isNoAnswerMessage || !r.error),
        error: r.error && !isNoAnswerMessage ? r.error : undefined
      }
    })
  )

  return { target, isIp, server: describeServerFor(target), types: results }
}
