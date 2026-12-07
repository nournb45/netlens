import http from 'node:http'
import https from 'node:https'
import type { ManualRequest, ManualResponse } from '@shared/types'

/**
 * Client HTTP manuel (façon Postman/curl) : permet de composer une requête
 * à la main (méthode, en-têtes, corps) et d'observer la réponse brute.
 * Contrairement au proxy, ce client part directement vers la cible — c'est
 * un outil pédagogique indépendant pour expérimenter avec les verbes HTTP
 * (GET, POST, PUT, DELETE, HEAD, OPTIONS) sans dépendre d'une page web.
 */
export function sendManualRequest(request: ManualRequest): Promise<ManualResponse> {
  return new Promise((resolve) => {
    const start = Date.now()
    let target: URL
    try {
      target = new URL(request.url)
    } catch {
      resolve({ status: 0, statusText: '', headers: {}, body: '', durationMs: 0, error: 'URL invalide' })
      return
    }

    const transport = target.protocol === 'https:' ? https : http
    const body = ['GET', 'HEAD'].includes(request.method) ? undefined : request.body

    const req = transport.request(
      {
        method: request.method,
        hostname: target.hostname,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: target.pathname + target.search,
        headers: {
          ...request.headers,
          ...(body ? { 'content-length': Buffer.byteLength(body) } : {})
        },
        timeout: 15000
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            statusText: res.statusMessage ?? '',
            headers: res.headers as Record<string, string>,
            body: Buffer.concat(chunks).toString('utf-8'),
            durationMs: Date.now() - start
          })
        })
      }
    )

    req.on('timeout', () => {
      req.destroy(new Error('Délai dépassé (15s)'))
    })
    req.on('error', (err) => {
      resolve({
        status: 0,
        statusText: '',
        headers: {},
        body: '',
        durationMs: Date.now() - start,
        error: err.message
      })
    })

    if (body) req.write(body)
    req.end()
  })
}
