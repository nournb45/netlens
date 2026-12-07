import { getDb } from '@main/db/database'
import { setDnsServer } from '@main/dns/resolver'
import { setMaxCacheSizeBytes } from '@main/cache/store'
import { setRuntimeSettings } from '@main/proxy/server'
import { listBlacklist, listHeaderRules } from '@main/proxy/rules'
import type { AppSettings } from '@shared/types'

/**
 * Réglages applicatifs persistés en SQLite (table settings, une seule ligne
 * "app" contenant un blob JSON). Au démarrage, on relit ces réglages et on
 * les répercute vers les modules concernés (DNS, cache, proxy) : c'est le
 * point d'entrée unique qui garde tout synchronisé.
 */

const SETTINGS_KEY = 'app'

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  inspectorDock: 'bottom',
  sidebarCollapsed: false,
  homepage: 'netlens://home',
  dnsServer: 'system',
  proxy: {
    mode: 'netlens',
    port: 8888,
    upstreamUrl: null,
    blacklist: [],
    headerRules: [],
    simulatedLatencyMs: 0,
    simulatedBandwidthKbps: null,
    blockThirdPartyCookies: false
  },
  cacheMaxSizeBytes: 100 * 1024 * 1024
}

export function loadSettings(): AppSettings {
  const db = getDb()
  const row = db.prepare('SELECT value_json FROM settings WHERE key = ?').get(SETTINGS_KEY) as
    | { value_json: string }
    | undefined
  const stored = row ? (JSON.parse(row.value_json) as Partial<AppSettings>) : {}
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...stored,
    proxy: { ...DEFAULT_SETTINGS.proxy, ...stored.proxy }
  }
  // Les listes noires et règles d'en-têtes vivent dans leurs propres tables
  // (modifiables indépendamment depuis le panneau Proxy) ; on les recharge
  // ici pour que l'objet AppSettings renvoyé à l'UI soit toujours complet.
  merged.proxy.blacklist = listBlacklist()
  merged.proxy.headerRules = listHeaderRules()
  applyToModules(merged)
  return merged
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  const current = loadSettings()
  const next: AppSettings = {
    ...current,
    ...patch,
    proxy: { ...current.proxy, ...patch.proxy }
  }
  const db = getDb()
  db.prepare(
    `INSERT INTO settings (key, value_json) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
  ).run(SETTINGS_KEY, JSON.stringify(next))
  applyToModules(next)
  return next
}

function applyToModules(settings: AppSettings): void {
  setDnsServer(settings.dnsServer)
  setMaxCacheSizeBytes(settings.cacheMaxSizeBytes)
  setRuntimeSettings({
    mode: settings.proxy.mode,
    upstreamUrl: settings.proxy.upstreamUrl,
    simulatedLatencyMs: settings.proxy.simulatedLatencyMs,
    simulatedBandwidthKbps: settings.proxy.simulatedBandwidthKbps,
    blockThirdPartyCookies: settings.proxy.blockThirdPartyCookies
  })
}
