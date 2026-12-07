import type { Session } from 'electron'
import { buildHomeDashboardHtml } from './homeDashboard'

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
  session.protocol.handle('netlens', (request) => {
    const url = new URL(request.url)
    if (url.hostname === 'home') {
      return new Response(buildHomeDashboardHtml(), {
        headers: { 'content-type': 'text/html; charset=utf-8' }
      })
    }
    return new Response('Page interne NetLens introuvable', { status: 404 })
  })
}
