import type { Session } from 'electron'
import { buildHomeDashboardHtml } from './homeDashboard'
import { clearHistory, deleteHistoryUrl, listRecentSites } from '@main/db/repositories'

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
}

/**
 * Enregistre le schéma interne "netlens://" (page d'accueil générée côté
 * main, voir homeDashboard.ts) sur une session Electron donnée.
 *
 * Point important : depuis qu'Electron a déplacé `protocol.handle` au
 * niveau de chaque session, l'appel global `protocol.handle(...)` (fait
 * une fois dans main/index.ts) ne couvre QUE `session.defaultSession`.
 * Nos onglets utilisent une session dédiée (`persist:netlens-tabs`, voir
 * tabManager.ts) pour pouvoir configurer le proxy indépendamment : il faut
 * donc répéter l'enregistrement ICI, sur cette session précise, sans quoi
 * Chromium ne reconnaît pas le schéma et le délègue... à Windows, qui
 * affiche "Obtenir une application pour ouvrir ce lien" (bug observé en
 * test manuel, corrigé par cette fonction).
 */
export function registerNetlensProtocol(session: Session): void {
  session.protocol.handle('netlens', async (request) => {
    const url = new URL(request.url)
    // Mini « API » interne de la page d'accueil (historique). Le processus principal joue
    // le rôle du serveur : la page n'a aucun accès direct à la base de données.
    if (url.hostname === 'home' && url.pathname.startsWith('/api/')) {
      try {
        if (url.pathname === '/api/history' && request.method === 'GET') {
          const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 200, 1), 1000)
          return json(listRecentSites(limit))
        }
        if (url.pathname === '/api/history/delete' && request.method === 'POST') {
          const body = (await request.json()) as { url?: unknown }
          if (typeof body.url !== 'string' || body.url.length > 4096) return json({ error: 'url invalide' }, 400)
          deleteHistoryUrl(body.url)
          return json({ ok: true })
        }
        if (url.pathname === '/api/history/clear' && request.method === 'POST') {
          clearHistory()
          return json({ ok: true })
        }
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, 500)
      }
      return json({ error: 'route inconnue' }, 404)
    }
    if (url.hostname === 'home') {
      return new Response(buildHomeDashboardHtml(), {
        headers: { 'content-type': 'text/html; charset=utf-8' }
      })
    }
    return new Response('Page interne NetLens introuvable', { status: 404 })
  })
}
