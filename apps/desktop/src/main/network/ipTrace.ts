import { execFile, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { isIP } from 'node:net'
import type { IpHop, IpTrace } from '@shared/types'
import { isPrivateAddress } from './targetGuard'

/**
 * Chemin IP (traceroute) : liste les routeurs traversés entre cette machine et
 * le serveur. Principe : on envoie des paquets avec un TTL (durée de vie)
 * croissant 1, 2, 3… ; chaque routeur qui reçoit un paquet dont le TTL tombe à
 * 0 le jette et renvoie un message ICMP « Time Exceeded » : c'est ainsi qu'on
 * découvre son adresse. Beaucoup de routeurs ne répondent pas (« * »).
 *
 * On s'appuie sur la commande SYSTÈME (traceroute / tracert) : forger des
 * paquets bruts exigerait des droits administrateur. Fonctionnalité optionnelle,
 * donc toute indisponibilité est rapportée sans casser le reste.
 */

const MAX_TTL = 15
const TIMEOUT_MS = 60_000

const running = new Map<string, { child: ChildProcess; markCancelled: () => void }>()

/**
 * Analyse la sortie texte de traceroute (macOS/Linux) ou tracert (Windows).
 * Exemples de lignes :
 *   « 1  192.168.1.1  3.255 ms »          (macOS/Linux, -n)
 *   « 2  * »                               (routeur muet)
 *   « 3  10.0.0.1  5.1 ms  6.2 ms »
 *   « 1    <1 ms    <1 ms    <1 ms  192.168.1.1 »   (Windows)
 */
export function parseTracerouteOutput(text: string): IpHop[] {
  const hops: IpHop[] = []
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\d{1,2})\s+(.*)$/.exec(line)
    if (!m) continue
    const ttl = Number(m[1])
    const rest = m[2]
    if (rest.length === 0) continue

    const rtts: number[] = []
    for (const r of rest.matchAll(/(<)?(\d+(?:[.,]\d+)?)\s*ms/g)) {
      rtts.push(r[1] ? 0.5 : Number(r[2].replace(',', '.')))
    }

    // Première adresse IPv4 ou IPv6 de la ligne (hors valeurs « ms »).
    const withoutMs = rest.replace(/(<)?\d+(?:[.,]\d+)?\s*ms/g, ' ')
    const ipMatch = /(\b\d{1,3}(?:\.\d{1,3}){3}\b)|([0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7})/i.exec(withoutMs)
    const ip = ipMatch ? ipMatch[0] : null
    hops.push({ ttl, ip: ip && isIP(ip) !== 0 ? ip : null, rttMs: rtts })
  }
  return hops
}

function pickCommand(ip: string): { cmd: string; args: string[] } | null {
  if (process.platform === 'win32') {
    return { cmd: 'tracert', args: ['-d', '-h', String(MAX_TTL), '-w', '2000', ip] }
  }
  const v6 = isIP(ip) === 6
  const names = v6 ? ['traceroute6'] : ['traceroute']
  const dirs = ['/usr/sbin', '/usr/bin', '/sbin', '/bin']
  for (const name of names) {
    for (const dir of dirs) {
      if (existsSync(`${dir}/${name}`)) {
        return { cmd: `${dir}/${name}`, args: ['-n', '-m', String(MAX_TTL), '-q', '1', '-w', '2', ip] }
      }
    }
  }
  return null
}

/**
 * Lance un traceroute vers une adresse IP (jamais un nom : la cible est déjà
 * résolue et validée, et on évite toute injection d'argument). Annulable via
 * cancelIpTrace(requestId).
 */
export function runIpTrace(ip: string, requestId: string): Promise<IpTrace> {
  return new Promise((resolve) => {
    if (isIP(ip) === 0) {
      return resolve({ target: ip, available: true, cancelled: false, hops: [], error: 'Adresse IP invalide' })
    }
    if (isPrivateAddress(ip)) {
      return resolve({
        target: ip,
        available: true,
        cancelled: false,
        hops: [],
        error: `Adresse privée ${ip} refusée (réseau interne non autorisé)`
      })
    }
    const command = pickCommand(ip)
    if (!command) {
      return resolve({
        target: ip,
        available: false,
        cancelled: false,
        hops: [],
        error: 'Commande traceroute introuvable sur ce système'
      })
    }

    let cancelled = false
    const child = execFile(command.cmd, command.args, { timeout: TIMEOUT_MS, killSignal: 'SIGTERM' }, (err, stdout) => {
      running.delete(requestId)
      const hops = parseTracerouteOutput(String(stdout ?? ''))
      const missing = (err as NodeJS.ErrnoException | null)?.code === 'ENOENT'
      // Sur annulation ou délai dépassé, on garde les sauts déjà découverts.
      const error = err && !cancelled && hops.length === 0 ? (missing ? 'Commande traceroute introuvable' : err.message) : undefined
      resolve({ target: ip, available: !missing, cancelled, hops, error })
    })
    running.set(requestId, { child, markCancelled: () => (cancelled = true) })
  })
}

/** Interrompt un traceroute en cours ; les sauts déjà trouvés sont conservés dans le résultat. */
export function cancelIpTrace(requestId: string): void {
  const entry = running.get(requestId)
  if (!entry) return
  entry.markCancelled()
  entry.child.kill('SIGTERM')
}
