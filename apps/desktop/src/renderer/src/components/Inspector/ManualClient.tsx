import { useState } from 'react'
import type { HttpMethod, ManualResponse } from '@shared/types'
import { Button } from '@renderer/components/ui/Button'
import { Badge, statusTone } from '@renderer/components/ui/Badge'

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

/** Client HTTP manuel façon Postman/curl : composer une requête à la main
 * et observer la réponse brute, pour expérimenter avec les verbes HTTP. */
export function ManualClient(): JSX.Element {
  const [method, setMethod] = useState<HttpMethod>('GET')
  const [url, setUrl] = useState('http://localhost:8081/')
  const [headersText, setHeadersText] = useState('Accept: */*')
  const [body, setBody] = useState('')
  const [response, setResponse] = useState<ManualResponse | null>(null)
  const [sending, setSending] = useState(false)

  function parseHeaders(text: string): Record<string, string> {
    const headers: Record<string, string> = {}
    for (const line of text.split('\n')) {
      const idx = line.indexOf(':')
      if (idx === -1) continue
      headers[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
    }
    return headers
  }

  async function send(): Promise<void> {
    setSending(true)
    try {
      const res = await window.api.network.sendManual({ method, url, headers: parseHeaders(headersText), body })
      setResponse(res)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-auto p-3">
      <div className="flex gap-2">
        <select
          value={method}
          onChange={(e) => setMethod(e.target.value as HttpMethod)}
          className="h-8 rounded-md border border-border bg-bg-elevated px-2 font-mono text-xs"
        >
          {METHODS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          className="h-8 flex-1 rounded-md border border-border bg-bg-elevated px-2 font-mono text-xs outline-none focus:border-accent"
          placeholder="http://exemple.lab/api"
        />
        <Button variant="primary" size="sm" onClick={() => void send()} disabled={sending}>
          {sending ? 'Envoi…' : 'Envoyer'}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-text-muted">
            En-têtes (un par ligne, "Nom: valeur")
          </label>
          <textarea
            value={headersText}
            onChange={(e) => setHeadersText(e.target.value)}
            rows={4}
            className="w-full rounded-md border border-border bg-bg-elevated p-2 font-mono text-[11px] outline-none focus:border-accent"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-text-muted">Corps (JSON, formulaire…)</label>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            disabled={method === 'GET' || method === 'HEAD'}
            className="w-full rounded-md border border-border bg-bg-elevated p-2 font-mono text-[11px] outline-none focus:border-accent disabled:opacity-40"
          />
        </div>
      </div>

      {response && (
        <div className="flex-1 rounded-md border border-border">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Badge tone={statusTone(response.status)}>{response.status || 'ERR'}</Badge>
            <span className="text-xs text-text-muted">{response.durationMs} ms</span>
            {response.error && <span className="text-xs text-danger">{response.error}</span>}
          </div>
          <div className="grid grid-cols-2 gap-3 p-3">
            <div>
              <h5 className="mb-1 text-[11px] font-semibold text-text-muted">En-têtes de réponse</h5>
              <pre className="max-h-48 overflow-auto rounded-md bg-bg-elevated p-2 font-mono text-[11px]">
                {Object.entries(response.headers)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join('\n') || '(aucun)'}
              </pre>
            </div>
            <div>
              <h5 className="mb-1 text-[11px] font-semibold text-text-muted">Corps</h5>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md bg-bg-elevated p-2 font-mono text-[11px]">
                {response.body.slice(0, 5000) || '(vide)'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
