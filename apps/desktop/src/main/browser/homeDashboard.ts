import { getProxyStats } from '@main/proxy/stats'
import { getStats as getCacheStats } from '@main/cache/store'
import { getDnsCacheStats } from '@main/dns/cache'
import { listHistory } from '@main/db/repositories'

/**
 * Page d'accueil "netlens://home" : un protocole personnalisé (voir
 * main/index.ts, protocol.handle) qui génère un tableau de bord HTML à la
 * volée, directement dans le processus principal. Avantage pédagogique :
 * aucun pont IPC n'est nécessaire ici, puisque le HTML est déjà construit
 * avec les statistiques à jour au moment de la navigation — exactement
 * comme une page générée côté serveur (SSR) répondrait à une requête HTTP.
 */

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`
}

export function buildHomeDashboardHtml(): string {
  const proxy = getProxyStats()
  const cache = getCacheStats()
  const dns = getDnsCacheStats()
  const recent = listHistory(6)
  const hitRate = cache.hitCount + cache.missCount > 0 ? Math.round((cache.hitCount / (cache.hitCount + cache.missCount)) * 100) : 0

  const recentItems = recent
    .map(
      (h) =>
        `<li><a href="${escapeHtml(h.url)}">${escapeHtml(h.title || h.url)}</a><span>${escapeHtml(h.url)}</span></li>`
    )
    .join('') || '<li class="empty">Aucune page visitée pour le moment.</li>'

  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>NetLens — Accueil</title>
<style>
  :root{color-scheme:dark}
  *{box-sizing:border-box}
  body{margin:0;font-family:Inter,system-ui,sans-serif;background:#0B0E14;color:#E5E7EB;padding:48px 64px}
  .logo{display:flex;align-items:center;gap:12px;margin-bottom:8px}
  .logo .mark{font-size:28px}
  h1{font-size:26px;margin:0}
  .subtitle{color:#9CA3AF;margin-top:4px;margin-bottom:36px}
  .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:36px}
  .stat{background:#131722;border:1px solid #262C3D;border-radius:12px;padding:18px 20px}
  .stat .value{font-family:"JetBrains Mono",monospace;font-size:24px;color:#3B82F6;font-weight:600}
  .stat .label{color:#9CA3AF;font-size:12px;margin-top:4px;text-transform:uppercase;letter-spacing:.04em}
  .stat.accent .value{color:#22D3EE}
  .stat.good .value{color:#10B981}
  .columns{display:grid;grid-template-columns:1.2fr 1fr;gap:24px}
  .panel{background:#131722;border:1px solid #262C3D;border-radius:12px;padding:20px 24px}
  .panel h2{font-size:14px;text-transform:uppercase;letter-spacing:.05em;color:#9CA3AF;margin:0 0 14px}
  ul{list-style:none;margin:0;padding:0}
  li{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid #1A1F2E;font-size:13px}
  li:last-child{border-bottom:none}
  li a{color:#E5E7EB;text-decoration:none;font-weight:500}
  li span{color:#6B7280;font-family:"JetBrains Mono",monospace;font-size:11px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  li.empty{color:#6B7280;justify-content:flex-start}
  .quick a{display:inline-block;margin:4px 6px 4px 0;background:#1A1F2E;border:1px solid #262C3D;border-radius:8px;
    padding:8px 14px;color:#22D3EE;text-decoration:none;font-family:"JetBrains Mono",monospace;font-size:12px}
  .quick a:hover{border-color:#3B82F6}
  kbd{background:#1A1F2E;border:1px solid #262C3D;border-radius:6px;padding:2px 6px;font-family:"JetBrains Mono",monospace;font-size:11px}
</style></head>
<body>
  <div class="logo"><span class="mark">🔍</span><div><h1>NetLens</h1></div></div>
  <p class="subtitle">Navigateur pédagogique d'analyse réseau — tableau de bord de la session en cours</p>

  <div class="grid">
    <div class="stat"><div class="value">${proxy.totalRequests}</div><div class="label">Requêtes via le proxy</div></div>
    <div class="stat accent"><div class="value">${formatBytes(proxy.totalBytes)}</div><div class="label">Octets transférés</div></div>
    <div class="stat good"><div class="value">${hitRate}%</div><div class="label">Taux de hit du cache</div></div>
    <div class="stat"><div class="value">${dns.hits}/${dns.hits + dns.misses}</div><div class="label">Hits cache DNS</div></div>
  </div>

  <div class="columns">
    <div class="panel">
      <h2>Historique récent</h2>
      <ul>${recentItems}</ul>
    </div>
    <div class="panel">
      <h2>Accès rapides</h2>
      <div class="quick">
        <a href="http://localhost:8081/">Apache (lab)</a>
        <a href="http://localhost:8082/">Nginx (lab)</a>
        <a href="http://shop.lab:8083/">shop.lab</a>
      </div>
      <h2 style="margin-top:20px">Raccourcis</h2>
      <ul>
        <li><span>Nouvel onglet</span><kbd>Ctrl+T</kbd></li>
        <li><span>Fermer l'onglet</span><kbd>Ctrl+W</kbd></li>
        <li><span>Barre d'adresse</span><kbd>Ctrl+L</kbd></li>
        <li><span>Inspecteur</span><kbd>Ctrl+Shift+I</kbd></li>
        <li><span>Actualiser (sans cache)</span><kbd>Ctrl+Shift+R</kbd></li>
      </ul>
    </div>
  </div>
</body></html>`
}
