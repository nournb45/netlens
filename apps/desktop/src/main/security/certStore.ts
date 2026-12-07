import type { Session } from 'electron'
import type { CertificateInfo } from '@shared/types'

/**
 * Capture des certificats TLS vus par la session partagée des onglets, via
 * `session.setCertificateVerifyProc`. On ne modifie PAS la décision de
 * validation (on renvoie toujours -3 = "utiliser la vérification standard
 * de Chromium") : ce hook sert uniquement à observer le certificat pour
 * l'afficher dans le badge de sécurité (émetteur, validité, algorithme),
 * jamais à l'accepter nous-mêmes à la place du navigateur.
 */

const certByHost = new Map<string, CertificateInfo>()

export function installCertificateObserver(session: Session): void {
  session.setCertificateVerifyProc((request, callback) => {
    const { hostname, certificate } = request
    if (certificate) {
      certByHost.set(hostname, {
        issuer: certificate.issuer?.commonName ?? certificate.issuerName ?? 'Inconnu',
        subject: certificate.subject?.commonName ?? certificate.subjectName ?? hostname,
        validFrom: new Date(certificate.validStart * 1000).toISOString(),
        validTo: new Date(certificate.validExpiry * 1000).toISOString(),
        algorithm: certificate.fingerprint?.split('/')[0] ?? 'inconnu',
        fingerprint: certificate.fingerprint ?? ''
      })
    }
    callback(-3) // -3 : on délègue la décision à la vérification standard de Chromium
  })
}

export function getCertificateFor(hostname: string): CertificateInfo | null {
  return certByHost.get(hostname) ?? null
}
