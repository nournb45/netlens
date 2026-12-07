import { useEffect, useState } from 'react'
import type { CertificateInfo } from '@shared/types'
import { ExplainTag } from '@renderer/components/ui/ExplainTag'

export function CertificatePopover({
  tabId,
  isSecure,
  onClose
}: {
  tabId: string
  isSecure: boolean
  onClose: () => void
}): JSX.Element {
  const [cert, setCert] = useState<CertificateInfo | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    void window.api.tabs.getCertificate(tabId).then((c) => {
      setCert(c)
      setLoaded(true)
    })
  }, [tabId])

  return (
    <div className="nl-glass absolute left-0 top-10 z-50 w-80 rounded-lg border border-border p-4 shadow-float">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-sm font-semibold">{isSecure ? 'Connexion sécurisée' : 'Connexion non sécurisée'}</h4>
        <button onClick={onClose} className="text-xs text-text-subtle hover:text-text">
          Fermer
        </button>
      </div>
      {!isSecure && (
        <p className="text-xs text-warning">
          Cette page est servie en HTTP : les données échangées ne sont pas chiffrées.
        </p>
      )}
      {isSecure && !loaded && <p className="text-xs text-text-muted">Chargement du certificat…</p>}
      {isSecure && loaded && !cert && (
        <p className="text-xs text-text-muted">
          Certificat non capturé (connexion établie avant l'ouverture de cet onglet, ou tunnel CONNECT non observé
          par NetLens).
        </p>
      )}
      {cert && (
        <dl className="space-y-1.5 font-mono text-[11px]">
          <Row label="Émis pour" value={cert.subject} />
          <Row label="Émetteur" value={cert.issuer} />
          <Row label="Valide du" value={new Date(cert.validFrom).toLocaleDateString('fr-FR')} />
          <Row label="Valide jusqu'au" value={new Date(cert.validTo).toLocaleDateString('fr-FR')} />
          <Row label="Empreinte" value={cert.fingerprint.slice(0, 32) + '…'} />
        </dl>
      )}
      <div className="mt-3">
        <ExplainTag topic="connectTunnel" />
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-text-subtle">{label}</dt>
      <dd className="truncate text-text">{value}</dd>
    </div>
  )
}
