import { getDb } from '@main/db/database'
import type { HostsOverrideEntry } from '@shared/types'

/**
 * Fichier "hosts" éditable depuis l'interface : permet de rediriger un
 * nom de domaine vers une IP locale (par exemple apache.lab -> 127.0.0.1)
 * sans toucher au fichier système C:\Windows\System32\drivers\etc\hosts.
 * Le résolveur DNS (resolver.ts) consulte cette table EN PREMIER, avant
 * toute requête réseau : c'est exactement le comportement d'un vrai
 * fichier hosts, qui a priorité sur le DNS.
 */

export function listHostsOverrides(): HostsOverrideEntry[] {
  const db = getDb()
  const rows = db
    .prepare('SELECT hostname, ip, enabled FROM hosts_overrides ORDER BY hostname')
    .all() as { hostname: string; ip: string; enabled: number }[]
  return rows.map((r) => ({ hostname: r.hostname, ip: r.ip, enabled: r.enabled === 1 }))
}

export function saveHostsOverrides(entries: HostsOverrideEntry[]): void {
  const db = getDb()
  const tx = db.transaction((items: HostsOverrideEntry[]) => {
    db.prepare('DELETE FROM hosts_overrides').run()
    const insert = db.prepare(
      'INSERT INTO hosts_overrides (hostname, ip, enabled) VALUES (@hostname, @ip, @enabled)'
    )
    for (const item of items) {
      insert.run({ hostname: item.hostname, ip: item.ip, enabled: item.enabled ? 1 : 0 })
    }
  })
  tx(entries)
}

/** Retourne l'IP forcée pour un hostname, ou null si aucune règle active ne correspond. */
export function resolveHostsOverride(hostname: string): string | null {
  const db = getDb()
  const row = db
    .prepare('SELECT ip FROM hosts_overrides WHERE hostname = ? AND enabled = 1')
    .get(hostname) as { ip: string } | undefined
  return row?.ip ?? null
}
