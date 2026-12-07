import type { ServerInfo } from '@shared/types'

/**
 * Détection du logiciel serveur à partir des en-têtes de réponse HTTP.
 * Aucune "empreinte" avancée ici (pas de fingerprinting par timing ou par
 * ordre d'en-têtes) : on reste pédagogique et on explique à l'utilisateur
 * que ces en-têtes sont déclaratifs et donc falsifiables.
 */
export function detectServer(headers: Record<string, string>, httpVersion: string): ServerInfo {
  const server = headers['server'] ?? null
  let software: string | null = null
  let version: string | null = null

  if (server) {
    const match = server.match(/^([A-Za-z-]+)\/?([\d.]+)?/)
    if (match) {
      software = match[1]
      version = match[2] ?? null
    } else {
      software = server
    }
  }

  const encoding = headers['content-encoding'] ?? null

  return {
    software,
    version,
    httpVersion,
    compression: encoding,
    keepAlive: (headers['connection'] ?? '').toLowerCase().includes('keep-alive') || httpVersion === '2.0',
    via: headers['via'] ?? null,
    xCache: headers['x-cache-status'] ?? headers['x-cache'] ?? null
  }
}
