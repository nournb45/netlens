/**
 * Pages d'erreur "élégantes et explicatives" demandées par le cahier des
 * charges : on traduit les codes d'erreur réseau de Chromium en explications
 * pédagogiques plutôt que d'afficher le message technique brut.
 */

interface ErrorExplanation {
  title: string
  description: string
  icon: string
}

function explain(errorCode: number): ErrorExplanation {
  switch (errorCode) {
    case -2: // ERR_FAILED (générique)
      return { icon: '⚠️', title: 'Échec du chargement', description: 'La requête a échoué pour une raison inconnue.' }
    case -105: // ERR_NAME_NOT_RESOLVED
      return {
        icon: '🧭',
        title: 'Domaine introuvable (DNS)',
        description:
          "La résolution DNS n'a trouvé aucune adresse IP pour ce nom de domaine. Vérifiez l'orthographe, ou consultez le panneau DNS pour tester la résolution manuellement."
      }
    case -118: // ERR_CONNECTION_TIMED_OUT
    case -7: // ERR_TIMED_OUT
      return {
        icon: '⏱️',
        title: 'Délai de connexion dépassé',
        description: "Le serveur n'a pas répondu dans le délai imparti. Il est peut-être surchargé, hors ligne, ou bloqué par un pare-feu."
      }
    case -102: // ERR_CONNECTION_REFUSED
      return {
        icon: '🔌',
        title: 'Connexion refusée',
        description: "Le serveur distant a activement refusé la connexion sur ce port. Vérifiez que le service écoute bien à cette adresse (par exemple le lab Docker)."
      }
    case -21: // ERR_NETWORK_CHANGED
      return { icon: '📶', title: 'Réseau modifié', description: 'La connexion réseau a changé pendant le chargement.' }
    default:
      if (errorCode <= -200 && errorCode >= -299) {
        return {
          icon: '🔒',
          title: 'Certificat TLS invalide',
          description:
            "Le certificat présenté par le serveur n'a pas pu être validé (expiré, auto-signé non approuvé, ou nom de domaine ne correspondant pas). Par sécurité, NetLens n'a pas établi la connexion."
        }
      }
      return {
        icon: '⚠️',
        title: 'Erreur de chargement',
        description: `Code d'erreur Chromium : ${errorCode}`
      }
  }
}

export function buildErrorPageHtml(errorCode: number, description: string, url: string): string {
  const { icon, title, description: explanation } = explain(errorCode)
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>${title} — NetLens</title>
<style>
  :root{color-scheme:dark}
  body{font-family:Inter,system-ui,sans-serif;background:#0B0E14;color:#E5E7EB;
    display:flex;align-items:center;justify-content:center;height:100vh;margin:0}
  .card{background:#131722;border:1px solid #262C3D;border-radius:12px;padding:40px 48px;max-width:560px}
  .icon{font-size:40px;margin-bottom:12px}
  h1{font-size:22px;margin:0 0 12px}
  p{color:#9CA3AF;line-height:1.6}
  code{background:#1A1F2E;padding:2px 8px;border-radius:6px;color:#22D3EE;font-family:"JetBrains Mono",monospace;word-break:break-all}
  .tech{margin-top:16px;font-size:12px;color:#6B7280}
</style></head>
<body><div class="card">
  <div class="icon">${icon}</div>
  <h1>${title}</h1>
  <p>${explanation}</p>
  <p><code>${url}</code></p>
  <p class="tech">Détail technique : ${description} (code ${errorCode})</p>
</div></body></html>`
}
