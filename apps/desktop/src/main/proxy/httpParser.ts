import type { ResourceType } from '@shared/types'

/**
 * Petits utilitaires de "mise en forme HTTP" : reconstruction du texte brut
 * d'une requête/réponse telles qu'elles circulent sur le réseau (ce que
 * l'onglet "Vue brute" de l'inspecteur affiche), et détection du type de
 * ressource à partir du Content-Type — l'équivalent simplifié de la colonne
 * "Type" des DevTools.
 */

export function buildRawRequestText(
  method: string,
  pathOrUrl: string,
  headers: Record<string, string>,
  body?: string
): string {
  const lines = [`${method} ${pathOrUrl} HTTP/1.1`]
  for (const [name, value] of Object.entries(headers)) {
    lines.push(`${capitalizeHeaderName(name)}: ${value}`)
  }
  lines.push('')
  if (body) lines.push(body)
  return lines.join('\r\n')
}

export function buildRawResponseText(
  status: number,
  statusText: string,
  headers: Record<string, string>,
  bodyPreview?: string
): string {
  const lines = [`HTTP/1.1 ${status} ${statusText}`]
  for (const [name, value] of Object.entries(headers)) {
    lines.push(`${capitalizeHeaderName(name)}: ${value}`)
  }
  lines.push('')
  if (bodyPreview) lines.push(bodyPreview)
  return lines.join('\r\n')
}

/** Remet les en-têtes sous leur casse conventionnelle (Content-Type plutôt
 * que content-type) uniquement pour l'affichage "brut" — Node normalise
 * tout en minuscules en interne, ce qui est correct au sens HTTP (les noms
 * d'en-têtes sont insensibles à la casse) mais moins lisible pour l'élève. */
function capitalizeHeaderName(name: string): string {
  return name
    .split('-')
    .map((part) => (part.length === 0 ? part : part[0].toUpperCase() + part.slice(1)))
    .join('-')
}

export function detectResourceType(contentType: string | undefined, url: string): ResourceType {
  const ct = (contentType ?? '').toLowerCase()
  if (ct.includes('json')) return 'json'
  if (ct.includes('javascript') || ct.includes('ecmascript')) return 'script'
  if (ct.includes('css')) return 'stylesheet'
  if (ct.startsWith('image/')) return 'image'
  if (ct.startsWith('font/') || ct.includes('woff') || ct.includes('ttf')) return 'font'
  if (ct.includes('html')) return 'document'

  // Repli sur l'extension de l'URL si le Content-Type est absent/générique
  const path = url.split('?')[0].toLowerCase()
  if (path.endsWith('.js')) return 'script'
  if (path.endsWith('.css')) return 'stylesheet'
  if (/\.(png|jpe?g|gif|svg|webp|ico)$/.test(path)) return 'image'
  if (/\.(woff2?|ttf|otf)$/.test(path)) return 'font'
  if (path.endsWith('.json')) return 'json'
  return 'other'
}

/** Code couleur des statuts HTTP, utilisé par le composant StatusBadge. */
export function statusColorClass(status: number | null): string {
  if (status === null) return 'text-text-muted'
  if (status < 300) return 'text-success'
  if (status < 400) return 'text-accent-secondary'
  if (status < 500) return 'text-warning'
  return 'text-danger'
}
