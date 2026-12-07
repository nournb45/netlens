import { randomUUID } from 'node:crypto'
import { getDb } from '@main/db/database'
import type { HeaderRule } from '@shared/types'

/**
 * Règles de filtrage (liste noire de domaines) et de réécriture d'en-têtes.
 * Stockées en SQLite pour persister entre deux lancements de l'application,
 * mais lues en mémoire par le proxy à chaque requête (tables de petite
 * taille, pas besoin d'optimisation particulière).
 */

export function isBlacklisted(host: string): boolean {
  const db = getDb()
  const domains = db.prepare('SELECT domain FROM blacklist').all() as { domain: string }[]
  const lowerHost = host.toLowerCase()
  return domains.some(
    (d) => lowerHost === d.domain.toLowerCase() || lowerHost.endsWith(`.${d.domain.toLowerCase()}`)
  )
}

export function listBlacklist(): string[] {
  const db = getDb()
  return (db.prepare('SELECT domain FROM blacklist ORDER BY domain').all() as { domain: string }[]).map(
    (r) => r.domain
  )
}

export function addToBlacklist(domain: string): void {
  getDb().prepare('INSERT OR IGNORE INTO blacklist (domain) VALUES (?)').run(domain.toLowerCase())
}

export function removeFromBlacklist(domain: string): void {
  getDb().prepare('DELETE FROM blacklist WHERE domain = ?').run(domain.toLowerCase())
}

export function listHeaderRules(): HeaderRule[] {
  const db = getDb()
  const rows = db.prepare('SELECT * FROM header_rules').all() as {
    id: string
    action: string
    target: string
    header_name: string
    header_value: string
    enabled: number
  }[]
  return rows.map((r) => ({
    id: r.id,
    action: r.action as HeaderRule['action'],
    target: r.target as HeaderRule['target'],
    headerName: r.header_name,
    headerValue: r.header_value,
    enabled: r.enabled === 1
  }))
}

export function addHeaderRule(rule: Omit<HeaderRule, 'id'>): HeaderRule {
  const id = randomUUID()
  getDb()
    .prepare(
      `INSERT INTO header_rules (id, action, target, header_name, header_value, enabled)
       VALUES (@id, @action, @target, @headerName, @headerValue, @enabled)`
    )
    .run({ id, ...rule, enabled: rule.enabled ? 1 : 0 })
  return { id, ...rule }
}

export function removeHeaderRule(id: string): void {
  getDb().prepare('DELETE FROM header_rules WHERE id = ?').run(id)
}

/** Applique les règles "set"/"remove" activées à un jeu d'en-têtes (requête
 * ou réponse selon `target`), en place, sans muter l'objet d'origine. */
export function applyHeaderRules(
  headers: Record<string, string>,
  target: 'request' | 'response'
): Record<string, string> {
  const rules = listHeaderRules().filter((r) => r.enabled && r.target === target)
  if (rules.length === 0) return headers

  const result = { ...headers }
  for (const rule of rules) {
    const key = rule.headerName.toLowerCase()
    if (rule.action === 'remove') {
      delete result[key]
    } else {
      result[key] = rule.headerValue
    }
  }
  return result
}
