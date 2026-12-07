import { Transform, type TransformCallback } from 'node:stream'

/**
 * Simulation de latence et de bande passante limitée, pour reproduire en
 * démonstration des conditions "3G/4G/Wi-Fi". On ne simule pas un vrai
 * protocole radio : on ajoute simplement un délai fixe avant la première
 * réponse (latence) et on fragmente le débit de sortie (bande passante),
 * ce qui suffit à illustrer l'effet sur la timeline de l'inspecteur.
 */

export function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Transform stream qui limite le débit à `kbps` kilobits/seconde en
 * retardant l'émission de chaque chunk proportionnellement à sa taille.
 */
export class BandwidthThrottle extends Transform {
  private readonly bytesPerMs: number

  constructor(kbps: number) {
    super()
    // kbps -> octets/ms (kilobits -> kilooctets/8 -> octets, puis /1000ms)
    this.bytesPerMs = (kbps * 1000) / 8 / 1000
  }

  _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    const waitMs = this.bytesPerMs > 0 ? chunk.byteLength / this.bytesPerMs : 0
    if (waitMs < 1) {
      callback(null, chunk)
      return
    }
    setTimeout(() => callback(null, chunk), waitMs)
  }
}

export const BANDWIDTH_PRESETS: Record<string, number> = {
  '3g': 400, // ~400 kbps, proche d'une 3G lente
  '4g': 4000, // ~4 Mbps
  wifi: 20000 // ~20 Mbps
}
